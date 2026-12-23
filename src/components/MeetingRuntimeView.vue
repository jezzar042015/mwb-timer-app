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
const isCompleted = computed(() =>
  meetingStore.runtime.completedItemIds.includes(props.itemId),
)
const isActive = computed(() =>
  meetingStore.runtime.isRunning
  && meetingStore.runtime.activeItemId === props.itemId,
)

function startItem() {
  actionError.value = ''
  if (scheduledEndMs.value === undefined) {
    actionError.value = 'Cannot start this item because its scheduled end time is unavailable.'
    return
  }
  try {
    meetingStore.startItem(props.itemId, scheduledEndMs.value, Date.now())
  } catch (error) {
    actionError.value = error instanceof Error
      ? error.message
      : 'Could not start this item.'
  }
}

function finishItem() {
  actionError.value = ''
  try {
    meetingStore.finishItem(props.itemId)
  } catch (error) {
    actionError.value = error instanceof Error
      ? error.message
      : 'Could not finish this item.'
  }
}

function undoStartItem() {
  actionError.value = ''
  try {
    meetingStore.undoStartItem(props.itemId)
  } catch (error) {
    actionError.value = error instanceof Error
      ? error.message
      : 'Could not undo the item start.'
  }
}

function proceedToNextItem() {
  actionError.value = ''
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

function formatTime(timestamp: number, includeSeconds = false): string {
  return formatMeetingTime(
    timestamp,
    meetingStore.configuration.timezone,
    includeSeconds,
  )
}

function formatItemTime(timestamp: number): string {
  const allottedMinutes = item.value?.allottedMinutes ?? 0
  return formatTime(
    timestamp,
    !Number.isInteger(allottedMinutes) || timestamp % 60_000 !== 0,
  )
}

function formatCountdown(seconds: number | null): string {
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
  <section
    class="runtime-view"
    :class="{
      'is-chairman-item':
        item?.type === 'openingComments'
        || item?.type === 'concludingComments'
        || item?.type === 'chairmanIntroduction'
        || item?.type === 'chairmanCounsel',
    }"
    aria-labelledby="runtime-heading"
  >
    <button class="back-button" type="button" @click="$emit('back')">
      Back to weekly overview
    </button>

    <template v-if="item">
      <h2 id="runtime-heading">{{ item.title }}</h2>
      <p v-if="item.assignmentNumber !== undefined">
        Assignment {{ item.assignmentNumber }}
      </p>
      <p class="runtime-duration">{{ formatMeetingDuration(item.allottedMinutes) }} allotted</p>
      <p v-if="item.scheduleAdjustment" class="runtime-duration" role="status">
        Adjusted from {{ formatMeetingDuration(item.scheduleAdjustment.originalMinutes) }}
        to fit the 105-minute limit.
      </p>

      <dl class="timing-details">
        <div>
          <dt>Current time</dt>
          <dd data-testid="current-time">{{ formatTime(nowMs, true) }}</dd>
        </div>
        <div>
          <dt>Scheduled start</dt>
          <dd data-testid="scheduled-start">
            {{ scheduledItem ? formatItemTime(scheduledItem.scheduledStartMs) : 'Unavailable' }}
          </dd>
        </div>
        <div>
          <dt>Scheduled end</dt>
          <dd data-testid="scheduled-end">
            {{ scheduledItem ? formatItemTime(scheduledItem.scheduledEndMs) : 'Unavailable' }}
          </dd>
        </div>
        <div>
          <dt>Actual start</dt>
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

      <section
        class="countdown-panel"
        :class="{ 'is-overtime': itemStatus === 'overtime' }"
        aria-label="Item countdown"
      >
        <span>Remaining time</span>
        <output aria-label="Time remaining" data-testid="remaining-time">
          {{ formatCountdown(remainingSeconds) }}
        </output>
        <strong
          v-if="itemStatus === 'overtime'"
          class="overtime-label"
          role="alert"
        >
          Overtime
        </strong>
        <span v-else class="item-status" :data-status="itemStatus ?? 'unavailable'">
          {{ itemStatus ?? 'Status unavailable' }}
        </span>
      </section>

      <div class="runtime-actions">
        <button
          v-if="actualStartMs === undefined && !isCompleted"
          class="primary-action"
          type="button"
          aria-label="Start item"
          :disabled="scheduledEndMs === undefined"
          @click="startItem"
        >
          Start
        </button>
        <button
          v-if="actualStartMs !== undefined && !isCompleted"
          type="button"
          aria-label="Finish item"
          @click="finishItem"
        >
          Finish
        </button>
        <button
          v-if="isActive && actualStartMs !== undefined && !isCompleted"
          type="button"
          aria-label="Undo start"
          @click="undoStartItem"
        >
          Undo start
        </button>
        <button
          v-if="isCompleted && nextItem"
          type="button"
          aria-label="Proceed to next item"
          @click="proceedToNextItem"
        >
          Proceed to next item
        </button>
      </div>
      <p v-if="actionError" class="action-error" role="alert">{{ actionError }}</p>
      <p
        v-if="actualStartMs === undefined && scheduledEndMs === undefined"
        class="action-hint"
      >
        This item cannot be started until a scheduled end time is available.
      </p>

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
.runtime-view {
  display: grid;
  justify-items: start;
  gap: 1rem;
}

.runtime-view.is-chairman-item {
  background: #f5f7fb;
}

.runtime-view h2,
.runtime-view h3,
.runtime-view p {
  margin: 0;
}

.back-button {
  min-height: 2.75rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid #aeb8c5;
  border-radius: 0.4rem;
  background: white;
  color: #172033;
  font: inherit;
  cursor: pointer;
}

.back-button:focus-visible {
  outline: 3px solid #2563eb;
  outline-offset: 2px;
}

.runtime-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  width: 100%;
}

.runtime-actions button {
  min-width: 7rem;
  min-height: 2.75rem;
  padding: 0.65rem 1rem;
  border: 1px solid #aeb8c5;
  border-radius: 0.4rem;
  background: white;
  color: #172033;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.runtime-actions button:focus-visible {
  outline: 3px solid #2563eb;
  outline-offset: 2px;
}

.runtime-actions button:disabled {
  cursor: not-allowed;
  opacity: 0.6;
}

.runtime-actions .primary-action {
  border-color: #1d4ed8;
  background: #1d4ed8;
  color: white;
}

.action-error {
  color: #b42318;
}

.action-hint {
  color: #5d6675;
}

.runtime-duration,
.timing-details dt,
.countdown-panel > span,
.item-status {
  color: #5d6675;
}

.timing-details {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
  gap: 0.75rem 1rem;
  width: 100%;
  margin: 0;
}

.timing-details dt {
  font-size: 0.85rem;
}

.timing-details dd {
  margin: 0.25rem 0 0;
  font-weight: 600;
}

.countdown-panel {
  display: grid;
  justify-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: clamp(1rem, 5vw, 2rem);
  box-sizing: border-box;
  border: 1px solid #dce1e8;
  border-radius: 0.75rem;
  background: #f7f8fa;
}

.countdown-panel output {
  font-size: clamp(3rem, 15vw, 6rem);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  line-height: 1.1;
}

.countdown-panel.is-overtime {
  border-color: #b42318;
  background: #fef3f2;
  color: #b42318;
}

.countdown-panel.is-overtime > span,
.overtime-label {
  color: #b42318;
}

.next-item {
  display: grid;
  gap: 0.35rem;
  width: 100%;
  padding: 1rem;
  border: 1px solid #dce1e8;
  border-radius: 0.5rem;
  background: #f7f8fa;
}

.next-item span {
  color: #5d6675;
}
</style>
