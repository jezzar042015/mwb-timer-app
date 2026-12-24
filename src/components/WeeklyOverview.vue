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

  const itemStatus = (entry: Extract<OverviewEntry, { kind: 'item' }>) => {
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

  const formatTime = (timestamp: number, includeSeconds = false): string => {
    return formatMeetingTime(
      timestamp,
      meetingStore.configuration.timezone,
      includeSeconds,
      false,
    )
  }

  const formatItemTime = (timestamp: number, item: TimedMeetingItem): string => {
    return formatTime(
      timestamp,
      !Number.isInteger(item.allottedMinutes) || timestamp % 60_000 !== 0,
    )
  }

  const confirmWeekReset = (): void => {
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
    </div>

    <section v-if="totals" class="meeting-summary" aria-label="Meeting duration summary">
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
      <li v-for="entry in entries" :key="entry.key" :class="[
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
          'section-treasures':
            entry.kind === 'heading'
            && entry.heading.title === 'Treasures From God\'s Word',
          'section-ministry':
            entry.kind === 'heading'
            && entry.heading.title === 'Apply Yourself to the Field Ministry',
          'section-living':
            entry.kind === 'heading'
            && entry.heading.title === 'Living as Christians',
        },
      ]" :data-running="entry.kind === 'item'
          && meetingStore.runtime.isRunning
          && meetingStore.runtime.activeItemId === entry.item.id
          ">
        <h3 v-if="entry.kind === 'heading'">
          <span class="overview-section-icon" aria-hidden="true">
            <svg v-if="entry.heading.title === 'Treasures From God\'s Word'" viewBox="0 0 24 24">
              <path d="M4 9 8 4h8l4 5-8 11L4 9Z" />
              <path d="m4 9 8 1 8-1M8 4l4 6 4-6m-4 6v10" />
            </svg>
            <svg v-else-if="entry.heading.title === 'Apply Yourself to the Field Ministry'" viewBox="0 0 24 24">
              <path d="M12 21V3m0 4c-3.1 0-5-1.4-5-4 3.2 0 5 1.4 5 4Zm0 4c3.1 0 5-1.4 5-4-3.2 0-5 1.4-5 4Zm0 4c-3.1 0-5-1.4-5-4 3.2 0 5 1.4 5 4Zm0 4c3.1 0 5-1.4 5-4-3.2 0-5 1.4-5 4Z" />
            </svg>
            <svg v-else viewBox="0 0 24 24">
              <path d="M5 14c-1.2-1.8-.4-4.6 1.7-5.6.7-2 3.4-2.7 5-1.2 1.6-1.5 4.3-.8 5 1.2 2.1 1 2.9 3.8 1.7 5.6l1.6 1.4-1.8 1.2-1.2-1.1H7.4l-1.2 1.1-1.8-1.2L6 15.6 5 14Z" />
              <path d="M8 16.5v3m4-3v3m4-3v3M4.5 11.5H3m17.5 0H22m-5.4-5.3 1-1.4" />
            </svg>
          </span>
          <span>{{ entry.heading.title }}</span>
        </h3>
        <template v-else>
          <button type="button" class="item-select" :aria-label="`Open runtime view for ${entry.item.title}`"
            :aria-current="meetingStore.runtime.isRunning
              && meetingStore.runtime.activeItemId === entry.item.id ? 'step' : undefined"
            @click="emit('selectItem', entry.item.id)">
            <div class="item-main">
              <strong>{{ entry.item.title }}</strong>
              <span class="item-duration">{{ formatMeetingDuration(entry.item.allottedMinutes) }}</span>
              <span v-if="entry.item.scheduleAdjustment" class="duration-adjustment">
                Adjusted from {{ formatMeetingDuration(entry.item.scheduleAdjustment.originalMinutes) }}
                to fit the 105-minute limit
              </span>
            </div>
            <span v-if="entry.scheduledStartMs !== undefined && entry.scheduledEndMs !== undefined"
              class="item-schedule">
              {{ formatItemTime(entry.scheduledStartMs, entry.item) }}
              – {{ formatItemTime(entry.scheduledEndMs, entry.item) }}
            </span>
            <span v-else class="item-schedule">Scheduled time unavailable</span>
            <span v-if="itemStatus(entry)" class="item-status" :data-status="itemStatus(entry)">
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

    <div class="overview-footer">
      <div v-if="isConfirmingReset" class="reset-confirmation" role="group"
        aria-labelledby="reset-confirmation-heading" aria-describedby="reset-confirmation-description">
        <h3 id="reset-confirmation-heading">Reset tracking for {{ week.title }}?</h3>
        <p id="reset-confirmation-description">
          This clears all start times, stops the active timer, and removes completed statuses.
          The imported schedule and settings will stay unchanged.
        </p>
        <div class="reset-confirmation-actions">
          <button type="button" aria-label="Keep tracking and cancel reset"
            @click="resetConfirmationWeekId = null">
            Keep tracking
          </button>
          <button type="button" class="confirm-reset-button" aria-label="Confirm reset tracking"
            @click="confirmWeekReset">
            Reset tracking
          </button>
        </div>
      </div>
      <button type="button" class="reset-week-button" :aria-label="`Reset tracking for ${week.title}`"
        @click="resetConfirmationWeekId = week.id">
        Reset week tracking
      </button>
    </div>
  </section>
</template>

