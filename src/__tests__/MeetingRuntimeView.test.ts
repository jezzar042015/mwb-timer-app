import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import MeetingRuntimeView from '../components/MeetingRuntimeView.vue'
import { useMeetingStore } from '../stores/meetingStore'

function createRuntimeProgram() {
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
      title: 'Runtime Test Week',
      gems: [{
        id: 'g1',
        title: 'Spiritual Gems',
        time: 10,
        assignmentNumber: 2,
      }],
      ministry: [],
      living: [],
    }],
    songs: [148, 30, 8],
  }))
  const week = schedule.weeks[0]
  const timeline = store.scheduledTimeline
  const item = week.items.find((programItem) => programItem.title === 'Spiritual Gems')
  const scheduledItem = timeline?.find((entry) => entry.item.id === item?.id)
  if (!timeline || !item || !scheduledItem) {
    throw new Error('Expected runtime test item to have a scheduled timeline.')
  }
  return { store, week, timeline, item, scheduledItem }
}

describe('meeting runtime view', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('shows scheduled details and an idle countdown before an item starts', () => {
    const { week, timeline, item } = createRuntimeProgram()
    const wrapper = mount(MeetingRuntimeView, {
      props: { week, timeline, itemId: item.id },
    })

    expect(wrapper.get('h2').text()).toBe('Spiritual Gems')
    expect(wrapper.text()).toContain('Assignment 2')
    expect(wrapper.get('[data-testid="scheduled-start"]').text()).toBe('19:07')
    expect(wrapper.get('[data-testid="scheduled-end"]').text()).toBe('19:17')
    expect(wrapper.get('[data-testid="actual-start"]').text()).toBe('Not started')
    expect(wrapper.get('[data-testid="target-end"]').text()).toBe('Not started')
    expect(wrapper.get('[data-testid="remaining-time"]').text()).toBe('--:--')
    expect(wrapper.get('[data-status]').text()).toBe('upcoming')
    wrapper.unmount()
  })

  it.each([
    {
      name: 'on-time',
      actualStartOffsetMs: 0,
      nowOffsetMs: 0,
      targetEnd: '19:17',
      remaining: '10:00',
      status: 'ongoing',
    },
    {
      name: 'late',
      actualStartOffsetMs: 5 * 60_000,
      nowOffsetMs: 5 * 60_000,
      targetEnd: '19:17',
      remaining: '05:00',
      status: 'ongoing',
    },
    {
      name: 'early',
      actualStartOffsetMs: -5 * 60_000,
      nowOffsetMs: -5 * 60_000,
      targetEnd: '19:12',
      remaining: '10:00',
      status: 'ongoing',
    },
    {
      name: 'overtime',
      actualStartOffsetMs: 5 * 60_000,
      nowOffsetMs: 10 * 60_000 + 5_000,
      targetEnd: '19:17',
      remaining: '-00:05',
      status: 'overtime',
    },
  ])('renders $name runtime countdown state', ({ actualStartOffsetMs, nowOffsetMs, targetEnd, remaining, status }) => {
    vi.useFakeTimers()
    const { store, week, timeline, item, scheduledItem } = createRuntimeProgram()
    const actualStartMs = scheduledItem.scheduledStartMs + actualStartOffsetMs
    vi.setSystemTime(actualStartMs + (nowOffsetMs - actualStartOffsetMs))
    store.startItem(item.id, scheduledItem.scheduledEndMs, actualStartMs)

    const wrapper = mount(MeetingRuntimeView, {
      props: { week, timeline, itemId: item.id },
    })

    expect(wrapper.get('[data-testid="actual-start"]').text())
      .toBe(new Intl.DateTimeFormat('en-GB', {
        timeZone: 'UTC',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(new Date(actualStartMs)))
    expect(wrapper.get('[data-testid="target-end"]').text()).toBe(targetEnd)
    expect(wrapper.get('[data-testid="remaining-time"]').text()).toBe(remaining)
    if (status === 'overtime') {
      expect(wrapper.get('[role="alert"]').text()).toBe('Overtime')
    } else {
      expect(wrapper.get('[data-status]').attributes('data-status')).toBe(status)
    }
    wrapper.unmount()
  })

  it('refreshes countdown from the clock without changing the stored target', async () => {
    vi.useFakeTimers()
    const { store, week, timeline, item, scheduledItem } = createRuntimeProgram()
    vi.setSystemTime(scheduledItem.scheduledStartMs)
    store.startItem(item.id, scheduledItem.scheduledEndMs, scheduledItem.scheduledStartMs)
    const targetEndMs = store.runtime.targetEndTimes[item.id]
    const wrapper = mount(MeetingRuntimeView, {
      props: { week, timeline, itemId: item.id },
    })

    expect(wrapper.get('[data-testid="remaining-time"]').text()).toBe('10:00')
    vi.advanceTimersByTime(1000)
    await nextTick()
    expect(wrapper.get('[data-testid="remaining-time"]').text()).toBe('09:59')
    expect(store.runtime.targetEndTimes[item.id]).toBe(targetEndMs)
    wrapper.unmount()
  })
})
