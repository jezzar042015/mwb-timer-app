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

  it('imports parser output with nested parts, week dates, songs, and accessories', () => {
    const schedule = parseMonthlySchedule({
      period: '202612',
      display: 'December 2026',
      title: 'Our Christian Life and Ministry Meeting Schedule',
      firstMonday: '2026-12-07',
      weeks: [{
        order: 3,
        id: '202612.3',
        week: 'DECEMBER 21-27',
        bibleReading: 'EZEKIEL 7-8',
        songs: ['128', '139', '154'],
        parts: {
          gems: [
            { id: '202612.3.0', time: 1, reference: 'Opening Comments' },
            { id: '202612.3.1', time: 10, title: '1. Assignment One', roles: ['elder', 'ms'] },
            { id: '202612.3.2', time: 4, title: '2. Bible Reading' },
          ],
          ministry: [
            { id: '202612.3.3', time: 3, title: '3. Initial Call' },
          ],
          living: [
            { id: '202612.3.4', time: 30, title: '4. Congregation Bible Study' },
            { id: '202612.3.4.r', class: 'accessory', alt: 'Reader:' },
            { id: '202612.3.5', time: 3, reference: 'Concluding Comments' },
          ],
        },
      }],
    }, configuration)

    const week = schedule.weeks[0]
    expect(schedule.id).toBe('202612')
    expect(schedule.month).toBe('December')
    expect(schedule.year).toBe(2026)
    expect(week.date).toBe('2026-12-21')
    expect(week.title).toBe('DECEMBER 21-27')
    expect(week.items.map((item) => item.title)).toEqual([
      'Opening Song',
      'Opening Prayer',
      'Opening Comments',
      '1. Assignment One',
      '2. Bible Reading',
      '3. Initial Call',
      'Midweek Song',
      '4. Congregation Bible Study',
      'Concluding Comments',
      'Closing Song',
      'Closing Prayer',
    ])
    expect(week.items.find((item) => item.title === 'Opening Song')?.songNumber).toBe(128)
    expect(week.items.find((item) => item.title === 'Midweek Song')?.songNumber).toBe(139)
    expect(week.items.find((item) => item.title === 'Closing Song')?.songNumber).toBe(154)
    expect(week.items.find((item) => item.title === '1. Assignment One')?.assignmentNumber)
      .toBe(1)
    expect(week.items.find((item) => item.title === '1. Assignment One')?.role)
      .toBe('elder, ms')
    expect(week.items.find((item) => item.title === '2. Bible Reading')?.bibleReading)
      .toBe('EZEKIEL 7-8')
  })
})
