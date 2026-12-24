import type {
  MonthlyMeetingSchedule,
  MeetingConfiguration,
  TimedMeetingItem,
  WeeklyMeetingProgram,
} from './meeting'
import { createTimedMeetingCollection } from './meeting'
import {
  getSongDurationMinutes,
  SONG_TECHNICAL_ALLOWANCE_SECONDS,
} from './songDurations'

export class ScheduleImportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ScheduleImportError'
  }
}

const SECTION_NAMES: Record<'gems' | 'ministry' | 'living', string> = {
  gems: 'Treasures From God\'s Word',
  ministry: 'Apply Yourself to the Field Ministry',
  living: 'Living as Christians',
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function firstString(
  record: Record<string, unknown>,
  keys: string[],
): string | undefined {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'string' && value.trim()) {
      return value.trim()
    }
  }
  return undefined
}

function firstNumber(
  record: Record<string, unknown>,
  keys: string[],
): number | undefined {
  for (const key of keys) {
    const value = record[key]
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value
    }
    if (typeof value === 'string' && value.trim()) {
      const match = value.trim().match(/^(\d+(?:\.\d+)?)\s*(?:min(?:ute)?s?)?$/i)
      if (match) {
        return Number(match[1])
      }
    }
  }
  return undefined
}

function songNumber(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isInteger(value)) {
    return value
  }
  if (typeof value === 'string') {
    const match = value.match(/(\d+)/)
    if (match) {
      return Number(match[1])
    }
  }
  if (isRecord(value)) {
    return firstNumber(value, ['number', 'id', 'song'])
  }
  return undefined
}

function itemId(weekId: string, section: string, index: number): string {
  return `${weekId}:${section}:${index}`
}

function inferAccessory(record: Record<string, unknown>): boolean {
  if (record.accessory === true || record.timed === false) {
    return true
  }
  const kind = firstString(record, ['type', 'kind', 'category', 'role', 'class'])
  return kind ? /reader|accessory|label|metadata/i.test(kind) : false
}

function inferItemType(title: string): TimedMeetingItem['type'] {
  if (/opening comments/i.test(title)) {
    return 'openingComments'
  }
  if (/concluding comments/i.test(title)) {
    return 'concludingComments'
  }
  return 'assignment'
}

function validateConfiguredDuration(
  name: 'songDurationMinutes' | 'prayerDurationMinutes',
  value: number,
): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new ScheduleImportError(
      `Meeting configuration "${name}" must be a positive duration.`,
    )
  }
}

function parseTimedPart(
  record: unknown,
  weekId: string,
  sectionKey: 'gems' | 'ministry' | 'living',
  sourceIndex: number,
  order: number,
): TimedMeetingItem | null {
  if (!isRecord(record)) {
    throw new ScheduleImportError(
      `Week "${weekId}" has a non-object record in "${sectionKey}" at index ${sourceIndex}.`,
    )
  }

  if (inferAccessory(record)) {
    return null
  }

  const duration = firstNumber(record, ['time', 'duration', 'durationMinutes', 'minutes'])
  if (duration === undefined) {
    throw new ScheduleImportError(
      `Week "${weekId}" part "${firstString(record, ['title', 'reference', 'id']) ?? String(sourceIndex)}" in "${sectionKey}" is missing a timed "time" duration.`,
    )
  }
  if (duration <= 0) {
    throw new ScheduleImportError(
      `Week "${weekId}" part "${firstString(record, ['title', 'reference', 'id']) ?? String(sourceIndex)}" has invalid duration ${duration}; duration must be greater than zero.`,
    )
  }

  const reference = firstString(record, ['reference', 'scripture'])
  const title = firstString(record, ['title', 'name']) ?? reference
  if (!title) {
    throw new ScheduleImportError(
      `Week "${weekId}" part at index ${sourceIndex} in "${sectionKey}" needs a "title" or "reference".`,
    )
  }

  const sourceId = firstString(record, ['id', 'partId', 'part_id', 'sourceId'])
  const titleNumber = /^(\d+)\.\s/.exec(title)?.[1]
  const assignmentNumber =
    firstNumber(record, ['number', 'assignmentNumber', 'assignment_number']) ??
    (titleNumber === undefined ? undefined : Number(titleNumber))

  return {
    id: sourceId ? `${weekId}:${sourceId}` : itemId(weekId, sectionKey, sourceIndex),
    sourceId,
    type: inferItemType(title),
    title,
    section: SECTION_NAMES[sectionKey],
    allottedMinutes: duration,
    assignmentNumber: assignmentNumber === undefined ? undefined : Math.trunc(assignmentNumber),
    reference,
    role:
      firstString(record, ['role', 'assignment']) ??
      (Array.isArray(record.roles)
        ? record.roles.filter((role): role is string => typeof role === 'string').join(', ')
        : undefined),
    bibleReading: firstString(record, ['bibleReading', 'bible_reading', 'reading']),
    songNumber: songNumber(record.song ?? record.songNumber),
    order,
    metadata: record,
  }
}

