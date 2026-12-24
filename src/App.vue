<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useMeetingStore } from './stores/meetingStore'
import { ScheduleImportError } from './domain/scheduleImport'
import { useMeetingCountdown } from './composables/useMeetingCountdown'
import MeetingConfigurationView from './components/MeetingConfigurationView.vue'
import MeetingReportView from './components/MeetingReportView.vue'
import MeetingRuntimeView from './components/MeetingRuntimeView.vue'
import WeeklyOverview from './components/WeeklyOverview.vue'

const meetingStore = useMeetingStore()
const importError = ref('')
const activePage = ref<'meeting' | 'report' | 'settings'>('meeting')
const runtimeItemId = ref<string | null>(null)
const weekPickerDialog = ref<HTMLDialogElement | null>(null)
const { nowMs } = useMeetingCountdown(() => null)
const allWeeks = computed(() =>
  meetingStore.importedSchedules.flatMap((schedule) =>
    schedule.weeks.map((week) => ({ schedule, week })),
  ),
)
const selectedWeek = computed(() => meetingStore.selectedWeek)
const runtimeItem = computed(() =>
  selectedWeek.value?.items.find((item) => item.id === runtimeItemId.value),
)
const meetingTimeChip = computed(() => {
  const runtime = meetingStore.runtime
  const activeItemId = runtime.activeItemId
  if (!runtime.isRunning || activeItemId === null) {
    return null
  }

  const scheduledItem = meetingStore.scheduledTimeline?.find(
    (entry) => entry.item.id === activeItemId,
  )
  const targetEndMs = runtime.targetEndTimes[activeItemId]
  if (!scheduledItem || targetEndMs === undefined) {
    return null
  }

  const runningRemainingMs = targetEndMs - nowMs.value
  const plannedRemainingMs = scheduledItem.scheduledEndMs - nowMs.value
  const differenceMs = runningRemainingMs < 0
    ? runningRemainingMs
    : plannedRemainingMs - runningRemainingMs
  const differenceSeconds = Math.round(differenceMs / 1000)
  if (differenceSeconds === 0) {
    return null
  }

  const absoluteSeconds = Math.abs(differenceSeconds)
  const label = absoluteSeconds < 60
    ? `${absoluteSeconds}s`
    : `${Math.round(absoluteSeconds / 60)}m`
  const amount = absoluteSeconds < 60
    ? `${absoluteSeconds} seconds`
    : `${Math.round(absoluteSeconds / 60)} minutes`
  const isOvertime = differenceSeconds < 0
  const ariaLabel = runningRemainingMs < 0
    ? `${amount} overtime on the running part`
    : isOvertime
      ? `${amount} projected overtime beyond the planned end`
      : `${amount} saved before the planned end`

  return {
    label,
    isOvertime,
    ariaLabel,
  }
})
let expirationCheckInterval: ReturnType<typeof setInterval> | null = null

const formatWeekDate = (date: string | undefined): string => {
  if (!date) {
    return 'Date unavailable'
  }

  const parsedDate = new Date(`${date}T00:00:00.000Z`)
  if (Number.isNaN(parsedDate.getTime())) {
    return 'Date unavailable'
  }

  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(parsedDate)
}

const openWeekPicker = (): void => {
  weekPickerDialog.value?.showModal()
}

const closeWeekPicker = (): void => {
  weekPickerDialog.value?.close()
}

const importFile = async (event: Event): Promise<void> => {
  importError.value = ''
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) {
    return
  }

  try {
    await meetingStore.importScheduleJson(await file.text())
    runtimeItemId.value = null
  } catch (error) {
    importError.value =
      error instanceof ScheduleImportError
        ? error.message
        : 'Could not import the selected schedule file.'
  } finally {
    input.value = ''
  }
}

const selectWeek = (weekId: string): void => {
  meetingStore.selectWeek(weekId)
  runtimeItemId.value = null
  closeWeekPicker()
}

const refreshWeekExpiry = (): void => {
  const selectedWeekId = meetingStore.selectedWeekId
  const removedWeekCount = meetingStore.pruneExpiredWeeks()
  if (removedWeekCount > 0 && meetingStore.selectedWeekId !== selectedWeekId) {
    runtimeItemId.value = null
  }
}

const refreshVisibleWeekExpiry = (): void => {
  if (document.visibilityState === 'visible') {
    refreshWeekExpiry()
  }
}

onMounted(() => {
  refreshWeekExpiry()
  expirationCheckInterval = setInterval(refreshWeekExpiry, 60 * 60 * 1000)
  window.addEventListener('focus', refreshWeekExpiry)
  document.addEventListener('visibilitychange', refreshVisibleWeekExpiry)
})

onUnmounted(() => {
  if (expirationCheckInterval !== null) {
    clearInterval(expirationCheckInterval)
  }
  window.removeEventListener('focus', refreshWeekExpiry)
  document.removeEventListener('visibilitychange', refreshVisibleWeekExpiry)
})
</script>

