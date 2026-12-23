<script setup lang="ts">
import { computed, ref } from 'vue'
import { useMeetingStore } from './stores/meetingStore'
import { ScheduleImportError } from './domain/scheduleImport'

const meetingStore = useMeetingStore()
const importError = ref('')
const allWeeks = computed(() =>
  meetingStore.importedSchedules.flatMap((schedule) =>
    schedule.weeks.map((week) => ({ schedule, week })),
  ),
)
const selectedWeek = computed(() =>
  allWeeks.value.find(({ week }) => week.id === meetingStore.selectedWeekId)?.week,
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
}
</script>

<template>
  <main class="meeting-app">
    <h1>Midweek Meeting Timer</h1>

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

    <section v-if="selectedWeek" aria-labelledby="program-heading">
      <h2 id="program-heading">{{ selectedWeek.title }}</h2>
      <ol>
        <li v-for="item in selectedWeek.items" :key="item.id">
          <strong>{{ item.title }}</strong>
          <span>{{ item.section }} - {{ item.allottedMinutes }} min</span>
          <span v-if="item.songNumber">Song {{ item.songNumber }}</span>
        </li>
      </ol>
    </section>
  </main>
</template>