function readSection(
  week: Record<string, unknown>,
  key: 'gems' | 'ministry' | 'living',
): unknown[] {
  const parts = isRecord(week.parts) ? week.parts : week
  const value = parts[key]
  if (value === undefined) {
    return []
  }
  if (!Array.isArray(value)) {
    throw new ScheduleImportError(
      `Week "${firstString(week, ['id', 'weekId', 'date']) ?? 'unknown'}" section "${key}" must be an array.`,
    )
  }
  return value
}

function readSongNumbers(root: Record<string, unknown>, week: Record<string, unknown>): unknown[] {
  const openingKeys = ['openingSong', 'opening_song']
  const middleKeys = ['middleSong', 'secondSong', 'middle_song', 'second_song']
  const closingKeys = ['closingSong', 'closing_song']
  const directSongs = [
    firstNumber(week, openingKeys) ?? songNumber(week.openingSong ?? week.opening_song),
    firstNumber(week, middleKeys) ?? songNumber(week.middleSong ?? week.secondSong ?? week.middle_song ?? week.second_song),
    firstNumber(week, closingKeys) ?? songNumber(week.closingSong ?? week.closing_song),
  ]
  if (directSongs.some((number) => number !== undefined)) {
    return directSongs
  }

  for (const source of [week.songs, week.songNumbers, root.songs, root.songNumbers]) {
    if (Array.isArray(source)) {
      return source
    }
    if (isRecord(source)) {
      return [
        source.opening ?? source.openingSong ?? source.opening_song,
        source.middle ?? source.second ?? source.middleSong ?? source.secondSong,
        source.closing ?? source.closingSong ?? source.closing_song,
      ]
    }
  }

  const month = isRecord(root.month) ? root.month : undefined
  if (month) {
    for (const source of [month.songs, month.songNumbers]) {
      if (Array.isArray(source)) {
        return source
      }
      if (isRecord(source)) {
        return [
          source.opening ?? source.openingSong ?? source.opening_song,
          source.middle ?? source.second ?? source.middleSong ?? source.secondSong,
          source.closing ?? source.closingSong ?? source.closing_song,
        ]
      }
    }
  }
  return []
}

function createTimedSong(
  weekId: string,
  title: string,
  number: unknown,
  duration: number,
  order: number,
): TimedMeetingItem {
  const songNumberValue = songNumber(number)
  const videoDuration = getSongDurationMinutes(songNumberValue)
  return {
    id: `${weekId}:song:${order}`,
    type: 'song',
    title,
    section: 'Meeting Songs',
    allottedMinutes:
      (videoDuration ?? duration) + SONG_TECHNICAL_ALLOWANCE_SECONDS / 60,
    songNumber: songNumberValue,
    order,
    metadata: videoDuration === undefined
      ? { configuredDuration: true }
      : { durationSource: 'jw-video-catalog' },
  }
}

function createTimedPrayer(
  weekId: string,
  title: string,
  duration: number,
  order: number,
): TimedMeetingItem {
  return {
    id: `${weekId}:prayer:${order}`,
    type: 'prayer',
    title,
    section: 'Prayers',
    allottedMinutes: duration,
    order,
    metadata: { configuredDuration: true },
  }
}

function addWeeksToDate(date: string, weekOffset: number): string | undefined {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!match) {
    return undefined
  }
  const timestamp = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  const parsedDate = new Date(timestamp)
  if (parsedDate.toISOString().slice(0, 10) !== date) {
    return undefined
  }
  parsedDate.setUTCDate(parsedDate.getUTCDate() + weekOffset * 7)
  return parsedDate.toISOString().slice(0, 10)
}

