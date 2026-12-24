<script setup lang="ts">
  import { computed, ref } from 'vue'
  import type { WeeklyMeetingProgram } from '../domain/meeting'
  import {
    calculateMeetingItemStatus,
    type MeetingItemStatus,
    type ScheduledMeetingItem,
  } from '../runtime/meetingRuntime'
  import { useMeetingCountdown } from '../composables/useMeetingCountdown'
  import { useMeetingStore } from '../stores/meetingStore'
  import { formatMeetingTime } from '../domain/timeFormat'
  import { formatMeetingDuration } from '../domain/durationFormat'

  const props = defineProps<{
    week: WeeklyMeetingProgram
    itemId: string
    timeline: ScheduledMeetingItem[] | null
  }>()

  const emit = defineEmits<{
    back: []
    openItem: [itemId: string]
  }>()

  const meetingStore = useMeetingStore()
  const actionError = ref('')
  const actionFeedback = ref('')
  let touchStartX: number | null = null
  let touchStartY: number | null = null
  const itemIndex = computed(() =>
    props.week.items.findIndex((item) => item.id === props.itemId),
  )
  const item = computed(() => props.week.items[itemIndex.value] ?? null)
  const scheduledItem = computed(() =>
    props.timeline?.find((entry) => entry.item.id === props.itemId) ?? null,
  )
  const scheduledEndMs = computed(() =>
    scheduledItem.value?.scheduledEndMs
    ?? meetingStore.runtime.scheduledEndTimes[props.itemId],
  )
  const actualStartMs = computed(() =>
    meetingStore.runtime.actualStartTimes[props.itemId],
  )
  const targetEndMs = computed(() =>
    meetingStore.runtime.targetEndTimes[props.itemId],
  )
  const { nowMs, remainingSeconds } = useMeetingCountdown(() => targetEndMs.value)
  const itemStatus = computed<MeetingItemStatus | null>(() =>
    scheduledEndMs.value === undefined
      ? null
      : calculateMeetingItemStatus(
        props.itemId,
        scheduledEndMs.value,
        meetingStore.runtime,
        nowMs.value,
      ),
  )
  const nextItem = computed(() =>
    itemIndex.value >= 0 ? props.week.items[itemIndex.value + 1] ?? null : null,
  )
  const previousItem = computed(() =>
    itemIndex.value > 0 ? props.week.items[itemIndex.value - 1] ?? null : null,
  )
  const isCompleted = computed(() =>
    meetingStore.runtime.completedItemIds.includes(props.itemId),
  )
  const isActive = computed(() =>
    meetingStore.runtime.isRunning
    && meetingStore.runtime.activeItemId === props.itemId,
  )

  // Open a selected adjacent meeting part.
  const openAdjacentItem = (itemId: string | undefined): void => {
    if (itemId) {
      emit('openItem', itemId)
    }
  }

  // Remember the origin of a single-finger swipe.
  const recordTouchStart = (event: TouchEvent): void => {
    if (event.touches.length !== 1) {
      touchStartX = null
      touchStartY = null
      return
    }
    touchStartX = event.touches[0].clientX
    touchStartY = event.touches[0].clientY
  }

  // Clear swipe state when a touch is cancelled or consumed.
  const resetTouchStart = (): void => {
    touchStartX = null
    touchStartY = null
  }

  // Open the adjacent meeting item after a deliberate horizontal swipe.
  const navigateBySwipe = (event: TouchEvent): void => {
    const touch = event.changedTouches[0]
    if (touchStartX === null || touchStartY === null || !touch) {
      resetTouchStart()
      return
    }

    const horizontalDistance = touch.clientX - touchStartX
    const verticalDistance = touch.clientY - touchStartY
    resetTouchStart()
    if (
      Math.abs(horizontalDistance) < 50
      || Math.abs(horizontalDistance) <= Math.abs(verticalDistance)
    ) {
      return
    }

    const adjacentItem = horizontalDistance < 0 ? nextItem.value : previousItem.value
    if (adjacentItem) {
      emit('openItem', adjacentItem.id)
    }
  }

  // Start timing this meeting item and surface any action error.
  const startItem = (): void => {
    actionError.value = ''
    actionFeedback.value = ''
    if (scheduledEndMs.value === undefined) {
      actionError.value = 'Cannot start this item because its scheduled end time is unavailable.'
      return
    }
    try {
      meetingStore.startItem(props.itemId, scheduledEndMs.value, Date.now())
      actionFeedback.value = 'Timer started.'
    } catch (error) {
      actionError.value = error instanceof Error
        ? error.message
        : 'Could not start this item.'
    }
  }

  // Finish timing this meeting item and surface any action error.
  const finishItem = (): void => {
    actionError.value = ''
    actionFeedback.value = ''
    try {
      meetingStore.finishItem(props.itemId)
      actionFeedback.value = 'Part marked complete.'
    } catch (error) {
      actionError.value = error instanceof Error
        ? error.message
        : 'Could not finish this item.'
    }
  }

  // Undo a mistaken start and surface any action error.
  const undoStartItem = (): void => {
    actionError.value = ''
    actionFeedback.value = ''
    try {
      meetingStore.undoStartItem(props.itemId)
      actionFeedback.value = 'Timer start undone.'
    } catch (error) {
      actionError.value = error instanceof Error
        ? error.message
        : 'Could not undo the item start.'
    }
  }

  // Advance the meeting runtime to the next item.
  const proceedToNextItem = (): void => {
    actionError.value = ''
    actionFeedback.value = ''
    try {
      const nextItemId = meetingStore.proceedToNextItem(props.itemId)
      if (nextItemId) {
        emit('openItem', nextItemId)
      }
    } catch (error) {
      actionError.value = error instanceof Error
        ? error.message
        : 'Could not proceed to the next item.'
    }
  }

  // Format a timestamp in the configured meeting timezone.
  const formatTime = (timestamp: number, includeSeconds = false): string => {
    return formatMeetingTime(
      timestamp,
      meetingStore.configuration.timezone,
      includeSeconds,
    )
  }

  // Include seconds when the item's allotted duration needs precision.
  const formatItemTime = (timestamp: number): string => {
    const allottedMinutes = item.value?.allottedMinutes ?? 0
    return formatTime(
      timestamp,
      !Number.isInteger(allottedMinutes) || timestamp % 60_000 !== 0,
    )
  }

  // Render remaining time as a signed minutes-and-seconds value.
  const formatCountdown = (seconds: number | null): string => {
    if (seconds === null) {
      return '--:--'
    }
    const absoluteSeconds = Math.abs(seconds)
    const minutes = Math.floor(absoluteSeconds / 60)
    const remaining = absoluteSeconds % 60
    return `${seconds < 0 ? '-' : ''}${String(minutes).padStart(2, '0')}:${String(remaining).padStart(2, '0')}`
  }
