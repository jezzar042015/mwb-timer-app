import { defineStore } from 'pinia'
import {
  calculateActualTargetEnd,
  calculateMeetingTotals,
  calculateScheduledTimeline,
  OFFICIAL_MEETING_LIMIT_MINUTES,
  type MeetingDurationSummary,
  type ScheduledMeetingItem,
} from '../runtime/meetingRuntime'
import {
  createInitialMeetingRuntimeState,
  type MeetingConfiguration,
  type MonthlyMeetingSchedule,
  type MeetingRuntimeState,
  type WeeklyMeetingProgram,
  restoreMeetingConfiguration,
  validateMeetingConfiguration,
} from '../domain/meeting'
import { parseMonthlySchedule, parseMonthlyScheduleJson } from '../domain/scheduleImport'
import { SONG_TECHNICAL_ALLOWANCE_SECONDS } from '../domain/songDurations'

export const MEETING_CONFIGURATION_STORAGE_KEY = 'mwb-timer.meeting-configuration'
export const MEETING_PROGRAMS_STORAGE_KEY = 'mwb-timer.imported-programs'
export const MEETING_RUNTIME_STORAGE_KEY = 'mwb-timer.runtime-state'
const WEEK_RETENTION_MS = 7 * 24 * 60 * 60 * 1000

interface StoredRead {
  value: unknown
  error: string | null
}

function readStoredJson(key: string): StoredRead {
  try {
    if (typeof localStorage === 'undefined') {
      return { value: undefined, error: null }
    }
    const stored = localStorage.getItem(key)
    return {
      value: stored === null ? undefined : JSON.parse(stored),
      error: null,
    }
  } catch (error) {
    return {
      value: undefined,
      error: `Could not read saved app data: ${errorMessage(error)}`,
    }
  }
}

