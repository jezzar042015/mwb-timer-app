<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMeetingStore } from './stores/meetingStore'
import { ScheduleImportError } from './domain/scheduleImport'
import MeetingConfigurationView from './components/MeetingConfigurationView.vue'
import MeetingRuntimeView from './components/MeetingRuntimeView.vue'
import WeeklyOverview from './components/WeeklyOverview.vue'

const meetingStore = useMeetingStore()
const importError = ref('')
const activePage = ref<'meeting' | 'settings'>('meeting')
const runtimeItemId = ref<string | null>(null)
const allWeeks = computed(() =>
  meetingStore.importedSchedules.flatMap((schedule) =>
    schedule.weeks.map((week) => ({ schedule, week })),
  ),
)
const selectedWeek = computed(() => meetingStore.selectedWeek)
const runtimeItem = computed(() =>
  selectedWeek.value?.items.find((item) => item.id === runtimeItemId.value),
)

async function importFile(event: Event) {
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

function selectWeek(event: Event) {
  meetingStore.selectWeek((event.target as HTMLSelectElement).value)
  runtimeItemId.value = null
}
</script>

<template>
  <main class="meeting-app">
    <h1>Midweek Meeting Timer</h1>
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
    </nav>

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
      <section v-if="allWeeks.length" aria-labelledby="week-heading">
        <h2 id="week-heading">Select week</h2>
        <select
          :value="meetingStore.selectedWeekId ?? ''"
          @change="selectWeek"
        >
          <option v-for="{ schedule, week } in allWeeks" :key="week.id" :value="week.id">
            {{ schedule.title }} - {{ week.title }}
          </option>
        </select>
      </section>

      <section v-else class="empty-meeting" aria-labelledby="empty-meeting-heading">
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
  gap: 0.5rem;
  margin: 1rem 0;
  border-bottom: 1px solid #dce1e8;
}

.page-navigation button,
.empty-meeting button {
  min-height: 2.75rem;
  padding: 0.5rem 0.85rem;
  border: 1px solid #aeb8c5;
  border-radius: 0.35rem;
  background: white;
  color: #172033;
  font: inherit;
  cursor: pointer;
}

.page-navigation button[aria-current='page'] {
  border-color: #2563eb;
  background: #eff6ff;
  color: #1d4ed8;
  font-weight: 700;
}

.page-navigation button:focus-visible,
.empty-meeting button:focus-visible {
  outline: 3px solid #2563eb;
  outline-offset: 2px;
}
</style>