function createChairmanTimedItem(
  relatedItem: TimedMeetingItem,
  type: 'chairmanIntroduction' | 'chairmanCounsel',
  order: number,
  options: { nextStudent?: TimedMeetingItem; title?: string } = {},
): TimedMeetingItem {
  const isIntroduction = type === 'chairmanIntroduction'
  const { nextStudent, title } = options
  return {
    id: `${relatedItem.id}:${isIntroduction ? 'chairman-introduction' : 'chairman-counsel'}`,
    type,
    title: title ?? (
      isIntroduction
        ? `Chairman's Introduction: ${chairmanVisiblePartTitle(relatedItem.title)}`
        : nextStudent
          ? `Chairman's Commendation, Counsel, and Introduction: ${chairmanVisiblePartTitle(nextStudent.title)}`
          : `Chairman's Commendation and Counsel: ${relatedItem.title}`
    ),
    section: relatedItem.section,
    allottedMinutes: isIntroduction ? 0.5 : 1,
    order,
    metadata: nextStudent
      ? { relatedItemId: relatedItem.id, introducedItemId: nextStudent.id }
      : { relatedItemId: relatedItem.id },
  }
}

function chairmanVisiblePartTitle(title: string): string {
  return title.replace(/^\s*\d+\.\s*/, '')
}

function isStudentAssignment(item: TimedMeetingItem): boolean {
  return item.type === 'assignment'
    && (
      item.section === SECTION_NAMES.ministry
      || /bible reading/i.test(item.title)
    )
}

function addChairmanTimers(items: TimedMeetingItem[]): TimedMeetingItem[] {
  const assignments = items.filter((item) => item.type === 'assignment')
  const hasOpeningComments = items.some((item) => item.type === 'openingComments')
  const adjusted: TimedMeetingItem[] = []
  let assignmentIndex = 0
  for (const item of items) {
    if (item.type === 'song' && item.title === 'Opening Song') {
      adjusted.push(
        createChairmanTimedItem(item, 'chairmanIntroduction', adjusted.length, {
          title: "Chairman's Welcome and Opening Song Introduction",
        }),
      )
    }

    if (item.type !== 'assignment') {
      adjusted.push({ ...item, order: adjusted.length })
      continue
    }

    const currentAssignmentIndex = assignmentIndex++
    const previousAssignment = assignments[currentAssignmentIndex - 1]
    const nextAssignment = assignments[currentAssignmentIndex + 1]
    const combinesNextStudentIntroduction =
      previousAssignment !== undefined
      && isStudentAssignment(previousAssignment)
      && isStudentAssignment(item)

    if (
      (currentAssignmentIndex > 0 || !hasOpeningComments)
      && !combinesNextStudentIntroduction
    ) {
      adjusted.push(createChairmanTimedItem(item, 'chairmanIntroduction', adjusted.length))
    }
    adjusted.push({ ...item, order: adjusted.length })

    if (isStudentAssignment(item)) {
      const nextStudent = nextAssignment && isStudentAssignment(nextAssignment)
        ? nextAssignment
        : undefined
      adjusted.push(
        createChairmanTimedItem(item, 'chairmanCounsel', adjusted.length, { nextStudent }),
      )
    }
  }
  return adjusted
}