function writeStoredJson(key: string, value: unknown): string | null {
  try {
    if (typeof localStorage === 'undefined') {
      return null
    }
    localStorage.setItem(key, JSON.stringify(value))
    return null
  } catch {
    return `Could not save app data to local storage for key "${key}".`
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown storage error.'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isNumberMap(value: unknown): value is Record<string, number> {
  return isRecord(value) && Object.values(value).every(
    (entry) => typeof entry === 'number' && Number.isFinite(entry),
  )
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string')
}

function restoreImportedSchedules(
  value: unknown,
  configuration: MeetingConfiguration,
): MonthlyMeetingSchedule[] {
  if (value === undefined) {
    return []
  }
  if (!Array.isArray(value)) {
    throw new TypeError('Saved imported programs must be an array.')
  }
  return value.map((schedule) => parseMonthlySchedule(schedule, configuration))
}

function restoreRuntimeSnapshot(
  value: unknown,
  importedSchedules: MonthlyMeetingSchedule[],
  configuration: MeetingConfiguration,
): { selectedWeekId: string | null; runtime: MeetingRuntimeState } {
  if (value === undefined) {
    return {
      selectedWeekId: importedSchedules[0]?.weeks[0]?.id ?? null,
      runtime: createInitialMeetingRuntimeState(),
    }
  }
  if (!isRecord(value) || !isRecord(value.runtime)) {
    throw new TypeError('Saved runtime state has an invalid shape.')
  }

  const { runtime } = value
  const actualStartTimes = runtime.actualStartTimes
  const actualEndTimes = runtime.actualEndTimes === undefined
    ? {}
    : runtime.actualEndTimes
  const scheduledEndTimes = runtime.scheduledEndTimes
  const targetEndTimes = runtime.targetEndTimes
  const completedItemIds = runtime.completedItemIds
  if (
    typeof runtime.isRunning !== 'boolean'
    || !(typeof runtime.activeItemId === 'string' || runtime.activeItemId === null)
    || !isNumberMap(actualStartTimes)
    || !isNumberMap(actualEndTimes)
    || !isNumberMap(scheduledEndTimes)
    || !isNumberMap(targetEndTimes)
    || !isStringArray(completedItemIds)
  ) {
    throw new TypeError('Saved runtime state contains invalid item timing data.')
  }

  const selectedWeekId =
    typeof value.selectedWeekId === 'string'
      ? value.selectedWeekId
      : importedSchedules[0]?.weeks[0]?.id ?? null
  if (value.selectedWeekId !== null && typeof value.selectedWeekId !== 'string') {
    throw new TypeError('Saved selected week identifier is invalid.')
  }
  const selectedWeek = importedSchedules
    .flatMap((schedule) => schedule.weeks)
    .find((week) => week.id === selectedWeekId)
  const itemIds = new Set(selectedWeek?.items.map((item) => item.id) ?? [])
  const startedItemIds = Object.keys(actualStartTimes).sort()
  const endedItemIds = Object.keys(actualEndTimes)
  const scheduledEndItemIds = Object.keys(scheduledEndTimes).sort()
  const targetEndItemIds = Object.keys(targetEndTimes).sort()

  if (
    (selectedWeekId !== null && !selectedWeek)
    || startedItemIds.some((itemId) => !itemIds.has(itemId))
    || endedItemIds.some((itemId) =>
      !itemIds.has(itemId)
      || !completedItemIds.includes(itemId)
      || actualStartTimes[itemId] === undefined)
    || completedItemIds.some((itemId) => !itemIds.has(itemId))
    || startedItemIds.join('\0') !== scheduledEndItemIds.join('\0')
    || startedItemIds.join('\0') !== targetEndItemIds.join('\0')
    || new Set(completedItemIds).size !== completedItemIds.length
    || completedItemIds.some((itemId) => actualStartTimes[itemId] === undefined)
  ) {
    throw new TypeError('Saved runtime state does not match the selected program.')
  }

  for (const itemId of startedItemIds) {
    if (targetEndTimes[itemId] > scheduledEndTimes[itemId]) {
      throw new TypeError(`Saved target end for "${itemId}" exceeds its scheduled end.`)
    }
  }
  if (
    runtime.activeItemId !== null
    && (
      !itemIds.has(runtime.activeItemId)
      || completedItemIds.includes(runtime.activeItemId)
    )
  ) {
    throw new TypeError('Saved active item is not in the selected program.')
  }
  if (
    runtime.isRunning
    && (
      runtime.activeItemId === null
      || actualStartTimes[runtime.activeItemId] === undefined
      || completedItemIds.includes(runtime.activeItemId)
    )
  ) {
    throw new TypeError('Saved active runtime state is inconsistent.')
  }

  const restoredScheduledEndTimes = { ...scheduledEndTimes }
  const restoredTargetEndTimes = { ...targetEndTimes }
  if (selectedWeek) {
    const meetingDate = meetingDateForWeek(selectedWeek, configuration.timezone)
    if (meetingDate) {
      const currentTimeline = calculateScheduledTimeline(
        selectedWeek.items,
        configuration,
        meetingDate,
      )
      const timelineById = new Map(
        currentTimeline.map((entry) => [entry.item.id, entry]),
      )
      for (const itemId of startedItemIds) {
        const actualStartMs = actualStartTimes[itemId]
        const savedScheduledDate = dateInTimezone(
          scheduledEndTimes[itemId],
          configuration.timezone,
        )
        if (
          dateInTimezone(actualStartMs, configuration.timezone) === meetingDate
          && savedScheduledDate !== meetingDate
        ) {
          const currentItemSchedule = timelineById.get(itemId)
          const item = selectedWeek.items.find((programItem) => programItem.id === itemId)
          if (currentItemSchedule && item) {
            restoredScheduledEndTimes[itemId] = currentItemSchedule.scheduledEndMs
            restoredTargetEndTimes[itemId] = calculateActualTargetEnd(
              currentItemSchedule.scheduledEndMs,
              actualStartMs,
              item.allottedMinutes,
            )
          }
        }
      }
    }
  }

  return {
    selectedWeekId,
    runtime: {
      isRunning: runtime.isRunning,
      activeItemId: runtime.activeItemId,
      actualStartTimes: { ...actualStartTimes },
      actualEndTimes: { ...actualEndTimes },
      scheduledEndTimes: restoredScheduledEndTimes,
      targetEndTimes: restoredTargetEndTimes,
      completedItemIds: [...completedItemIds],
    },
  }
}

function initialMeetingStoreState() {
  const configRead = readStoredJson(MEETING_CONFIGURATION_STORAGE_KEY)
  const configuration = restoreMeetingConfiguration(configRead.value, deviceTimezone())
  const programsRead = readStoredJson(MEETING_PROGRAMS_STORAGE_KEY)
  const errors = [configRead.error, programsRead.error].filter(
    (message): message is string => message !== null,
  )

  let importedSchedules: MonthlyMeetingSchedule[] = []
  try {
    importedSchedules = restoreImportedSchedules(programsRead.value, configuration)
  } catch (error) {
    errors.push(`Saved programs could not be restored: ${errorMessage(error)}`)
  }

  const prunedSchedules = pruneExpiredMeetingWeeks(
    importedSchedules,
    configuration.timezone,
  )
  importedSchedules = prunedSchedules.schedules
  if (prunedSchedules.expiredWeekIds.size > 0) {
    const programsError = writeStoredJson(
      MEETING_PROGRAMS_STORAGE_KEY,
      importedSchedules.map((schedule) => schedule.metadata),
    )
    if (programsError) {
      errors.push(programsError)
    }
  }

  const runtimeRead = readStoredJson(MEETING_RUNTIME_STORAGE_KEY)
  if (runtimeRead.error) {
    errors.push(runtimeRead.error)
  }

  let selectedWeekId: string | null = importedSchedules[0]?.weeks[0]?.id ?? null
  let runtime = createInitialMeetingRuntimeState()
  const storedSelectedWeekId = isRecord(runtimeRead.value)
    && typeof runtimeRead.value.selectedWeekId === 'string'
    ? runtimeRead.value.selectedWeekId
    : null
  const selectedWeekWasExpired = storedSelectedWeekId !== null
    && prunedSchedules.expiredWeekIds.has(storedSelectedWeekId)

  if (selectedWeekWasExpired) {
    const runtimeError = writeStoredJson(MEETING_RUNTIME_STORAGE_KEY, {
      selectedWeekId,
      runtime,
    })
    if (runtimeError) {
      errors.push(runtimeError)
    }
  } else if (errors.length === 0) {
    try {
      const restored = restoreRuntimeSnapshot(
        runtimeRead.value,
        importedSchedules,
        configuration,
      )
      selectedWeekId = restored.selectedWeekId
      runtime = restored.runtime
    } catch (error) {
      errors.push(`Saved runtime state could not be restored: ${errorMessage(error)}`)
    }
  }

  return {
    configuration,
    runtime,
    importedSchedules,
    selectedWeekId,
    persistenceError: errors.length ? errors.join(' ') : null,
  }
}

function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

function dateInTimezone(timestamp: number, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(timestamp))
  const values: Record<string, string> = {}
  for (const part of parts) {
    if (part.type !== 'literal') {
      values[part.type] = part.value
    }
  }
  return `${values.year}-${values.month}-${values.day}`
}