</script>

<template>
  <section class="runtime-view" @touchstart.passive="recordTouchStart" @touchend.passive="navigateBySwipe"
    @touchcancel="resetTouchStart" :class="{
      'is-chairman-item':
        item?.type === 'openingComments'
        || item?.type === 'concludingComments'
        || item?.type === 'chairmanIntroduction'
        || item?.type === 'chairmanCounsel',
    }" aria-labelledby="runtime-heading">
    <button class="back-button" type="button" @click="$emit('back')">
      Back to weekly overview
    </button>

    <template v-if="item">
      <h2 id="runtime-heading" class="runtime-title">{{ item.title }}</h2>
      <p v-if="item.assignmentNumber !== undefined">
        Assignment {{ item.assignmentNumber }}
      </p>
      <p class="runtime-duration">{{ formatMeetingDuration(item.allottedMinutes) }} allotted</p>
      <p v-if="item.scheduleAdjustment" class="runtime-duration" role="status">
        Adjusted from {{ formatMeetingDuration(item.scheduleAdjustment.originalMinutes) }}
        to fit the 105-minute limit.
      </p>

      <section
        class="countdown-panel"
        :class="{
          'is-overtime': itemStatus === 'overtime',
          'is-ongoing': itemStatus === 'ongoing',
          'is-completed': itemStatus === 'completed',
        }"
        aria-label="Item countdown"
      >
        <span class="countdown-label">Time remaining</span>
        <output aria-label="Time remaining" aria-live="off" data-testid="remaining-time">
          {{ formatCountdown(remainingSeconds) }}
        </output>
        <strong v-if="itemStatus === 'overtime'" class="overtime-label" role="alert">
          Overtime
        </strong>
        <span v-else class="item-status" :data-status="itemStatus ?? 'unavailable'">
          {{ itemStatus ?? 'Status unavailable' }}
        </span>
      </section>

      <div class="runtime-actions">
        <button v-if="actualStartMs === undefined && !isCompleted" class="primary-action" type="button"
          aria-label="Start item" :disabled="scheduledEndMs === undefined" @click="startItem">
          Start
        </button>
        <button v-if="actualStartMs !== undefined && !isCompleted" class="primary-action"
          type="button" aria-label="Finish item"
          @click="finishItem">
          Finish
        </button>
        <button v-if="isActive && actualStartMs !== undefined && !isCompleted" type="button" aria-label="Undo start"
          @click="undoStartItem">
          Undo start
        </button>
        <button v-if="isCompleted && nextItem" class="primary-action"
          type="button" aria-label="Proceed to next item"
          @click="proceedToNextItem">
          Proceed to next item
        </button>
      </div>
      <p v-if="actionFeedback" class="action-feedback" role="status" aria-live="polite">
        {{ actionFeedback }}
      </p>
      <p v-if="actionError" class="action-error" role="alert">{{ actionError }}</p>
      <p v-if="actualStartMs === undefined && scheduledEndMs === undefined" class="action-hint">
        This item cannot be started until a scheduled end time is available.
      </p>

      <div class="timing-details" aria-label="Meeting times">
        <div class="timing-current">
          <span>Current time</span>
          <strong data-testid="current-time">{{ formatTime(nowMs, true) }}</strong>
        </div>
        <div class="timing-group" role="group" aria-label="Scheduled times">
          <h3>Scheduled</h3>
          <dl>
            <div>
              <dt>Start</dt>
              <dd data-testid="scheduled-start">
                {{ scheduledItem ? formatItemTime(scheduledItem.scheduledStartMs) : 'Unavailable' }}
              </dd>
            </div>
            <div>
              <dt>End</dt>
              <dd data-testid="scheduled-end">
                {{ scheduledItem ? formatItemTime(scheduledItem.scheduledEndMs) : 'Unavailable' }}
              </dd>
            </div>
          </dl>
        </div>
        <div class="timing-group" role="group" aria-label="Actual times">
          <h3>Actual</h3>
          <dl>
            <div>
              <dt>Start</dt>
              <dd data-testid="actual-start">
                {{ actualStartMs === undefined ? 'Not started' : formatItemTime(actualStartMs) }}
              </dd>
            </div>
            <div>
              <dt>Target end</dt>
              <dd data-testid="target-end">
                {{ targetEndMs === undefined ? 'Not started' : formatItemTime(targetEndMs) }}
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <nav class="part-navigation" aria-label="Meeting part navigation">
        <button
          type="button"
          :disabled="!previousItem"
          :aria-label="previousItem ? `Previous part: ${previousItem.title}` : 'Previous part (first part)'"
          @click="openAdjacentItem(previousItem?.id)"
        >
          Previous
        </button>
        <span aria-live="polite">Part {{ itemIndex + 1 }} of {{ week.items.length }}</span>
        <button
          type="button"
          :disabled="!nextItem"
          :aria-label="nextItem ? `Next part: ${nextItem.title}` : 'Next part (last part)'"
          @click="openAdjacentItem(nextItem?.id)"
        >
          Next
        </button>
      </nav>

      <section v-if="nextItem" class="next-item" aria-label="Next meeting item">
        <h3>Next item</h3>
        <strong>{{ nextItem.title }}</strong>
        <span>{{ formatMeetingDuration(nextItem.allottedMinutes) }}</span>
      </section>
      <p v-else class="last-item" role="status">This is the final item in the program.</p>
    </template>
    <p v-else role="alert">The selected item is no longer available.</p>
  </section>
