<script setup lang="ts">
import { computed, ref } from 'vue'
import type {
  MeetingSectionHeading,
  TimedMeetingItem,
  WeeklyMeetingProgram,
} from '../domain/meeting'
import {
  calculateMeetingItemStatus,
  type MeetingDurationSummary,
  type ScheduledMeetingItem,
} from '../runtime/meetingRuntime'
import { useMeetingCountdown } from '../composables/useMeetingCountdown'
import { useMeetingStore } from '../stores/meetingStore'
import { formatMeetingTime } from '../domain/timeFormat'
import { formatMeetingDuration } from '../domain/durationFormat'

const props = defineProps<{
  week: WeeklyMeetingProgram
  timeline: ScheduledMeetingItem[] | null
  totals: MeetingDurationSummary | null
}>()
const emit = defineEmits<{
  selectItem: [itemId: string]
}>()

type OverviewEntry =
  | { kind: 'heading'; key: string; heading: MeetingSectionHeading }
  | {
    kind: 'item'
    key: string
    item: TimedMeetingItem
    scheduledStartMs?: number
    scheduledEndMs?: number
  }

const MAIN_SECTIONS = new Set([
  'Treasures From God\'s Word',
  'Apply Yourself to the Field Ministry',
  'Living as Christians',
])

const meetingStore = useMeetingStore()
const resetConfirmationWeekId = ref<string | null>(null)
const { nowMs } = useMeetingCountdown(() => {
  const activeItemId = meetingStore.runtime.activeItemId
  return activeItemId
    ? meetingStore.runtime.targetEndTimes[activeItemId]
    : null
})

const entries = computed<OverviewEntry[]>(() => {
  const scheduledById = new Map(
    (props.timeline ?? []).map(
      (entry): [string, ScheduledMeetingItem] => [entry.item.id, entry],
    ),
  )
  const result: OverviewEntry[] = []
  let currentSection = ''
  let sectionHeadingOrder = 0

  for (const [index, item] of props.week.items.entries()) {
    if (MAIN_SECTIONS.has(item.section) && item.section !== currentSection) {
      currentSection = item.section
      result.push({
        kind: 'heading',
        key: `section-${sectionHeadingOrder}`,
        heading: {
          id: `section-${sectionHeadingOrder}`,
          type: 'sectionHeading',
          title: currentSection,
          section: currentSection,
          order: item.order,
        },
      })
      sectionHeadingOrder++
    }

    const scheduled = scheduledById.get(item.id)
    result.push({
      kind: 'item',
      key: `${item.id}-${index}`,
      item,
      scheduledStartMs: scheduled?.scheduledStartMs,
      scheduledEndMs: scheduled?.scheduledEndMs,
    })
  }
  return result
})

const isConfirmingReset = computed(() =>
  resetConfirmationWeekId.value === props.week.id,
)

function itemStatus(entry: Extract<OverviewEntry, { kind: 'item' }>) {
  if (entry.scheduledEndMs === undefined) {
    return null
  }
  return calculateMeetingItemStatus(
    entry.item.id,
    entry.scheduledEndMs,
    meetingStore.runtime,
    nowMs.value,
  )
}

function formatTime(timestamp: number, includeSeconds = false): string {
  return formatMeetingTime(
    timestamp,
    meetingStore.configuration.timezone,
    includeSeconds,
  )
}

function formatItemTime(timestamp: number, item: TimedMeetingItem): string {
  return formatTime(
    timestamp,
    !Number.isInteger(item.allottedMinutes) || timestamp % 60_000 !== 0,
  )
}

function confirmWeekReset() {
  if (!isConfirmingReset.value) {
    return
  }
  meetingStore.resetRuntime()
  resetConfirmationWeekId.value = null
}

