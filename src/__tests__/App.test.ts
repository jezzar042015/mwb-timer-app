import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import App from '../App.vue'
import { useMeetingStore } from '../stores/meetingStore'

describe('app item navigation', () => {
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
      .toContain('Midweek Song')

    await wrapper.get('.back-button').trigger('click')
    expect(wrapper.find('.runtime-view').exists()).toBe(false)
    expect(wrapper.find('.weekly-overview').exists()).toBe(true)

    await wrapper.get('button[aria-label="Open runtime view for Closing Prayer"]').trigger('click')
    expect(wrapper.get('.last-item').text())
      .toBe('This is the final item in the program.')
    wrapper.unmount()
  })
})
