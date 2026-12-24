<script setup lang="ts">
import { computed } from 'vue'
import type { TimedMeetingItem, WeeklyMeetingProgram } from '../domain/meeting'
import { formatMeetingDuration } from '../domain/durationFormat'
import { formatMeetingTime } from '../domain/timeFormat'
import { useMeetingCountdown } from '../composables/useMeetingCountdown'
import { useMeetingStore } from '../stores/meetingStore'
import type { ScheduledMeetingItem } from '../runtime/meetingRuntime'

const props = defineProps<{
  week: WeeklyMeetingProgram
  timeline: ScheduledMeetingItem[] | null
}>()

const meetingStore = useMeetingStore()
const { nowMs } = useMeetingCountdown(() => null)
const scheduledItemsById = computed(() =>
  new Map((props.timeline ?? []).map((entry) => [entry.item.id, entry])),
)

const reportItems = computed(() => props.week.items.map((item) => {
  const scheduled = scheduledItemsById.value.get(item.id)
  const actualStartMs = meetingStore.runtime.actualStartTimes[item.id]
  const actualEndMs = meetingStore.runtime.actualEndTimes[item.id]
  let actualSeconds: number | null = null

  if (actualStartMs !== undefined) {
    if (actualEndMs !== undefined) {
      actualSeconds = (actualEndMs - actualStartMs) / 1000
    } else if (
      meetingStore.runtime.isRunning
      && meetingStore.runtime.activeItemId === item.id
    ) {
      actualSeconds = (nowMs.value - actualStartMs) / 1000
    }
  }

  return {
    item,
    plannedSeconds: item.allottedMinutes * 60,
    actualSeconds: actualSeconds === null ? null : Math.max(0, actualSeconds),
    actualStartMs,
    scheduledStartMs: scheduled?.scheduledStartMs,
    scheduledEndMs: scheduled?.scheduledEndMs,
  }
}))

const plannedTotalSeconds = computed(() =>
  reportItems.value.reduce((total, entry) => total + entry.plannedSeconds, 0),
)
const actualTotalSeconds = computed(() => {
  const recordedItems = reportItems.value.filter((entry) => entry.actualSeconds !== null)
  return recordedItems.length === 0
    ? null
    : recordedItems.reduce((total, entry) => total + (entry.actualSeconds ?? 0), 0)
})
const maxDurationSeconds = computed(() =>
  Math.max(
    1,
    ...reportItems.value.flatMap((entry) => [
      entry.plannedSeconds,
      entry.actualSeconds ?? 0,
    ]),
  ),
)

// Format measured seconds using the app's consistent duration labels.
const formatDuration = (seconds: number | null): string =>
  seconds === null ? 'Not recorded' : formatMeetingDuration(seconds / 60)

// Format scheduled boundaries with seconds when a part has fractional minutes.
const formatItemTime = (timestamp: number, item: TimedMeetingItem): string =>
  formatMeetingTime(
    timestamp,
    meetingStore.configuration.timezone,
    !Number.isInteger(item.allottedMinutes) || timestamp % 60_000 !== 0,
    false,
  )

// Scale all bars against the same maximum so durations remain comparable.
const barHeightPercent = (seconds: number | null): number =>
  seconds === null ? 0 : Math.min(100, (seconds / maxDurationSeconds.value) * 100)

// Explain whether an actual duration is running, recorded, or unavailable.
const actualStatus = (entry: typeof reportItems.value[number]): string => {
  if (entry.actualSeconds === null) {
    return entry.actualStartMs === undefined ? 'Not started' : 'Not recorded'
  }
  return meetingStore.runtime.isRunning
    && meetingStore.runtime.activeItemId === entry.item.id
    ? 'In progress'
    : 'Recorded'
}
</script>