const limitMessage = computed(() => {
  if (!props.totals) {
    return ''
  }
  if (props.totals.exceedsLimit) {
    return `Over the 105-minute limit by ${formatMeetingDuration(props.totals.discrepancyMinutes)}.`
  }
  if (Math.round(props.totals.remainingMinutes * 60) === 0) {
    return 'Program matches the 105-minute limit.'
  }
  return `${formatMeetingDuration(props.totals.remainingMinutes)} remaining before the 105-minute limit.`
})
</script>

<template>
  <section class="weekly-overview" aria-labelledby="program-heading">
    <div class="overview-heading">
      <h2 id="program-heading">{{ week.title }}</h2>
      <button
        type="button"
        class="reset-week-button"
        :aria-label="`Reset tracking for ${week.title}`"
        @click="resetConfirmationWeekId = week.id"
      >
        Reset week tracking
      </button>
    </div>

    <div
      v-if="isConfirmingReset"
      class="reset-confirmation"
      role="group"
      aria-labelledby="reset-confirmation-heading"
    >
      <p id="reset-confirmation-heading">
        Reset all time tracking for {{ week.title }}? This clears all starts, the active timer,
        and completed status. The imported schedule and settings will stay unchanged.
      </p>
      <div class="reset-confirmation-actions">
        <button
          type="button"
          @click="resetConfirmationWeekId = null"
        >
          Cancel
        </button>
        <button
          type="button"
          class="confirm-reset-button"
          aria-label="Confirm reset tracking"
          @click="confirmWeekReset"
        >
          Reset tracking
        </button>
      </div>
    </div>

    <section
      v-if="totals"
      class="meeting-summary"
      aria-label="Meeting duration summary"
    >
      <dl>
        <div>
          <dt>Planned duration</dt>
          <dd>{{ formatMeetingDuration(totals.totalPlannedMinutes) }}</dd>
        </div>
        <div>
          <dt>Expected meeting end</dt>
          <dd>{{ formatTime(totals.expectedEndMs) }}</dd>
        </div>
        <div>
          <dt>105-minute maximum end</dt>
          <dd>{{ formatTime(totals.maximumEndMs) }}</dd>
        </div>
      </dl>
      <p :class="{ 'limit-warning': totals.exceedsLimit }" :role="totals.exceedsLimit ? 'alert' : 'status'">
        {{ limitMessage }}
      </p>
    </section>

    <p v-else class="schedule-unavailable" role="status">
      Scheduled times and meeting totals are unavailable because this week has no usable calendar date.
    </p>

    <ol class="overview-list">
      <li
        v-for="entry in entries"
        :key="entry.key"
        :class="[
          entry.kind === 'heading' ? 'overview-section-heading' : 'overview-item',
          {
            'is-chairman-item':
              entry.kind === 'item'
              && (
                entry.item.type === 'openingComments'
                || entry.item.type === 'concludingComments'
                || entry.item.type === 'chairmanIntroduction'
                || entry.item.type === 'chairmanCounsel'
              ),
            'is-running':
              entry.kind === 'item'
              && meetingStore.runtime.isRunning
              && meetingStore.runtime.activeItemId === entry.item.id,
          },
        ]"
        :data-running="
          entry.kind === 'item'
          && meetingStore.runtime.isRunning
          && meetingStore.runtime.activeItemId === entry.item.id
        "
      >
        <h3 v-if="entry.kind === 'heading'">{{ entry.heading.title }}</h3>
        <template v-else>
          <button
            type="button"
            class="item-select"
            :aria-label="`Open runtime view for ${entry.item.title}`"
            @click="emit('selectItem', entry.item.id)"
          >
            <div class="item-main">
              <strong>{{ entry.item.title }}</strong>
              <span class="item-duration">{{ formatMeetingDuration(entry.item.allottedMinutes) }}</span>
              <span v-if="entry.item.scheduleAdjustment" class="duration-adjustment">
                Adjusted from {{ formatMeetingDuration(entry.item.scheduleAdjustment.originalMinutes) }}
                to fit the 105-minute limit
              </span>
            </div>
            <span v-if="entry.scheduledStartMs !== undefined && entry.scheduledEndMs !== undefined" class="item-schedule">
              {{ formatItemTime(entry.scheduledStartMs, entry.item) }}
              – {{ formatItemTime(entry.scheduledEndMs, entry.item) }}
            </span>
            <span v-else class="item-schedule">Scheduled time unavailable</span>
            <span
              v-if="itemStatus(entry)"
              class="item-status"
              :data-status="itemStatus(entry)"
            >
              {{ itemStatus(entry) }}
            </span>
            <span v-else class="item-status">Status unavailable</span>
            <span v-if="entry.item.songNumber" class="song-number">
              Song {{ entry.item.songNumber }}
            </span>
          </button>
        </template>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.weekly-overview {
  display: grid;
  gap: 1rem;
}

