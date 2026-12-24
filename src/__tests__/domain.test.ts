import { beforeEach, describe, expect, it, vi } from 'vitest'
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
import {
  MEETING_CONFIGURATION_STORAGE_KEY,
  MEETING_PROGRAMS_STORAGE_KEY,
  MEETING_RUNTIME_STORAGE_KEY,
} from '../stores/meetingStore'

describe('meeting domain', () => {
  beforeEach(() => {
    localStorage.clear()
  })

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
      activeItemId: null,
      actualStartTimes: {},
      actualEndTimes: {},
      scheduledEndTimes: {},
      targetEndTimes: {},
      completedItemIds: [],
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
    expect(() => validateMeetingConfiguration({
      startTime: '19:00',
      timezone: 'not/a-timezone',
      songDurationMinutes: 4,
      prayerDurationMinutes: 3,
    })).toThrow('is not valid')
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
      songs: [999, 998, 997],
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

  it('removes weeks at least seven days old on startup and resets their saved runtime', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(
      Date.parse('2026-12-17T12:00:00.000Z'),
    )
    try {
      setActivePinia(createPinia())
      const store = useMeetingStore()
      store.updateConfiguration({
        startTime: '19:00',
        timezone: 'UTC',
        songDurationMinutes: 4,
        prayerDurationMinutes: 3,
      })
      store.importScheduleJson(JSON.stringify({
        month: 'December',
        weeks: [
          {
            id: '2026-12-17',
            date: '2026-12-17',
            title: 'Expired week',
            gems: [{ id: 'old-item', title: 'Old part', time: 5 }],
            ministry: [],
            living: [],
          },
          {
            id: '2026-12-18',
            date: '2026-12-18',
            title: 'Recent week',
            gems: [{ id: 'recent-item', title: 'Recent part', time: 5 }],
            ministry: [],
            living: [],
          },
          {
            id: 'undated-week',
            title: 'Undated week',
            gems: [{ id: 'undated-item', title: 'Undated part', time: 5 }],
            ministry: [],
            living: [],
          },
        ],
      }))

      const oldItem = store.selectedWeek?.items.find((item) => item.title === 'Old part')
      const oldSchedule = store.scheduledTimeline?.find(
        (entry) => entry.item.id === oldItem?.id,
      )
      if (!oldItem || !oldSchedule) {
        throw new Error('Expected the old week to have a scheduled item before expiration.')
      }
      store.startItem(oldItem.id, oldSchedule.scheduledEndMs, oldSchedule.scheduledStartMs)

      now.mockReturnValue(Date.parse('2026-12-24T12:00:00.000Z'))
      setActivePinia(createPinia())
      const restoredStore = useMeetingStore()

      expect(restoredStore.importedSchedules[0].weeks.map((week) => week.id))
        .toEqual(['2026-12-18', 'undated-week'])
      expect(restoredStore.selectedWeekId).toBe('2026-12-18')
      expect(restoredStore.runtime).toEqual(createInitialMeetingRuntimeState())
      const savedPrograms = JSON.parse(
        localStorage.getItem(MEETING_PROGRAMS_STORAGE_KEY) ?? '[]',
      )
      expect(savedPrograms[0].weeks.map((week: { id: string }) => week.id))
        .toEqual(['2026-12-18', 'undated-week'])
      expect(JSON.parse(localStorage.getItem(MEETING_RUNTIME_STORAGE_KEY) ?? '{}'))
        .toMatchObject({
          selectedWeekId: '2026-12-18',
          runtime: createInitialMeetingRuntimeState(),
        })
    } finally {
      now.mockRestore()
    }
  })

  it('prunes a week during use once its meeting date reaches the seven-day cutoff', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(
      Date.parse('2026-12-24T12:00:00.000Z'),
    )
    try {
      setActivePinia(createPinia())
      const store = useMeetingStore()
      store.updateConfiguration({
        startTime: '19:00',
        timezone: 'UTC',
        songDurationMinutes: 4,
        prayerDurationMinutes: 3,
      })
      store.importScheduleJson(JSON.stringify({
        weeks: [
          {
            id: '2026-12-17',
            date: '2026-12-17',
            title: 'Expired week',
            gems: [{ id: 'old', title: 'Old part', time: 5 }],
            ministry: [],
            living: [],
          },
          {
            id: '2026-12-18',
            date: '2026-12-18',
            title: 'Recent week',
            gems: [{ id: 'g1', title: 'Recent part', time: 5 }],
            ministry: [],
            living: [],
          },
        ],
      }))

      expect(store.importedSchedules[0].weeks.map((week) => week.id))
        .toEqual(['2026-12-18'])
      expect(store.pruneExpiredWeeks()).toBe(0)
      now.mockReturnValue(Date.parse('2026-12-25T12:00:00.000Z'))

      expect(store.pruneExpiredWeeks()).toBe(1)
      expect(store.importedSchedules).toEqual([])
      expect(store.selectedWeekId).toBeNull()
      expect(store.runtime).toEqual(createInitialMeetingRuntimeState())
      expect(JSON.parse(localStorage.getItem(MEETING_PROGRAMS_STORAGE_KEY) ?? 'null'))
        .toEqual([])
    } finally {
      now.mockRestore()
    }
  })

  it('derives scheduled timeline and totals from the selected week and configuration', () => {
    setActivePinia(createPinia())
    const store = useMeetingStore()
    store.updateConfiguration({
      startTime: '19:00',
      timezone: 'UTC',
      songDurationMinutes: 4,
      prayerDurationMinutes: 3,
    })
    store.importScheduleJson(JSON.stringify({
      month: 'January',
      weeks: [
        {
          id: '2027-01-04',
          date: '2027-01-04',
          title: 'Week A',
          gems: [{ id: 'g1', title: 'Spiritual Gems', time: 10 }],
          ministry: [],
          living: [],
        },
        {
          id: '2027-01-11',
          date: '2027-01-11',
          title: 'Week B',
          gems: [{ id: 'g2', title: 'Spiritual Gems', time: 7 }],
          ministry: [],
          living: [],
        },
      ],
      songs: [999, 998, 997],
    }))

    expect(store.scheduledTimeline?.[0].scheduledStartMs)
      .toBe(Date.parse('2027-01-04T19:00:00.000Z'))
    expect(store.meetingTotals?.totalPlannedMinutes).toBeCloseTo(29.25)
    expect(store.meetingTotals?.expectedEndMs)
      .toBe(Date.parse('2027-01-04T19:29:15.000Z'))

    store.selectWeek('2027-01-11')
    expect(store.scheduledTimeline?.[0].scheduledStartMs)
      .toBe(Date.parse('2027-01-11T19:00:00.000Z'))
    expect(store.meetingTotals?.totalPlannedMinutes).toBeCloseTo(26.25)

    store.updateConfiguration({
      ...store.configuration,
      startTime: '20:00',
    })
    expect(store.meetingTotals?.expectedEndMs)
      .toBe(Date.parse('2027-01-11T20:26:15.000Z'))
    expect(store.selectedWeek?.items.find((item) => item.title === 'Spiritual Gems')
      ?.allottedMinutes).toBe(7)
  })

  it('reduces the final assignment to fit the 105-minute limit without changing its source duration', () => {
    setActivePinia(createPinia())
    const store = useMeetingStore()
    store.updateConfiguration({
      startTime: '19:00',
      timezone: 'UTC',
      songDurationMinutes: 4,
      prayerDurationMinutes: 2,
    })
    store.importScheduleJson(JSON.stringify({
      weeks: [{
        id: '2027-01-04',
        date: '2027-01-04',
        title: 'Limit Adjustment Week',
        gems: [
          { id: 'comments', title: 'Opening Comments', time: 1 },
          { id: 'first', title: '1. First Assignment', time: 48 },
          { id: 'reading', title: '2. Bible Reading', time: 4 },
        ],
        ministry: [{ id: 'ministry', title: '3. Initial Call', time: 5 }],
        living: [
          { id: 'study', title: '4. Congregation Bible Study', time: 30 },
          { id: 'closing-comments', title: 'Concluding Comments', time: 1 },
        ],
      }],
    }))

    const publishedStudy = store.importedSchedules[0].weeks[0].items
      .find((item) => item.title === '4. Congregation Bible Study')
    const adjustedStudy = store.selectedWeek?.items
      .find((item) => item.title === '4. Congregation Bible Study')

    expect(publishedStudy?.allottedMinutes).toBe(30)
    expect(adjustedStudy?.allottedMinutes).toBe(26.25)
    expect(adjustedStudy?.scheduleAdjustment?.originalMinutes).toBe(30)
    expect(store.meetingTotals?.totalPlannedMinutes).toBe(105)
    expect(store.meetingTotals?.exceedsLimit).toBe(false)
  })

  it('spreads any remaining overage across earlier assignments', () => {
    setActivePinia(createPinia())
    const store = useMeetingStore()
    store.updateConfiguration({
      startTime: '19:00',
      timezone: 'UTC',
      songDurationMinutes: 4,
      prayerDurationMinutes: 2,
    })
    store.importScheduleJson(JSON.stringify({
      weeks: [{
        id: '2027-01-04',
        date: '2027-01-04',
        title: 'Large Overage Week',
        gems: [
          { id: 'comments', title: 'Opening Comments', time: 1 },
          { id: 'first', title: '1. First Assignment', time: 80 },
          { id: 'reading', title: '2. Bible Reading', time: 4 },
        ],
        ministry: [{ id: 'ministry', title: '3. Initial Call', time: 5 }],
        living: [
          { id: 'study', title: '4. Congregation Bible Study', time: 30 },
          { id: 'closing-comments', title: 'Concluding Comments', time: 1 },
        ],
      }],
    }))

    const adjustedItems = store.selectedWeek?.items
    const firstAssignment = adjustedItems?.find((item) => item.sourceId === 'first')
    const bibleReading = adjustedItems?.find((item) => item.sourceId === 'reading')
    const ministryAssignment = adjustedItems?.find((item) => item.sourceId === 'ministry')
    const study = adjustedItems?.find((item) => item.sourceId === 'study')

    expect(study?.allottedMinutes).toBe(1)
    expect(
      (firstAssignment?.scheduleAdjustment?.originalMinutes ?? 0)
      - (firstAssignment?.allottedMinutes ?? 0),
    ).toBeCloseTo(2.25)
    expect(
      (bibleReading?.scheduleAdjustment?.originalMinutes ?? 0)
      - (bibleReading?.allottedMinutes ?? 0),
    ).toBeCloseTo(2.25)
    expect(
      (ministryAssignment?.scheduleAdjustment?.originalMinutes ?? 0)
      - (ministryAssignment?.allottedMinutes ?? 0),
    ).toBeCloseTo(2.25)
    expect(store.meetingTotals?.totalPlannedMinutes).toBeCloseTo(105)
    expect(store.meetingTotals?.exceedsLimit).toBe(false)
  })

  it('uses today within the selected week so an early start is not already overtime', () => {
    localStorage.clear()
    setActivePinia(createPinia())
    const now = vi.spyOn(Date, 'now').mockReturnValue(
      Date.parse('2026-12-23T08:09:00.000Z'),
    )
    try {
      const store = useMeetingStore()
      store.updateConfiguration({
        startTime: '16:10',
        timezone: 'Asia/Singapore',
        songDurationMinutes: 4,
        prayerDurationMinutes: 2,
      })
      store.importScheduleJson(JSON.stringify({
        period: '202612',
        firstMonday: '2026-12-07',
        weeks: [{
          order: 3,
          id: '202612.3',
          week: 'DECEMBER 21-27',
          parts: { gems: [], ministry: [], living: [] },
        }],
      }))

      const scheduledItem = store.scheduledTimeline?.find(
        (entry) => entry.item.title === 'Opening Song',
      )
      if (!scheduledItem) {
        throw new Error('Expected the current meeting week to have a schedule.')
      }

      expect(scheduledItem.scheduledStartMs)
        .toBe(Date.parse('2026-12-23T08:10:30.000Z'))
      store.startItem(scheduledItem.item.id, scheduledItem.scheduledEndMs, Date.now())
      expect(store.runtime.targetEndTimes[scheduledItem.item.id])
        .toBe(Date.parse('2026-12-23T08:13:05.000Z'))
    } finally {
      now.mockRestore()
    }
  })

  it('repairs a saved countdown anchored to the wrong day of the selected week', () => {
    localStorage.clear()
    const now = vi.spyOn(Date, 'now').mockReturnValue(
      Date.parse('2026-12-23T08:10:00.000Z'),
    )
    try {
      setActivePinia(createPinia())
      const store = useMeetingStore()
      store.updateConfiguration({
        startTime: '16:10',
        timezone: 'Asia/Singapore',
        songDurationMinutes: 4,
        prayerDurationMinutes: 2,
      })
      store.importScheduleJson(JSON.stringify({
        period: '202612',
        firstMonday: '2026-12-07',
        weeks: [{
          order: 3,
          id: '202612.3',
          week: 'DECEMBER 21-27',
          parts: { gems: [], ministry: [], living: [] },
        }],
      }))
      const itemId = store.selectedWeek?.items.find(
        (item) => item.title === 'Opening Song',
      )?.id
      if (!itemId) {
        throw new Error('Expected the selected week to contain an opening item.')
      }

      localStorage.setItem(MEETING_RUNTIME_STORAGE_KEY, JSON.stringify({
        selectedWeekId: '202612.3',
        runtime: {
          isRunning: true,
          activeItemId: itemId,
          actualStartTimes: { [itemId]: Date.parse('2026-12-23T08:09:00.000Z') },
          scheduledEndTimes: { [itemId]: Date.parse('2026-12-21T08:14:00.000Z') },
          targetEndTimes: { [itemId]: Date.parse('2026-12-21T08:14:00.000Z') },
          completedItemIds: [],
        },
      }))

      setActivePinia(createPinia())
      const restoredStore = useMeetingStore()

      expect(restoredStore.runtime.scheduledEndTimes[itemId])
        .toBe(Date.parse('2026-12-23T08:14:35.000Z'))
      expect(restoredStore.runtime.targetEndTimes[itemId])
        .toBe(Date.parse('2026-12-23T08:13:05.000Z'))
      expect(restoredStore.persistenceError).toBeNull()
    } finally {
      now.mockRestore()
    }
  })

  it('returns no derived schedule when the selected week has no calendar date', () => {
    setActivePinia(createPinia())
    const store = useMeetingStore()
    store.importScheduleJson(JSON.stringify({
      weeks: [{
        id: 'week-without-date',
        title: 'Undated Week',
        gems: [{ id: 'g1', title: 'Spiritual Gems', time: 10 }],
        ministry: [],
        living: [],
      }],
    }))

    expect(store.scheduledTimeline).toBeNull()
    expect(store.meetingTotals).toBeNull()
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
    const originalItems = store.importedSchedules[0].weeks[0].items.map((item) => ({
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
    expect(store.importedSchedules[0].weeks[0].items.map((item) => ({
      id: item.id,
      allottedMinutes: item.allottedMinutes,
    }))).toEqual(originalItems)

    setActivePinia(createPinia())
    const restoredStore = useMeetingStore()
    expect(restoredStore.configuration).toEqual(store.configuration)
  })

  it('restores imported programs and exact runtime timestamps after a reload', () => {
    localStorage.clear()
    setActivePinia(createPinia())
    const store = useMeetingStore()
    store.updateConfiguration({
      startTime: '19:00',
      timezone: 'UTC',
      songDurationMinutes: 4,
      prayerDurationMinutes: 3,
    })
    store.importScheduleJson(JSON.stringify({
      weeks: [{
        id: '2027-01-04',
        date: '2027-01-04',
        title: 'Persistent Week',
        gems: [{ id: 'g1', title: 'Spiritual Gems', time: 10 }],
        ministry: [],
        living: [],
      }],
      songs: [148, 30, 8],
    }))
    const item = store.selectedWeek?.items.find(
      (programItem) => programItem.title === 'Spiritual Gems',
    )
    const scheduledItem = store.scheduledTimeline?.find(
      (entry) => entry.item.id === item?.id,
    )
    if (!item || !scheduledItem) {
      throw new Error('Expected persistent test item to have a scheduled time.')
    }

    store.startItem(
      item.id,
      scheduledItem.scheduledEndMs,
      scheduledItem.scheduledStartMs + 60_000,
    )
    const savedActualStart = store.runtime.actualStartTimes[item.id]
    const savedScheduledEnd = store.runtime.scheduledEndTimes[item.id]
    const savedTargetEnd = store.runtime.targetEndTimes[item.id]
    expect(localStorage.getItem(MEETING_PROGRAMS_STORAGE_KEY)).not.toBeNull()
    expect(localStorage.getItem(MEETING_RUNTIME_STORAGE_KEY)).not.toBeNull()

    store.updateConfiguration({
      ...store.configuration,
      startTime: '20:00',
    })
    setActivePinia(createPinia())
    const restoredStore = useMeetingStore()

    expect(restoredStore.selectedWeek?.title).toBe('Persistent Week')
    expect(restoredStore.runtime.isRunning).toBe(true)
    expect(restoredStore.runtime.activeItemId).toBe(item.id)
    expect(restoredStore.runtime.actualStartTimes[item.id]).toBe(savedActualStart)
    expect(restoredStore.runtime.scheduledEndTimes[item.id]).toBe(savedScheduledEnd)
    expect(restoredStore.runtime.targetEndTimes[item.id]).toBe(savedTargetEnd)
    expect(restoredStore.scheduledTimeline?.find((entry) => entry.item.id === item.id)
      ?.scheduledEndMs).not.toBe(savedScheduledEnd)
    expect(restoredStore.persistenceError).toBeNull()
  })

  it('restores parser-format imports and the selected week after a reload', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(
      Date.parse('2026-12-10T12:00:00.000Z'),
    )
    try {
      localStorage.clear()
      setActivePinia(createPinia())
      const store = useMeetingStore()
      const makeMonthlyJson = (
        period: string,
        firstMonday: string,
        weekId: string,
        title: string,
      ) => JSON.stringify({
        period,
        display: title,
        title: 'Meeting Schedule',
        firstMonday,
        weeks: [{
          order: 1,
          id: weekId,
          week: title.toUpperCase(),
          songs: ['10', '20', '30'],
          parts: {
            gems: [{ id: `${weekId}.1`, time: 10, title: 'Spiritual Gems' }],
            ministry: [],
            living: [],
          },
        }],
      })

      store.importScheduleJson(makeMonthlyJson('202612', '2026-12-07', '202612.1', 'December'))
      store.importScheduleJson(makeMonthlyJson('202701', '2027-01-04', '202701.1', 'January'))
      store.selectWeek('202701.1')

      setActivePinia(createPinia())
      const restoredStore = useMeetingStore()

      expect(restoredStore.importedSchedules.map((schedule) => schedule.id))
        .toEqual(['202612', '202701'])
      expect(restoredStore.selectedWeekId).toBe('202701.1')
      expect(restoredStore.selectedWeek?.items.map((item) => item.title))
        .toContain('Spiritual Gems')
      expect(restoredStore.selectedWeek?.date).toBe('2027-01-04')
      expect(restoredStore.persistenceError).toBeNull()
    } finally {
      now.mockRestore()
    }
  })

  it('keeps an imported week selectable when saved runtime state is missing', () => {
    localStorage.clear()
    setActivePinia(createPinia())
    const store = useMeetingStore()
    store.importScheduleJson(JSON.stringify({
      period: '202701',
      display: 'January 2027',
      firstMonday: '2027-01-04',
      weeks: [{
        order: 1,
        id: '202701.1',
        week: 'JANUARY 4-10',
        parts: { gems: [], ministry: [], living: [] },
      }],
    }))
    localStorage.removeItem(MEETING_RUNTIME_STORAGE_KEY)

    setActivePinia(createPinia())
    const restoredStore = useMeetingStore()

    expect(restoredStore.selectedWeekId).toBe('202701.1')
    expect(restoredStore.selectedWeek?.title).toBe('JANUARY 4-10')
  })

  it('starts with safe runtime defaults and reports malformed saved data', () => {
    localStorage.setItem(MEETING_RUNTIME_STORAGE_KEY, '{invalid json')
    setActivePinia(createPinia())

    const store = useMeetingStore()

    expect(store.runtime).toEqual(createInitialMeetingRuntimeState())
    expect(store.selectedWeekId).toBeNull()
    expect(store.persistenceError).toContain('Could not read saved app data')
  })

  it('captures an item start once and retains it across store consumers', () => {
    localStorage.clear()
    setActivePinia(createPinia())
    const store = useMeetingStore()
    store.importScheduleJson(JSON.stringify({
      weeks: [{
        id: 'week-start-test',
        title: 'Start Test Week',
        gems: [{ id: 'g1', title: 'Spiritual Gems', time: 10 }],
        ministry: [],
        living: [],
      }],
    }))
    const itemId = store.selectedWeek?.items.find(
      (item) => item.title === 'Spiritual Gems',
    )?.id
    if (!itemId) {
      throw new Error('Expected imported week to contain a timed item.')
    }

    const now = vi.spyOn(Date, 'now').mockReturnValueOnce(1_800_000_000_000)
    const scheduledEndMs = 1_800_000_900_000
    expect(store.startItem(itemId, scheduledEndMs)).toBe(1_800_000_000_000)
    expect(store.startItem(itemId, 1_800_000_005_000, 1_800_000_010_000))
      .toBe(1_800_000_000_000)
    expect(now).toHaveBeenCalledTimes(1)
    expect(store.runtime.actualStartTimes[itemId]).toBe(1_800_000_000_000)
    expect(store.runtime.scheduledEndTimes[itemId]).toBe(scheduledEndMs)
    expect(store.runtime.targetEndTimes[itemId]).toBe(1_800_000_600_000)
    expect(store.runtime.activeItemId).toBe(itemId)
    expect(store.runtime.isRunning).toBe(true)

    const remountedConsumer = useMeetingStore()
    expect(remountedConsumer.runtime.actualStartTimes[itemId])
      .toBe(1_800_000_000_000)
    expect(remountedConsumer.runtime.scheduledEndTimes[itemId])
      .toBe(scheduledEndMs)
    expect(remountedConsumer.runtime.targetEndTimes[itemId])
      .toBe(1_800_000_600_000)
    now.mockRestore()
  })

  it('rejects starting an unknown item or a non-finite timestamp', () => {
    setActivePinia(createPinia())
    const store = useMeetingStore()
    expect(() => store.startItem('missing', 1000, 1000)).toThrow('not found')

    store.importScheduleJson(JSON.stringify({
      weeks: [{
        id: 'week-invalid-start',
        title: 'Invalid Start Week',
        gems: [{ id: 'g1', title: 'Spiritual Gems', time: 10 }],
        ministry: [],
        living: [],
      }],
    }))
    const itemId = store.selectedWeek?.items[0].id
    if (!itemId) {
      throw new Error('Expected imported week to contain a timed item.')
    }
    expect(() => store.startItem(itemId, 1000, Number.NaN)).toThrow('must be finite')
  })

  it('explicitly finishes a started item and clears its active state', () => {
    setActivePinia(createPinia())
    const store = useMeetingStore()
    store.importScheduleJson(JSON.stringify({
      weeks: [{
        id: 'week-finish-test',
        title: 'Finish Test Week',
        gems: [{ id: 'g1', title: 'Spiritual Gems', time: 10 }],
        ministry: [],
        living: [],
      }],
    }))
    const itemId = store.selectedWeek?.items[0].id
    if (!itemId) {
      throw new Error('Expected imported week to contain a timed item.')
    }

    expect(() => store.finishItem(itemId)).toThrow('has not been started')
    const startedAtMs = 1_800_000_000_000
    const finishedAtMs = startedAtMs + 30_000
    store.startItem(itemId, 1_800_000_100_000, startedAtMs)
    expect(() => store.finishItem(itemId, Number.NaN)).toThrow('must be finite')
    expect(store.runtime.completedItemIds).not.toContain(itemId)
    store.finishItem(itemId, finishedAtMs)

    expect(store.runtime.completedItemIds).toContain(itemId)
    expect(store.runtime.actualEndTimes[itemId]).toBe(finishedAtMs)
    expect(store.runtime.activeItemId).toBeNull()
    expect(store.runtime.isRunning).toBe(false)

    store.resumeItem(itemId)
    expect(store.runtime.completedItemIds).not.toContain(itemId)
    expect(store.runtime.actualEndTimes[itemId]).toBeUndefined()
    expect(store.runtime.activeItemId).toBe(itemId)
    expect(store.runtime.isRunning).toBe(true)
    store.finishItem(itemId, finishedAtMs + 60_000)

    setActivePinia(createPinia())
    expect(useMeetingStore().runtime.actualEndTimes[itemId]).toBe(finishedAtMs + 60_000)
  })

  it('undoes an active start without changing the schedule and persists the reset', () => {
    setActivePinia(createPinia())
    const store = useMeetingStore()
    store.importScheduleJson(JSON.stringify({
      weeks: [{
        id: 'week-undo-start',
        date: '2027-01-04',
        title: 'Undo Start Week',
        gems: [{ id: 'g1', title: 'Spiritual Gems', time: 10 }],
        ministry: [],
        living: [],
      }],
    }))
    const item = store.selectedWeek?.items.find(
      (programItem) => programItem.title === 'Spiritual Gems',
    )
    const scheduleBefore = store.scheduledTimeline?.map((entry) => ({
      id: entry.item.id,
      start: entry.scheduledStartMs,
      end: entry.scheduledEndMs,
    }))
    if (!item || !scheduleBefore) {
      throw new Error('Expected an item with a scheduled timeline.')
    }

    expect(() => store.undoStartItem(item.id)).toThrow('has not been started')
    store.startItem(item.id, 1_800_000_900_000, 1_800_000_000_000)
    store.undoStartItem(item.id)

    expect(store.runtime).toMatchObject({
      isRunning: false,
      activeItemId: null,
      actualStartTimes: {},
      actualEndTimes: {},
      scheduledEndTimes: {},
      targetEndTimes: {},
      completedItemIds: [],
    })
    expect(store.scheduledTimeline?.map((entry) => ({
      id: entry.item.id,
      start: entry.scheduledStartMs,
      end: entry.scheduledEndMs,
    }))).toEqual(scheduleBefore)
    const storedState = JSON.parse(
      localStorage.getItem(MEETING_RUNTIME_STORAGE_KEY) ?? 'null',
    )
    expect(storedState.runtime.actualStartTimes).toEqual({})
    expect(storedState.runtime.actualEndTimes).toEqual({})
    expect(() => store.undoStartItem(item.id)).toThrow('has not been started')
  })

  it('finishes and advances in order without changing program durations or schedule', () => {
    setActivePinia(createPinia())
    const store = useMeetingStore()
    store.importScheduleJson(JSON.stringify({
      weeks: [{
        id: '2027-01-04',
        date: '2027-01-04',
        title: 'Advance Test Week',
        gems: [{ id: 'g1', title: 'Spiritual Gems', time: 10 }],
        ministry: [],
        living: [],
      }],
      songs: [148, 30, 8],
    }))

    const week = store.selectedWeek
    const scheduleBefore = store.scheduledTimeline?.map((entry) => ({
      id: entry.item.id,
      start: entry.scheduledStartMs,
      end: entry.scheduledEndMs,
    }))
    const durationsBefore = week?.items.map((item) => item.allottedMinutes)
    if (!week || !store.scheduledTimeline) {
      throw new Error('Expected selected week to have a scheduled timeline.')
    }

    let activeItemId: string | null = week.items[0].id
    let index = 0
    while (activeItemId) {
      const scheduledItem = store.scheduledTimeline[index]
      store.startItem(
        activeItemId,
        scheduledItem.scheduledEndMs,
        scheduledItem.scheduledStartMs,
      )
      activeItemId = store.finishAndAdvance()
      index++
    }

    expect(index).toBe(week.items.length)
    expect(store.runtime.completedItemIds).toHaveLength(week.items.length)
    expect(store.runtime.activeItemId).toBeNull()
    expect(store.selectedWeek?.items.map((item) => item.allottedMinutes))
      .toEqual(durationsBefore)
    expect(store.scheduledTimeline?.map((entry) => ({
      id: entry.item.id,
      start: entry.scheduledStartMs,
      end: entry.scheduledEndMs,
    }))).toEqual(scheduleBefore)
    expect(() => store.finishAndAdvance()).toThrow('no active meeting item')
  })
})
