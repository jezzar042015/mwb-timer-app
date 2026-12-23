import { defineStore } from 'pinia'
import {
  calculateActualTargetEnd,
  calculateMeetingTotals,
  calculateScheduledTimeline,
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
import { parseMonthlyScheduleJson } from '../domain/scheduleImport'

export const MEETING_CONFIGURATION_STORAGE_KEY = 'mwb-timer.meeting-configuration'

function readStoredConfiguration(): unknown {
  if (typeof localStorage === 'undefined') {
    return undefined
  }
  try {
    const stored = localStorage.getItem(MEETING_CONFIGURATION_STORAGE_KEY)
    return stored === null ? undefined : JSON.parse(stored)
  } catch {
    return undefined
  }
}

function persistConfiguration(configuration: MeetingConfiguration): void {
  if (typeof localStorage === 'undefined') {
    return
  }
  try {
    localStorage.setItem(
      MEETING_CONFIGURATION_STORAGE_KEY,
      JSON.stringify(configuration),
    )
  } catch {
    // Storage may be unavailable in private or restricted browser contexts.
  }
}

function deviceTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

function meetingDateForWeek(week: WeeklyMeetingProgram): string | null {
  const date = week.date ?? week.id
  const match = /^(\d{4}-\d{2}-\d{2})(?:$|T)/.exec(date)
  if (match) {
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
  } => ({
    configuration: restoreMeetingConfiguration(readStoredConfiguration(), deviceTimezone()),
    runtime: createInitialMeetingRuntimeState(),
    importedSchedules: [],
    selectedWeekId: null,
  }),
  getters: {
    selectedWeek(state) {
      const week = state.importedSchedules
        .flatMap((schedule) => schedule.weeks)
        .find((week) => week.id === state.selectedWeekId) ?? null
      if (!week) {
        return null
      }

      return {
        ...week,
        items: week.items.map((item) => {
          if (item.metadata?.configuredDuration !== true) {
            return item
          }
          if (item.type === 'song') {
            return { ...item, allottedMinutes: state.configuration.songDurationMinutes }
          }
          if (item.type === 'prayer') {
            return { ...item, allottedMinutes: state.configuration.prayerDurationMinutes }
          }
          return item
        }),
      }
    },
    scheduledTimeline(): ScheduledMeetingItem[] | null {
      const week = this.selectedWeek
      if (!week) {
        return null
      }
      const meetingDate = meetingDateForWeek(week)
      return meetingDate
        ? calculateScheduledTimeline(week.items, this.configuration, meetingDate)
        : null
    },
    meetingTotals(): MeetingDurationSummary | null {
      const week = this.selectedWeek
      if (!week) {
        return null
      }
      const meetingDate = meetingDateForWeek(week)
      return meetingDate
        ? calculateMeetingTotals(week.items, this.configuration, meetingDate)
        : null
    },
  },
  actions: {
    resetRuntime() {
      this.runtime = createInitialMeetingRuntimeState()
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
      return actualStartMs
    },
    finishItem(itemId: string) {
      if (!this.selectedWeek?.items.some((item) => item.id === itemId)) {
        throw new Error(`Meeting item "${itemId}" was not found in the selected week.`)
      }
      if (this.runtime.actualStartTimes[itemId] === undefined) {
        throw new Error(`Meeting item "${itemId}" has not been started.`)
      }
      if (!this.runtime.completedItemIds.includes(itemId)) {
        this.runtime.completedItemIds.push(itemId)
      }
      if (this.runtime.activeItemId === itemId) {
        this.runtime.activeItemId = null
        this.runtime.isRunning = false
      }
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
      persistConfiguration(this.configuration)
    },
    importScheduleJson(jsonText: string) {
      const schedule = parseMonthlyScheduleJson(jsonText, this.configuration)
      const existingIndex = this.importedSchedules.findIndex(
        (item) => item.id === schedule.id,
      )
      if (existingIndex >= 0) {
        this.importedSchedules[existingIndex] = schedule
      } else {
        this.importedSchedules.push(schedule)
      }
      this.selectedWeekId = schedule.weeks[0].id
      this.resetRuntime()
      return schedule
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
