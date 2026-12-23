import { describe, expect, it } from 'vitest'
import {
  calculateScheduledTimeline,
  meetingStartTimestamp,
  minutesToSeconds,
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
})
