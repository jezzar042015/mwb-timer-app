# Midweek Meeting App - Progressive Development Plan

This plan turns the project specification into small implementation phases. Vitest is used for unit and logic testing at every phase. UI work starts only after the underlying runtime rules are verified.

## Phase 1: Project Foundation

### Step 1.1: Prepare the development environment

**Status: Completed**

- Confirm Vue, Vite, TypeScript, Pinia, Tailwind CSS, and Capacitor dependencies.
- Add Vitest and Vue Test Utils as development dependencies.
- Add test scripts for one-time and watch-mode test runs.
- Configure Vitest for the existing TypeScript and Vue setup.

**Verification**

- The app builds successfully.
- Vitest runs with no test discovery errors.
- Verified: `npm run build` passes.
- Verified: `npm test` passes (1 test file, 1 test).

### Step 1.2: Establish the project structure

**Status: Completed**

- Create folders for domain models, runtime calculations, stores, composables, components, and tests.
- Keep meeting-domain logic independent of Vue components.
- Keep a single source of truth for configuration and runtime state.

**Verification**

- A focused utility test imports and executes from the domain module.
- The production build still succeeds.

## Phase 2: Data Model and Weekly Program

### Step 2.1: Import monthly schedule JSON

**Status: Completed**

- Add a manual file-import flow for the monthly JSON produced by the existing schedule parser.
- Parse the month metadata and all included weekly programs; do not fetch or scrape schedules online.
- Map `gems`, `ministry`, and `living` into Treasures From God's Word, Apply Yourself to the Field Ministry, and Living as Christians, preserving source order.
- Preserve source week/part IDs, title, references, roles, Bible reading, song numbers, order, and published `time` values; use `reference` as the display label if `title` is absent.
- Treat part `time` as allotted minutes and accessory records (such as reader labels) as non-timed metadata.
- Insert the opening song and prayer before the weekly parts, the second song between ministry and living, and the closing song and prayer after concluding comments; use congregation-configured estimates for their durations.
- Validate the JSON shape and required timed-part data. Show actionable errors for invalid data rather than silently dropping items or making up durations.
- Make imported weeks selectable and keep imported program data separate from runtime state and congregation settings.

**Verification**

- Vitest verifies parsing all weeks and mapping each source section in order.
- Vitest verifies part IDs, titles, references, roles, song numbers, and published durations are preserved.
- Vitest verifies accessory records do not add meeting time.
- Vitest verifies song and prayer items are inserted in the correct positions and use configured durations.
- Vitest verifies malformed files and missing required durations produce clear validation errors.
- Vitest verifies importing a month with a variable number of weeks and parts works without fixed slot assumptions.

### Step 2.2: Define typed timed items

**Status: Completed**

- Model meeting items as an ordered collection.
- Support assignment, song, prayer, opening comments, and concluding comments item types.
- Include item ID, type, title, section, and allotted duration.
- Keep assignment numbers optional.
- Keep section headings as grouping metadata or ordered presentation items.

**Verification**

- Vitest verifies valid item structures and duration handling.
- Vitest verifies that the item collection preserves input order.

### Step 2.3: Define weekly program and configuration models

**Status: Completed**

- Store a week identifier or date.
- Store the ordered timed items.
- Store configurable meeting start time, timezone, song duration, and prayer duration.
- Use input data rather than fixed weekly assignments or fixed slot counts.

**Verification**

- Vitest verifies loading a program with different item counts and sections.
- Vitest verifies separate configurable durations for songs and prayers.
- Vitest verifies multiple imported weeks can be selected independently.

### Step 2.4: Add configuration persistence

**Status: Completed**

- Persist meeting start time, timezone, and song/prayer durations.
- Restore saved values on application startup.
- Default timezone to the device timezone.
- Reset runtime state safely without changing the imported weekly program or allotted durations.

**Verification**

- Vitest verifies saved configuration is restored.
- Vitest verifies invalid or missing configuration receives a safe default.
- Vitest verifies program durations are not modified by runtime changes.
- Vitest verifies importing or selecting another week does not overwrite congregation configuration.

## Phase 3: Scheduled Runtime Engine

### Step 3.1: Calculate scheduled start and end times