</template>

<style scoped>
  .runtime-view
  {
    display: grid;
    justify-items: start;
    gap: 1rem;
    min-width: 0;
    touch-action: pan-y;
  }

  .runtime-view.is-chairman-item
  {
    background: #f2f2f2;
  }

  .runtime-view h2,
  .runtime-view h3,
  .runtime-view p
  {
    margin: 0;
  }

  .runtime-view .runtime-title
  {
    font-weight: 800;
  }

  .back-button
  {
    min-height: 2.75rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid #c9c9c9;
    border-radius: 999px;
    background: white;
    color: #171717;
    font: inherit;
    cursor: pointer;
  }

  .back-button:focus-visible
  {
    outline: 3px solid #171717;
    outline-offset: 2px;
  }

  .runtime-actions
  {
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    width: 100%;
  }

  .part-navigation
  {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
  }

  .part-navigation span
  {
    color: #646464;
    font-size: 0.9rem;
    font-variant-numeric: tabular-nums;
    text-align: center;
  }

  .part-navigation button
  {
    min-height: 2.75rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid #c9c9c9;
    border-radius: 999px;
    background: white;
    color: #171717;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .part-navigation button:last-child
  {
    justify-self: end;
  }

  .part-navigation button:focus-visible
  {
    outline: 3px solid #171717;
    outline-offset: 2px;
  }

  .part-navigation button:disabled
  {
    cursor: not-allowed;
    opacity: 0.5;
  }

  .runtime-actions button
  {
    flex: 1 1 8rem;
    min-width: 7rem;
    min-height: 2.75rem;
    padding: 0.65rem 1rem;
    border: 1px solid #c9c9c9;
    border-radius: 999px;
    background: white;
    color: #171717;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .runtime-actions button:focus-visible
  {
    outline: 3px solid #171717;
    outline-offset: 2px;
  }

  .runtime-actions button:disabled
  {
    cursor: not-allowed;
    opacity: 0.6;
  }

  .runtime-actions .primary-action
  {
    border-color: #171717;
    background: #171717;
    color: white;
  }

  .action-error
  {
    color: #333;
  }

  .action-feedback
  {
    color: #333;
    font-weight: 600;
  }

  .action-hint
  {
    color: #646464;
  }

  .runtime-duration,
  .countdown-panel>span,
  .item-status
  {
    color: #646464;
  }

  .timing-details
  {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
    width: 100%;
  }

  .timing-current,
  .timing-group
  {
    display: grid;
    align-content: start;
    gap: 0.6rem;
    min-width: 0;
    padding: 0.85rem;
    border: 1px solid #dedede;
    border-radius: 0.5rem;
    background: white;
  }

  .timing-current
  {
    grid-column: 1 / -1;
  }

  .timing-current span,
  .timing-group dt
  {
    color: #646464;
    font-size: 0.85rem;
  }

  .timing-current strong
  {
    font-size: 1.2rem;
    font-variant-numeric: tabular-nums;
  }

  .timing-group h3
  {
    font-size: 0.95rem;
  }

  .timing-group dl
  {
    display: grid;
    gap: 0.65rem;
    margin: 0;
  }

  .timing-group dd
  {
    margin: 0.15rem 0 0;
    font-weight: 600;
    overflow-wrap: anywhere;
  }

  @media (min-width: 40rem)
  {
    .timing-details
    {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }

    .timing-current
    {
      grid-column: auto;
    }
  }

  .countdown-panel
  {
    display: grid;
    justify-items: center;
    gap: 0.65rem;
    width: 100%;
    padding: clamp(1.25rem, 6vw, 2.5rem);
    box-sizing: border-box;
    border: 1px solid #dedede;
    border-radius: 0.75rem;
    background: #f4f4f4;
    color: #171717;
    text-align: center;
  }

  .countdown-panel.is-ongoing
  {
    border-color: #777;
    background: #ededed;
  }

  .countdown-panel output
  {
    white-space: nowrap;
    font-size: clamp(3.5rem, 18vw, 7rem);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    line-height: 1.1;
    letter-spacing: -0.04em;
  }

  .countdown-panel.is-overtime
  {
    border: 2px solid #171717;
    background: #e5e5e5;
    color: #171717;
  }

  .countdown-label
  {
    color: #646464;
    font-weight: 600;
  }

  .countdown-panel.is-overtime .countdown-label,
  .overtime-label
  {
    color: #171717;
  }

  .overtime-label
  {
    padding: 0.3rem 0.75rem;
    border-radius: 999px;
    background: #171717;
    color: white;
  }

  .countdown-panel.is-completed
  {
    border-color: #aaa;
    background: #f7f7f7;
  }

  .countdown-panel.is-completed .countdown-label
  {
    color: #171717;
  }

  .item-status
  {
    padding: 0.25rem 0.65rem;
    border-radius: 999px;
    background: #ededed;
    font-size: 0.9rem;
    font-weight: 700;
    text-transform: capitalize;
  }

  .item-status[data-status='ongoing']
  {
    background: #dedede;
    color: #171717;
  }

  .item-status[data-status='completed']
  {
    background: #f5f5f5;
    color: #171717;
  }

  .item-status[data-status='overtime']
  {
    background: #d7d7d7;
    color: #171717;
  }

  .next-item
  {
    display: grid;
    gap: 0.35rem;
    width: 100%;
    padding: 1rem;
    border: 1px solid #dedede;
    border-radius: 0.5rem;
    background: #f4f4f4;
  }

  .next-item span
  {
    color: #646464;
  }

  @media (max-width: 24rem)
  {
    .part-navigation
    {
      gap: 0.4rem;
    }

    .part-navigation button
    {
      padding-right: 0.55rem;
      padding-left: 0.55rem;
    }
  }
</style>