<style scoped>
  .weekly-overview
  {
    display: grid;
    gap: 1rem;
  }

  .overview-heading
  {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .weekly-overview h2,
  .weekly-overview h3,
  .weekly-overview p
  {
    margin: 0;
  }

  .meeting-summary
  {
    padding: 1rem;
    border: 1px solid #dedede;
    border-radius: 1rem;
    background: white;
  }

  .meeting-summary dl
  {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
    gap: 0.75rem;
    margin: 0;
  }

  .meeting-summary dt
  {
    color: #646464;
    font-size: 0.85rem;
  }

  .meeting-summary dd
  {
    margin: 0.25rem 0 0;
    font-weight: 700;
  }

  .meeting-summary p
  {
    margin-top: 0.75rem;
    font-weight: 600;
  }

  .limit-warning
  {
    padding: 0.6rem 0.75rem;
    border-left: 3px solid #171717;
    background: #ededed;
    color: #171717;
  }

  .schedule-unavailable
  {
    color: #646464;
  }

  .overview-list
  {
    display: grid;
    gap: 0;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .overview-section-heading
  {
    padding: 0.9rem 0 0.45rem;
    border-bottom: 2px solid currentColor;
    color: #252525;
    font-size: 1.05rem;
    letter-spacing: 0.01em;
    text-transform: uppercase;
  }

  .overview-section-heading h3
  {
    display: flex;
    align-items: center;
    gap: 0.55rem;
  }

  .overview-section-heading.section-treasures
  {
    --section-color: #397b8a;
    color: var(--section-color);
  }

  .overview-section-heading.section-ministry
  {
    --section-color: #a67500;
    color: var(--section-color);
  }

  .overview-section-heading.section-living
  {
    --section-color: #963025;
    color: var(--section-color);
  }

  .overview-section-icon
  {
    display: grid;
    flex: 0 0 2rem;
    width: 2rem;
    height: 2rem;
    place-items: center;
    background: var(--section-color, currentColor);
    color: white;
  }

  .overview-section-icon svg
  {
    width: 1.25rem;
    height: 1.25rem;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 1.5;
  }

  .overview-section-icon svg path
  {
    stroke: white;
  }

  .overview-footer
  {
    display: grid;
    justify-items: end;
    gap: 0.75rem;
    padding-top: 0.5rem;
    border-top: 1px solid #e5e5e5;
  }

  .overview-item
  {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 0.35rem 1rem;
    padding: 0.8rem 0;
    border-bottom: 1px solid #e5e5e5;
  }

  .overview-item.is-chairman-item
  {
    border-left: 3px solid #c5c5c5;
    background: #f5f5f5;
  }

  .overview-item.is-running
  {
    border-left: 4px solid #171717;
    background: #ededed;
  }

  .reset-week-button,
  .reset-confirmation-actions button
  {
    min-height: 2.75rem;
    padding: 0.5rem 0.75rem;
    border: 1px solid #c9c9c9;
    border-radius: 999px;
    background: white;
    color: #171717;
    font: inherit;
    cursor: pointer;
  }

  .reset-week-button,
  .confirm-reset-button
  {
    border-color: #171717;
    color: #171717;
  }

  .reset-week-button
  {
    justify-self: end;
  }

  .reset-confirmation-actions .confirm-reset-button
  {
    border-color: #171717;
    background: #171717;
    color: white;
    font-weight: 700;
  }

  .reset-confirmation
  {
    display: grid;
    gap: 0.75rem;
    padding: 0.85rem;
    border: 1px solid #c9c9c9;
    border-radius: 0.85rem;
    background: #f1f1f1;
  }

  .reset-confirmation h3
  {
    color: #171717;
    font-size: 1rem;
  }

  .reset-confirmation p
  {
    line-height: 1.5;
  }

  .reset-confirmation-actions
  {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .reset-week-button:focus-visible,
  .reset-confirmation-actions button:focus-visible
  {
    outline: 3px solid #171717;
    outline-offset: 2px;
  }

  .item-select
  {
    display: grid;
    grid-column: 1 / -1;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 0.35rem 1rem;
    width: 100%;
    min-height: 2.75rem;
    padding: 0.25rem 0.5rem;
    border: 0;
    border-radius: 0.5rem;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }

  .item-select:focus-visible
  {
    outline: 3px solid #171717;
    outline-offset: 2px;
  }

  .item-select:hover
  {
    background: #f1f1f1;
  }

  .item-main
  {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.5rem;
  }

  .item-duration,
  .item-schedule,
  .item-status,
  .song-number,
  .duration-adjustment
  {
    color: #646464;
    font-size: 0.9rem;
  }

  .item-schedule,
  .item-status,
  .song-number
  {
    grid-column: 1 / -1;
  }

  .overview-list .item-status
  {
    display: inline-flex;
    justify-self: start;
    padding: 0.2rem 0.55rem;
    border: 1px solid #d2d2d2;
    border-radius: 999px;
    background: #f0f0f0;
    color: #333;
    text-transform: capitalize;
  }

  .item-status[data-status='ongoing']
  {
    border-color: #888;
    background: #e8e8e8;
    color: #171717;
    font-weight: 700;
  }

  .item-status[data-status='completed']
  {
    border-color: #aaa;
    background: #f8f8f8;
    color: #171717;
    font-weight: 700;
  }

  .item-status[data-status='overtime']
  {
    border-color: #171717;
    background: #dcdcdc;
    color: #171717;
    font-weight: 700;
  }

  @media (min-width: 40rem)
  {
    .overview-item
    {
      grid-template-columns: minmax(0, 1fr) auto auto;
      align-items: center;
    }

    .item-select
    {
      grid-template-columns: minmax(0, 1fr) auto auto;
      align-items: center;
    }

    .item-schedule,
    .item-status,
    .song-number
    {
      grid-column: auto;
    }
  }
</style>
