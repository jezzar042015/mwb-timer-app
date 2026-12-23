import { storeToRefs } from 'pinia'
import { useMeetingStore } from '../stores/meetingStore'

export function useMeeting() {
  const store = useMeetingStore()
  const {
    configuration,
    runtime,
    selectedWeek,
    scheduledTimeline,
    meetingTotals,
  } = storeToRefs(store)

  return {
    configuration,
    runtime,
    selectedWeek,
    scheduledTimeline,
    meetingTotals,
    resetRuntime: store.resetRuntime,
    startItem: store.startItem,
    finishItem: store.finishItem,
    finishAndAdvance: store.finishAndAdvance,
  }
}
