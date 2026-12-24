export interface MeetingConfiguration {
  startTime: string
  timezone: string
  songDurationMinutes: number
  prayerDurationMinutes: number
}

export interface MeetingRuntimeState {
  isRunning: boolean
  activeItemId: string | null
  actualStartTimes: Record<string, number>
  actualEndTimes: Record<string, number>
  scheduledEndTimes: Record<string, number>
  targetEndTimes: Record<string, number>
  completedItemIds: string[]
}

export type MeetingItemType =
  | 'assignment'
  | 'song'
  | 'prayer'
  | 'openingComments'
  | 'concludingComments'
  | 'chairmanIntroduction'
  | 'chairmanCounsel'

export interface TimedMeetingItem {
  id: string
  sourceId?: string
  type: MeetingItemType
  title: string
  section: string
  allottedMinutes: number
  assignmentNumber?: number
  reference?: string
  role?: string
  bibleReading?: string
  songNumber?: number
  order: number
  metadata?: Record<string, unknown>
  scheduleAdjustment?: {
    originalMinutes: number
  }
}

export type TimedMeetingCollection = TimedMeetingItem[]

export interface MeetingSectionHeading {
  id: string
  type: 'sectionHeading'
  title: string
  section: string
  order: number
}

export type OrderedMeetingProgramItem = TimedMeetingItem | MeetingSectionHeading

export interface WeeklyMeetingProgram {
  id: string
  sourceId?: string
  date?: string
  title: string
  items: TimedMeetingCollection
}

export interface MonthlyMeetingSchedule {
  id: string
  title: string
  month?: string
  year?: number
  weeks: WeeklyMeetingProgram[]
  metadata: Record<string, unknown>
}

export function createDefaultMeetingConfiguration(
  timezone = 'UTC',
): MeetingConfiguration {
  return {
    startTime: '19:00',
    timezone,
    songDurationMinutes: 4,
    prayerDurationMinutes: 3,
  }
}

export function createInitialMeetingRuntimeState(): MeetingRuntimeState {
  return {
    isRunning: false,
    activeItemId: null,
    actualStartTimes: {},
    actualEndTimes: {},
    scheduledEndTimes: {},
    targetEndTimes: {},
    completedItemIds: [],
  }
}

export function validateTimedMeetingItem(item: unknown): TimedMeetingItem {
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    throw new TypeError('Meeting item must be an object.')
  }

  const candidate = item as Record<string, unknown>
  const validTypes: MeetingItemType[] = [
    'assignment',
    'song',
    'prayer',
    'openingComments',
    'concludingComments',
    'chairmanIntroduction',
    'chairmanCounsel',
  ]

  if (typeof candidate.id !== 'string' || !candidate.id.trim()) {
    throw new TypeError('Meeting item requires a non-empty id.')
  }
  if (!validTypes.includes(candidate.type as MeetingItemType)) {
    throw new TypeError(`Meeting item "${candidate.id}" has an unsupported type.`)
  }
  if (typeof candidate.title !== 'string' || !candidate.title.trim()) {
    throw new TypeError(`Meeting item "${candidate.id}" requires a title.`)
  }
  if (typeof candidate.section !== 'string' || !candidate.section.trim()) {
    throw new TypeError(`Meeting item "${candidate.id}" requires a section.`)
  }
  if (
    typeof candidate.allottedMinutes !== 'number'
    || !Number.isFinite(candidate.allottedMinutes)
    || candidate.allottedMinutes <= 0
  ) {
    throw new RangeError(
      `Meeting item "${candidate.id}" requires a positive allotted duration.`,
    )
  }
  if (
    typeof candidate.order !== 'number'
    || !Number.isInteger(candidate.order)
    || candidate.order < 0
  ) {
    throw new RangeError(`Meeting item "${candidate.id}" requires a non-negative order.`)
  }
  if (
    candidate.assignmentNumber !== undefined
    && (
      typeof candidate.assignmentNumber !== 'number'
      || !Number.isFinite(candidate.assignmentNumber)
    )
  ) {
    throw new TypeError(
      `Meeting item "${candidate.id}" has an invalid assignment number.`,
    )
  }
  if (candidate.metadata !== undefined && (
    !candidate.metadata
    || typeof candidate.metadata !== 'object'
    || Array.isArray(candidate.metadata)
  )) {
    throw new TypeError(`Meeting item "${candidate.id}" has invalid metadata.`)
  }

  return item as TimedMeetingItem
}