.overview-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
}

.weekly-overview h2,
.weekly-overview h3,
.weekly-overview p {
  margin: 0;
}

.meeting-summary {
  padding: 1rem;
  border: 1px solid #dce1e8;
  border-radius: 0.5rem;
  background: #f7f8fa;
}

.meeting-summary dl {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
  gap: 0.75rem;
  margin: 0;
}

.meeting-summary dt {
  color: #5d6675;
  font-size: 0.85rem;
}

.meeting-summary dd {
  margin: 0.25rem 0 0;
  font-weight: 700;
}

.meeting-summary p {
  margin-top: 0.75rem;
  font-weight: 600;
}

.limit-warning {
  color: #b42318;
}

.schedule-unavailable {
  color: #5d6675;
}

.overview-list {
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
}

.overview-section-heading {
  padding: 0.9rem 0 0.45rem;
  border-bottom: 2px solid #dce1e8;
  color: #243b53;
}

.overview-item {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.35rem 1rem;
  padding: 0.8rem 0;
  border-bottom: 1px solid #edf0f4;
}

.overview-item.is-chairman-item {
  border-left: 3px solid #d6dfec;
  background: #f5f7fb;
}

.overview-item.is-running {
  border-left: 4px solid #2563eb;
  background: #eff6ff;
}

.reset-week-button,
.reset-confirmation-actions button {
  min-height: 2.75rem;
  padding: 0.5rem 0.75rem;
  border: 1px solid #aeb8c5;
  border-radius: 0.35rem;
  background: white;
  color: #172033;
  font: inherit;
  cursor: pointer;
}

.reset-week-button,
.confirm-reset-button {
  border-color: #b42318;
  color: #b42318;
}

.reset-confirmation {
  display: grid;
  gap: 0.75rem;
  padding: 0.85rem;
  border: 1px solid #e6b5b1;
  border-radius: 0.5rem;
  background: #fff8f7;
}

.reset-confirmation-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.reset-week-button:focus-visible,
.reset-confirmation-actions button:focus-visible {
  outline: 3px solid #2563eb;
  outline-offset: 2px;
}

.item-select {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 0.35rem 1rem;
  width: 100%;
  min-height: 2.75rem;
  padding: 0.25rem 0.5rem;
  border: 0;
  border-radius: 0.25rem;
  background: transparent;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.item-select:focus-visible {
  outline: 3px solid #2563eb;
  outline-offset: 2px;
}

.item-main {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem;
}

.item-duration,
.item-schedule,
.item-status,
.song-number,
.duration-adjustment {
  color: #5d6675;
  font-size: 0.9rem;
}

.item-schedule,
.item-status,
.song-number {
  grid-column: 1 / -1;
}

.item-status {
  text-transform: capitalize;
}

.item-status[data-status='overtime'] {
  color: #b42318;
  font-weight: 700;
}

@media (min-width: 40rem) {
  .overview-item {
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
  }

  .item-select {
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
  }

  .item-schedule,
  .item-status,
  .song-number {
    grid-column: auto;
  }
}
</style>
