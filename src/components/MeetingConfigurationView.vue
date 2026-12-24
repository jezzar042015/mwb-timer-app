<script setup lang="ts">
import { reactive, ref, watch } from 'vue'
import type { MeetingConfiguration } from '../domain/meeting'
import { useMeetingStore } from '../stores/meetingStore'

const meetingStore = useMeetingStore()
const configurationDraft = reactive<MeetingConfiguration>({
  ...meetingStore.configuration,
})
const configurationError = ref('')

watch(configurationDraft, (configuration) => {
  try {
    meetingStore.updateConfiguration({ ...configuration })
    configurationError.value = ''
  } catch (error) {
    configurationError.value = error instanceof Error
      ? error.message
      : 'Could not update meeting configuration.'
  }
})
</script>

<template>
  <section class="configuration-view" aria-labelledby="configuration-heading">
    <h2 id="configuration-heading">Meeting configuration</h2>
    <p class="configuration-intro">
      Numbered songs use their video runtimes when available, plus a 5-second technical allowance.
      This duration is the fallback, also with the allowance.
      Timezone must be a valid IANA timezone.
    </p>

    <div class="configuration-fields">
      <label for="meeting-start-time">Meeting start time</label>
      <input
        id="meeting-start-time"
        v-model="configurationDraft.startTime"
        type="time"
        required
      />

      <label for="meeting-timezone">Local timezone</label>
      <input
        id="meeting-timezone"
        v-model="configurationDraft.timezone"
        type="text"
        autocomplete="off"
        placeholder="Asia/Manila"
        required
      />

      <label for="song-duration">Fallback song duration (minutes)</label>
      <input
        id="song-duration"
        v-model.number="configurationDraft.songDurationMinutes"
        type="number"
        min="0.1"
        step="any"
        required
      />

      <label for="prayer-duration">Estimated prayer duration (minutes)</label>
      <input
        id="prayer-duration"
        v-model.number="configurationDraft.prayerDurationMinutes"
        type="number"
        min="0.1"
        step="any"
        required
      />
    </div>
    <p v-if="configurationError" class="configuration-error" role="alert">
      {{ configurationError }}
    </p>
  </section>
</template>

<style scoped>
.configuration-view h2,
.configuration-view p {
  margin: 0;
}

.configuration-intro {
  margin-top: 0.4rem !important;
  color: #646464;
}

.configuration-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.5rem;
  margin-top: 1rem;
}

.configuration-fields label {
  margin: 0;
  font-weight: 600;
}

.configuration-fields input {
  width: 100%;
  min-height: 2.75rem;
  box-sizing: border-box;
  padding: 0.5rem 0.65rem;
  border: 1px solid #c9c9c9;
  border-radius: 0.65rem;
  background: white;
  color: #171717;
  font: inherit;
}

.configuration-fields input:focus-visible {
  outline: 3px solid #171717;
  outline-offset: 2px;
}

.configuration-error {
  margin-top: 0.75rem !important;
  color: #333;
}

@media (min-width: 40rem) {
  .configuration-fields {
    grid-template-columns: minmax(12rem, 0.7fr) minmax(12rem, 1fr);
    align-items: center;
    gap: 0.75rem 1rem;
  }
}
</style>