function currentDateInTimezone(timezone: string): string {
  return dateInTimezone(Date.now(), timezone)
}

function scheduleMetadataWithRetainedWeeks(
  metadata: Record<string, unknown>,
  retainedWeekIndexes: Set<number>,
): Record<string, unknown> {
  const retainWeeks = (weeks: unknown[]): unknown[] =>
    weeks.filter((_week, index) => retainedWeekIndexes.has(index))

  if (Array.isArray(metadata.weeks)) {
    return { ...metadata, weeks: retainWeeks(metadata.weeks) }
  }
  if (Array.isArray(metadata.schedule)) {
    return { ...metadata, schedule: retainWeeks(metadata.schedule) }
  }
  if (isRecord(metadata.month) && Array.isArray(metadata.month.weeks)) {
    return {
      ...metadata,
      month: {
        ...metadata.month,
        weeks: retainWeeks(metadata.month.weeks),
      },
    }
  }
  return metadata
}

function pruneExpiredMeetingWeeks(
  schedules: MonthlyMeetingSchedule[],
  timezone: string,
): { schedules: MonthlyMeetingSchedule[]; expiredWeekIds: Set<string> } {
  const todayMs = Date.parse(`${currentDateInTimezone(timezone)}T00:00:00.000Z`)
  const cutoffMs = todayMs - WEEK_RETENTION_MS
  const expiredWeekIds = new Set<string>()
  const retainedSchedules: MonthlyMeetingSchedule[] = []

  for (const schedule of schedules) {
    const retainedWeeks: WeeklyMeetingProgram[] = []
    const retainedWeekIndexes = new Set<number>()

    schedule.weeks.forEach((week, index) => {
      const dateMatch = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(week.date ?? week.id)
      const meetingDate = dateMatch?.[1]
      const meetingDateMs = meetingDate
        ? Date.parse(`${meetingDate}T00:00:00.000Z`)
        : Number.NaN
      const hasValidDate = Number.isFinite(meetingDateMs)
        && new Date(meetingDateMs).toISOString().slice(0, 10) === meetingDate

      if (hasValidDate && meetingDateMs <= cutoffMs) {
        expiredWeekIds.add(week.id)
      } else {
        retainedWeeks.push(week)
        retainedWeekIndexes.add(index)
      }
    })

    if (retainedWeeks.length === 0) {
      continue
    }

    if (retainedWeeks.length === schedule.weeks.length) {
      retainedSchedules.push(schedule)
      continue
    }

    retainedSchedules.push({
      ...schedule,
      weeks: retainedWeeks,
      metadata: scheduleMetadataWithRetainedWeeks(
        schedule.metadata,
        retainedWeekIndexes,
      ),
    })
  }

  return { schedules: retainedSchedules, expiredWeekIds }
}

