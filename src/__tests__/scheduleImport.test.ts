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
      "Chairman's Welcome and Opening Song Introduction",
      'Opening Song',
      'Opening Prayer',
      'Opening Comments',
      'Psalm 83:18',
      "Chairman's Introduction: Initial Call",
      'Initial Call',
      "Chairman's Commendation and Counsel: Initial Call",
      'Midweek Song',
      "Chairman's Introduction: Local Needs",
      'Local Needs',
      'Closing Song',
      'Closing Prayer',
    ])
    expect(schedule.weeks[0].items[0]).toMatchObject({
      type: 'chairmanIntroduction',
      allottedMinutes: 0.5,
      metadata: { relatedItemId: '2027-01-04:song:0' },
    })
  })

  it('ignores untimed accessory records and uses configured durations for songs and prayers', () => {
    const schedule = parseMonthlySchedule({
      weeks: [{
        id: 'week-1',
        gems: [{ id: 'g1', title: 'Treasures', time: 10 }],
        ministry: [{ id: 'reader', role: 'Reader', type: 'reader' }],
        living: [{ id: 'l1', title: 'Concluding Comments', time: 3 }],
      }],
      songs: [999, 998, 997],
    }, configuration)

    const items = schedule.weeks[0].items
    expect(items.filter((item) => item.type === 'song')).toHaveLength(3)
    expect(items.filter((item) => item.type === 'prayer')).toHaveLength(2)
    expect(items.every((item) => item.allottedMinutes > 0)).toBe(true)
    expect(items.find((item) => item.title === 'Opening Song')?.allottedMinutes)
      .toBeCloseTo(4 + 5 / 60)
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
            { id: '202612.3.4', time: 4, title: '4. Return Visit' },
          ],
          living: [
            { id: '202612.3.5', time: 30, title: '5. Congregation Bible Study' },
            { id: '202612.3.5.r', class: 'accessory', alt: 'Reader:' },
            { id: '202612.3.6', time: 3, reference: 'Concluding Comments' },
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
      "Chairman's Welcome and Opening Song Introduction",
      'Opening Song',
      'Opening Prayer',
      'Opening Comments',
      '1. Assignment One',
      "Chairman's Introduction: Bible Reading",
      '2. Bible Reading',
      "Chairman's Commendation, Counsel, and Introduction: Initial Call",
      '3. Initial Call',
      "Chairman's Commendation, Counsel, and Introduction: Return Visit",
      '4. Return Visit',
      "Chairman's Commendation and Counsel: 4. Return Visit",
      'Midweek Song',
      "Chairman's Introduction: Congregation Bible Study",
      '5. Congregation Bible Study',
      'Concluding Comments',
      'Closing Song',
      'Closing Prayer',
    ])
    expect(week.items.map((item) => item.order)).toEqual(
      week.items.map((_, index) => index),
    )
    expect(week.items.filter((item) => item.type === 'chairmanIntroduction'))
      .toHaveLength(3)
    expect(week.items.filter((item) => item.type === 'chairmanCounsel'))
      .toHaveLength(3)
    expect(week.items.filter((item) => (
      item.type === 'chairmanIntroduction' || item.type === 'chairmanCounsel'
    )).map((item) => item.allottedMinutes)).toEqual([0.5, 0.5, 1, 1, 1, 0.5])
    expect(week.items.find((item) => (
      item.title === "Chairman's Commendation, Counsel, and Introduction: Initial Call"
    ))?.metadata?.introducedItemId).toBe('202612.3:202612.3.3')
    expect(week.items.find((item) => item.title === '1. Assignment One')?.type)
      .toBe('assignment')
    expect(week.items.find((item) => item.title === 'Opening Song')?.songNumber).toBe(128)
    expect(week.items.find((item) => item.title === 'Opening Song')?.allottedMinutes)
      .toBeCloseTo(142 / 60)
    expect(week.items.find((item) => item.title === 'Midweek Song')?.songNumber).toBe(139)
    expect(week.items.find((item) => item.title === 'Midweek Song')?.allottedMinutes)
      .toBeCloseTo(212 / 60)
    expect(week.items.find((item) => item.title === 'Closing Song')?.songNumber).toBe(154)
    expect(week.items.find((item) => item.title === 'Closing Song')?.allottedMinutes)
      .toBeCloseTo(244 / 60)
    expect(week.items.find((item) => item.title === '1. Assignment One')?.assignmentNumber)
      .toBe(1)
    expect(week.items.find((item) => item.title === '1. Assignment One')?.role)
      .toBe('elder, ms')
    expect(week.items.find((item) => item.title === '2. Bible Reading')?.bibleReading)
      .toBe('EZEKIEL 7-8')
  })
})