export function parseMonthlySchedule(
  input: unknown,
  configuration: Pick<MeetingConfiguration, 'songDurationMinutes' | 'prayerDurationMinutes'>,
): MonthlyMeetingSchedule {
  validateConfiguredDuration('songDurationMinutes', configuration.songDurationMinutes)
  validateConfiguredDuration('prayerDurationMinutes', configuration.prayerDurationMinutes)

  if (!isRecord(input)) {
    throw new ScheduleImportError('The schedule JSON must contain an object at its root.')
  }

  const monthRecord = isRecord(input.month) ? input.month : undefined
  const display = firstString(input, ['display'])
  const displayMonth = display?.match(/^([A-Za-z]+)\s+(\d{4})$/)
  const period = firstString(input, ['period'])
  const periodMatch = period?.match(/^(\d{4})(\d{2})$/)
  const monthValue =
    firstString(input, ['monthName', 'month']) ??
    firstString(monthRecord ?? {}, ['name', 'title', 'month']) ??
    displayMonth?.[1]
  const year =
    firstNumber(input, ['year']) ??
    firstNumber(monthRecord ?? {}, ['year']) ??
    (periodMatch ? Number(periodMatch[1]) : undefined) ??
    (displayMonth ? Number(displayMonth[2]) : undefined)
  const firstMonday = firstString(input, ['firstMonday'])

  let weeksValue: unknown = input.weeks
  if (weeksValue === undefined && Array.isArray(input.schedule)) {
    weeksValue = input.schedule
  }
  if (weeksValue === undefined && monthRecord) {
    weeksValue = monthRecord.weeks
  }
  if (!Array.isArray(weeksValue)) {
    throw new ScheduleImportError('The schedule JSON must include a "weeks" array.')
  }
  if (weeksValue.length === 0) {
    throw new ScheduleImportError('The schedule JSON contains no weekly programs.')
  }

  const scheduleWeeks: WeeklyMeetingProgram[] = weeksValue.map((weekValue, weekIndex) => {
    if (!isRecord(weekValue)) {
      throw new ScheduleImportError(`Week at index ${weekIndex} must be an object.`)
    }

    const sourceId = firstString(weekValue, ['id', 'weekId', 'week_id', 'date'])
    const id = sourceId ?? `week-${weekIndex + 1}`
    const title =
      firstString(weekValue, ['title', 'name', 'week']) ??
      firstString(weekValue, ['date']) ??
      `Week ${weekIndex + 1}`
    const sourceDate = firstString(weekValue, ['date', 'weekDate', 'week_date'])
    const date =
      (sourceDate && /^\d{4}-\d{2}-\d{2}$/.test(sourceDate)
        ? sourceDate
        : undefined) ??
      (firstMonday
        ? addWeeksToDate(
            firstMonday,
            Math.max(
              0,
              (firstNumber(weekValue, ['order']) ?? weekIndex + 1) - 1,
            ),
          )
        : undefined)

    const items: TimedMeetingItem[] = []
    let order = 0
    const songNumbers = readSongNumbers(input, weekValue)

    items.push(
      createTimedSong(id, 'Opening Song', songNumbers[0], configuration.songDurationMinutes, order++),
      createTimedPrayer(id, 'Opening Prayer', configuration.prayerDurationMinutes, order++),
    )

    for (const sectionKey of ['gems', 'ministry', 'living'] as const) {
      const records = readSection(weekValue, sectionKey)
      for (const [sectionIndex, record] of records.entries()) {
        const parsed = parseTimedPart(record, id, sectionKey, sectionIndex, order)
        if (parsed) {
          if (
            sectionKey === 'gems'
            && /bible reading/i.test(parsed.title)
            && !parsed.bibleReading
          ) {
            parsed.bibleReading = firstString(weekValue, ['bibleReading', 'bible_reading'])
          }
          parsed.order = order
          items.push(parsed)
          order++
        }
      }

      if (sectionKey === 'ministry') {
        items.push(
          createTimedSong(id, 'Midweek Song', songNumbers[1], configuration.songDurationMinutes, order++),
        )
      }
    }

    items.push(
      createTimedSong(id, 'Closing Song', songNumbers[2], configuration.songDurationMinutes, order++),
      createTimedPrayer(id, 'Closing Prayer', configuration.prayerDurationMinutes, order++),
    )

    return {
      id,
      sourceId,
      date,
      title,
      items: createTimedMeetingCollection(addChairmanTimers(items)),
    }
  })

  const title =
    firstString(input, ['title', 'name']) ??
    firstString(monthRecord ?? {}, ['title', 'name']) ??
    [monthValue, year].filter(Boolean).join(' ')

  return {
    id:
      firstString(input, ['id', 'monthId', 'month_id']) ??
      period ??
      ([monthValue, year].filter(Boolean).join('-') || 'monthly-schedule'),
    title: title || 'Imported Monthly Schedule',
    month: monthValue,
    year,
    weeks: scheduleWeeks,
    metadata: input,
  }
}

export function parseMonthlyScheduleJson(
  jsonText: string,
  configuration: Pick<MeetingConfiguration, 'songDurationMinutes' | 'prayerDurationMinutes'>,
): MonthlyMeetingSchedule {
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'Unknown JSON parsing error'
    throw new ScheduleImportError(`The selected file is not valid JSON: ${detail}`)
  }
  return parseMonthlySchedule(parsed, configuration)
}
