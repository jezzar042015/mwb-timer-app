import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import MeetingConfigurationView from '../components/MeetingConfigurationView.vue'
import { useMeetingStore } from '../stores/meetingStore'

function importDatedWeek() {
  const store = useMeetingStore()
  store.importScheduleJson(JSON.stringify({
    weeks: [{
      id: '2027-01-04',
      date: '2027-01-04',
      title: 'Configuration Test Week',
      gems: [{ id: 'g1', title: 'Spiritual Gems', time: 10 }],
      ministry: [],
      living: [],
    }],
    songs: [999, 998, 997],
  }))
  return store
}

describe('meeting configuration view', () => {
  beforeEach(() => {
    localStorage.clear()
    setActivePinia(createPinia())
  })

  it('updates configuration and recalculates local schedule and estimated durations', async () => {
    const store = useMeetingStore()
    store.updateConfiguration({
      startTime: '19:00',
      timezone: 'UTC',
      songDurationMinutes: 4,
      prayerDurationMinutes: 3,
    })
    importDatedWeek()
    const importedItems = store.importedSchedules[0].weeks[0].items.map((item) => ({
      type: item.type,
      duration: item.allottedMinutes,
    }))
    const wrapper = mount(MeetingConfigurationView)

    await wrapper.get('#meeting-start-time').setValue('18:30')
    expect(store.configuration.startTime).toBe('18:30')
    expect(store.meetingTotals?.expectedEndMs)
      .toBe(Date.parse('2027-01-04T18:59:15.000Z'))

    await wrapper.get('#meeting-timezone').setValue('America/New_York')
    expect(store.configuration.startTime).toBe('18:30')
    expect(store.meetingTotals?.expectedEndMs)
      .toBe(Date.parse('2027-01-04T23:59:15.000Z'))

    await wrapper.get('#song-duration').setValue('6')
    expect(store.configuration.songDurationMinutes).toBe(6)
    expect(store.meetingTotals?.totalPlannedMinutes).toBe(35.25)

    await wrapper.get('#prayer-duration').setValue('2')
    expect(store.configuration.prayerDurationMinutes).toBe(2)
    expect(store.meetingTotals?.totalPlannedMinutes).toBe(33.25)
    expect(store.selectedWeek?.items.filter((item) => item.type === 'song')
      .map((item) => item.allottedMinutes)).toEqual([
        6 + 5 / 60,
        6 + 5 / 60,
        6 + 5 / 60,
      ])
    expect(store.selectedWeek?.items.filter((item) => item.type === 'prayer')
      .map((item) => item.allottedMinutes)).toEqual([2, 2])
    expect(store.importedSchedules[0].weeks[0].items.map((item) => ({
      type: item.type,
      duration: item.allottedMinutes,
    }))).toEqual(importedItems)
    expect(wrapper.findAll('[role="alert"]')).toHaveLength(0)
    wrapper.unmount()
  })

  it('shows invalid timezone input and preserves the last valid configuration', async () => {
    const store = useMeetingStore()
    store.updateConfiguration({
      startTime: '19:00',
      timezone: 'UTC',
      songDurationMinutes: 4,
      prayerDurationMinutes: 3,
    })
    importDatedWeek()
    const wrapper = mount(MeetingConfigurationView)

    await wrapper.get('#meeting-timezone').setValue('not/a-timezone')

    expect(wrapper.get('[role="alert"]').text())
      .toContain('is not valid')
    expect(store.configuration.timezone).toBe('UTC')
    expect(store.meetingTotals?.expectedEndMs)
      .toBe(Date.parse('2027-01-04T19:29:15.000Z'))
    wrapper.unmount()
  })
})
