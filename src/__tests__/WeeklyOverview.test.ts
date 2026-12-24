import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import WeeklyOverview from '../components/WeeklyOverview.vue'
import { useMeetingStore } from '../stores/meetingStore'

describe('weekly meeting overview', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renders sections, ordered songs and prayers, schedule, totals, and item statuses', async () => {
    vi.useFakeTimers()
    setActivePinia(createPinia())
    const store = useMeetingStore()
    store.updateConfiguration({
      startTime: '19:00',
      timezone: 'UTC',
      songDurationMinutes: 4,
      prayerDurationMinutes: 3,
    })
    const schedule = store.importScheduleJson(JSON.stringify({
      month: 'January',
      year: 2027,
      songs: [148, 30, 8],
      weeks: [{
        id: '2027-01-04',
        date: '2027-01-04',
        title: 'Week of January 4',
        gems: [
          { id: 'g1', title: 'Opening Comments', time: 1 },
          { id: 'g2', reference: 'Psalm 83:18', time: 10 },
        ],
        ministry: [{ id: 'm1', title: 'Initial Call', time: 3 }],
        living: [{ id: 'l1', title: 'Local Needs', time: 15 }],
      }],
    }))
    const week = schedule.weeks[0]
    const timeline = store.scheduledTimeline
    const totals = store.meetingTotals
    if (!timeline || !totals) {
      throw new Error('Expected imported week to have a dated schedule.')
    }

    const nowMs = timeline[0].scheduledStartMs
    vi.setSystemTime(nowMs)
    const openingSong = week.items.find((item) => item.title === 'Opening Song')
    const openingPrayer = week.items.find((item) => item.title === 'Opening Prayer')
    const openingComments = week.items.find((item) => item.title === 'Opening Comments')
    if (!openingSong || !openingPrayer || !openingComments) {
      throw new Error('Expected opening items in the imported program.')
    }
    store.runtime.isRunning = true
    store.runtime.activeItemId = openingPrayer.id
    store.runtime.actualStartTimes[openingSong.id] = nowMs - 60_000
    store.runtime.targetEndTimes[openingSong.id] = nowMs + 60_000
    store.runtime.actualStartTimes[openingPrayer.id] = nowMs - 60_000
    store.runtime.targetEndTimes[openingPrayer.id] = nowMs - 1
    store.runtime.completedItemIds.push(openingComments.id)

    const wrapper = mount(WeeklyOverview, {
      props: { week, timeline, totals },
    })

    expect(wrapper.findAll('.overview-section-heading h3').map((heading) => heading.text()))
      .toEqual([
        'Treasures From God\'s Word',
        'Apply Yourself to the Field Ministry',
        'Living as Christians',
      ])
    expect(wrapper.findAll('.overview-section-heading').map((heading) =>
      heading.classes().find((className) => className.startsWith('section-'))))
      .toEqual(['section-treasures', 'section-ministry', 'section-living'])
    expect(wrapper.findAll('.overview-section-icon svg')).toHaveLength(3)
    expect(wrapper.findAll('.overview-section-icon').every((icon) =>
      icon.attributes('aria-hidden') === 'true')).toBe(true)
    expect(wrapper.get('.overview-list').element.nextElementSibling)
      .toBe(wrapper.get('.overview-footer').element)
    expect(wrapper.get('.overview-footer .reset-week-button').text()).toBe('Reset week tracking')
    expect(wrapper.findAll('.overview-item strong').map((title) => title.text()))
      .toEqual([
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
    expect(wrapper.findAll('.overview-item.is-chairman-item strong')
      .map((title) => title.text()))
      .toEqual([
        "Chairman's Welcome and Opening Song Introduction",
        'Opening Comments',
        "Chairman's Introduction: Initial Call",
        "Chairman's Commendation and Counsel: Initial Call",
        "Chairman's Introduction: Local Needs",
      ])
    expect(wrapper.findAll('.overview-item')[1].text())
      .toContain('07:00:30 PM – 07:04:24 PM')
    expect(wrapper.findAll('.overview-item')[2].classes()).toContain('is-running')
    expect(wrapper.findAll('.overview-item')[2].attributes('data-running')).toBe('true')
    expect(wrapper.findAll('.overview-item')[2].get('.item-select').attributes('aria-current'))
      .toBe('step')
    expect(wrapper.get('.item-status[data-status="completed"]').text()).toBe('completed')
    expect(wrapper.get('.item-status[data-status="overtime"]').text()).toBe('overtime')

    const statuses = wrapper.findAll('[data-status]').map((element) =>
      element.attributes('data-status'),
    )
    expect(statuses).toContain('ongoing')
    expect(statuses).toContain('overtime')
    expect(statuses).toContain('completed')
    expect(statuses).toContain('upcoming')

    expect(wrapper.text()).toContain('46 min')
    expect(wrapper.text()).toContain('07:46 PM')
    expect(wrapper.text()).toContain('08:45 PM')
    expect(wrapper.text()).toContain('58 min 30 sec remaining before the 105-minute limit.')
    expect(wrapper.text()).toContain('30 sec')

    await wrapper.get('button[aria-label="Open runtime view for Psalm 83:18"]').trigger('click')
    expect(wrapper.emitted('selectItem')).toEqual([[
      week.items.find((item) => item.title === 'Psalm 83:18')?.id,
    ]])
    wrapper.unmount()
  })

  it('highlights opening and concluding comments as chairman parts', () => {
    setActivePinia(createPinia())
    const wrapper = mount(WeeklyOverview, {
      props: {
        week: {
          id: 'chairman-comments',
          title: 'Chairman Comments',
          items: [
            {
              id: 'opening-comments',
              type: 'openingComments',
              title: 'Opening Comments',
              section: 'Treasures From God\'s Word',
              allottedMinutes: 1,
              order: 0,
            },
            {
              id: 'concluding-comments',
              type: 'concludingComments',
              title: 'Concluding Comments',
              section: 'Living as Christians',
              allottedMinutes: 3,
              order: 1,
            },
          ],
        },
        timeline: null,
        totals: null,
      },
    })

    expect(wrapper.findAll('.overview-item.is-chairman-item strong')
      .map((title) => title.text()))
      .toEqual(['Opening Comments', 'Concluding Comments'])
    wrapper.unmount()
  })

  it('confirms a hard reset of selected-week tracking and keeps the schedule', async () => {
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
        title: 'Reset Test Week',
        gems: [
          { id: 'g1', title: 'Assignment One', time: 10 },
          { id: 'g2', title: 'Assignment Two', time: 5 },
        ],
        ministry: [],
        living: [],
      }],
    }))
    const week = store.selectedWeek
    const timeline = store.scheduledTimeline
    const totals = store.meetingTotals
    if (!week || !timeline || !totals) {
      throw new Error('Expected the reset test week to have a complete schedule.')
    }

    const assignments = week.items.filter((item) => item.title.startsWith('Assignment'))
    const firstAssignment = assignments[0]
    const secondAssignment = assignments[1]
    const firstSchedule = timeline.find((entry) => entry.item.id === firstAssignment?.id)
    const secondSchedule = timeline.find((entry) => entry.item.id === secondAssignment?.id)
    if (!firstAssignment || !secondAssignment || !firstSchedule || !secondSchedule) {
      throw new Error('Expected both assignments to have scheduled times.')
    }
    store.startItem(firstAssignment.id, firstSchedule.scheduledEndMs, firstSchedule.scheduledStartMs)
    store.finishItem(firstAssignment.id)
    store.startItem(secondAssignment.id, secondSchedule.scheduledEndMs, secondSchedule.scheduledStartMs)
    const importedPrograms = JSON.stringify(store.importedSchedules)
    const selectedWeekId = store.selectedWeekId

    const wrapper = mount(WeeklyOverview, {
      props: { week, timeline, totals },
    })

    await wrapper.get('button[aria-label="Reset tracking for Reset Test Week"]').trigger('click')
    expect(wrapper.get('.reset-confirmation').text()).toContain('Reset tracking for Reset Test Week?')
    expect(wrapper.get('.reset-confirmation').text())
      .toContain('stops the active timer, and removes completed statuses')
    expect(wrapper.get('button[aria-label="Keep tracking and cancel reset"]').text())
      .toBe('Keep tracking')
    expect(store.runtime.completedItemIds).toContain(firstAssignment.id)
    expect(store.runtime.activeItemId).toBe(secondAssignment.id)

    await wrapper.get('button[aria-label="Keep tracking and cancel reset"]').trigger('click')
    expect(store.runtime.completedItemIds).toContain(firstAssignment.id)

    await wrapper.get('button[aria-label="Reset tracking for Reset Test Week"]').trigger('click')
    await wrapper.get('button[aria-label="Confirm reset tracking"]').trigger('click')

    expect(store.runtime).toMatchObject({
      isRunning: false,
      activeItemId: null,
      actualStartTimes: {},
      actualEndTimes: {},
      scheduledEndTimes: {},
      targetEndTimes: {},
      completedItemIds: [],
    })
    expect(store.selectedWeekId).toBe(selectedWeekId)
    expect(JSON.stringify(store.importedSchedules)).toBe(importedPrograms)
    expect(wrapper.find('.reset-confirmation').exists()).toBe(false)
    wrapper.unmount()
  })

  it('formats fractional time remaining as minutes and seconds', () => {
    setActivePinia(createPinia())
    const store = useMeetingStore()
    const schedule = store.importScheduleJson(JSON.stringify({
      weeks: [{
        id: '2027-01-04',
        date: '2027-01-04',
        title: 'Fractional Remaining Time',
        gems: [{ id: 'g1', title: 'Assignment', time: 10 }],
        ministry: [],
        living: [],
      }],
    }))
    const timeline = store.scheduledTimeline
    const totals = store.meetingTotals
    const week = schedule.weeks[0]
    if (!timeline || !totals || !week) {
      throw new Error('Expected imported week to have a dated schedule.')
    }

    const wrapper = mount(WeeklyOverview, {
      props: {
        week,
        timeline,
        totals: {
          ...totals,
          totalPlannedMinutes: 104 + 43 / 60,
          remainingMinutes: 0.2833333333333144,
          discrepancyMinutes: -0.2833333333333144,
        },
      },
    })

    expect(wrapper.get('[role="status"]').text())
      .toBe('17 sec remaining before the 105-minute limit.')
    wrapper.unmount()
  })

  it('reports the over-limit discrepancy without shortening program durations', () => {
    setActivePinia(createPinia())
    const store = useMeetingStore()
    store.updateConfiguration({
      startTime: '19:00',
      timezone: 'UTC',
      songDurationMinutes: 4,
      prayerDurationMinutes: 3,
    })
    const schedule = store.importScheduleJson(JSON.stringify({
      weeks: [{
        id: '2027-01-04',
        date: '2027-01-04',
        title: 'Long Week',
        gems: [{ id: 'g1', title: 'Long Assignment', time: 120 }],
        ministry: [],
        living: [],
      }],
      songs: [999, 998, 997],
    }))

    const wrapper = mount(WeeklyOverview, {
      props: {
        week: schedule.weeks[0],
        timeline: store.scheduledTimeline,
        totals: store.meetingTotals,
      },
    })

    expect(wrapper.get('[role="alert"]').text())
      .toContain('Over the 105-minute limit by 34 min.')
    expect(schedule.weeks[0].items.find((item) => item.title === 'Long Assignment')
      ?.allottedMinutes).toBe(120)
    wrapper.unmount()
  })

  it('shows the original published duration beside a runtime adjustment', () => {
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
        title: 'Adjusted Week',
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
    const week = store.selectedWeek
    const timeline = store.scheduledTimeline
    const totals = store.meetingTotals
    if (!week || !timeline || !totals) {
      throw new Error('Expected the adjusted program to have a complete schedule.')
    }

    const wrapper = mount(WeeklyOverview, {
      props: { week, timeline, totals },
    })

    expect(wrapper.text()).toContain('Planned duration105 min')
    expect(wrapper.text()).toContain('26 min 30 sec')
    expect(wrapper.text()).toContain('Adjusted from 30 min to fit the 105-minute limit')
    expect(wrapper.text()).toContain('Program matches the 105-minute limit.')
    wrapper.unmount()
  })
})
