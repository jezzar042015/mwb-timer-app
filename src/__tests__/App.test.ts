import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import App from '../App.vue'
import { useMeetingStore } from '../stores/meetingStore'

describe('app item navigation', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('opens an item runtime view, shows the next item, and returns to overview', async () => {
    setActivePinia(createPinia())
    const store = useMeetingStore()
    store.importScheduleJson(JSON.stringify({
      weeks: [{
        id: '2027-01-04',
        date: '2027-01-04',
        title: 'Navigation Week',
        gems: [{ id: 'g1', title: 'Spiritual Gems', time: 10 }],
        ministry: [{ id: 'm1', title: 'Initial Call', time: 3 }],
        living: [],
      }],
      songs: [148, 30, 8],
    }))
    const wrapper = mount(App)

    await wrapper.get('button[aria-label="Open runtime view for Initial Call"]').trigger('click')
    expect(wrapper.get('.runtime-view h2').text()).toBe('Initial Call')
    expect(wrapper.get('[aria-label="Next meeting item"]').text())
      .toContain("Chairman's Commendation and Counsel: Initial Call")

    await wrapper.get('.back-button').trigger('click')
    expect(wrapper.find('.runtime-view').exists()).toBe(false)
    expect(wrapper.find('.weekly-overview').exists()).toBe(true)

    await wrapper.get('button[aria-label="Open runtime view for Closing Prayer"]').trigger('click')
    expect(wrapper.get('.last-item').text())
      .toBe('This is the final item in the program.')
    wrapper.unmount()
  })

  it('opens the runtime report for the selected week', async () => {
    setActivePinia(createPinia())
    const store = useMeetingStore()
    store.importScheduleJson(JSON.stringify({
      weeks: [{
        id: 'report-navigation-week',
        date: '2027-01-04',
        title: 'Report Navigation Week',
        gems: [{ id: 'g1', title: 'Spiritual Gems', time: 10 }],
        ministry: [],
        living: [],
      }],
    }))
    const wrapper = mount(App)
    expect(wrapper.find('.meeting-time-chip').exists()).toBe(false)
    const reportButton = wrapper.findAll('nav button')
      .find((button) => button.text() === 'Report')
    if (!reportButton) {
      throw new Error('Expected the report navigation button.')
    }
    const navigationButtons = wrapper.findAll('nav[aria-label="Main navigation"] button')
    expect(navigationButtons.map((button) => button.text()))
      .toEqual(['Meeting', 'Report', 'Settings', 'Week'])
    expect(navigationButtons.every((button) =>
      button.get('svg').attributes('aria-hidden') === 'true')).toBe(true)

    await reportButton.trigger('click')
    expect(wrapper.find('.meeting-report').exists()).toBe(true)
    expect(wrapper.get('button[aria-current="page"]').text()).toBe('Report')
    expect(wrapper.get('.report-header').text()).toContain('Report Navigation Week')

    await wrapper.findAll('nav button')
      .find((button) => button.text() === 'Meeting')?.trigger('click')
    expect(wrapper.find('.weekly-overview').exists()).toBe(true)
    wrapper.unmount()
  })

  it('shows saved time or overtime based on the running part and planned end', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-04T19:00:00.000Z'))
    setActivePinia(createPinia())
    const store = useMeetingStore()
    store.importScheduleJson(JSON.stringify({
      weeks: [{
        id: 'runtime-chip-week',
        date: '2027-01-04',
        title: 'Runtime Chip Week',
        gems: [{ id: 'g1', title: 'Spiritual Gems', time: 10 }],
        ministry: [],
        living: [],
      }],
    }))
    const runningItem = store.selectedWeek?.items.find(
      (item) => item.title === 'Spiritual Gems',
    )
    const scheduledItem = store.scheduledTimeline?.find(
      (entry) => entry.item.id === runningItem?.id,
    )
    if (!runningItem || !scheduledItem) {
      throw new Error('Expected Spiritual Gems to have a scheduled meeting part.')
    }

    vi.setSystemTime(scheduledItem.scheduledStartMs)
    store.startItem(
      runningItem.id,
      scheduledItem.scheduledEndMs,
      scheduledItem.scheduledStartMs,
    )
    const wrapper = mount(App)

    expect(wrapper.find('.meeting-time-chip').exists()).toBe(false)

    store.runtime.targetEndTimes[runningItem.id] =
      scheduledItem.scheduledEndMs - 2 * 60_000
    await nextTick()
    expect(wrapper.get('.meeting-time-chip').text()).toBe('2m')
    expect(wrapper.get('.meeting-time-chip').classes()).not.toContain('is-overtime')
    expect(wrapper.get('.meeting-time-chip').attributes('aria-label'))
      .toBe('2 minutes saved before the planned end')

    store.runtime.targetEndTimes[runningItem.id] = Date.now() - 30_000
    await nextTick()
    expect(wrapper.get('.meeting-time-chip').text()).toBe('30s')
    expect(wrapper.get('.meeting-time-chip').classes()).toContain('is-overtime')
    expect(wrapper.get('.meeting-time-chip').attributes('aria-label'))
      .toBe('30 seconds overtime on the running part')

    store.runtime.isRunning = false
    await nextTick()
    expect(wrapper.find('.meeting-time-chip').exists()).toBe(false)
    wrapper.unmount()
  })

  it('switches weeks without leaking runtime state or fixing item counts', async () => {
    setActivePinia(createPinia())
    const store = useMeetingStore()
    store.importScheduleJson(JSON.stringify({
      month: 'January',
      songs: [148, 30, 8],
      weeks: [
        {
          id: '2027-01-04',
          date: '2027-01-04',
          title: 'Short Week',
          gems: [{ id: 'g1', title: 'One Assignment', time: 8 }],
          ministry: [],
          living: [],
        },
        {
          id: '2027-01-11',
          date: '2027-01-11',
          title: 'Long Week',
          gems: [
            { id: 'g2', title: 'Assignment One', time: 7 },
            { id: 'g3', title: 'Assignment Two', time: 6 },
          ],
          ministry: [{ id: 'm1', title: 'Initial Call', time: 3 }],
          living: [{ id: 'l1', title: 'Local Needs', time: 12 }],
        },
      ],
    }))
    const firstWeek = store.selectedWeek
    const firstTimedItem = firstWeek?.items.find((item) => item.title === 'One Assignment')
    const firstSchedule = store.scheduledTimeline?.find(
      (entry) => entry.item.id === firstTimedItem?.id,
    )
    if (!firstWeek || !firstTimedItem || !firstSchedule) {
      throw new Error('Expected first imported week to have a scheduled item.')
    }

    store.startItem(
      firstTimedItem.id,
      firstSchedule.scheduledEndMs,
      firstSchedule.scheduledStartMs,
    )
    const wrapper = mount(App)
    await wrapper.get(`button[aria-label="Open runtime view for ${firstTimedItem.title}"]`)
      .trigger('click')
    expect(wrapper.find('.runtime-view').exists()).toBe(true)

    const dialog = wrapper.get('#week-picker-dialog').element as HTMLDialogElement
    Object.defineProperties(dialog, {
      showModal: { value: () => dialog.setAttribute('open', '') },
      close: { value: () => dialog.removeAttribute('open') },
    })
    await wrapper.get('.week-picker-toggle').trigger('click')
    expect(wrapper.get('#week-picker-dialog').attributes('open')).toBeDefined()
    const weekOptions = wrapper.findAll('.week-picker-option')
    expect(weekOptions.map((option) => option.text()))
      .toEqual(['Jan 4, 2027', 'Jan 11, 2027'])
    expect(wrapper.find('select').exists()).toBe(false)
    expect(weekOptions[0].attributes('aria-pressed')).toBe('true')
    await wrapper.get('button[aria-label="Select week of Jan 11, 2027"]').trigger('click')

    expect(wrapper.find('.runtime-view').exists()).toBe(false)
    expect(wrapper.get('#week-picker-dialog').attributes('open')).toBeUndefined()
    expect(wrapper.get('.weekly-overview h2').text()).toBe('Long Week')
    expect(store.runtime.actualStartTimes).toEqual({})
    expect(store.runtime.actualEndTimes).toEqual({})
    expect(store.runtime.targetEndTimes).toEqual({})
    expect(store.runtime.completedItemIds).toEqual([])
    expect(store.selectedWeek?.items.filter((item) => item.type === 'assignment'))
      .toHaveLength(4)
    expect(store.importedSchedules[0].weeks[1].items
      .find((item) => item.title === 'Assignment One')?.allottedMinutes).toBe(7)
    expect(wrapper.findAll('.overview-item strong').map((item) => item.text()))
      .toContain('Assignment Two')
    wrapper.unmount()
  })

  it('shows actionable validation errors for an invalid imported part', async () => {
    setActivePinia(createPinia())
    const wrapper = mount(App)
    expect(wrapper.find('input[type="file"]').exists()).toBe(false)
    expect(wrapper.find('#meeting-start-time').exists()).toBe(false)

    const settingsButton = wrapper.findAll('nav[aria-label="Main navigation"] button')
      .find((button) => button.text() === 'Settings')
    if (!settingsButton) {
      throw new Error('Expected the Settings navigation button.')
    }
    await settingsButton.trigger('click')
    expect(wrapper.find('input[type="file"]').exists()).toBe(true)
    expect(wrapper.find('#meeting-start-time').exists()).toBe(true)

    const file = new File([], 'invalid-schedule.json', { type: 'application/json' })
    Object.defineProperty(file, 'text', {
      value: async () => JSON.stringify({
        weeks: [{
          id: 'week-1',
          gems: [{ id: 'g1', time: 5 }],
          ministry: [],
          living: [],
        }],
      }),
    })
    const fileInput = wrapper.get('input[type="file"]')
    Object.defineProperty(fileInput.element, 'files', {
      configurable: true,
      value: [file],
    })

    await fileInput.trigger('change')

    expect(wrapper.get('[role="alert"]').text())
      .toContain('needs a "title" or "reference"')
    expect(useMeetingStore().importedSchedules).toHaveLength(0)
    wrapper.unmount()
  })
})