<template>
  <main
    class="meeting-app"
    :class="{ 'has-meeting-time-chip': meetingTimeChip && activePage !== 'settings' }"
  >
    <div
      v-if="meetingTimeChip && activePage !== 'settings'"
      class="meeting-time-chip"
      :class="{ 'is-overtime': meetingTimeChip.isOvertime }"
      role="status"
      aria-live="off"
      :aria-label="meetingTimeChip.ariaLabel"
      :title="meetingTimeChip.ariaLabel"
    >
      {{ meetingTimeChip.label }}
    </div>

    <p v-if="meetingStore.persistenceError" class="error" role="alert">
      {{ meetingStore.persistenceError }}
    </p>

    <nav class="page-navigation" aria-label="Main navigation">
      <button
        type="button"
        :aria-current="activePage === 'meeting' ? 'page' : undefined"
        @click="activePage = 'meeting'"
      >
        <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
          <path d="M7 3v3m10-3v3M4 9h16M6 5h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" />
          <path d="M8 13h3m-3 4h3m3-4h2m-2 4h2" />
        </svg>
        <span>Meeting</span>
      </button>
      <button
        v-if="allWeeks.length"
        type="button"
        :aria-current="activePage === 'report' ? 'page' : undefined"
        @click="activePage = 'report'"
      >
        <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
          <path d="M4 20h16M6 18v-5m6 5V5m6 13V9" />
          <path d="M5 8h2m4-5h2m4 4h2" />
        </svg>
        <span>Report</span>
      </button>
      <button
        type="button"
        :aria-current="activePage === 'settings' ? 'page' : undefined"
        @click="activePage = 'settings'"
      >
        <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
          <path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7Z" />
          <path d="m19.4 13.5 1.1.9-1.5 2.6-1.4-.5a7.8 7.8 0 0 1-1.5.9l-.2 1.5h-3l-.3-1.5a7.8 7.8 0 0 1-1.5-.9l-1.4.5-1.5-2.6 1.1-.9a6.8 6.8 0 0 1 0-1.8l-1.1-.9 1.5-2.6 1.4.5a7.8 7.8 0 0 1 1.5-.9l.3-1.5h3l.2 1.5a7.8 7.8 0 0 1 1.5.9l1.4-.5 1.5 2.6-1.1.9a6.8 6.8 0 0 1 0 1.8Z" />
        </svg>
        <span>Settings</span>
      </button>
      <button
        v-if="allWeeks.length"
        class="week-picker-toggle"
        type="button"
        aria-haspopup="dialog"
        aria-controls="week-picker-dialog"
        @click="openWeekPicker"
      >
        <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24">
          <path d="M7 3v3m10-3v3M4 9h16M6 5h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" />
          <path d="M8 13h2m4 0h2m-8 4h2m4 0h2" />
        </svg>
        <span>Week</span>
      </button>
    </nav>

    <dialog
      v-if="allWeeks.length"
      id="week-picker-dialog"
      ref="weekPickerDialog"
      class="week-picker-dialog"
      aria-labelledby="week-picker-heading"
      @click.self="closeWeekPicker"
    >
      <div class="week-picker-heading">
        <h2 id="week-picker-heading">Choose a week</h2>
        <button type="button" aria-label="Close week picker" @click="closeWeekPicker">
          Close
        </button>
      </div>
      <ul class="week-picker-list" aria-labelledby="week-picker-heading">
        <li v-for="{ week } in allWeeks" :key="week.id">
          <button
            type="button"
            class="week-picker-option"
            :aria-label="`Select week of ${formatWeekDate(week.date)}`"
            :aria-pressed="meetingStore.selectedWeekId === week.id"
            @click="selectWeek(week.id)"
          >
            {{ formatWeekDate(week.date) }}
          </button>
        </li>
      </ul>
    </dialog>

    <template v-if="activePage === 'settings'">
      <section aria-labelledby="import-heading">
        <h2 id="import-heading">Import monthly schedule</h2>
        <label>
          Choose JSON file
          <input type="file" accept=".json,application/json" @change="importFile" />
        </label>
        <p v-if="importError" class="error" role="alert">{{ importError }}</p>
      </section>

      <MeetingConfigurationView />
    </template>
    <template v-else-if="activePage === 'report'">
      <MeetingReportView
        v-if="selectedWeek"
        :week="selectedWeek"
        :timeline="meetingStore.scheduledTimeline"
      />
    </template>
    <template v-else>
      <section v-if="!allWeeks.length" class="empty-meeting" aria-labelledby="empty-meeting-heading">
        <h2 id="empty-meeting-heading">No schedule imported</h2>
        <p>Import a monthly JSON schedule in Settings to view the meeting program.</p>
        <button type="button" @click="activePage = 'settings'">Open Settings</button>
      </section>

      <MeetingRuntimeView
        v-if="selectedWeek && runtimeItem"
        :key="runtimeItem.id"
        :week="selectedWeek"
        :item-id="runtimeItem.id"
        :timeline="meetingStore.scheduledTimeline"
        @back="runtimeItemId = null"
        @open-item="runtimeItemId = $event"
      />
      <WeeklyOverview
        v-else-if="selectedWeek"
        :week="selectedWeek"
        :timeline="meetingStore.scheduledTimeline"
        :totals="meetingStore.meetingTotals"
        @select-item="runtimeItemId = $event"
      />
    </template>
  </main>
