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
  const resetConfirmationOpen = ref(false)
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
  const actualElapsedSeconds = computed(() =>
    actualStartMs.value === undefined
      ? null
      : Math.max(0, Math.floor((nowMs.value - actualStartMs.value) / 1000)),
  )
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
  const actualDurationSeconds = computed(() => {
    const actualStartMs = meetingStore.runtime.actualStartTimes[props.itemId]
    const actualEndMs = meetingStore.runtime.actualEndTimes[props.itemId]
    return actualStartMs === undefined || actualEndMs === undefined
      ? null
      : Math.max(0, (actualEndMs - actualStartMs) / 1000)
  })
  const isActive = computed(() =>
    meetingStore.runtime.isRunning
    && meetingStore.runtime.activeItemId === props.itemId,
  )
  const isAnotherItemRunning = computed(() =>
    meetingStore.runtime.isRunning
    && meetingStore.runtime.activeItemId !== props.itemId,
  )
  const nextScheduledEndMs = computed(() =>
    nextItem.value
      ? props.timeline?.find((entry) => entry.item.id === nextItem.value?.id)
        ?.scheduledEndMs
      : undefined,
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

  // Stop the current timer by marking this meeting part complete.
  const stopItem = (): void => {
    actionError.value = ''
    actionFeedback.value = ''
    try {
      meetingStore.finishItem(props.itemId)
      actionFeedback.value = 'Part finished. Start the next part or continue this one.'
    } catch (error) {
      actionError.value = error instanceof Error
        ? error.message
        : 'Could not stop this item.'
    }
  }

  // Ask before clearing the current item's recorded start time.
  const requestItemReset = (): void => {
    actionError.value = ''
    actionFeedback.value = ''
    resetConfirmationOpen.value = true
  }

  // Close the current item's reset confirmation.
  const cancelItemReset = (): void => {
    resetConfirmationOpen.value = false
  }

  // Clear the current item's timing after confirmation.
  const confirmItemReset = (): void => {
    actionError.value = ''
    actionFeedback.value = ''
    try {
      meetingStore.undoStartItem(props.itemId)
      resetConfirmationOpen.value = false
      actionFeedback.value = 'Timer reset.'
    } catch (error) {
      actionError.value = error instanceof Error
        ? error.message
        : 'Could not reset this item.'
    }
  }

  // Resume a just-finished part if Stop was tapped by mistake.
  const resumeItem = (): void => {
    actionError.value = ''
    actionFeedback.value = ''
    try {
      meetingStore.resumeItem(props.itemId)
      actionFeedback.value = 'Timer continued.'
    } catch (error) {
      actionError.value = error instanceof Error
        ? error.message
        : 'Could not continue this item.'
    }
  }

  // Start the next scheduled part after finishing the current one.
  const startNextItem = (): void => {
    actionError.value = ''
    actionFeedback.value = ''
    if (nextScheduledEndMs.value === undefined) {
      actionError.value = 'Cannot start the next item because its scheduled end time is unavailable.'
      return
    }
    try {
      const nextItemId = meetingStore.proceedToNextItem(props.itemId)
      if (nextItemId) {
        meetingStore.startItem(nextItemId, nextScheduledEndMs.value, Date.now())
        emit('openItem', nextItemId)
      }
    } catch (error) {
      actionError.value = error instanceof Error
        ? error.message
        : 'Could not start the next item.'
    }
  }

  // Format a timestamp in the configured meeting timezone.
  const formatTime = (timestamp: number, includeSeconds = false): string => {
    return formatMeetingTime(
      timestamp,
      meetingStore.configuration.timezone,
      includeSeconds,
      false,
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

  // Keep the completed duration compact for the runtime panel.
  const formatActualDuration = (seconds: number): string => {
    const wholeMinutes = Math.floor(seconds / 60)
    const remainingSeconds = Math.round(seconds % 60)
    if (wholeMinutes === 0) {
      return `${remainingSeconds}s`
    }
    return remainingSeconds === 0
      ? `${wholeMinutes}m`
      : `${wholeMinutes}m ${remainingSeconds}s`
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
        <span class="countdown-label">{{ isCompleted ? 'Actual time used' : 'Time remaining' }}</span>
        <output
          :class="{ 'actual-duration': isCompleted }"
          :aria-label="isCompleted ? 'Actual time used' : 'Time remaining'"
          aria-live="off"
          data-testid="remaining-time"
        >
          {{ isCompleted
            ? actualDurationSeconds === null
              ? 'Not recorded'
              : formatActualDuration(actualDurationSeconds)
            : formatCountdown(remainingSeconds) }}
        </output>
        <strong v-if="itemStatus === 'overtime'" class="overtime-label" role="alert">
          Overtime
        </strong>
        <span v-else class="item-status" :data-status="itemStatus ?? 'unavailable'">
          {{ itemStatus ?? 'Status unavailable' }}
        </span>
      </section>

      <div class="runtime-actions" role="group" aria-label="Meeting part controls">
        <button
          class="runtime-control"
          type="button"
          :disabled="!previousItem"
          :aria-label="previousItem ? `Previous part: ${previousItem.title}` : 'Previous part (first part)'"
          title="Previous part"
          @click="openAdjacentItem(previousItem?.id)"
        >
          <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>

        <button
          v-if="actualStartMs === undefined && !isCompleted"
          class="runtime-control runtime-control-primary"
          type="button"
          aria-label="Start item"
          title="Start item"
          :disabled="scheduledEndMs === undefined || isAnotherItemRunning"
          @click="startItem"
        >
          <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
            <path d="M8 5v14l11-7Z" fill="currentColor" stroke="none" />
          </svg>
        </button>

        <template v-if="isActive && actualStartMs !== undefined && !isCompleted">
          <button
            class="runtime-control runtime-control-primary"
            type="button"
            aria-label="Stop item"
            title="Stop item"
            @click="stopItem"
          >
            <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
              <rect x="7" y="7" width="10" height="10" rx="1" />
            </svg>
          </button>
          <button
            class="runtime-control"
            type="button"
            aria-label="Reset current item"
            title="Reset current item"
            @click="requestItemReset"
          >
            <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
              <path d="M20 7v5h-5" />
              <path d="M19 12a7 7 0 1 1-2-4.9L20 12" />
            </svg>
          </button>
        </template>

        <template v-if="isCompleted && !isAnotherItemRunning">
          <button
            v-if="nextItem"
            class="runtime-control runtime-control-primary"
            type="button"
            aria-label="Start next item"
            title="Start next item"
            :disabled="nextScheduledEndMs === undefined"
            @click="startNextItem"
          >
            <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
              <path d="M5 5v14l10-7Z" fill="currentColor" stroke="none" />
              <path d="M19 5v14" />
            </svg>
          </button>
          <button
            class="runtime-control"
            type="button"
            aria-label="Continue current item"
            title="Continue current item"
            @click="resumeItem"
          >
            <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
              <path d="M8 5v14l11-7Z" fill="currentColor" stroke="none" />
            </svg>
          </button>
        </template>

        <button
          class="runtime-control"
          type="button"
          :disabled="!nextItem"
          :aria-label="nextItem ? `Next part: ${nextItem.title}` : 'Next part (last part)'"
          title="Next part"
          @click="openAdjacentItem(nextItem?.id)"
        >
          <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
      </div>
      <p class="part-count" aria-live="polite">Part {{ itemIndex + 1 }} of {{ week.items.length }}</p>

      <div
        v-if="resetConfirmationOpen"
        class="reset-confirmation"
        role="group"
        aria-labelledby="reset-current-heading"
        aria-describedby="reset-current-description"
      >
        <h3 id="reset-current-heading">Reset this timer?</h3>
        <p id="reset-current-description">
          This clears the current part's start time so it can be started again.
        </p>
        <div class="reset-confirmation-actions">
          <button type="button" aria-label="Cancel timer reset" @click="cancelItemReset">
            Cancel
          </button>
          <button
            type="button"
            class="confirm-reset-button"
            aria-label="Confirm timer reset"
            @click="confirmItemReset"
          >
            Reset timer
          </button>
        </div>
      </div>

      <p v-if="actionFeedback" class="action-feedback" role="status" aria-live="polite">
        {{ actionFeedback }}
      </p>
      <p v-if="actionError" class="action-error" role="alert">{{ actionError }}</p>
      <p v-if="isAnotherItemRunning" class="action-hint" role="status">
        Another meeting part is currently running.
      </p>
      <p v-if="actualStartMs === undefined && scheduledEndMs === undefined" class="action-hint">
        This item cannot be started until a scheduled end time is available.
      </p>

      <div class="timing-details" aria-label="Meeting times">
        <div class="timing-current">
          <div class="timing-current-value">
            <span>Current time</span>
            <strong data-testid="current-time">{{ formatTime(nowMs, true) }}</strong>
          </div>
          <div v-if="isActive && actualElapsedSeconds !== null" class="timing-current-value">
            <span>Actual time used</span>
            <strong data-testid="actual-time-used">{{ formatActualDuration(actualElapsedSeconds) }}</strong>
          </div>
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
    align-items: center;
    justify-content: space-between;
    gap: clamp(0.25rem, 2vw, 0.6rem);
    width: 100%;
  }

  .runtime-control
  {
    display: grid;
    flex: 0 0 2.75rem;
    width: 2.75rem;
    height: 2.75rem;
    padding: 0;
    border: 1px solid #c9c9c9;
    border-radius: 50%;
    background: white;
    color: #171717;
    place-items: center;
    cursor: pointer;
  }

  .runtime-control svg
  {
    width: 1.35rem;
    height: 1.35rem;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 2;
  }

  .runtime-control:focus-visible,
  .reset-confirmation-actions button:focus-visible
  {
    outline: 3px solid #171717;
    outline-offset: 2px;
  }

  .runtime-control:disabled
  {
    cursor: not-allowed;
    opacity: 0.4;
  }

  .runtime-control-primary
  {
    border-color: #171717;
    background: #171717;
    color: white;
  }

  .part-count
  {
    justify-self: center;
    color: #646464;
    font-size: 0.85rem;
    font-variant-numeric: tabular-nums;
  }

  .reset-confirmation
  {
    display: grid;
    gap: 0.75rem;
    width: 100%;
    box-sizing: border-box;
    padding: 0.85rem;
    border: 1px solid #c9c9c9;
    border-radius: 0.85rem;
    background: #f1f1f1;
  }

  .reset-confirmation h3,
  .reset-confirmation p
  {
    margin: 0;
  }

  .reset-confirmation h3
  {
    font-size: 1rem;
  }

  .reset-confirmation p
  {
    line-height: 1.5;
  }

  .reset-confirmation-actions
  {
    display: flex;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .reset-confirmation-actions button
  {
    min-height: 2.75rem;
    padding: 0.5rem 0.85rem;
    border: 1px solid #c9c9c9;
    border-radius: 999px;
    background: white;
    color: #171717;
    font: inherit;
    cursor: pointer;
  }

  .reset-confirmation-actions .confirm-reset-button
  {
    border-color: #171717;
    background: #171717;
    color: white;
    font-weight: 700;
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
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-items: center;
    grid-column: 1 / -1;
  }

  .timing-current-value
  {
    display: grid;
    gap: 0.6rem;
    min-width: 0;
  }

  .timing-current-value span,
  .timing-group dt
  {
    color: #646464;
    font-size: 0.85rem;
  }

  .timing-current-value strong
  {
    font-size: 1.2rem;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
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

  .countdown-panel output.actual-duration
  {
    font-size: clamp(2.5rem, 12vw, 4rem);
    letter-spacing: -0.02em;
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
    .runtime-control
    {
      flex-basis: 2.5rem;
      width: 2.5rem;
      height: 2.5rem;
    }
  }
</style>