**Status: Completed**

- Start the timeline from the configured meeting start time.
- Process timed items in order.
- Use each item's allotted duration to calculate its scheduled end time.
- Advance the timeline by the item duration.

**Verification**

- Vitest covers songs, prayers, comments, and assignments.
- Vitest covers a variable number of items.
- Vitest verifies scheduled start/end values with exact timestamps.

### Step 3.2: Calculate meeting totals

**Status: Completed**

- Calculate total planned duration from all timed items.
- Calculate expected meeting end time.
- Calculate the official maximum end time as meeting start plus 105 minutes.
- Calculate the discrepancy when planned duration differs from or exceeds the limit.

**Verification**

- Vitest verifies a valid 105-minute meeting.
- Vitest verifies totals below and above 105 minutes.
- Vitest verifies that excessive duration is reported, not shortened.

## Phase 4: Actual Runtime Engine

### Step 4.1: Capture actual start timestamps

**Status: Completed**

- Record the current clock timestamp when an item is started.
- Do not decrement a counter or derive time from elapsed UI ticks.
- Preserve the actual start timestamp across navigation and component remounts.

**Verification**

- Vitest verifies that a start action captures the supplied clock timestamp once.
- Vitest verifies that repeated navigation does not create a new start time.

### Step 4.2: Implement the target end rule

**Status: Completed**

- Calculate `actualEnd = min(scheduledEnd, actualStart + allottedDuration)`.
- Apply the rule to the started item only.
- Preserve the scheduled end time as separate data.
- Preserve the allotted duration as official data.

**Verification**

- Vitest verifies on-time start behavior.
- Vitest verifies late start behavior.
- Vitest verifies early start behavior.
- Vitest verifies the formula at exact scheduled and allotted boundaries.

### Step 4.3: Define item status

**Status: Completed**

- Mark an item upcoming until it starts or is completed.
- Mark an item ongoing while the actual clock is before its target end.
- Mark an item completed after it is finished explicitly or at/after its target end.
- Mark an item overtime when now is after its target end and it is still ongoing.

**Verification**

- Vitest verifies status transitions before, at, and after target boundaries.
- Vitest verifies that status does not depend on a decrementing counter.

## Phase 5: Runtime State and Navigation

### Step 5.1: Add a Pinia runtime store

**Status: Completed**

- Store configuration and selected weekly program.
- Store the active item ID.
- Store actual start timestamps and completed state.
- Store target end timestamps once calculated.
- Expose derived scheduled timeline and overall meeting totals.

**Verification**

- Vitest verifies store initialization.
- Vitest verifies start, finish, and selection actions.
- Vitest verifies state persistence while switching views.

### Step 5.2: Preserve countdown state

**Status: Completed**

- Calculate remaining time from the target end minus the actual clock.
- Use a clock-driven interval or timer in the UI only for display refresh.
- Do not replace or recalculate the target end timestamp while navigating.

**Verification**

- Vitest verifies countdown remaining time at several real timestamps.
- Vitest verifies the target end remains unchanged after view changes.
- Vitest verifies a remounted view reads the existing target end.

### Step 5.3: Move to the next item

**Status: Completed**

- Finish or record the active item.
- Select the next item in the ordered program.
- Do not reset official durations or change later scheduled times.
- Keep completed or started items visible in the overview.

**Verification**

- Vitest verifies next-item selection at the end of a sequence.
- Vitest verifies that the final item has no next item.
- Vitest verifies that finishing one item leaves other timed items unchanged.

## Phase 6: Weekly Meeting Overview

### Step 6.1: Build the overview layout

**Status: Completed**

- Group items under the three main sections.
- Render songs and prayers in their correct ordered positions.
- Show title, duration, scheduled start, scheduled end, and status.
- Display overall meeting totals and the 105-minute maximum end time.

**Verification**

- Component tests verify sections, songs, prayers, and assignment order.
- Component tests verify planned duration and discrepancy information.
- Component tests verify upcoming, ongoing, completed, and overtime labels.

### Step 6.2: Build overview interactions

**Status: Completed**

- Select any item to open its runtime view.
- Highlight the currently running item.
- Show next-item information if available.
- Keep the interface readable on phone and tablet widths.

