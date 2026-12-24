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
    const previousItem = week.items[week.items.findIndex((entry) => entry.id === item.id) - 1]
    const nextItem = week.items[week.items.findIndex((entry) => entry.id === item.id) + 1]
    const wrapper = mount(MeetingRuntimeView, {
      props: { week, timeline, itemId: item.id },
    })

    expect(wrapper.get('h2').text()).toBe('Spiritual Gems')
    expect(wrapper.text()).toContain('Assignment 2')
    expect(wrapper.get('[data-testid="scheduled-start"]').text()).toBe('07:08:05')
    expect(wrapper.get('[data-testid="scheduled-end"]').text()).toBe('07:18:05')
    expect(wrapper.get('[data-testid="actual-start"]').text()).toBe('Not started')
    expect(wrapper.get('[data-testid="target-end"]').text()).toBe('Not started')
    expect(wrapper.get('[data-testid="remaining-time"]').text()).toBe('--:--')
    expect(wrapper.get('[data-status]').text()).toBe('upcoming')
    const markup = wrapper.get('.runtime-view').html()
    expect(wrapper.get('.runtime-title').classes()).toContain('runtime-title')
    expect(markup.indexOf('countdown-panel')).toBeLessThan(markup.indexOf('runtime-actions'))
    expect(markup.indexOf('runtime-actions')).toBeLessThan(markup.indexOf('part-count'))
    expect(markup.indexOf('part-count')).toBeLessThan(markup.indexOf('timing-details'))
    expect(wrapper.get(`button[aria-label="Previous part: ${previousItem.title}"]`).text()).toBe('')
    expect(wrapper.get(`button[aria-label="Next part: ${nextItem.title}"]`)
      .find('svg').attributes('aria-hidden')).toBe('true')
    wrapper.unmount()
  })

  it('navigates between adjacent items with horizontal swipes only', async () => {
    const { week, timeline, item } = createRuntimeProgram()
    const itemIndex = week.items.findIndex((entry) => entry.id === item.id)
    const nextItem = week.items[itemIndex + 1]
    const wrapper = mount(MeetingRuntimeView, {
      props: { week, timeline, itemId: item.id },
    })

    // Dispatch synthetic touch events with the coordinates needed by the gesture handler.
    const dispatchTouch = (type: 'touchstart' | 'touchend', x: number, y: number): void => {
      const event = new Event(type, { bubbles: true })
      Object.defineProperty(event, type === 'touchstart' ? 'touches' : 'changedTouches', {
        value: [{ clientX: x, clientY: y }],
      })
      wrapper.element.dispatchEvent(event)
    }

    dispatchTouch('touchstart', 100, 100)
    dispatchTouch('touchend', 30, 105)
    expect(wrapper.emitted('openItem')).toEqual([[nextItem.id]])

    await wrapper.setProps({ itemId: nextItem.id })
    dispatchTouch('touchstart', 30, 100)
    dispatchTouch('touchend', 100, 105)
    expect(wrapper.emitted('openItem')).toEqual([[nextItem.id], [item.id]])

    await wrapper.setProps({ itemId: item.id })
    dispatchTouch('touchstart', 100, 100)
    dispatchTouch('touchend', 90, 170)
    expect(wrapper.emitted('openItem')).toEqual([[nextItem.id], [item.id]])
    wrapper.unmount()
  })

  it('provides icon-only part navigation with disabled program boundaries', async () => {
    const { week, timeline } = createRuntimeProgram()
    const firstItem = week.items[0]
    const secondItem = week.items[1]
    const finalItem = week.items[week.items.length - 1]
    const wrapper = mount(MeetingRuntimeView, {
      props: { week, timeline, itemId: firstItem.id },
    })

    expect(wrapper.get('.part-count').text()).toBe(`Part 1 of ${week.items.length}`)
    expect(wrapper.get('.runtime-actions').attributes('role')).toBe('group')
    expect(wrapper.get('button[aria-label="Next part: ' + secondItem.title + '"]').text()).toBe('')
    expect(wrapper.get('button[aria-label="Previous part (first part)"]').attributes('disabled'))
      .toBeDefined()
    await wrapper.get('button[aria-label="Next part: ' + secondItem.title + '"]').trigger('click')
    expect(wrapper.emitted('openItem')).toEqual([[secondItem.id]])

    await wrapper.setProps({ itemId: secondItem.id })
    await wrapper.get('button[aria-label="Previous part: ' + firstItem.title + '"]').trigger('click')
    expect(wrapper.emitted('openItem')).toEqual([[secondItem.id], [firstItem.id]])

    await wrapper.setProps({ itemId: finalItem.id })
    expect(wrapper.get('button[aria-label="Next part (last part)"]').attributes('disabled'))
      .toBeDefined()
    wrapper.unmount()
  })

  it('shows 30-second chairman items with second-precision schedule times', () => {
    const { week, timeline } = createRuntimeProgram()
    const intro = week.items.find((programItem) =>
      programItem.title === "Chairman's Introduction: Spiritual Gems",
    )
    if (!intro) {
      throw new Error('Expected a chairman introduction in the meeting program.')
    }
    const wrapper = mount(MeetingRuntimeView, {
      props: { week, timeline, itemId: intro.id },
    })

    expect(wrapper.get('.runtime-duration').text()).toBe('30 sec allotted')
    expect(wrapper.get('.runtime-view').classes()).toContain('is-chairman-item')
    expect(wrapper.get('[data-testid="scheduled-start"]').text()).toBe('07:07:35')
    expect(wrapper.get('[data-testid="scheduled-end"]').text()).toBe('07:08:05')
    wrapper.unmount()
  })

  it.each(['Opening Comments', 'Concluding Comments'])(
    'highlights %s in the runtime view as a chairman part',
    (title) => {
      setActivePinia(createPinia())
      const store = useMeetingStore()
      store.importScheduleJson(JSON.stringify({
        weeks: [{
          id: '2027-01-04',
          date: '2027-01-04',
          title: 'Chairman Comments Week',
          gems: [{ id: 'opening-comments', title: 'Opening Comments', time: 1 }],
          ministry: [],
          living: [{ id: 'concluding-comments', title: 'Concluding Comments', time: 3 }],
        }],
      }))
      const week = store.selectedWeek
      const item = week?.items.find((programItem) => programItem.title === title)
      const timeline = store.scheduledTimeline
      if (!week || !item) {
        throw new Error(`Expected ${title} in the meeting program.`)
      }

      const wrapper = mount(MeetingRuntimeView, {
        props: { week, timeline, itemId: item.id },
      })

      expect(wrapper.get('.runtime-view').classes()).toContain('is-chairman-item')
      wrapper.unmount()
    },
  )

  it.each([
    {
      name: 'on-time',
      actualStartOffsetMs: 0,
      nowOffsetMs: 0,
      targetEnd: '07:18:05',
      remaining: '10:00',
      status: 'ongoing',
    },
    {
      name: 'late',
      actualStartOffsetMs: 5 * 60_000,
      nowOffsetMs: 5 * 60_000,
      targetEnd: '07:18:05',
      remaining: '05:00',
      status: 'ongoing',
    },
    {
      name: 'early',
      actualStartOffsetMs: -5 * 60_000,
      nowOffsetMs: -5 * 60_000,
      targetEnd: '07:13:05',
      remaining: '10:00',
      status: 'ongoing',
    },
    {
      name: 'overtime',
      actualStartOffsetMs: 5 * 60_000,
      nowOffsetMs: 10 * 60_000 + 5_000,
      targetEnd: '07:18:05',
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
      .toBe(new Intl.DateTimeFormat('en-US', {
        timeZone: 'UTC',
        hour: '2-digit',
        minute: '2-digit',
        second: actualStartMs % 60_000 === 0 ? undefined : '2-digit',
        hourCycle: 'h12',
      }).format(new Date(actualStartMs)).replace(/ (AM|PM)$/, ''))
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
    expect(wrapper.get('[data-testid="current-time"]').text()).toBe('07:08:05')
    expect(wrapper.get('[data-testid="actual-time-used"]').text()).toBe('0s')
    vi.advanceTimersByTime(1000)
    await nextTick()
    expect(wrapper.get('[data-testid="remaining-time"]').text()).toBe('09:59')
    expect(wrapper.get('[data-testid="current-time"]').text()).toBe('07:08:06')
    expect(wrapper.get('[data-testid="actual-time-used"]').text()).toBe('1s')
    expect(store.runtime.targetEndTimes[item.id]).toBe(targetEndMs)
    wrapper.unmount()
  })

  it('confirms resetting a running item and lets it be started again', async () => {
    vi.useFakeTimers()
    const { store, week, timeline, item, scheduledItem } = createRuntimeProgram()
    vi.setSystemTime(scheduledItem.scheduledStartMs)
    const wrapper = mount(MeetingRuntimeView, {
      props: { week, timeline, itemId: item.id },
    })

    await wrapper.get('button[aria-label="Start item"]').trigger('click')
    expect(wrapper.find('button[aria-label="Stop item"]').exists()).toBe(true)
    expect(wrapper.find('button[aria-label="Reset current item"]').exists()).toBe(true)
    const startedAtMs = store.runtime.actualStartTimes[item.id]

    await wrapper.get('button[aria-label="Reset current item"]').trigger('click')
    expect(wrapper.find('.reset-confirmation').exists()).toBe(true)
    await wrapper.get('button[aria-label="Cancel timer reset"]').trigger('click')
    expect(store.runtime.actualStartTimes[item.id]).toBe(startedAtMs)

    await wrapper.get('button[aria-label="Reset current item"]').trigger('click')
    await wrapper.get('button[aria-label="Confirm timer reset"]').trigger('click')

    expect(store.runtime.isRunning).toBe(false)
    expect(wrapper.get('[role="status"]').text()).toBe('Timer reset.')
    expect(store.runtime.activeItemId).toBeNull()
    expect(store.runtime.actualStartTimes[item.id]).toBeUndefined()
    expect(store.runtime.scheduledEndTimes[item.id]).toBeUndefined()
    expect(store.runtime.targetEndTimes[item.id]).toBeUndefined()
    expect(store.runtime.completedItemIds).not.toContain(item.id)
    expect(wrapper.find('button[aria-label="Stop item"]').exists()).toBe(false)
    expect(wrapper.find('button[aria-label="Reset current item"]').exists()).toBe(false)
    expect(wrapper.find('button[aria-label="Start item"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="remaining-time"]').text()).toBe('--:--')

    await wrapper.get('button[aria-label="Start item"]').trigger('click')
    expect(store.runtime.actualStartTimes[item.id]).toBe(scheduledItem.scheduledStartMs)
    expect(store.runtime.isRunning).toBe(true)
    wrapper.unmount()
  })

  it('stops a part and offers recovery or starting the next scheduled item', async () => {
    vi.useFakeTimers()
    const { store, week, timeline, item, scheduledItem } = createRuntimeProgram()
    const actualStartMs = scheduledItem.scheduledStartMs + 2 * 60_000
    vi.setSystemTime(actualStartMs)
    const scheduleBefore = timeline.map((entry) => ({
      id: entry.item.id,
      start: entry.scheduledStartMs,
      end: entry.scheduledEndMs,
    }))
    const wrapper = mount(MeetingRuntimeView, {
      props: { week, timeline, itemId: item.id },
    })

    await wrapper.get('button[aria-label="Start item"]').trigger('click')
    expect(wrapper.get('[role="status"]').text()).toBe('Timer started.')
    const targetEndMs = store.runtime.targetEndTimes[item.id]
    expect(store.runtime.actualStartTimes[item.id]).toBe(actualStartMs)
    expect(targetEndMs).toBe(scheduledItem.scheduledEndMs)
    expect(wrapper.findAll('button[aria-label="Start item"]')).toHaveLength(0)
    expect(wrapper.findAll('button[aria-label="Stop item"]')).toHaveLength(1)

    expect(store.startItem(item.id, scheduledItem.scheduledEndMs, actualStartMs + 60_000))
      .toBe(actualStartMs)
    expect(store.runtime.targetEndTimes[item.id]).toBe(targetEndMs)

    vi.setSystemTime(actualStartMs + 95_000)
    await wrapper.get('button[aria-label="Stop item"]').trigger('click')
    expect(store.runtime.completedItemIds).toContain(item.id)
    expect(wrapper.get('[role="status"]').text())
      .toBe('Part finished. Start the next part or continue this one.')
    expect(wrapper.get('[data-status]').attributes('data-status')).toBe('completed')
    expect(wrapper.get('.countdown-label').text()).toBe('Actual time used')
    expect(wrapper.get('[data-testid="remaining-time"]').text()).toBe('1m 35s')
    expect(wrapper.get('[data-testid="remaining-time"]').classes()).toContain('actual-duration')
    expect(wrapper.get('[data-testid="remaining-time"]').attributes('aria-label'))
      .toBe('Actual time used')
    expect(wrapper.find('button[aria-label="Continue current item"]').exists()).toBe(true)

    const nextItemId = week.items[week.items.findIndex((entry) => entry.id === item.id) + 1].id
    vi.setSystemTime(actualStartMs + 96_000)
    await wrapper.get('button[aria-label="Start next item"]').trigger('click')
    expect(wrapper.emitted('openItem')).toEqual([[nextItemId]])
    expect(store.runtime.activeItemId).toBe(nextItemId)
    expect(store.runtime.isRunning).toBe(true)
    expect(store.runtime.actualStartTimes[nextItemId]).toBe(actualStartMs + 96_000)
    expect(store.runtime.targetEndTimes[item.id]).toBe(targetEndMs)
    expect(timeline.map((entry) => ({
      id: entry.item.id,
      start: entry.scheduledStartMs,
      end: entry.scheduledEndMs,
    }))).toEqual(scheduleBefore)
    wrapper.unmount()
  })

  it('continues the current part if Stop was tapped by mistake', async () => {
    vi.useFakeTimers()
    const { store, week, timeline, item, scheduledItem } = createRuntimeProgram()
    const startedAtMs = scheduledItem.scheduledStartMs
    vi.setSystemTime(startedAtMs)
    store.startItem(item.id, scheduledItem.scheduledEndMs, startedAtMs)
    const wrapper = mount(MeetingRuntimeView, {
      props: { week, timeline, itemId: item.id },
    })

    await wrapper.get('button[aria-label="Stop item"]').trigger('click')
    expect(store.runtime.completedItemIds).toContain(item.id)
    await wrapper.get('button[aria-label="Continue current item"]').trigger('click')

    expect(store.runtime.completedItemIds).not.toContain(item.id)
    expect(store.runtime.actualEndTimes[item.id]).toBeUndefined()
    expect(store.runtime.activeItemId).toBe(item.id)
    expect(store.runtime.isRunning).toBe(true)
    expect(wrapper.find('button[aria-label="Stop item"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('does not offer a next-item action after finishing the final program item', async () => {
    vi.useFakeTimers()
    const { store, week, timeline } = createRuntimeProgram()
    const finalItem = week.items[week.items.length - 1]
    const finalSchedule = timeline[timeline.length - 1]
    vi.setSystemTime(finalSchedule.scheduledStartMs)
    store.startItem(finalItem.id, finalSchedule.scheduledEndMs, finalSchedule.scheduledStartMs)
    const wrapper = mount(MeetingRuntimeView, {
      props: { week, timeline, itemId: finalItem.id },
    })

    await wrapper.get('button[aria-label="Stop item"]').trigger('click')
    expect(wrapper.findAll('button[aria-label="Start next item"]')).toHaveLength(0)
    expect(wrapper.find('button[aria-label="Continue current item"]').exists()).toBe(true)
    expect(wrapper.get('.last-item').text()).toBe('This is the final item in the program.')
    wrapper.unmount()
  })
})