function meetingDateForWeek(
  week: WeeklyMeetingProgram,
  timezone: string,
): string | null {
  const date = week.date ?? week.id
  const match = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(date)
  if (match) {
    const weekStart = Date.parse(`${match[1]}T00:00:00.000Z`)
    const today = currentDateInTimezone(timezone)
    const todayTimestamp = Date.parse(`${today}T00:00:00.000Z`)
    if (todayTimestamp >= weekStart && todayTimestamp < weekStart + 7 * 24 * 60 * 60 * 1000) {
      return today
    }
    return match[1]
  }
  if (week.date) {
    throw new RangeError(`Week "${week.id}" date must use YYYY-MM-DD format.`)
  }
  return null
}

export const useMeetingStore = defineStore('meeting', {
  state: (): {
    configuration: MeetingConfiguration
    runtime: MeetingRuntimeState
    importedSchedules: MonthlyMeetingSchedule[]
    selectedWeekId: string | null
    persistenceError: string | null
  } => initialMeetingStoreState(),
  getters: {
    selectedWeek(state) {
      const week = state.importedSchedules
        .flatMap((schedule) => schedule.weeks)
        .find((week) => week.id === state.selectedWeekId) ?? null
      if (!week) {
        return null
      }

      const items = week.items.map((item) => {
        if (item.metadata?.configuredDuration !== true) {
          return item
        }
        if (item.type === 'song') {
          return {
            ...item,
            allottedMinutes:
              state.configuration.songDurationMinutes + SONG_TECHNICAL_ALLOWANCE_SECONDS / 60,
          }
        }
        if (item.type === 'prayer') {
          return { ...item, allottedMinutes: state.configuration.prayerDurationMinutes }
        }
        return item
      })
      const plannedMinutes = items.reduce((total, item) => total + item.allottedMinutes, 0)
      let concludingCommentsIndex = -1
      for (let index = items.length - 1; index >= 0; index--) {
        if (items[index].type === 'concludingComments') {
          concludingCommentsIndex = index
          break
        }
      }
      const assignmentIndices = items
        .map((item, index) => item.type === 'assignment' && index < concludingCommentsIndex
          ? index
          : -1)
        .filter((index) => index >= 0)
      let overageMinutes = plannedMinutes - OFFICIAL_MEETING_LIMIT_MINUTES

      if (overageMinutes > 0 && concludingCommentsIndex >= 0 && assignmentIndices.length > 0) {
        const minimumMinutes = 1
        const lastAssignmentIndex = assignmentIndices[assignmentIndices.length - 1]
        const reduceItem = (index: number, requestedMinutes: number): number => {
          const item = items[index]
          const reduction = Math.min(
            requestedMinutes,
            Math.max(0, item.allottedMinutes - minimumMinutes),
          )
          if (reduction > 0) {
            items[index] = {
              ...item,
              allottedMinutes: item.allottedMinutes - reduction,
              scheduleAdjustment: {
                originalMinutes: item.scheduleAdjustment?.originalMinutes
                  ?? item.allottedMinutes,
              },
            }
          }
          return reduction
        }

        overageMinutes -= reduceItem(lastAssignmentIndex, overageMinutes)
        let earlierAssignments = assignmentIndices
          .slice(0, -1)
          .filter((index) => items[index].allottedMinutes > minimumMinutes)
        while (overageMinutes > 0.000001 && earlierAssignments.length > 0) {
          const reductionPerAssignment = overageMinutes / earlierAssignments.length
          let totalReduced = 0
          for (const index of earlierAssignments) {
            totalReduced += reduceItem(index, reductionPerAssignment)
          }
          if (totalReduced === 0) {
            break
          }
          overageMinutes -= totalReduced
          earlierAssignments = earlierAssignments.filter(
            (index) => items[index].allottedMinutes > minimumMinutes,
          )
        }
      }

      return {
        ...week,
        items,
      }
    },
    scheduledTimeline(): ScheduledMeetingItem[] | null {
      const week = this.selectedWeek
      if (!week) {
        return null
      }
      const meetingDate = meetingDateForWeek(week, this.configuration.timezone)
      return meetingDate
        ? calculateScheduledTimeline(week.items, this.configuration, meetingDate)
        : null
    },
    meetingTotals(): MeetingDurationSummary | null {
      const week = this.selectedWeek
      if (!week) {
        return null
      }
      const meetingDate = meetingDateForWeek(week, this.configuration.timezone)
      return meetingDate
        ? calculateMeetingTotals(week.items, this.configuration, meetingDate)
        : null
    },
  },
  actions: {
    pruneExpiredWeeks(): number {
      const result = pruneExpiredMeetingWeeks(
        this.importedSchedules,
        this.configuration.timezone,
      )
      if (result.expiredWeekIds.size === 0) {
        return 0
      }

      this.importedSchedules = result.schedules
      let runtimeError: string | null = null
      if (this.selectedWeekId && result.expiredWeekIds.has(this.selectedWeekId)) {
        this.selectedWeekId = this.importedSchedules[0]?.weeks[0]?.id ?? null
        this.runtime = createInitialMeetingRuntimeState()
        runtimeError = writeStoredJson(MEETING_RUNTIME_STORAGE_KEY, {
          selectedWeekId: this.selectedWeekId,
          runtime: this.runtime,
        })
      }

      const programsError = writeStoredJson(
        MEETING_PROGRAMS_STORAGE_KEY,
        this.importedSchedules.map((schedule) => schedule.metadata),
      )
      this.persistenceError = [programsError, runtimeError]
        .filter((message): message is string => message !== null)
        .join(' ') || null
      return result.expiredWeekIds.size
    },
    resetRuntime() {
      this.runtime = createInitialMeetingRuntimeState()
      this.persistenceError = writeStoredJson(MEETING_RUNTIME_STORAGE_KEY, {
        selectedWeekId: this.selectedWeekId,
        runtime: this.runtime,
      })
    },
    startItem(
      itemId: string,
      scheduledEndMs: number,
      startedAtMs?: number,
    ): number {
      const item = this.selectedWeek?.items.find((programItem) => programItem.id === itemId)
      if (!item) {
        throw new Error(`Meeting item "${itemId}" was not found in the selected week.`)
      }

      const existingStart = this.runtime.actualStartTimes[itemId]
      if (existingStart !== undefined) {
        return existingStart
      }

      if (!Number.isFinite(scheduledEndMs)) {
        throw new RangeError('Scheduled end timestamp must be finite.')
      }
      const actualStartMs = startedAtMs ?? Date.now()
      if (!Number.isFinite(actualStartMs)) {
        throw new RangeError('Actual start timestamp must be finite.')
      }

      const targetEndMs = calculateActualTargetEnd(
        scheduledEndMs,
        actualStartMs,
        item.allottedMinutes,
      )
      this.runtime.actualStartTimes[itemId] = actualStartMs
      this.runtime.scheduledEndTimes[itemId] = scheduledEndMs
      this.runtime.targetEndTimes[itemId] = targetEndMs
      this.runtime.activeItemId = itemId
      this.runtime.isRunning = true
      this.persistenceError = writeStoredJson(MEETING_RUNTIME_STORAGE_KEY, {
        selectedWeekId: this.selectedWeekId,
        runtime: this.runtime,
      })
      return actualStartMs
    },
    undoStartItem(itemId: string) {
      if (!this.selectedWeek?.items.some((item) => item.id === itemId)) {
        throw new Error(`Meeting item "${itemId}" was not found in the selected week.`)
      }
      if (this.runtime.actualStartTimes[itemId] === undefined) {
        throw new Error(`Meeting item "${itemId}" has not been started.`)
      }
      if (this.runtime.completedItemIds.includes(itemId)) {
        throw new Error(`Meeting item "${itemId}" has already been finished.`)
      }
      if (!this.runtime.isRunning || this.runtime.activeItemId !== itemId) {
        throw new Error(`Meeting item "${itemId}" is not the active item.`)
      }

      delete this.runtime.actualStartTimes[itemId]
      delete this.runtime.actualEndTimes[itemId]
      delete this.runtime.scheduledEndTimes[itemId]
      delete this.runtime.targetEndTimes[itemId]
      this.runtime.activeItemId = null
      this.runtime.isRunning = false
      this.persistenceError = writeStoredJson(MEETING_RUNTIME_STORAGE_KEY, {
        selectedWeekId: this.selectedWeekId,
        runtime: this.runtime,
      })
    },
    finishItem(itemId: string, finishedAtMs = Date.now()) {
      if (!this.selectedWeek?.items.some((item) => item.id === itemId)) {
        throw new Error(`Meeting item "${itemId}" was not found in the selected week.`)
      }
      if (this.runtime.actualStartTimes[itemId] === undefined) {
        throw new Error(`Meeting item "${itemId}" has not been started.`)
      }
      if (!this.runtime.completedItemIds.includes(itemId)) {
        if (!Number.isFinite(finishedAtMs)) {
          throw new RangeError('Actual end timestamp must be finite.')
        }
        this.runtime.actualEndTimes[itemId] = finishedAtMs
        this.runtime.completedItemIds.push(itemId)
      }
      if (this.runtime.activeItemId === itemId) {
        this.runtime.activeItemId = null
        this.runtime.isRunning = false
      }
      this.persistenceError = writeStoredJson(MEETING_RUNTIME_STORAGE_KEY, {
        selectedWeekId: this.selectedWeekId,
        runtime: this.runtime,
      })
    },
    resumeItem(itemId: string) {
      if (!this.selectedWeek?.items.some((item) => item.id === itemId)) {
        throw new Error(`Meeting item "${itemId}" was not found in the selected week.`)
      }
      if (!this.runtime.completedItemIds.includes(itemId)) {
        throw new Error(`Meeting item "${itemId}" has not been finished.`)
      }
      if (this.runtime.isRunning && this.runtime.activeItemId !== itemId) {
        throw new Error('Another meeting item is already running.')
      }
      if (this.runtime.actualStartTimes[itemId] === undefined) {
        throw new Error(`Meeting item "${itemId}" has no recorded start time.`)
      }

      this.runtime.completedItemIds = this.runtime.completedItemIds
        .filter((completedItemId) => completedItemId !== itemId)
      delete this.runtime.actualEndTimes[itemId]
      this.runtime.activeItemId = itemId
      this.runtime.isRunning = true
      this.persistenceError = writeStoredJson(MEETING_RUNTIME_STORAGE_KEY, {
        selectedWeekId: this.selectedWeekId,
        runtime: this.runtime,
      })
    },
    proceedToNextItem(itemId: string): string | null {
      const week = this.selectedWeek
      const currentIndex = week?.items.findIndex((item) => item.id === itemId) ?? -1
      if (!week || currentIndex < 0) {
        throw new Error(`Meeting item "${itemId}" was not found in the selected week.`)
      }
      if (!this.runtime.completedItemIds.includes(itemId)) {
        throw new Error(`Meeting item "${itemId}" must be finished before proceeding.`)
      }

      const nextItemId = week.items[currentIndex + 1]?.id ?? null
      this.runtime.activeItemId = nextItemId
      this.runtime.isRunning = false
      this.persistenceError = writeStoredJson(MEETING_RUNTIME_STORAGE_KEY, {
        selectedWeekId: this.selectedWeekId,
        runtime: this.runtime,
      })
      return nextItemId
    },
    finishAndAdvance(): string | null {
      const currentItemId = this.runtime.activeItemId
      if (!currentItemId) {
        throw new Error('There is no active meeting item to finish.')
      }

      this.finishItem(currentItemId)
      return this.proceedToNextItem(currentItemId)
    },
    updateConfiguration(configuration: MeetingConfiguration) {
      this.configuration = validateMeetingConfiguration(configuration)
      this.persistenceError = writeStoredJson(
        MEETING_CONFIGURATION_STORAGE_KEY,
        this.configuration,
      )
    },
    importScheduleJson(jsonText: string) {
      const schedule = parseMonthlyScheduleJson(jsonText, this.configuration)
      const schedules = [...this.importedSchedules]
      const existingIndex = schedules.findIndex(
        (item) => item.id === schedule.id,
      )
      if (existingIndex >= 0) {
        schedules[existingIndex] = schedule
      } else {
        schedules.push(schedule)
      }
      const prunedSchedules = pruneExpiredMeetingWeeks(
        schedules,
        this.configuration.timezone,
      )
      this.importedSchedules = prunedSchedules.schedules
      const importedSchedule = this.importedSchedules.find(
        (item) => item.id === schedule.id,
      )
      this.selectedWeekId = importedSchedule?.weeks[0]?.id
        ?? this.importedSchedules[0]?.weeks[0]?.id
        ?? null
      const programsError = writeStoredJson(
        MEETING_PROGRAMS_STORAGE_KEY,
        this.importedSchedules.map((item) => item.metadata),
      )
      this.resetRuntime()
      const runtimeError = this.persistenceError
      this.persistenceError = [programsError, runtimeError]
        .filter((message): message is string => message !== null)
        .join(' ') || null
      return importedSchedule ?? { ...schedule, weeks: [] }
    },
    selectWeek(weekId: string) {
      const exists = this.importedSchedules.some((schedule) =>
        schedule.weeks.some((week) => week.id === weekId),
      )
      if (!exists) {
        throw new Error(`Imported week "${weekId}" was not found.`)
      }
      this.selectedWeekId = weekId
      this.resetRuntime()
    },
  },
})
