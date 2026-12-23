import { storeToRefs } from 'pinia'
import { useMeetingStore } from '../stores/meetingStore'

export function useMeeting() {
  const store = useMeetingStore()
  const { configuration, runtime } = storeToRefs(store)

  return {
    configuration,
    runtime,
    resetRuntime: store.resetRuntime,
    startItem: store.startItem,
    finishItem: store.finishItem,
  }
}
