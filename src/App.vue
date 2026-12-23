<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMeetingStore } from './stores/meetingStore'
import { ScheduleImportError } from './domain/scheduleImport'
import MeetingConfigurationView from './components/MeetingConfigurationView.vue'
import MeetingRuntimeView from './components/MeetingRuntimeView.vue'
import WeeklyOverview from './components/WeeklyOverview.vue'

const meetingStore = useMeetingStore()
const importError = ref('')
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

    <section aria-labelledby="import-heading">
      <h2 id="import-heading">Import monthly schedule</h2>
      <label>
        Choose JSON file
        <input type="file" accept=".json,application/json" @change="importFile" />
      </label>
      <p v-if="importError" class="error" role="alert">{{ importError }}</p>
    </section>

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

    <MeetingConfigurationView />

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
  </main>
</template>
