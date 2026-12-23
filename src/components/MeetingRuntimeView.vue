<script setup lang="ts">
import { computed } from 'vue'
import type { WeeklyMeetingProgram } from '../domain/meeting'
import type { ScheduledMeetingItem } from '../runtime/meetingRuntime'
import { useMeetingStore } from '../stores/meetingStore'

const props = defineProps<{
  week: WeeklyMeetingProgram
  itemId: string
  timeline: ScheduledMeetingItem[] | null
}>()

defineEmits<{
  back: []
}>()

const meetingStore = useMeetingStore()
const itemIndex = computed(() =>
  props.week.items.findIndex((item) => item.id === props.itemId),
)
const item = computed(() => props.week.items[itemIndex.value] ?? null)
const scheduledItem = computed(() =>
  props.timeline?.find((entry) => entry.item.id === props.itemId) ?? null,
)
const nextItem = computed(() =>
  itemIndex.value >= 0 ? props.week.items[itemIndex.value + 1] ?? null : null,
)

function formatTime(timestamp: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: meetingStore.configuration.timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(timestamp))
}
</script>

<template>
  <section class="runtime-view" aria-labelledby="runtime-heading">
    <button class="back-button" type="button" @click="$emit('back')">
      Back to weekly overview
    </button>

    <template v-if="item">
      <h2 id="runtime-heading">{{ item.title }}</h2>
      <p v-if="item.assignmentNumber !== undefined">
        Assignment {{ item.assignmentNumber }}
      </p>
      <p class="runtime-duration">{{ item.allottedMinutes }} min allotted</p>
      <p v-if="scheduledItem" class="runtime-schedule">
        Scheduled: {{ formatTime(scheduledItem.scheduledStartMs) }}
        – {{ formatTime(scheduledItem.scheduledEndMs) }}
      </p>
      <p v-else class="runtime-schedule">Scheduled time unavailable</p>

      <section v-if="nextItem" class="next-item" aria-label="Next meeting item">
        <h3>Next item</h3>
        <strong>{{ nextItem.title }}</strong>
        <span>{{ nextItem.allottedMinutes }} min</span>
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

.runtime-duration,
.runtime-schedule {
  color: #5d6675;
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
