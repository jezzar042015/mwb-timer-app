# Project: Midweek Meeting Runtime App

## 1. Project Overview
Build an application that helps congregations of Jehovah's Witnesses manage and monitor the runtime of their weekly **Our Christian Life and Ministry Meeting** (Midweek Meeting).

The meeting follows a worldwide standardized program published in the *Life and Ministry Meeting Workbook*. Each week has a different program consisting of three main sections, with several assignments or parts under each section.

The application should display the complete program for a selected week and calculate the expected start and end times of every assignment based on:

- The congregation's actual meeting start time.
- The sequence of assignments in the weekly workbook.
- The allotted duration of each assignment, as specified in the workbook and official guidelines.
- The estimated durations of songs and prayers.
The main objective is to help the meeting chairman, speakers, students, and other assigned brothers monitor the time and ensure that the entire meeting finishes within **1 hour and 45 minutes (105 minutes), including songs and prayers**.

This is primarily a runtime management tool, not a meeting assignment management system.

Keep the meeting program and runtime on the Meeting page, separate from schedule import and configuration on the Settings page. Switch between these in-app views without adding a router.

## 2. Official References
Use these official publications as the authoritative sources for meeting structure and timing:

**Sample weekly schedule:**
[https://www.jw.org/en/library/jw-meeting-workbook/january-february-2027-mwb/Life-and-Ministry-Meeting-Schedule-for-January-4-10-2027/](https://www.jw.org/en/library/jw-meeting-workbook/january-february-2027-mwb/Life-and-Ministry-Meeting-Schedule-for-January-4-10-2027/)

**Official meeting guidelines (S-38):**
[https://www.jw.org/en/library/guidelines/Instructions-for-Our-Christian-Life-and-Ministry-Meeting/Instructions-for-Our-Christian-Life-and-Ministry-Meeting/](https://www.jw.org/en/library/guidelines/Instructions-for-Our-Christian-Life-and-Ministry-Meeting/Instructions-for-Our-Christian-Life-and-Ministry-Meeting/)

**Meeting song video runtimes:**
[https://www.jw.org/en/library/videos/#en/categories/VODSJJMeetings](https://www.jw.org/en/library/videos/#en/categories/VODSJJMeetings)

Do not assume that every week has the same number of assignments or that every section has a fixed structure.

The workbook and official guidelines should determine the actual weekly program and allotted durations.

## 3. Meeting Structure
A typical meeting consists of three main sections:

1. Treasures From God's Word
2. Apply Yourself to the Field Ministry
3. Living as Christians
The meeting also includes:

- Opening song and prayer.
- Opening comments.
- A song between the second and third main sections.
- Concluding comments.
- Closing song and prayer.
There are normally three songs and two prayers in the meeting. Add a 30-second chairman welcome and opening-song introduction immediately before the opening song.

The opening and concluding comments are chairman parts. The chairman introduces the regular assignments. Treat the first assignment's introduction as part of the opening comments; add a separate 30-second introduction before each later assignment unless the preceding student assignment's one-minute chairman item already includes that introduction. After Bible Reading and each Apply Yourself to the Field Ministry assignment, add one minute for the chairman's commendation and counsel. When the next assignment is also a student assignment, include its introduction in that same one-minute item rather than adding a separate introduction. These timed items count toward the meeting total.

Use the listed video runtime for a numbered song when available; the configured song duration is a fallback for unknown song numbers. Prayer durations remain estimated:

- Prayers: approximately 1–2 minutes each.
The fallback song duration and prayer duration should be configurable.

The number of assignments within each main section varies from week to week. Some weeks may have three assignments in a section, while others may have more or fewer.

The application must support a flexible, ordered list of assignments rather than a fixed number of predefined assignment slots.

## 4. Meeting Configuration
Each congregation holds its meeting at a different day and time, depending on its location and circumstances.

The application should allow the user to configure:

- Meeting start time.
- Local timezone (use the device's timezone by default, but allow configuration if needed).
- Fallback estimated song duration for songs without a listed runtime.
- Estimated prayer duration.
The meeting start time is the foundation of the entire runtime calculation.

For example, if a congregation starts its meeting at 6:00 PM, all scheduled start and end times should be calculated from that time.

Changing the meeting start time should recalculate the entire program automatically.

## 5. Weekly Meeting Program
The application should display all assignments for the selected week in their correct sequence.

Each assignment should contain:

- Assignment number, when applicable.
- Assignment title.
- Main meeting section.
- Allotted duration in minutes.
- Scheduled start time.
- Scheduled end time.
For example:

**Treasures From God's Word**

Assignment | Duration

Opening Comments | 1 min

1. Perhaps They Will Take Notice | 10 min

2. Spiritual Gems | 10 min

3. Bible Reading | 4 min
The next section should follow the correct sequence, including any intervening songs.

The program must be data-driven. Do not hardcode the assignments, their number, or their durations.

A weekly program should be representable as an ordered collection of timed items, with section headings used for grouping and presentation.

Songs and prayers should also be represented as timed items in the program.

### Monthly schedule import

The weekly schedules are supplied as a monthly JSON file produced by the existing schedule-parsing application. The user imports each month's file into this app manually; the app does not fetch or scrape the schedule from JW.org.

The importer should:

- Read the month metadata and all weekly programs in the file.
- Convert each week's `gems`, `ministry`, and `living` collections into Treasures From God's Word, Apply Yourself to the Field Ministry, and Living as Christians, respectively, preserving their source order.
- Preserve the source week and part identifiers, titles, references, section, assignment order, and published allotted durations.
- When a part has no `title`, use its `reference` as its display label when available.
- Treat the source `time` value for a part as its allotted duration in minutes.
- Preserve useful source metadata, such as Bible reading, song numbers, and roles, even when it is not needed for runtime calculations.
- Ignore non-timed accessory records, such as reader labels, as separate timed items while retaining relevant metadata where appropriate.
- Add the opening song and prayer before the weekly parts, the second song between the ministry and living sections, and the closing song and prayer after concluding comments. Use the month's song list for song numbers.
- Use the listed JW.org meeting-song video runtime for known song numbers; use the configured song estimate when a number has no listed runtime.
- Add separate 30-second chairman introductions before regular assignments after the first, plus one-minute commendation and counsel items after Bible Reading and each ministry assignment.
- Use the configured estimated duration for prayers because the source file does not supply their runtime.
- Validate the file and report invalid or incomplete weeks clearly; do not silently discard or invent assignment durations.

An imported monthly schedule is the source program data. Runtime calculations and congregation configuration must not overwrite its published titles, order, or allotted durations. Users can select any imported week to run its meeting.

## 6. Core Feature: Dynamic Runtime Calculation
This is the most important feature of the application.

There are two different concepts:

**A. Scheduled runtime**

This is the calculated timeline based on the meeting start time and the allotted durations of all preceding items.

Every assignment has a scheduled start and end time.

**B. Actual runtime**

This is the runtime adjusted according to when the person actually starts the assignment.

The application must consider the scheduled end time and the actual start time when determining the assignment's target end time.

### Runtime calculation rule
For an assignment:

Actual Target End Time = Earlier of:

1. Its originally calculated scheduled end time.
2. Its actual start time plus its allotted duration.
In formula form:

`actualEnd = min(scheduledEnd, actualStart + allottedDuration)`

This rule is essential.

The application must NOT simply restart the full allotted duration when someone starts late.

### Example
Suppose an assignment is:

**6:05 PM — "Bangin Man La Masabtan Nira an Karuyag Sidngon Hito" (10 min.)**

Its scheduled timeline is:

- Scheduled start: 6:05 PM
- Scheduled end: 6:15 PM
- Allotted duration: 10 minutes
Consider three scenarios:

**Scenario 1: Starts on time**

Actual start: 6:05 PM

Target end: 6:15 PM

Available time: 10 minutes.

**Scenario 2: Starts late**

Actual start: 6:07 PM

Target end: 6:15 PM

Available time: 8 minutes.

The application should show a countdown to 6:15 PM, not restart a 10-minute countdown.

**Scenario 3: Starts early**

Actual start: 6:04 PM

Target end: 6:14 PM

Available time: 10 minutes.

Because the assignment started before its scheduled start, it receives its full allotted 10 minutes. The following assignment can consequently start earlier.

### Important behavior
The target end time should be calculated when the user starts the assignment.

Once started, the countdown should continue toward that target end time.

The countdown must not change simply because the user navigates away from the assignment or returns to it.

Use the actual clock rather than relying on a decrementing counter that can drift over time.

## 7. Handling Overtime and Delays
One assignment going overtime affects the remaining meeting timeline.

The application should make it easy to see:

- Which assignment is currently running.
- Its scheduled end time.
- Its actual target end time.
- The remaining time.
- Whether the assignment is already overtime.
- The next assignment and its scheduled runtime.
The application should support the practical meeting arrangement where brothers handling subsequent assignments voluntarily adjust their time to help the congregation finish within the overall meeting limit.

For example:

If the preceding assignment finishes late, the next brother should see how much time remains until his scheduled end time.

He should not automatically receive a fresh full-duration countdown.

Similarly, if the preceding assignment finishes early, the next brother may begin early and receive his full allotted duration, potentially moving the remaining meeting timeline forward.

The application should never automatically change the official allotted duration of an assignment. It should calculate the available presentation time based on the runtime rules.

## 8. User Interface
The application should have two important views.

### A. Weekly Meeting Overview
Display the complete program for the selected week.

Each assignment should show:

- Title.
- Duration.
- Scheduled start time.
- Scheduled end time.
- Current status (upcoming, ongoing, completed).
The three main sections should be visually grouped.

Songs and prayers should appear in their correct positions.

The currently running assignment should be easy to identify.

Users should be able to select any assignment to view its runtime.

### B. Assignment Runtime View
When a user selects an assignment, display a clear, prominent countdown.

For example:

**1. Bangin Man La Masabtan Nira an Karuyag Sidngon Hito**

Scheduled: 6:05 PM – 6:15 PM

Actual start: 6:07 PM

<large countdown>

07:32

Target end: 6:15 PM

The countdown should update continuously.

Show the current clock time in the configured timezone. If the user starts an item by mistake, allow them to undo the active, unfinished start without changing the scheduled program or completed items.

The user should have an obvious action to start the assignment.

When the assignment starts, capture the actual start time and calculate its target end time using the runtime rule.

Provide an appropriate way to finish the assignment and proceed to the next one.

The weekly overview should provide a confirmed reset of the selected week's tracking state. Resetting clears starts, targets, completion status, and the active timer without changing the imported schedule or configuration.

The interface should be simple, readable from a distance, and usable on a phone or tablet.

## 9. Overall Meeting Duration
The official meeting duration is 105 minutes, including all songs and prayers.

The application should calculate:

- Expected meeting end time.
- Official maximum meeting end time (meeting start + 105 minutes).
- Total planned duration.
- Remaining time until the 105-minute limit.
If the calculated program exceeds the 105-minute limit, clearly identify the discrepancy.

When the program exceeds 105 minutes and has concluding comments, adjust the final assignment before concluding comments first. Keep that assignment at a minimum of one minute; spread any remaining reduction equally across earlier assignments, also keeping them at least one minute. If the overage cannot be absorbed, continue to show the remaining discrepancy.

These are runtime-only adjustments: preserve each published duration in the imported source and clearly show any adjusted duration and its original value.

## 10. Important Business Rules

1. The weekly program is unique and must be configurable.
2. Assignment count and duration must never be hardcoded.
3. The meeting start time is configurable.
4. Songs and prayers are included in the overall runtime.
5. The meeting must finish within 105 minutes.
6. Every assignment has an allotted duration from the workbook or applicable guidelines.
7. Starting late does not extend the originally scheduled end time.
8. Starting early gives the assignment its full allotted duration, allowing subsequent assignments to move earlier.
9. Runtime calculations must use actual clock timestamps.
10. Navigating between screens must not reset an active countdown.
11. The application must preserve the original weekly program and its official allotted durations.
12. The application should accommodate different meeting start times and timezones.
13. Monthly schedules are imported manually from the existing schedule parser's JSON output; the app does not automatically fetch or scrape schedules.
14. One monthly import may contain multiple weeks, and the app must make those weeks selectable.
15. Importing must preserve source program metadata and published part durations; runtime-only items must not mutate the source data.
16. The imported source provides song numbers but not runtimes; use the listed JW.org video runtime for known songs, the configured song estimate as fallback, and the configured prayer estimate for prayers.
17. Untimed accessory records are metadata, not meeting-duration items.

## 11. Development Approach
Before implementing the application:

1. Review the existing project structure and technology stack, if a codebase already exists.
2. Understand the meeting structure and the runtime rules described above.
3. Identify the appropriate data model for weekly programs, sections, assignments, songs, and prayers.
4. Design and verify the runtime calculation logic independently before building the UI.
5. Identify edge cases and propose solutions before making assumptions about business rules.
6. Keep the runtime calculation independent of UI components so it can be tested thoroughly.
Do not begin by assuming a fixed weekly schedule or building a simple countdown timer.

The central feature is the dynamic calculation of each assignment's target end time in relation to the overall meeting timeline.

## 12. Expected Outcome
The finished application should allow a congregation to:

1. Configure its regular meeting start time.
2. Manually import a monthly schedule JSON file and select a week from it.
3. View the calculated runtime for every assignment.
4. Select an assignment and start its countdown.
5. See exactly when that assignment should finish, even if it starts earlier or later than scheduled.
6. Monitor the overall meeting timeline.
7. Help subsequent speakers adjust their available time when necessary.
8. Finish the entire meeting within the official 105-minute limit.
**Product philosophy:**

The application should help the congregation stay aware of the meeting schedule without becoming a distraction during the meeting.

It is a practical time-management companion for the chairman and brothers handling assignments, not a replacement for the official meeting guidelines.