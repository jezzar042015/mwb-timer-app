import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import App from '../App.vue'
import { useMeetingStore } from '../stores/meetingStore'

describe('app item navigation', () => {
  beforeEach(() => {
    localStorage.clear()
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

    await wrapper.get('nav[aria-label="Main navigation"] button:nth-child(2)')
      .trigger('click')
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
