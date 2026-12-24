import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import MeetingReportView from '../components/MeetingReportView.vue'
import type { TimedMeetingItem, WeeklyMeetingProgram } from '../domain/meeting'
import { useMeetingStore } from '../stores/meetingStore'

describe('meeting runtime report', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('compares planned durations with completed and live actual runtimes', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(240_000)
    setActivePinia(createPinia())
    const store = useMeetingStore()
    const completedItem: TimedMeetingItem = {
      id: 'completed-item',
      type: 'assignment',
      title: 'Completed assignment',
      section: 'Treasures From God\'s Word',
      allottedMinutes: 10,
      order: 0,
    }
    const activeItem: TimedMeetingItem = {
      id: 'active-item',
      type: 'assignment',
      title: 'Active assignment',
      section: 'Living as Christians',
      allottedMinutes: 4,
      order: 1,
    }
    const week: WeeklyMeetingProgram = {
      id: 'report-week',
      title: 'Report Week',
      items: [completedItem, activeItem],
    }
    store.runtime.actualStartTimes = {
      [completedItem.id]: 0,
      [activeItem.id]: 180_000,
    }
    store.runtime.actualEndTimes = { [completedItem.id]: 120_000 }
    store.runtime.completedItemIds = [completedItem.id]
    store.runtime.activeItemId = activeItem.id
    store.runtime.isRunning = true

    const wrapper = mount(MeetingReportView, {
      props: {
        week,
        timeline: [
          { item: completedItem, scheduledStartMs: 0, scheduledEndMs: 600_000 },
          { item: activeItem, scheduledStartMs: 600_000, scheduledEndMs: 840_000 },
        ],
      },
    })

    expect(wrapper.get('.report-totals').text()).toContain('14 min')
    expect(wrapper.get('.report-totals').text()).toContain('3 min')
    expect(wrapper.get(`[data-item-id="${completedItem.id}"]`).text())
      .toContain('2 min')
    expect(wrapper.get(`[data-item-id="${activeItem.id}"]`).text())
      .toContain('1 min')
    expect(wrapper.get(`[data-item-id="${completedItem.id}"] .planned-fill`)
      .attributes('style')).toContain('height: 100%')
    expect(wrapper.get(`[data-item-id="${completedItem.id}"] .actual-fill`)
      .attributes('style')).toContain('height: 20%')

    await vi.advanceTimersByTimeAsync(2_000)
    expect(wrapper.get(`[data-item-id="${activeItem.id}"]`).text())
      .toContain('1 min 2 sec')
    wrapper.unmount()
  })

  it('shows unrecorded actual time without inventing a duration', () => {
    setActivePinia(createPinia())
    const item: TimedMeetingItem = {
      id: 'not-started',
      type: 'assignment',
      title: 'Not started',
      section: 'Treasures From God\'s Word',
      allottedMinutes: 5,
      order: 0,
    }
    const wrapper = mount(MeetingReportView, {
      props: {
        week: { id: 'unstarted-week', title: 'Unstarted', items: [item] },
        timeline: null,
      },
    })

    expect(wrapper.get('.report-totals').text()).toContain('Not recorded')
    expect(wrapper.get(`[data-item-id="${item.id}"] .measure-status`).text())
      .toBe('Not started')
    expect(wrapper.find(`[data-item-id="${item.id}"] .actual-fill`).exists()).toBe(false)
    wrapper.unmount()
  })
})
