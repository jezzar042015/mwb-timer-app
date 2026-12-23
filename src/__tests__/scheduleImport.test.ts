import { describe, expect, it } from 'vitest'
import { parseMonthlySchedule, ScheduleImportError } from '../domain/scheduleImport'

const configuration = {
  songDurationMinutes: 4,
  prayerDurationMinutes: 2,
}

describe('monthly schedule import', () => {
  it('imports all weeks and preserves source part metadata and order', () => {
    const schedule = parseMonthlySchedule({
      month: 'January',
      year: 2027,
      songs: [148, 30, 8],
      weeks: [
        {
          id: '2027-01-04',
          date: '2027-01-04',
          gems: [
            { id: 'g1', title: 'Opening Comments', time: 1, role: 'Chairman' },
            { id: 'g2', reference: 'Psalm 83:18', time: 10 },
          ],
          ministry: [
            { id: 'm1', title: 'Initial Call', time: 3, assignmentNumber: 1 },
            { id: 'reader', role: 'Reader', accessory: true },
          ],
          living: [
            { id: 'l1', title: 'Local Needs', time: 15, bibleReading: 'Psalm 83' },
          ],
        },
      ],
    }, configuration)

    expect(schedule.weeks).toHaveLength(1)
    expect(schedule.weeks[0].items.map((item) => item.title)).toEqual([
      'Opening Song',
      'Opening Prayer',
      'Opening Comments',
      'Psalm 83:18',
      'Initial Call',
      'Midweek Song',
      'Local Needs',
      'Closing Song',
      'Closing Prayer',
    ])
  })

  it('ignores untimed accessory records and uses configured durations for songs and prayers', () => {
    const schedule = parseMonthlySchedule({
      weeks: [{
        id: 'week-1',
        gems: [{ id: 'g1', title: 'Treasures', time: 10 }],
        ministry: [{ id: 'reader', role: 'Reader', type: 'reader' }],
        living: [{ id: 'l1', title: 'Concluding Comments', time: 3 }],
      }],
      songs: [148, 30, 8],
    }, configuration)

    const items = schedule.weeks[0].items
    expect(items.filter((item) => item.type === 'song')).toHaveLength(3)
    expect(items.filter((item) => item.type === 'prayer')).toHaveLength(2)
    expect(items.every((item) => item.allottedMinutes > 0)).toBe(true)
    expect(items.find((item) => item.title === 'Opening Song')?.allottedMinutes).toBe(4)
    expect(items.find((item) => item.title === 'Opening Prayer')?.allottedMinutes).toBe(2)
  })

  it('reports missing timed durations and malformed JSON shape clearly', () => {
    const missingDuration = () => parseMonthlySchedule({
      weeks: [{
        id: 'week-1',
        gems: [{ id: 'g1', title: 'Treasures' }],
        ministry: [],
        living: [],
      }],
    }, configuration)
    expect(missingDuration).toThrow(ScheduleImportError)
    expect(missingDuration).toThrow('is missing a timed "time" duration')

    expect(() => parseMonthlySchedule({}, configuration)).toThrow(
      'must include a "weeks" array',
    )
  })

  it('reports a timed part that is missing both title and reference', () => {
    expect(() => parseMonthlySchedule({
      weeks: [{
        id: 'week-1',
        gems: [{ id: 'g1', time: 5 }],
        ministry: [],
        living: [],
      }],
    }, configuration)).toThrow('needs a "title" or "reference"')
  })

  it('supports month-object weeks and named song numbers', () => {
    const schedule = parseMonthlySchedule({
      month: {
        name: 'February',
        year: 2027,
        weeks: [{
          id: '2027-02-01',
          openingSong: 10,
          middleSong: 20,
          closingSong: 30,
          gems: [{ id: 'g1', reference: 'Psalm 1:1', time: '5 min' }],
          ministry: [],
          living: [],
        }],
      },
    }, configuration)

    expect(schedule.month).toBe('February')
    expect(schedule.year).toBe(2027)
    expect(schedule.weeks[0].items.filter((item) => item.type === 'song')
      .map((item) => item.songNumber)).toEqual([10, 20, 30])
  })
})
