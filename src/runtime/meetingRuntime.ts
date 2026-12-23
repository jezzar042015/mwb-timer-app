import type {
  MeetingConfiguration,
  TimedMeetingCollection,
  TimedMeetingItem,
} from '../domain/meeting'

export function minutesToSeconds(minutes: number): number {
  if (!Number.isFinite(minutes) || minutes < 0) {
    throw new RangeError('Minutes must be a finite, non-negative number')
  }

  return minutes * 60
}

export interface ScheduledMeetingItem {
  item: TimedMeetingItem
  scheduledStartMs: number
  scheduledEndMs: number
}

function localTimestampParts(
  date: Date,
  timezone: string,
): { year: number; month: number; day: number; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date)
  const values: Record<string, number> = {}
  for (const part of parts) {
    if (part.type !== 'literal') {
      values[part.type] = Number(part.value)
    }
  }
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
  }
}

export function meetingStartTimestamp(
  meetingDate: string,
  startTime: string,
  timezone: string,
): number {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(meetingDate)
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(startTime)
  if (!dateMatch) {
    throw new RangeError('Meeting date must use YYYY-MM-DD format.')
  }
  if (!timeMatch) {
    throw new RangeError('Meeting start time must use 24-hour HH:MM format.')
  }

  const year = Number(dateMatch[1])
  const month = Number(dateMatch[2])
  const day = Number(dateMatch[3])
  const hour = Number(timeMatch[1])
  const minute = Number(timeMatch[2])
  const desiredUtc = Date.UTC(year, month - 1, day, hour, minute)

  try {
    let candidate = desiredUtc
    for (let index = 0; index < 4; index++) {
      const observed = localTimestampParts(new Date(candidate), timezone)
      const observedUtc = Date.UTC(
        observed.year,
        observed.month - 1,
        observed.day,
        observed.hour,
        observed.minute,
      )
      const adjustment = desiredUtc - observedUtc
      if (adjustment === 0) {
        break
      }
      candidate += adjustment
    }

    const verified = localTimestampParts(new Date(candidate), timezone)
    if (
      verified.year !== year
      || verified.month !== month
      || verified.day !== day
      || verified.hour !== hour
      || verified.minute !== minute
    ) {
      throw new RangeError('Meeting date/time does not exist in the selected timezone.')
    }
    return candidate
  } catch (error) {
    if (error instanceof RangeError) {
      throw error
    }
    throw new RangeError('Meeting timezone is invalid.')
  }
}

export function calculateScheduledTimeline(
  items: TimedMeetingCollection,
  configuration: Pick<MeetingConfiguration, 'startTime' | 'timezone'>,
  meetingDate: string,
): ScheduledMeetingItem[] {
  let timelineTimestamp = meetingStartTimestamp(
    meetingDate,
    configuration.startTime,
    configuration.timezone,
  )

  return items.map((item) => {
    if (
      typeof item.allottedMinutes !== 'number'
      || !Number.isFinite(item.allottedMinutes)
      || item.allottedMinutes <= 0
    ) {
      throw new RangeError(
        `Meeting item "${item.id}" requires a positive allotted duration.`,
      )
    }

    const scheduledStartMs = timelineTimestamp
    const scheduledEndMs =
      scheduledStartMs + minutesToSeconds(item.allottedMinutes) * 1000
    timelineTimestamp = scheduledEndMs
    return {
      item,
      scheduledStartMs,
      scheduledEndMs,
    }
  })
}