export function createTimedMeetingCollection(
  items: readonly unknown[],
): TimedMeetingCollection {
  return items.map((item) => validateTimedMeetingItem(item))
}

export function validateMeetingConfiguration(
  configuration: unknown,
): MeetingConfiguration {
  if (!configuration || typeof configuration !== 'object' || Array.isArray(configuration)) {
    throw new TypeError('Meeting configuration must be an object.')
  }

  const candidate = configuration as Record<string, unknown>
  if (
    typeof candidate.startTime !== 'string'
    || !/^([01]\d|2[0-3]):[0-5]\d$/.test(candidate.startTime)
  ) {
    throw new RangeError('Meeting start time must use 24-hour HH:MM format.')
  }
  if (typeof candidate.timezone !== 'string' || !candidate.timezone.trim()) {
    throw new TypeError('Meeting timezone must be a non-empty string.')
  }
  if (!isValidTimezone(candidate.timezone)) {
    throw new RangeError(`Meeting timezone "${candidate.timezone}" is not valid.`)
  }
  if (
    typeof candidate.songDurationMinutes !== 'number'
    || !Number.isFinite(candidate.songDurationMinutes)
    || candidate.songDurationMinutes <= 0
  ) {
    throw new RangeError('Song duration must be greater than zero.')
  }
  if (
    typeof candidate.prayerDurationMinutes !== 'number'
    || !Number.isFinite(candidate.prayerDurationMinutes)
    || candidate.prayerDurationMinutes <= 0
  ) {
    throw new RangeError('Prayer duration must be greater than zero.')
  }

  return configuration as MeetingConfiguration
}

function isValidTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(0)
    return true
  } catch (error) {
    if (error instanceof RangeError) {
      return false
    }
    throw error
  }
}

export function restoreMeetingConfiguration(
  storedValue: unknown,
  deviceTimezone = 'UTC',
): MeetingConfiguration {
  const defaults = createDefaultMeetingConfiguration(deviceTimezone)
  if (!storedValue || typeof storedValue !== 'object' || Array.isArray(storedValue)) {
    return defaults
  }

  const candidate = storedValue as Record<string, unknown>
  const restored: MeetingConfiguration = { ...defaults }

  if (
    typeof candidate.startTime === 'string'
    && /^([01]\d|2[0-3]):[0-5]\d$/.test(candidate.startTime)
  ) {
    restored.startTime = candidate.startTime
  }
  if (
    typeof candidate.timezone === 'string'
    && candidate.timezone.trim()
    && isValidTimezone(candidate.timezone)
  ) {
    restored.timezone = candidate.timezone
  }
  if (
    typeof candidate.songDurationMinutes === 'number'
    && Number.isFinite(candidate.songDurationMinutes)
    && candidate.songDurationMinutes > 0
  ) {
    restored.songDurationMinutes = candidate.songDurationMinutes
  }
  if (
    typeof candidate.prayerDurationMinutes === 'number'
    && Number.isFinite(candidate.prayerDurationMinutes)
    && candidate.prayerDurationMinutes > 0
  ) {
    restored.prayerDurationMinutes = candidate.prayerDurationMinutes
  }

  return restored
}

export function validateWeeklyMeetingProgram(
  program: unknown,
): WeeklyMeetingProgram {
  if (!program || typeof program !== 'object' || Array.isArray(program)) {
    throw new TypeError('Weekly meeting program must be an object.')
  }

  const candidate = program as Record<string, unknown>
  if (typeof candidate.id !== 'string' || !candidate.id.trim()) {
    throw new TypeError('Weekly meeting program requires a non-empty id.')
  }
  if (typeof candidate.title !== 'string' || !candidate.title.trim()) {
    throw new TypeError(`Weekly meeting "${candidate.id}" requires a title.`)
  }
  if (!Array.isArray(candidate.items)) {
    throw new TypeError(`Weekly meeting "${candidate.id}" requires an items array.`)
  }
  if (
    candidate.date !== undefined
    && (typeof candidate.date !== 'string' || !candidate.date.trim())
  ) {
    throw new TypeError(`Weekly meeting "${candidate.id}" has an invalid date.`)
  }

  return {
    id: candidate.id,
    sourceId: typeof candidate.sourceId === 'string' ? candidate.sourceId : undefined,
    date: typeof candidate.date === 'string' ? candidate.date : undefined,
    title: candidate.title,
    items: createTimedMeetingCollection(candidate.items),
  }
}
