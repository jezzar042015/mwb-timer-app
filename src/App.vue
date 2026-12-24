<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useMeetingStore } from './stores/meetingStore'
import { ScheduleImportError } from './domain/scheduleImport'
import MeetingConfigurationView from './components/MeetingConfigurationView.vue'
import MeetingRuntimeView from './components/MeetingRuntimeView.vue'
import WeeklyOverview from './components/WeeklyOverview.vue'

const meetingStore = useMeetingStore()
const importError = ref('')
const activePage = ref<'meeting' | 'settings'>('meeting')
const runtimeItemId = ref<string | null>(null)
const weekPickerDialog = ref<HTMLDialogElement | null>(null)
const allWeeks = computed(() =>
  meetingStore.importedSchedules.flatMap((schedule) =>
    schedule.weeks.map((week) => ({ schedule, week })),
  ),
)
const selectedWeek = computed(() => meetingStore.selectedWeek)
const runtimeItem = computed(() =>
  selectedWeek.value?.items.find((item) => item.id === runtimeItemId.value),
)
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
  <main class="meeting-app">
    <p v-if="meetingStore.persistenceError" class="error" role="alert">
      {{ meetingStore.persistenceError }}
    </p>

    <nav class="page-navigation" aria-label="Main navigation">
      <button
        type="button"
        :aria-current="activePage === 'meeting' ? 'page' : undefined"
        @click="activePage = 'meeting'"
      >
        Meeting
      </button>
      <button
        type="button"
        :aria-current="activePage === 'settings' ? 'page' : undefined"
        @click="activePage = 'settings'"
      >
        Settings
      </button>
      <button
        v-if="allWeeks.length"
        class="week-picker-toggle"
        type="button"
        aria-haspopup="dialog"
        aria-controls="week-picker-dialog"
        @click="openWeekPicker"
      >
        Week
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
    <template v-else>
      <section v-if="!allWeeks.length" class="empty-meeting" aria-labelledby="empty-meeting-heading">
        <h2 id="empty-meeting-heading">No schedule imported</h2>
        <p>Import a monthly JSON schedule in Settings to view the meeting program.</p>
        <button type="button" @click="activePage = 'settings'">Open Settings</button>
      </section>

      <MeetingRuntimeView
        v-if="selectedWeek && runtimeItem"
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
  display: flex;
  gap: 0.35rem;
  margin: 0.75rem 0 1rem;
  padding: 0.3rem;
  border: 1px solid #dedede;
  border-radius: 999px;
  background: #ededed;
}

.page-navigation button,
.empty-meeting button {
  flex: 1;
  min-height: 2.75rem;
  padding: 0.5rem 1rem;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: #333;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}

.page-navigation button[aria-current='page'] {
  background: #171717;
  color: white;
}

.page-navigation .week-picker-toggle {
  flex: 0 0 auto;
  min-width: 4rem;
  background: white;
  box-shadow: inset 0 0 0 1px #dedede;
}

.page-navigation button:focus-visible,
.empty-meeting button:focus-visible {
  outline: 3px solid #171717;
  outline-offset: 2px;
}

.empty-meeting button {
  background: #171717;
  color: white;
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
