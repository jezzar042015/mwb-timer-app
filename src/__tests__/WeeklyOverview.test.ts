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
    const [openingSong, openingPrayer, openingComments] = week.items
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
    expect(wrapper.findAll('.overview-item strong').map((title) => title.text()))
      .toEqual([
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
    expect(wrapper.findAll('.overview-item')[0].text()).toContain('07:00 PM – 07:04 PM')
    expect(wrapper.findAll('.overview-item')[1].classes()).toContain('is-running')
    expect(wrapper.findAll('.overview-item')[1].attributes('data-running')).toBe('true')

    const statuses = wrapper.findAll('[data-status]').map((element) =>
      element.attributes('data-status'),
    )
    expect(statuses).toContain('ongoing')
    expect(statuses).toContain('overtime')
    expect(statuses).toContain('completed')
    expect(statuses).toContain('upcoming')

    expect(wrapper.text()).toContain('47 min')
    expect(wrapper.text()).toContain('07:47 PM')
    expect(wrapper.text()).toContain('08:45 PM')
    expect(wrapper.text()).toContain('58 min remaining before the 105-minute limit.')

    await wrapper.get('button[aria-label="Open runtime view for Psalm 83:18"]').trigger('click')
    expect(wrapper.emitted('selectItem')).toEqual([[week.items[3].id]])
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
      songs: [1, 2, 3],
    }))

    const wrapper = mount(WeeklyOverview, {
      props: {
        week: schedule.weeks[0],
        timeline: store.scheduledTimeline,
        totals: store.meetingTotals,
      },
    })

    expect(wrapper.get('[role="alert"]').text())
      .toContain('Over the 105-minute limit by 33 min.')
    expect(schedule.weeks[0].items.find((item) => item.title === 'Long Assignment')
      ?.allottedMinutes).toBe(120)
    wrapper.unmount()
  })
})
