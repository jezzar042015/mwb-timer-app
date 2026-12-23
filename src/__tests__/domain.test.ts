import { describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import {
  createTimedMeetingCollection,
  createDefaultMeetingConfiguration,
  createInitialMeetingRuntimeState,
  restoreMeetingConfiguration,
  validateMeetingConfiguration,
  validateTimedMeetingItem,
  validateWeeklyMeetingProgram,
} from '../domain/meeting'
import { minutesToSeconds } from '../runtime/meetingRuntime'
import { useMeetingStore } from '../stores/meetingStore'
import { MEETING_CONFIGURATION_STORAGE_KEY } from '../stores/meetingStore'

describe('meeting domain', () => {
  it('creates independent default configuration and runtime state', () => {
    const configuration = createDefaultMeetingConfiguration('America/New_York')
    const runtime = createInitialMeetingRuntimeState()

    expect(configuration).toEqual({
      startTime: '19:00',
      timezone: 'America/New_York',
      songDurationMinutes: 4,
      prayerDurationMinutes: 3,
    })
    expect(runtime).toEqual({
      isRunning: false,
      elapsedSeconds: 0,
      activeItemIndex: null,
    })
  })

  it('uses runtime calculations without Vue dependencies', () => {
    expect(minutesToSeconds(4)).toBe(240)
  })

  it('validates typed timed items and preserves collection input order', () => {
    const items = createTimedMeetingCollection([
      {
        id: 'opening',
        type: 'openingComments',
        title: 'Opening Comments',
        section: 'Treasures From God\'s Word',
        allottedMinutes: 1,
        order: 0,
      },
      {
        id: 'assignment',
        type: 'assignment',
        title: 'Initial Call',
        section: 'Apply Yourself to the Field Ministry',
        allottedMinutes: 3,
        assignmentNumber: 1,
        order: 1,
      },
    ])

    expect(items.map((item) => item.id)).toEqual(['opening', 'assignment'])
    expect(items[1].assignmentNumber).toBe(1)
  })

  it('rejects missing titles and non-positive durations', () => {
    expect(() => validateTimedMeetingItem({
      id: 'invalid',
      type: 'song',
      title: '',
      section: 'Meeting Songs',
      allottedMinutes: 4,
      order: 0,
    })).toThrow('requires a title')

    expect(() => validateTimedMeetingItem({
      id: 'invalid',
      type: 'prayer',
      title: 'Opening Prayer',
      section: 'Prayers',
      allottedMinutes: 0,
      order: 0,
    })).toThrow('positive allotted duration')
  })

  it('loads variable weekly programs and separate configuration durations', () => {
    const shortWeek = validateWeeklyMeetingProgram({
      id: '2027-01-04',
      date: '2027-01-04',
      title: 'Week A',
      items: [{
        id: 'a',
        type: 'assignment',
        title: 'Assignment',
        section: 'Living as Christians',
        allottedMinutes: 5,
        order: 0,
      }],
    })
    const longerWeek = validateWeeklyMeetingProgram({
      id: '2027-01-11',
      title: 'Week B',
      items: [
        {
          id: 'b1',
          type: 'song',
          title: 'Opening Song',
          section: 'Meeting Songs',
          allottedMinutes: 4,
          order: 0,
        },
        {
          id: 'b2',
          type: 'prayer',
          title: 'Opening Prayer',
          section: 'Prayers',
          allottedMinutes: 2,
          order: 1,
        },
      ],
    })

    expect(shortWeek.items).toHaveLength(1)
    expect(longerWeek.items.map((item) => item.type)).toEqual(['song', 'prayer'])

    const configuration = validateMeetingConfiguration({
      startTime: '18:30',
      timezone: 'America/New_York',
      songDurationMinutes: 5,
      prayerDurationMinutes: 2,
    })
    expect(configuration.songDurationMinutes).toBe(5)
    expect(configuration.prayerDurationMinutes).toBe(2)
  })

  it('rejects invalid weekly programs and meeting configuration', () => {
    expect(() => validateWeeklyMeetingProgram({
      id: 'week',
      title: '',
      items: [],
    })).toThrow('requires a title')

    expect(() => validateMeetingConfiguration({
      startTime: '25:00',
      timezone: 'UTC',
      songDurationMinutes: 4,
      prayerDurationMinutes: 3,
    })).toThrow('HH:MM')
  })

  it('keeps imported weeks independently selectable without changing configuration', () => {
    setActivePinia(createPinia())
    const store = useMeetingStore()
    store.updateConfiguration({
      startTime: '18:45',
      timezone: 'Europe/London',
      songDurationMinutes: 5,
      prayerDurationMinutes: 2,
    })

    store.importScheduleJson(JSON.stringify({
      month: 'January',
      year: 2027,
      songs: [148, 30, 8],
      weeks: [
        {
          id: '2027-01-04',
          title: 'Week A',
          gems: [{ id: 'g1', title: 'Week A', time: 10 }],
          ministry: [],
          living: [],
        },
        {
          id: '2027-01-11',
          title: 'Week B',
          gems: [{ id: 'g2', title: 'Week B', time: 7 }],
          ministry: [],
          living: [],
        },
      ],
    }))

    expect(store.importedSchedules[0].weeks).toHaveLength(2)
    store.selectWeek('2027-01-11')
    expect(store.selectedWeek?.title).toBe('Week B')
    expect(store.configuration).toEqual({
      startTime: '18:45',
      timezone: 'Europe/London',
      songDurationMinutes: 5,
      prayerDurationMinutes: 2,
    })
  })

  it('restores saved configuration and safely falls back for invalid values', () => {
    expect(restoreMeetingConfiguration({
      startTime: '18:15',
      timezone: 'Asia/Manila',
      songDurationMinutes: 5,
      prayerDurationMinutes: 2,
    }, 'America/New_York')).toEqual({
      startTime: '18:15',
      timezone: 'Asia/Manila',
      songDurationMinutes: 5,
      prayerDurationMinutes: 2,
    })

    expect(restoreMeetingConfiguration({
      startTime: 'bad',
      timezone: '',
      songDurationMinutes: -1,
      prayerDurationMinutes: null,
    }, 'America/New_York')).toEqual({
      startTime: '19:00',
      timezone: 'America/New_York',
      songDurationMinutes: 4,
      prayerDurationMinutes: 3,
    })
  })

  it('persists configuration while preserving imported durations and resetting runtime only', () => {
    localStorage.clear()
    setActivePinia(createPinia())
    const store = useMeetingStore()

    store.importScheduleJson(JSON.stringify({
      weeks: [{
        id: 'week-1',
        title: 'Configured Week',
        gems: [{ id: 'g1', title: 'Spiritual Gems', time: 10 }],
        ministry: [],
        living: [{ id: 'l1', title: 'Concluding Comments', time: 3 }],
      }],
      songs: [148, 30, 8],
    }))
    const originalItems = store.selectedWeek?.items.map((item) => ({
      id: item.id,
      allottedMinutes: item.allottedMinutes,
    }))

    store.updateConfiguration({
      startTime: '20:00',
      timezone: 'Europe/Paris',
      songDurationMinutes: 6,
      prayerDurationMinutes: 2,
    })
    store.resetRuntime()

    expect(JSON.parse(
      localStorage.getItem(MEETING_CONFIGURATION_STORAGE_KEY) ?? '{}',
    )).toEqual(store.configuration)
    expect(store.selectedWeek?.items.map((item) => ({
      id: item.id,
      allottedMinutes: item.allottedMinutes,
    }))).toEqual(originalItems)

    setActivePinia(createPinia())
    const restoredStore = useMeetingStore()
    expect(restoredStore.configuration).toEqual(store.configuration)
  })
})
