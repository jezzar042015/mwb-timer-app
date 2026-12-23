import {
  computed,
  onMounted,
  onUnmounted,
  ref,
  toValue,
  type MaybeRefOrGetter,
} from 'vue'
import { calculateRemainingSeconds } from '../runtime/meetingRuntime'

const DISPLAY_REFRESH_INTERVAL_MS = 1000

export function useMeetingCountdown(
  targetEndMs: MaybeRefOrGetter<number | null | undefined>,
) {
  const nowMs = ref(Date.now())
  const remainingSeconds = computed(() => {
    const target = toValue(targetEndMs)
    return target === null || target === undefined
      ? null
      : calculateRemainingSeconds(target, nowMs.value)
  })

  let intervalId: ReturnType<typeof setInterval> | undefined
  onMounted(() => {
    nowMs.value = Date.now()
    intervalId = setInterval(() => {
      nowMs.value = Date.now()
    }, DISPLAY_REFRESH_INTERVAL_MS)
  })
  onUnmounted(() => {
    if (intervalId !== undefined) {
      clearInterval(intervalId)
    }
  })

  return {
    nowMs,
    remainingSeconds,
  }
}
