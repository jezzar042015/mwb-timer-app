import { afterEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import { useMeetingCountdown } from '../composables/useMeetingCountdown'

describe('meeting countdown composable', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('refreshes from the clock and retains the target across remounts', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const targetEndMs = ref<number | null>(10_000)
    const CountdownView = defineComponent({
      setup() {
        return useMeetingCountdown(() => targetEndMs.value)
      },
    })

    const firstView = mount(CountdownView)
    expect(firstView.vm.remainingSeconds).toBe(10)

    vi.advanceTimersByTime(3000)
    await nextTick()
    expect(firstView.vm.remainingSeconds).toBe(7)
    firstView.unmount()

    vi.advanceTimersByTime(2000)
    const remountedView = mount(CountdownView)
    expect(remountedView.vm.remainingSeconds).toBe(5)
    expect(targetEndMs.value).toBe(10_000)
    remountedView.unmount()
  })

  it('returns no countdown when no target end exists', () => {
    vi.useFakeTimers()
    const targetEndMs = ref<number | null>(null)
    const CountdownView = defineComponent({
      setup() {
        return useMeetingCountdown(targetEndMs)
      },
    })

    const wrapper = mount(CountdownView)
    expect(wrapper.vm.remainingSeconds).toBeNull()
    wrapper.unmount()
  })

  it('recalculates from the wall clock after a clock jump', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(0)
    const targetEndMs = ref<number | null>(600_000)
    const CountdownView = defineComponent({
      setup() {
        return useMeetingCountdown(targetEndMs)
      },
    })
    const wrapper = mount(CountdownView)

    expect(wrapper.vm.remainingSeconds).toBe(600)
    vi.setSystemTime(300_000)
    vi.advanceTimersByTime(1000)
    await nextTick()
    expect(wrapper.vm.remainingSeconds).toBe(299)
    expect(targetEndMs.value).toBe(600_000)
    wrapper.unmount()
  })
})