</template>

<style scoped>
.page-navigation {
  position: fixed;
  z-index: 20;
  bottom: 0;
  left: 50%;
  display: flex;
  width: min(100%, 42rem);
  box-sizing: border-box;
  gap: 0.25rem;
  margin: 0;
  padding: 0.45rem 0.75rem calc(0.45rem + env(safe-area-inset-bottom, 0px));
  border: 1px solid #dedede;
  border-bottom: 0;
  border-radius: 1rem 1rem 0 0;
  background: rgb(248 248 248 / 97%);
  box-shadow: 0 -0.4rem 1.25rem rgb(0 0 0 / 10%);
  transform: translateX(-50%);
  backdrop-filter: blur(12px);
}

.meeting-app.has-meeting-time-chip {
  padding-top: 4rem;
}

.meeting-time-chip {
  position: fixed;
  z-index: 30;
  top: calc(0.65rem + env(safe-area-inset-top, 0px));
  right: calc(0.75rem + env(safe-area-inset-right, 0px));
  display: grid;
  min-width: 2.8rem;
  min-height: 2rem;
  box-sizing: border-box;
  padding: 0.3rem 0.6rem;
  place-items: center;
  border: 1px solid rgb(22 101 52 / 25%);
  border-radius: 999px;
  background: rgb(34 197 94 / 40%);
  color: #14532d;
  font-size: 0.8rem;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}

.meeting-time-chip.is-overtime {
  border-color: rgb(153 27 27 / 25%);
  background: rgb(239 68 68 / 40%);
  color: #7f1d1d;
}

.page-navigation button {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.2rem;
  min-width: 0;
  min-height: 3.5rem;
  padding: 0.35rem 0.2rem;
  border: 0;
  border-radius: 0.75rem;
  background: transparent;
  color: #333;
  font: inherit;
  font-size: 0.7rem;
  font-weight: 600;
  cursor: pointer;
}

.page-navigation button svg {
  width: 1.3rem;
  height: 1.3rem;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.7;
}

.page-navigation button[aria-current='page'] {
  background: #171717;
  color: white;
}

.empty-meeting button {
  min-height: 2.75rem;
  padding: 0.5rem 1rem;
  border: 0;
  border-radius: 999px;
  background: #171717;
  color: white;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.page-navigation button:focus-visible,
.empty-meeting button:focus-visible {
  outline: 3px solid #171717;
  outline-offset: 2px;
}

.week-picker-dialog {
  position: fixed;
  inset: 50% auto auto 50%;
  width: 90vw;
  height: 90vh;
  height: 90dvh;
  max-height: 90vh;
  max-height: 90dvh;
  margin: 0;
  transform: translate(-50%, -50%);
  box-sizing: border-box;
  padding: 1.25rem;
  border: 1px solid #d5d5d5;
  border-radius: 1rem;
  color: #171717;
  box-shadow: 0 1rem 3rem rgb(0 0 0 / 20%);
}

.week-picker-dialog[open] {
  display: flex;
  flex-direction: column;
}

.week-picker-dialog::backdrop {
  background: rgb(0 0 0 / 48%);
}

.week-picker-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}

.week-picker-heading h2 {
  margin: 0;
  font-size: 1.15rem;
}

.week-picker-heading button {
  min-height: 2.75rem;
  padding: 0.5rem 0.85rem;
  border: 1px solid #c9c9c9;
  border-radius: 999px;
  background: white;
  color: #171717;
  font: inherit;
  cursor: pointer;
}

.week-picker-list {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.6rem;
  min-height: 0;
  margin: 1rem 0 0;
  padding: 0;
  overflow-y: auto;
  list-style: none;
}

.week-picker-list li {
  flex: 0 0 auto;
}

.week-picker-option {
  width: 100%;
  min-height: 3rem;
  padding: 0.65rem 0.85rem;
  border: 1px solid #d5d5d5;
  border-radius: 0.75rem;
  background: #f3f3f3;
  color: #171717;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.week-picker-option[aria-pressed='true'] {
  border-color: #171717;
  background: #171717;
  color: white;
}

.week-picker-dialog :focus-visible {
  outline: 3px solid #171717;
  outline-offset: 2px;
}
</style>