<template>
  <section class="meeting-report" aria-labelledby="report-heading">
    <header class="report-header">
      <h2 id="report-heading">Runtime report</h2>
      <p>{{ week.title }}</p>
      <p class="report-description">
        Compare planned and actual time for each meeting part. Actual time is recorded when a part is finished;
        the active part shows elapsed time.
      </p>
    </header>

    <dl class="report-totals" aria-label="Runtime totals">
      <div>
        <dt>Planned total</dt>
        <dd>{{ formatDuration(plannedTotalSeconds) }}</dd>
      </div>
      <div>
        <dt>Actual total</dt>
        <dd>{{ formatDuration(actualTotalSeconds) }}</dd>
      </div>
    </dl>

    <div class="report-legend" aria-label="Chart legend">
      <span><i class="planned-swatch" aria-hidden="true"></i> Planned</span>
      <span><i class="actual-swatch" aria-hidden="true"></i> Actual</span>
    </div>

    <ol v-if="reportItems.length" class="report-list">
      <li
        v-for="entry in reportItems"
        :key="entry.item.id"
        class="report-row"
        :data-item-id="entry.item.id"
      >
        <div class="report-item">
          <strong>{{ entry.item.title }}</strong>
          <span v-if="entry.scheduledStartMs !== undefined && entry.scheduledEndMs !== undefined">
            {{ formatItemTime(entry.scheduledStartMs, entry.item) }}
            – {{ formatItemTime(entry.scheduledEndMs, entry.item) }}
          </span>
          <span v-else>Scheduled time unavailable</span>
        </div>

        <div class="runtime-comparison" :aria-label="`Runtime comparison for ${entry.item.title}`">
          <div class="runtime-measure">
            <span class="measure-value">{{ formatDuration(entry.plannedSeconds) }}</span>
            <div
              class="measure-track"
              role="img"
              :aria-label="`Planned runtime: ${formatDuration(entry.plannedSeconds)}`"
            >
              <span
                class="measure-fill planned-fill"
                :style="{ height: `${barHeightPercent(entry.plannedSeconds)}%` }"
              ></span>
            </div>
            <span class="measure-label">Planned</span>
          </div>

          <div class="runtime-measure">
            <span class="measure-value">{{ formatDuration(entry.actualSeconds) }}</span>
            <div
              class="measure-track"
              role="img"
              :aria-label="`Actual runtime: ${formatDuration(entry.actualSeconds)}`"
            >
              <span
                v-if="entry.actualSeconds !== null"
                class="measure-fill actual-fill"
                :style="{ height: `${barHeightPercent(entry.actualSeconds)}%` }"
              ></span>
            </div>
            <span class="measure-label">Actual</span>
            <span class="measure-status">{{ actualStatus(entry) }}</span>
          </div>
        </div>
      </li>
    </ol>
    <p v-else class="report-empty" role="status">This week has no meeting parts to report.</p>
  </section>
</template>

<style scoped>
.meeting-report {
  display: grid;
  gap: 1rem;
}

.report-header {
  display: grid;
  gap: 0.4rem;
}

.report-header h2,
.report-header p {
  margin: 0;
}

.report-description {
  color: #646464;
  line-height: 1.45;
}

.report-totals {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
  margin: 0;
}

.report-totals > div {
  padding: 0.75rem;
  border: 1px solid #dedede;
  border-radius: 0.85rem;
  background: #f8f8f8;
}

.report-totals dt {
  color: #646464;
  font-size: 0.85rem;
}

.report-totals dd {
  margin: 0.25rem 0 0;
  font-weight: 700;
}

.report-legend {
  display: flex;
  flex-wrap: wrap;
  gap: 1rem;
  color: #646464;
  font-size: 0.9rem;
}

.report-legend span {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.report-legend i {
  width: 0.75rem;
  height: 0.75rem;
  border-radius: 0.2rem;
}

.planned-swatch,
.planned-fill {
  background: #397b8a;
}

.actual-swatch,
.actual-fill {
  background: #a67500;
}

.report-list {
  display: grid;
  gap: 0.75rem;
  margin: 0;
  padding: 0;
  list-style: none;
}

.report-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.5rem;
  padding: 0.75rem;
  border: 1px solid #e2e2e2;
  border-radius: 0.85rem;
  background: white;
}

.report-item {
  display: grid;
  gap: 0.35rem;
  min-width: 0;
}

.report-item strong {
  overflow-wrap: anywhere;
}

.report-item > span {
  color: #646464;
  font-size: 0.8rem;
}

.runtime-comparison {
  display: grid;
  grid-template-columns: repeat(2, 3.1rem);
  gap: 0.35rem;
}

.runtime-measure {
  display: grid;
  grid-template-rows: auto 4rem auto auto;
  justify-items: center;
  gap: 0.2rem;
}

.measure-value {
  min-height: 1rem;
  color: #333;
  font-size: 0.68rem;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.measure-track {
  display: flex;
  align-items: flex-end;
  width: 1.25rem;
  height: 4rem;
  overflow: hidden;
  border-radius: 0.4rem;
  background: #ededed;
}

.measure-fill {
  display: block;
  width: 100%;
  min-height: 0.15rem;
  border-radius: 0.35rem 0.35rem 0 0;
}

.measure-label {
  color: #646464;
  font-size: 0.65rem;
}

.measure-status {
  color: #777;
  font-size: 0.6rem;
  text-align: center;
}

.report-empty {
  color: #646464;
}

@media (min-width: 30rem) {
  .report-row {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 1rem;
    padding: 0.85rem 1rem;
  }

  .runtime-comparison {
    grid-template-columns: repeat(2, 3.75rem);
    gap: 0.75rem;
  }

  .runtime-measure {
    grid-template-rows: auto 5rem auto auto;
  }

  .measure-track {
    height: 5rem;
  }

  .measure-value {
    font-size: 0.75rem;
  }
}
</style>
