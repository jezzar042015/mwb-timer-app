import { describe, expect, it } from 'vitest'
import {
  calculateActualTargetEnd,
  calculateMeetingTotals,
  calculateMeetingItemStatus,
  calculateRemainingSeconds,
  calculateScheduledTimeline,
  meetingStartTimestamp,
  minutesToSeconds,
  OFFICIAL_MEETING_LIMIT_MINUTES,
} from '../runtime/meetingRuntime'

describe('scheduled meeting timeline', () => {
  it('starts at the configured local time and advances exact timestamps', () => {
    const timeline = calculateScheduledTimeline([
      {
        id: 'song',
        type: 'song',
        title: 'Opening Song',
        section: 'Meeting Songs',
        allottedMinutes: 4,
        order: 0,
      },
      {
        id: 'prayer',
        type: 'prayer',
        title: 'Opening Prayer',
        section: 'Prayers',
        allottedMinutes: 2,
        order: 1,
      },
      {
        id: 'comments',
        type: 'openingComments',
        title: 'Opening Comments',
        section: 'Treasures From God\'s Word',
        allottedMinutes: 1,
        order: 2,
      },
      {
        id: 'assignment',
        type: 'assignment',
        title: 'Bible Reading',
        section: 'Treasures From God\'s Word',
        allottedMinutes: 4,
        order: 3,
      },
    ], {
      startTime: '19:00',
      timezone: 'UTC',
    }, '2027-01-04')

    expect(timeline.map((entry) => ({
      id: entry.item.id,
      start: new Date(entry.scheduledStartMs).toISOString(),
      end: new Date(entry.scheduledEndMs).toISOString(),
    }))).toEqual([
      {
        id: 'song',
        start: '2027-01-04T19:00:00.000Z',
        end: '2027-01-04T19:04:00.000Z',
      },
      {
        id: 'prayer',
        start: '2027-01-04T19:04:00.000Z',
        end: '2027-01-04T19:06:00.000Z',
      },
      {
        id: 'comments',
        start: '2027-01-04T19:06:00.000Z',
        end: '2027-01-04T19:07:00.000Z',
      },
      {
        id: 'assignment',
        start: '2027-01-04T19:07:00.000Z',
        end: '2027-01-04T19:11:00.000Z',
      },
    ])
  })

  it('supports variable item counts and a timezone local start', () => {
    const start = meetingStartTimestamp('2027-01-04', '18:30', 'America/New_York')
    expect(new Date(start).toISOString()).toBe('2027-01-04T23:30:00.000Z')

    const timeline = calculateScheduledTimeline([
      {
        id: 'only',
        type: 'concludingComments',
        title: 'Concluding Comments',
        section: 'Living as Christians',
        allottedMinutes: 3,
        order: 0,
      },
    ], {
      startTime: '18:30',
      timezone: 'America/New_York',
    }, '2027-01-04')

    expect(timeline).toHaveLength(1)
    expect(new Date(timeline[0].scheduledStartMs).toISOString())
      .toBe('2027-01-04T23:30:00.000Z')
    expect(new Date(timeline[0].scheduledEndMs).toISOString())
      .toBe('2027-01-04T23:33:00.000Z')
  })

  it('rejects invalid durations and converts minutes safely', () => {
    expect(minutesToSeconds(4)).toBe(240)
    expect(() => calculateScheduledTimeline([
      {
        id: 'invalid',
        type: 'assignment',
        title: 'Invalid',
        section: 'Living as Christians',
        allottedMinutes: 0,
        order: 0,
      },
    ], {
      startTime: '19:00',
      timezone: 'UTC',
    }, '2027-01-04')).toThrow('positive allotted duration')
  })

  it('calculates exact planned and maximum end times at the 105-minute limit', () => {
    const totals = calculateMeetingTotals([
      {
        id: 'song',
        type: 'song',
        title: 'Opening Song',
        section: 'Meeting Songs',
        allottedMinutes: 5,
        order: 0,
      },
      {
        id: 'assignment',
        type: 'assignment',
        title: 'Program',
        section: 'Treasures From God\'s Word',
        allottedMinutes: 100,
        order: 1,
      },
    ], {
      startTime: '19:00',
      timezone: 'UTC',
    }, '2027-01-04')

    expect(OFFICIAL_MEETING_LIMIT_MINUTES).toBe(105)
    expect(totals).toEqual({
      totalPlannedMinutes: 105,
      expectedEndMs: Date.parse('2027-01-04T20:45:00.000Z'),
      maximumEndMs: Date.parse('2027-01-04T20:45:00.000Z'),
      remainingMinutes: 0,
      discrepancyMinutes: 0,
      exceedsLimit: false,
    })
  })

  it('reports time remaining below the limit and discrepancy above without shortening', () => {
    const configuration = { startTime: '19:00', timezone: 'UTC' }
    const belowLimit = calculateMeetingTotals([
      {
        id: 'program',
        type: 'assignment',
        title: 'Program',
        section: 'Treasures From God\'s Word',
        allottedMinutes: 90,
        order: 0,
      },
    ], configuration, '2027-01-04')
    const aboveLimit = calculateMeetingTotals([
      {
        id: 'program',
        type: 'assignment',
        title: 'Program',
        section: 'Treasures From God\'s Word',
        allottedMinutes: 110,
        order: 0,
      },
    ], configuration, '2027-01-04')

    expect(belowLimit.remainingMinutes).toBe(15)
    expect(belowLimit.discrepancyMinutes).toBe(-15)
    expect(belowLimit.exceedsLimit).toBe(false)
    expect(new Date(belowLimit.expectedEndMs).toISOString())
      .toBe('2027-01-04T20:30:00.000Z')

    expect(aboveLimit.remainingMinutes).toBe(-5)
    expect(aboveLimit.discrepancyMinutes).toBe(5)
    expect(aboveLimit.exceedsLimit).toBe(true)
    expect(new Date(aboveLimit.expectedEndMs).toISOString())
      .toBe('2027-01-04T20:50:00.000Z')
  })

  it('uses the earlier scheduled or allotted end for early, on-time, and late starts', () => {
    const scheduledEndMs = 10 * 60 * 1000

    expect(calculateActualTargetEnd(scheduledEndMs, -60_000, 10))
      .toBe(9 * 60 * 1000)
    expect(calculateActualTargetEnd(scheduledEndMs, 0, 10))
      .toBe(scheduledEndMs)
    expect(calculateActualTargetEnd(scheduledEndMs, 2 * 60 * 1000, 10))
      .toBe(scheduledEndMs)
  })

  it('honors exact scheduled and allotted boundaries and validates its inputs', () => {
    expect(calculateActualTargetEnd(10 * 60 * 1000, 0, 10))
      .toBe(10 * 60 * 1000)
    expect(calculateActualTargetEnd(9 * 60 * 1000, 0, 10))
      .toBe(9 * 60 * 1000)
    expect(() => calculateActualTargetEnd(Number.NaN, 0, 10))
      .toThrow('timestamps must be finite')
    expect(() => calculateActualTargetEnd(10_000, 0, 0))
      .toThrow('positive number of minutes')
  })

  it('reports upcoming, ongoing, completed, and overtime at the expected boundaries', () => {
    const emptyRuntime = {
      isRunning: false,
      activeItemId: null,
      actualStartTimes: {},
      actualEndTimes: {},
      scheduledEndTimes: {},
      targetEndTimes: {},
      completedItemIds: [],
    }

    expect(calculateMeetingItemStatus('item', 100, emptyRuntime, 99))
      .toBe('upcoming')
    expect(calculateMeetingItemStatus('item', 100, emptyRuntime, 100))
      .toBe('completed')

    const startedRuntime = {
      ...emptyRuntime,
      isRunning: true,
      activeItemId: 'item',
      actualStartTimes: { item: 50 },
      actualEndTimes: {},
      scheduledEndTimes: { item: 100 },
      targetEndTimes: { item: 100 },
    }
    expect(calculateMeetingItemStatus('item', 100, startedRuntime, 99))
      .toBe('ongoing')
    expect(calculateMeetingItemStatus('item', 100, startedRuntime, 100))
      .toBe('ongoing')
    expect(calculateMeetingItemStatus('item', 100, startedRuntime, 101))
      .toBe('overtime')

    expect(calculateMeetingItemStatus('item', 100, {
      ...startedRuntime,
      isRunning: false,
      activeItemId: null,
    }, 100)).toBe('completed')
    expect(calculateMeetingItemStatus('item', 100, {
      ...startedRuntime,
      completedItemIds: ['item'],
    }, 90)).toBe('completed')
  })

  it('rejects invalid status timestamps and missing target timestamps', () => {
    const runtime = {
      isRunning: true,
      activeItemId: 'item',
      actualStartTimes: { item: 0 },
      actualEndTimes: {},
      scheduledEndTimes: { item: 100 },
      targetEndTimes: {},
      completedItemIds: [],
    }
    expect(() => calculateMeetingItemStatus('item', 100, runtime, Number.NaN))
      .toThrow('timestamps must be finite')
    expect(() => calculateMeetingItemStatus('item', 100, runtime, 50))
      .toThrow('missing its target end timestamp')
  })

  it('calculates remaining seconds from absolute timestamps', () => {
    expect(calculateRemainingSeconds(10_000, 0)).toBe(10)
    expect(calculateRemainingSeconds(10_000, 5_500)).toBe(5)
    expect(calculateRemainingSeconds(10_000, 10_000)).toBe(0)
    expect(calculateRemainingSeconds(10_000, 11_000)).toBe(-1)
    expect(() => calculateRemainingSeconds(Number.NaN, 0))
      .toThrow('timestamps must be finite')
  })
})