**Verification**

- Component tests verify item selection.
- Component tests verify active-item highlighting.
- Component tests verify next-item details.
- Vitest and responsive browser checks cover the primary phone/tablet layouts.

## Phase 7: Assignment Runtime View

### Step 7.1: Build the runtime display

**Status: Completed**

- Display item title and optional assignment number.
- Display scheduled start/end, actual start, target end, and remaining time.
- Display a clear overtime state.
- Use a large, readable countdown suitable for use at a distance.

**Verification**

- Component tests verify scheduled and actual information.
- Component tests verify late, early, on-time, and overtime countdown states.
- Component tests verify the countdown refreshes from the clock.

### Step 7.2: Build runtime actions

**Status: Completed**

- Provide an obvious Start action.
- Provide a Finish action and proceed action.
- Prevent starting the same item multiple times.
- Preserve the target end after starting.

**Verification**

- Component tests verify Start and Finish actions.
- Vitest verifies duplicate start actions do not change target end.
- Vitest verifies finishing advances to the next item.

## Phase 8: Configuration View

### Step 8.1: Add meeting configuration controls

**Status: Completed**

- Add meeting start time control.
- Add timezone configuration.
- Add configurable song and prayer durations.
- Recalculate the scheduled timeline automatically after any relevant change.

**Verification**

- Component tests verify configuration controls update the store.
- Vitest verifies recalculation immediately after configuration changes.
- Vitest verifies timezone changes do not alter stored local meeting semantics unexpectedly.

### Step 8.2: Add weekly program management

**Status: Completed**

- Load or prepare a selected week's program.
- Support variable assignment counts and sections.
- Preserve official allotted durations.
- Add clear validation for missing titles or durations.

**Verification**

- Vitest verifies valid and invalid weekly programs.
- Component tests verify switching between weeks does not leak runtime state.
- Vitest verifies each loaded program remains data-driven.

## Phase 9: Edge Cases and Reliability

### Step 9.1: Add edge-case handling

**Status: Completed**

- Handle zero, negative, missing, or excessive durations safely.
- Prevent target end times from moving later than the scheduled end.
- Handle early start values correctly.
- Handle clock changes or device sleep/restart as gracefully as practical.
- Preserve runtime state in local storage if the app is closed or refreshed.
- Restore imported programs, selected week, and runtime timestamps on reload.
- Surface local-storage read/write and restore errors in the app.

**Verification**

- Vitest verifies invalid duration rejection or safe validation behavior.
- Vitest verifies exact formula boundaries.
- Vitest verifies persisted runtime state is restored without recalculating target ends.
- Vitest verifies state across page reload and app remount.
- Vitest verifies countdowns recalculate from the wall clock after a clock jump.
- Production build and full Vitest suite pass.

### Step 9.2: Verify timezone and device behavior

- Format times consistently using the selected timezone.
- Test across daylight-saving and timezone boundaries where possible.
- Keep timestamps in millisecond or ISO form internally and format only for display.

**Verification**

- Vitest verifies timestamp conversion and formatting.
- Vitest verifies DST-sensitive cases in the test environment.
- Vitest verifies the selected timezone is used consistently.

## Phase 10: End-to-End Acceptance

### Step 10.1: Add end-to-end acceptance tests

- Configure a meeting.
- Load a sample weekly program.
- Verify scheduled overview times.
- Start an item early, on time, or late.
- Verify the target end and countdown.
- Finish and proceed through the meeting.
- Verify total duration and 105-minute limit status.

**Verification**

- Vitest component or browser tests cover the primary flows.
- No official allotted duration is silently changed.
- Navigation does not reset active countdowns.
- Overtime and discrepancy states remain visible.

### Step 10.2: Run final quality checks

- Run all Vitest tests.
- Run the Vue TypeScript build.
- Run the production build.
- Start the app and manually verify phone and tablet layouts.
- Check accessibility basics: readable contrast, touch targets, and clear labels.

**Completion criteria**

- All Vitest tests pass.
- `npm run build` passes.
- The app is usable on phone and tablet.
- Scheduled runtime, actual runtime, countdown persistence, and overall 105-minute reporting are verified.
