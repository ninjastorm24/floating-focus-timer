# Progress · v2

## Daily task concept review · 2026-12-02

Created a local interactive mockup in the ignored brinstorm folder. Verified add, edit, session credit, manual completion and reopening, and moving a task with its count in a hidden Electron window. Roadmap statuses stay current because this was a requirements discussion.


Extended the daily task mockup with weekly history and per-day task totals. An Electron check passed for week navigation, selecting a day, focus time totals, and retaining historical credit after marking a task finished and moving it.


## V2 roadmap integration · 2026-12-02

Recorded the second-version scope and delivery sequence. Verified FR-009 through FR-013 appear in both the PRD and roadmap, and TASK-013 through TASK-017 exist. git diff --check passed. This session changed planning documents only.

## Version folder organization

Separated v1 and v2 planning records and updated contributor navigation. Verified local Markdown file targets in the planning tree and contributor entry points, plus TASK-001 through TASK-012 in v1 and TASK-013 through TASK-017 in v2. Roadmap statuses carry forward.

## Focus and break cycle mockup

Added duration selection and automatic short and long breaks to the local planner mockup. A hidden Electron check completed four 25-minute runs and four 5-minute runs across tasks, verified the fourth break duration, cycle reset and History minutes. Production tasks remain planned.

## Approved focus and break cycle

Moved the reviewed mockup behavior into the v2 release requirements, delivery tasks, data contract, UI and acceptance cases. Verified every v2 PRD requirement maps to the roadmap and local v2 documentation links resolve. All implementation tasks remain planned. Application tests were not run for this documentation change.

## Dev/Test track split and TASK-013 local storage · 2026-12-02

Split v2 delivery into explicit `Dev` (`TASK-013`–`TASK-016`) and `Test` (`TASK-017`–`TASK-020`) tracks (DEC-024) so feature development and verification progress can be tracked independently, folding remaining v1 qualification into `TASK-020`.

Completed **TASK-013 · Local storage** (`Dev`):
- Selected built-in `node:sqlite` (`DatabaseSync`) after confirming Electron `45.5.0` ships Node `24.22.3` with `node:sqlite` (DEC-025).
- Extended [src/core/focus.ts](../../src/core/focus.ts) with duration presets (5–50 min in 5-min steps), 4-session cycle helpers, break-length calculation, and timezone-safe local date/week helpers.
- Added v2 shared contracts in [src/shared/v2-types.ts](../../src/shared/v2-types.ts) and implemented `FocusStore` in [src/main/storage.ts](../../src/main/storage.ts) with versioned schema initialization (`PRAGMA user_version = 1`), WAL mode, foreign keys, `STRICT` tables (`tasks`, `focus_sessions`, `cycle_state`), task CRUD/move/status operations, atomic completion credit + cycle-position advancement with `run_id` idempotency, and day/week History queries.
- Wired `FocusStore` startup under `app.getPath('userData')` and shutdown cleanup in [src/main/index.ts](../../src/main/index.ts), and excluded `brinstorm/` from `app.asar` in [forge.config.js](../../forge.config.js).
- Added unit tests in [tests/focus.test.ts](../../tests/focus.test.ts) and [tests/storage.test.ts](../../tests/storage.test.ts).

**Verified evidence:**
- `npm.cmd run typecheck`: exit 0.
- `npm.cmd test`: exit 0, 19/19 unit tests passed (12 existing + 7 new focus/storage tests covering fresh/v1-upgrade init, CRUD/move/status/validation, atomic cycle advancement + duplicate `run_id` idempotency + FK rollback, moved-task history credit across restarts, mixed durations, and unsupported schema version guard).
- Packaged Windows x64 sanity check: packaged via `@electron/packager` using `forge.config.js` rules into `out/task013-package/` (local `out/Floating Pomodoro-win32-x64/resources/app.asar` was held locked by another Windows process), verified `app.asar` contains `dist/src/main/storage.js` and excludes `brinstorm/`, launched `Floating Pomodoro.exe` with an isolated `--user-data-dir`, and confirmed `floating-pomodoro.sqlite` initialized with `user_version = 1`, tables `['cycle_state', 'focus_sessions', 'tasks']`, and `next_cycle_position = 1`.

**Track status:** Dev 1/4 done (`TASK-013` Done; `TASK-014`–`TASK-016` Not Started) · Test 0/4 done (`TASK-017`–`TASK-020` Not Started).

## TASK-014 daily planner · 2026-12-02

Committed and pushed `TASK-013` as `310e2d5`.

Completed **TASK-014 · Daily planner** (`Dev`):
- Added `PlannerApi` in [src/shared/v2-types.ts](../../src/shared/v2-types.ts) and implemented strict runtime IPC payload validation in `PlannerService` ([src/main/planner.ts](../../src/main/planner.ts)).
- Registered Full-window-only planner IPC handlers (`planner:list-tasks`, `planner:create-task`, `planner:update-task`, `planner:move-task`, `planner:set-completed`) with disposal in [src/main/ipc.ts](../../src/main/ipc.ts), wired `FocusStore` in [src/main/index.ts](../../src/main/index.ts), and exposed `window.planner` in [src/preload/index.ts](../../src/preload/index.ts).
- Built the Daily tasks workspace (day picker, prev/next/today controls, task list, selected task details with progress bar, Add/Edit/Move `<dialog>`, and reversible Finished/Unfinished toggle) in [src/renderer/index.html](../../src/renderer/index.html), [src/renderer/timer.css](../../src/renderer/timer.css), and [src/renderer/index.ts](../../src/renderer/index.ts), sized the full window in [src/main/windows.ts](../../src/main/windows.ts), and kept compact mode isolated with all planner chrome hidden.
- Added planner unit tests in [tests/planner.test.ts](../../tests/planner.test.ts).

**Verified evidence:**
- `npm.cmd run typecheck`: exit 0.
- `npm.cmd test`: exit 0, 22/22 unit tests passed (including 3 new planner test suites covering day navigation, unfinished tasks staying put across restarts, create/edit, reversible status, manual move retaining historical day totals, and malformed IPC payload rejection).
- Renderer bundle check: `dist/src/renderer/index.js` contains zero CommonJS `require`/`exports` calls.
- Live Electron UI check (isolated temp profile): verified add task, toggle Finished, edit title/estimate, move to `2026-12-15` (source day empty), Float to compact mode (`182 × 59`, planner hidden, zero X/Y overflow), and Expand back to full view.

**Track status:** Dev 2/4 done (`TASK-013`, `TASK-014` Done; `TASK-015`, `TASK-016` Not Started) · Test 0/4 done (`TASK-017`–`TASK-020` Not Started).

## TASK-015 task timer and break cycle · 2026-12-02

Committed and pushed `TASK-014` as `2a62dc0`.

Completed **TASK-015 · Task timer** (`Dev`):
- Upgraded [src/core/timer.ts](../../src/core/timer.ts) to support 10 focus duration presets (`5`–`50` min, default `25`, locked while running), task-linked and standalone runs, unique `runId` per focus run, live active-task title syncing, automatic transitions from Focus into Short break (`1/5`) or Long break (`3/5` on run 4), pause/resume/skip-break controls, and return to Ready for manual start after break expiry or skip.
- Wired [src/main/session.ts](../../src/main/session.ts) and [src/main/index.ts](../../src/main/index.ts) to load `nextCyclePosition` from `FocusStore` on startup and persist each focus completion + next cycle position atomically via `store.recordCompletedFocusRun`.
- Extended [src/shared/timer-api.ts](../../src/shared/timer-api.ts), [src/main/ipc.ts](../../src/main/ipc.ts), [src/preload/index.ts](../../src/preload/index.ts), and [src/main/windows.ts](../../src/main/windows.ts) with `setDuration`, validated task-bound or standalone `start`, `skipBreak`, live task-title sync on rename, and compact window auto-resizing across Focus/Break transitions.
- Updated [src/renderer/index.html](../../src/renderer/index.html), [src/renderer/timer.css](../../src/renderer/timer.css), and [src/renderer/index.ts](../../src/renderer/index.ts) with the duration selector, 4-session cycle preview strip, task vs standalone focus target toggle, `Start focus` action on selected tasks, break styling and `Skip break` in both full and compact views, and live planner refresh on focus completion.
- Updated and expanded unit tests in [tests/timer.test.ts](../../tests/timer.test.ts) and [tests/session.test.ts](../../tests/session.test.ts).

**Verified evidence:**
- `npm.cmd run typecheck`: exit 0.
- `npm.cmd test`: exit 0, 25/25 unit tests passed (covering all 10 presets, duration locking, mixed-duration 4-session breaks `1/2/5/30`, fractional-ms pause/resume in focus and break, partial-focus reset with zero credit, break skip/expiry, task title sync, atomic SQLite persistence across tasks and standalone focus, and relaunch during a live break restoring Ready at the stored next cycle position).
- Renderer script check: `dist/src/renderer/index.js` contains zero CommonJS `require`/`exports` calls.
- Live Electron UI check (isolated temp profile): verified `25:00` default and `50:00` preset updating cycle preview (`15m long break` → `30m long break`), starting a task-bound run locks duration and survives selecting another task, compact mode displays `Focus · 1/4` (`201 × 59`, zero overflow), Expand restores full view, Reset unlocks duration, and standalone toggle starts standalone focus.

**Track status:** Dev 3/4 done (`TASK-013`, `TASK-014`, `TASK-015` Done; `TASK-016` Not Started) · Test 0/4 done (`TASK-017`–`TASK-020` Not Started).

## TASK-016 focus history · 2026-12-02

Committed and pushed `TASK-015` as `918c247`.

Completed **TASK-016 · History** (`Dev`):
- Extended `PlannerApi` ([src/shared/v2-types.ts](../../src/shared/v2-types.ts)), `PlannerService` ([src/main/planner.ts](../../src/main/planner.ts)), Full-window-only IPC (`history:get-week` in [src/main/ipc.ts](../../src/main/ipc.ts)), and preload ([src/preload/index.ts](../../src/preload/index.ts)) with validated weekly History queries backed by `FocusStore.getWeeklyHistory`.
- Added view tabs (`Daily tasks` / `History`), a live active-timer pill in the topbar when browsing History during an active session, a Monday–Sunday 7-day bar chart with week navigation (`←` / `→`, disabling future weeks), selectable day bars, daily Pomodoro and focus-minute totals (excluding breaks), and per-task breakdown (including standalone focus and zero-state empty days) in [src/renderer/index.html](../../src/renderer/index.html), [src/renderer/timer.css](../../src/renderer/timer.css), and [src/renderer/index.ts](../../src/renderer/index.ts).
- Added History unit tests in [tests/history.test.ts](../../tests/history.test.ts).

**Verified evidence:**
- `npm.cmd run typecheck`: exit 0.
- `npm.cmd test`: exit 0, 27/27 unit tests passed (including 2 new History test suites covering empty weeks, year-rollover Mon–Sun boundaries, mixed durations, excluding short/long break time, standalone focus, and retaining Monday/Wednesday focus minutes after moving and toggling task status).
- Renderer script check: `dist/src/renderer/index.js` contains zero CommonJS `require`/`exports` calls.
- Live Electron UI check (isolated temp profile seeded with 50 min on Monday and 75 min on Wednesday for a moved, finished task): verified starting timer → switching to History shows live `Focus · 25:00` pill, 7 Mon–Sun bars, `5 Pomodoros · 2h 5m focus time this week`, Monday `50 min`, Tuesday `0 min` empty state, Wednesday `75 min` (`1h 15m`), previous week `0 min`, and clicking the timer pill returns to Daily tasks with the timer still running.

**Track status:** Dev 4/4 done (`TASK-013`–`TASK-016` Done) · Test 0/4 done (`TASK-017`–`TASK-020` Not Started).

## TASK-017 packaged storage & persistence verification · 2026-12-02

Committed and pushed `TASK-016` as `50c4932`.

Completed **TASK-017 · Storage & persistence tests** (`Test`):
- Packaged the Windows x64 v2 Electron app into `out/v2-package/Floating Pomodoro-win32-x64/` (`app.asar` SHA-256 `4F65643B39158209425F5EA1E76009D8271F1F91CE64FB823B02864A809B88B6`).
- Added repeatable packaged verification suite [tests/v2-storage.smoke.cjs](../../tests/v2-storage.smoke.cjs).

**Verified evidence:**
- `node tests/v2-storage.smoke.cjs "out/v2-package/Floating Pomodoro-win32-x64/Floating Pomodoro.exe"`: exit 0 (`PASS`).
  - **Fresh install profile**: initialized `floating-pomodoro.sqlite` with `user_version = 1`, `['cycle_state', 'focus_sessions', 'tasks']`, `next_cycle_position = 1`, empty planner, `Focus · 1 of 4` at `25:00`, sandboxed preload surface (`window.planner`, `typeof require === 'undefined'`, `window.open` denied), zero HTTP/HTTPS requests, and clean exit (`0`) with all Electron PIDs terminated.
  - **Upgrade from v1 profile**: launched against a profile with pre-existing `Preferences` and `Local State` and no database; opened empty planner and `Focus · 1 of 4`.
  - **Atomic completion & idempotency**: added and edited a task, completed a 25-minute task-linked run via simulated elapsed clock, observed immediate transition to `Short break · 1 of 4`, live update to `1 of 4 Pomodoros completed` (status remained `Unfinished`), exited cleanly during the live break, verified SQLite stored 1 session (`cycle_position = 1`) and `next_cycle_position = 2`, and verified replaying the same `runId` returned `recorded: false` without duplicating credit or advancing the cycle.
  - **Relaunch**: relaunched the packaged executable against the same profile; confirmed `Ready` (`Focus · 2 of 4`, `25:00`), preserved task progress (`1 of 4`, `Unfinished`), retained History (`25 min`), zero HTTP/HTTPS requests, and clean exit (`0`).
- `npm.cmd run typecheck` and `npm.cmd test`: exit 0, 27/27 unit tests passed.

**Track status:** Dev 4/4 done (`TASK-013`–`TASK-016` Done) · Test 1/4 done (`TASK-017` Done; `TASK-018`–`TASK-020` Not Started).

## TASK-018 planner & cycle packaged integration · 2026-12-02

Committed and pushed `TASK-017` as `132dfc8`.

Completed **TASK-018 · Planner & cycle integration tests** (`Test`):
- Added repeatable packaged Windows integration suite [tests/v2-cycle.smoke.cjs](../../tests/v2-cycle.smoke.cjs) and ran it against `out/v2-package/Floating Pomodoro-win32-x64/Floating Pomodoro.exe` (`app.asar` SHA-256 `4F65643B39158209425F5EA1E76009D8271F1F91CE64FB823B02864A809B88B6`).

**Verified evidence:**
- `node tests/v2-cycle.smoke.cjs "out/v2-package/Floating Pomodoro-win32-x64/Floating Pomodoro.exe"`: exit 0 (`PASS`).
  - **All 10 presets & default**: confirmed 25-min default, verified all 10 presets (`5`–`50` min) in Ready, and confirmed duration dropdown locks while running.
  - **Planner day persistence**: verified unfinished tasks remain on today when navigating to tomorrow and after clean app relaunch.
  - **Partial focus reset**: verified resetting after 120s earns zero session credit and leaves cycle position at 1.
  - **Compact Focus → Break → Skip fit**: floated a task-linked run to top-right, paused/resumed in compact, expired into Short break (`Break · 1/4`, `05:00`) while floating, verified compact auto-resized with all visible controls (`#phase`, `#remaining`, `#primary`, `#skip-break`, `#expand`) fitting with zero overflow, skipped break from compact (`Focus · 2/4`), and expanded back to full view.
  - **Four 25-min runs across two tasks**: verified `05:00`, `05:00`, `05:00`, `15:00` breaks, active timer pill when switching to History mid-run, repeated snapshot calls not duplicating credit, natural long-break expiry returning to Ready (`Focus · 1 of 4`), task counts `2 of 3` and `2 of 2` (both remaining `Unfinished`), and History reporting `4 Pomodoros` / `100` focus minutes.
  - **Four 5-min standalone runs & break relaunch**: verified `01:00`, `01:00`, `01:00`, `03:00` breaks, clean exit during the 4th (long) break, and relaunch opening Ready at `Focus · 1 of 4` with History reporting `20` focus minutes (`Standalone focus`).
  - **Mixed durations (`5 / 10 / 25 / 50` min)**: verified `01:00`, `02:00`, `05:00`, `30:00` breaks and History reporting `4 Pomodoros` / `90` focus minutes.
  - **Isolation**: zero HTTP/HTTPS requests and clean exit (`0`) across all packaged launches.
- `npm.cmd run typecheck` and `npm.cmd test`: exit 0, 27/27 unit tests passed.

**Track status:** Dev 4/4 done (`TASK-013`–`TASK-016` Done) · Test 2/4 done (`TASK-017`, `TASK-018` Done; `TASK-019`, `TASK-020` Not Started).

## TASK-019 History & v2 acceptance journey · 2026-12-02

Committed and pushed `TASK-018` as `cc961cf`.

Completed **TASK-019 · History & v2 acceptance journey** (`Test`):
- Added repeatable packaged Windows acceptance and regression suite [tests/v2-journey.smoke.cjs](../../tests/v2-journey.smoke.cjs) and ran it against `out/v2-package/Floating Pomodoro-win32-x64/Floating Pomodoro.exe` (`app.asar` SHA-256 `4F65643B39158209425F5EA1E76009D8271F1F91CE64FB823B02864A809B88B6`).

**Verified evidence:**
- `node tests/v2-journey.smoke.cjs "out/v2-package/Floating Pomodoro-win32-x64/Floating Pomodoro.exe"`: exit 0 (`PASS`).
  - **Full v2 acceptance journey (executed on both a fresh profile and a simulated v1 profile)**:
    - Created a 5-Pomodoro task on Monday, completed two 25-min sessions (`50 min`), reset a partial 3rd run (zero credit), moved the task to Wednesday, completed three 25-min sessions (`75 min`, including the 4th-run long break) via controlled local wall dates.
    - Verified task read `5 of 5 Pomodoros completed`, toggled Finished → Unfinished → Finished, verified Monday retained `50 min`, empty Tuesday showed `0 min` / empty state, Wednesday showed `75 min` (`1h 15m`), previous week showed `0 min`, and returning restored `5 Pomodoros · 2h 5m`.
    - Replayed a completion write with the same `runId` against the persisted SQLite DB and confirmed total stayed at `5`.
    - Relaunched the packaged app and verified Wednesday task (`5 of 5`, `Finished`), next cycle position (`Focus · 2 of 4`), Monday (`50 min`) and Wednesday (`75 min`) in History, zero HTTP/HTTPS requests, and clean exit (`0`).
  - **v1 timer, windowing, lifecycle & accessibility regressions**:
    - Verified keyboard Float menu (`Enter`, `ArrowDown`, `Escape`), invalid anchor rejection, hidden-renderer `start()` rejection, compact `reset()` and `planner:*` rejection.
    - Verified all 6 screen anchors within 1 DIP and restored normal bounds on Expand.
    - Verified impossible-fit recovery + retry, maximized bounds preservation, separate editor retaining focus while topmost compact timer expired into Short break, paused timer surviving 4000s + double `powerMonitor` resume, 100 expand/float cycles with stable window count (`2`) and listener counts, forced-colors focus outline, narrow layout (`320 × 480`) without horizontal overflow, and clean exit (`0`) directly from compact view.
- `npm.cmd run typecheck` and `npm.cmd test`: exit 0, 27/27 unit tests passed.

**Track status:** Dev 4/4 done (`TASK-013`–`TASK-016` Done) · Test 3/4 done (`TASK-017`–`TASK-019` Done; `TASK-020` Not Started).

## TASK-020 local release preflight for v0.2.0 · 2026-12-02

Committed and pushed `TASK-019` as `a22e2e5`.

Started **TASK-020 · Release qualification (v1 + v2)** (`Test`, `In Progress`):
- Bumped package version to **`0.2.0`** in [package.json](../../package.json) and [package-lock.json](../../package-lock.json) (`DEC-026`) and updated the v2 release summary in [.github/workflows/release.yml](../../.github/workflows/release.yml).
- Added `/^\/out(?:\/|$)/` to [forge.config.js](../../forge.config.js) `packagerConfig.ignore` as defense-in-depth after an ASAR audit caught local `@electron/packager` bundling sibling `out/` entries.

**Verified local evidence (`v0.2.0`):**
- `npm.cmd run typecheck` and `npm.cmd test`: exit 0, **27/27** unit tests passed.
- Clean Windows x64 package (`out/v0.2.0-clean/Floating Pomodoro-win32-x64/`):
  - `app.asar`: `273,120` bytes, `74` files, top-level `[".gitignore","LICENSE","dist","node_modules","package.json","src"]` (excludes `out/`, `plan/`, `brinstorm/`, `tests/`, `.github/`), SHA-256 `2A0F6DF9E9FCAAE773177620A3D4985799ED9F9F193D59EAD2F580472C07026F`.
  - `--squirrel-obsolete`: exit `0`.
  - `node tests/v2-storage.smoke.cjs` (`TASK-017`): **PASS**.
  - `node tests/v2-cycle.smoke.cjs` (`TASK-018`): **PASS**.
  - `node tests/v2-journey.smoke.cjs` (`TASK-019`): **PASS**.
- Dependency audit: `npm audit --omit=dev` reported **0 production vulnerabilities**. Full `npm audit` reported 1 high-severity transitive `tar` advisory in dev-only Electron Forge build tooling (not shipped in `app.asar`).
- Local launch & resource baseline (no debugger flags, 12-core Windows 11 Pro x64 host):
  - 5 warm launches to `ready-to-show`: `195, 306, 360, 422, 405 ms` (median **`360 ms`**).
  - 4-process tree over `35.47 s`: `0.406` CPU seconds (**`0.095%`** of total CPU capacity against 1% target), peak summed working set `463.1 MiB`, maximum **`0`** observed TCP endpoints (`Get-NetTCPConnection`).

**Remaining manual / hardware / policy checks in TASK-020:**
- Disposable Windows desktop verification of `Floating-Pomodoro-0.2.0-Setup.exe` (install, Start menu launch, uninstall) and clean offline Windows run.
- Owner Windows installer warning details (SmartScreen vs Defender) and signing policy decision (`Q-03`).
- Isolated Windows machine live sleep/wake & civil-clock edit readings (`TASK-003`), mixed-DPI secondary-monitor unplug (`TASK-007`), cold-start measurement, and optional Narrator check (`TASK-008`).

**Track status:** Dev 4/4 done (`TASK-013`–`TASK-016` Done) · Test 3/4 done (`TASK-017`–`TASK-019` Done; `TASK-020` In Progress).

## Published GitHub Release v0.2.0 · 2026-12-02

Pushed commit `d487216` to `origin/main` and annotated tag `v0.2.0`. Both GitHub Actions workflows succeeded:
- **Windows build** (`main` @ `d487216`): [run `46856155568`](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46856155568) (`completed` / `success`).
- **Release** (`v0.2.0`): [run `46856223202`](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46856223202) (`completed` / `success`), published [Floating Pomodoro v0.2.0](https://github.com/ninjastorm24/floating-focus-timer/releases/tag/v0.2.0) at `2026-12-02T10:00:26Z` with verified assets:
  - `Floating-Pomodoro-win32-x64-0.2.0.zip` (`158,509,642` bytes) — SHA-256 `e41b342a94d2255ac058b65af554df01b2d2385d0c7aad3962bddabb682fe5d1`
  - `Floating-Pomodoro-0.2.0-Setup.exe` (`155,334,656` bytes) — SHA-256 `e2041e00701b288bd472a599bf206d4758dafa2e80cf3b6750a6d71f03b1dc8b`

All v2 **Dev** tasks (`TASK-013`–`TASK-016`) and automated packaged **Test** tasks (`TASK-017`–`TASK-019`) are **Done**. `TASK-020` remains **In Progress** strictly for the manual/hardware/signing-policy items (disposable-desktop Setup install/uninstall, SmartScreen/signing decision `Q-03`, live sleep/clock readings, mixed-DPI unplug, clean offline Windows run, and cold-start check).

## Modern sidebar dashboard UI refresh · 2026-12-02

Modernized the full-window UI and lightly polished the ultra-compact dark floating pill (`DEC-027`) with zero new dependencies and zero SQLite schema changes:
- Added `DashboardMetrics` in [src/shared/v2-types.ts](../../src/shared/v2-types.ts), implemented `FocusStore.getDashboardMetrics` in [src/main/storage.ts](../../src/main/storage.ts) (today vs. previous-day focus minutes, completed/total tasks, Pomodoros, consecutive-day focus streak, weekly completed tasks, and weekly bar data), validated in [src/main/planner.ts](../../src/main/planner.ts), wired Full-window-only IPC `planner:get-dashboard` in [src/main/ipc.ts](../../src/main/ipc.ts), and exposed `window.planner.getDashboardMetrics` in [src/preload/index.ts](../../src/preload/index.ts).
- Rebuilt [src/renderer/index.html](../../src/renderer/index.html), [src/renderer/timer.css](../../src/renderer/timer.css), and [src/renderer/index.ts](../../src/renderer/index.ts) with the soft-lavender sidebar dashboard (sticky wave accent, hero greeting and `Wed, Dec 2, 2026` date trigger pill with custom Monday–Sunday lavender calendar popover and matching inline Move-task calendar, 4 KPI cards with delta badges, Daily Tasks card with inline completion checkboxes and integrated selected-task action bar, elevated timer card with a custom 2-column anchored duration popover synced to `#focus-duration` and preserving all 10 presets and 4-session break cycle, embedded interactive `Weekly Insight` chart, refreshed History view, `100dvh` full-viewport layout with zero outer page scroll at default and maximized sizes, arrow-free custom translucent lavender scrollbars, responsive collapse down to `320 × 480`, and polished dark compact pill). Enabled Windows native `titleBarStyle: 'hidden'` + light lavender `titleBarOverlay` with a draggable `36px` title bar and adjusted default full window dimensions to `1160 × 760` in [src/main/windows.ts](../../src/main/windows.ts).
- Added unit tests for `getDashboardMetrics` (including yesterday deltas and streak carry-over/reset) in [tests/history.test.ts](../../tests/history.test.ts) and updated the preload key check in [tests/v2-storage.smoke.cjs](../../tests/v2-storage.smoke.cjs).

**Verified evidence:**
- `npm.cmd run typecheck`: exit 0.
- `npm.cmd test`: exit 0, **28/28** unit tests passed.
- Renderer bundle check: `dist/src/renderer/index.js` contains zero CommonJS `require`/`exports` calls.
- Packaged Windows x64 build (`out/ui-refresh-v12/Floating Pomodoro-win32-x64/Floating Pomodoro.exe`, including the redesigned keyboard-first Add/Edit/Move task modal with stepper, quick-pick Pomodoro presets, live duration projection, focus trap, and `Ctrl+N` shortcut):
  - Multi-viewport layout & zero-clipping verification: `1440 × 860` (`shellOverflow: false`, `controlsInsideTimer: true`), `1160 × 760` (`shellOverflow: false`, `controlsInsideTimer: true`), `1080 × 670` (`controlsInsideTimer: true`, `horizOverflow: false`), `1000 × 660` (`controlsInsideTimer: true`, `horizOverflow: false`), and `720 × 520` (`controlsInsideTimer: true`, `horizOverflow: false`).
  - `node tests/v2-storage.smoke.cjs` (`v12`): **PASS**
  - `node tests/v2-cycle.smoke.cjs` (`v12`): **PASS**
  - `node tests/v2-journey.smoke.cjs` (`v12`): **PASS** (including narrow `320 × 480` zero-overflow, `forced-colors` focus outline, 6-anchor float placement and exact normal-bounds restoration, compact fit across Focus/Break/Skip, and 100 expand/float cycles)
  - Visually inspected live rendered Electron screenshots across all 5 viewport sizes, redesigned Add Task & Move Task modals, custom calendar popover, open duration popover, integrated lavender title bar, History, and Compact views.

## Windows logo and app icons (2026-12-02)

Added SVG mark, SVG and PNG wordmarks, eleven transparent square PNGs (16 through 1024 px), and a nine-size Windows ICO under [assets](../../assets/). Typecheck and all 28 unit tests passed. Decoded every ICO size and matched its pixels to the corresponding PNG. The packaged journey passed with a new check that both renderer logos load. Verified the 256 px icon payload in the app and Setup executables and checked the ASAR for both runtime assets.

The local Forge rebuild step exited 1. Built the Windows x64 package directly with the repository's Electron Packager config, then ran Forge makers on that package under `out/brand-assets/`. TASK-020 remains in progress for manual qualification.

## Full app branding and Windows taskbar (2026-12-02)

Added the horizontal sidebar logo and explicit Windows taskbar details for both timer windows (DEC-029). Built the portable ZIP and Squirrel Setup under `out/windows-branded/make/`. Confirmed embedded artwork in the archived app executable and Setup. Launched the portable build, located its running taskbar button through Windows UI Automation and visually confirmed the orbit-clock at 125% scaling (`out/windows-branded/taskbar-button.png`). Typecheck, all 28 unit tests and the packaged v2 journey passed. Installed shortcut pin/relaunch remains part of TASK-020.

## v0.3.0 release preflight · 2026-12-02

Updated public usage, contribution and issue guidance, dashboard API documentation and Windows release notes. The v0.3.0 package passed typecheck, all 28 unit tests and the three packaged Windows suites (storage, cycle, journey) against `out/v0.3.0-preflight/`. The manual installer, offline and hardware checks in TASK-020 remain open.

## Published v0.3.0

[Floating Pomodoro v0.3.0](https://github.com/ninjastorm24/floating-focus-timer/releases/tag/v0.3.0) is published from `0bfb07d`. The [release workflow](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46866550559) and [Windows CI](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46866550352) both passed. The release includes Setup, the portable ZIP and their SHA-256 sidecars. Published checksums follow.

- `Floating-Pomodoro-0.3.0-Setup.exe` SHA-256 `54df9a1f38d467581c41a6381d26daf3ba9f2d4efda8d1211435261e68ca2dbb`
- `Floating-Pomodoro-win32-x64-0.3.0.zip` SHA-256 `c7c9a54bb491a1835ca918627cf47ad5cff2a54f24a14174d60d5ac52019bac5`

## v0.4.0 release preflight

Typecheck and all 28 unit tests passed. All three packaged Windows suites passed against `out/v0.4.0-preflight/`. The journey selected a date through the calendar, opened Add with Ctrl+N, set a five-session estimate with a preset and stepper, submitted with Ctrl+Enter and verified the persisted task. TASK-020 retains its manual installer and hardware checks.

## Published v0.4.0

[v0.4.0](https://github.com/ninjastorm24/floating-focus-timer/releases/tag/v0.4.0) is the latest release, tagged at `fa793cc`. The [release workflow](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46874458329) and [Windows build](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46874457705) passed. Both published SHA-256 sidecars match the GitHub asset digests.

## Task deletion and automated plan-sync workflow · 2026-12-02

Completed **TASK-021 · Task deletion** (`Dev`, `DEC-032`) and **TASK-022 · Automated plan-sync workflow** (`Dev`, `DEC-033`):
- **SQLite schema v2 & task deletion**: Bumped `CURRENT_SCHEMA_VERSION` to `2` in [src/main/storage.ts](../../src/main/storage.ts) with an in-place v1→v2 migration adding nullable `focus_sessions.task_title`. Implemented transactional `FocusStore.deleteTask(id)` to snapshot the task title onto linked `focus_sessions`, clear `task_id`, and delete the task row while keeping History day totals and deleted-task titles distinct from standalone focus (`COALESCE(t.title, fs.task_title)`).
- **Timer detachment & IPC**: Added `FocusTimer.detachTask` ([src/core/timer.ts](../../src/core/timer.ts)) and `TimerSession.detachTask` ([src/main/session.ts](../../src/main/session.ts)) so deleting a task attached to a running or paused focus run converts that run smoothly to standalone focus without interrupting the countdown or triggering a foreign-key error on expiry. Wired `PlannerService.deleteTask` ([src/main/planner.ts](../../src/main/planner.ts)), Full-window-only IPC `planner:delete-task` ([src/main/ipc.ts](../../src/main/ipc.ts)), and `window.planner.deleteTask` ([src/preload/index.ts](../../src/preload/index.ts), [src/shared/v2-types.ts](../../src/shared/v2-types.ts)).
- **UI confirmation modal**: Added a right-aligned trash-icon Delete button (`#delete-task`) and matching icons across task detail actions (`Start focus`, `Mark finished`/`Mark unfinished`, `Edit`, `Move`), `+ Add Task`, `Open full history`, full-view `Skip break`, and dialog Cancel/Submit buttons, plus `Delete` key shortcut on focused task rows and a `'delete'` confirmation mode in `#task-dialog` ([src/renderer/index.html](../../src/renderer/index.html), [src/renderer/timer.css](../../src/renderer/timer.css), [src/renderer/index.ts](../../src/renderer/index.ts)) that focuses Cancel by default and explains when completed sessions stay in History or when an active timer will continue as standalone focus.
- **Compact floating widget sizing & polish**: Moved `.compact` CSS rules after full-window `@media` breakpoints in [src/renderer/timer.css](../../src/renderer/timer.css), reset `min-height: 0` on compact containers so `max-height: 720px` and `max-width: 380px` breakpoints can no longer bloat the floating window, tightened initial compact dimensions to `200 × 58` in [src/main/windows.ts](../../src/main/windows.ts), refined the dark-violet / deep-teal floating pill styling with a vertical control divider and `32px` circular buttons, and added a `width <= 260 && height <= 68` regression assertion to [tests/v2-cycle.smoke.cjs](../../tests/v2-cycle.smoke.cjs).
- **Automated plan-sync workflow**: Created [scripts/check-plan-sync.mjs](../../scripts/check-plan-sync.mjs) (`--check`, `--hook`, `--ci`), workspace skill [.agents/skills/sync-plan/SKILL.md](../../.agents/skills/sync-plan/SKILL.md), Antigravity `Stop` hook [.agents/hooks.json](../../.agents/hooks.json), GitHub Actions workflow [.github/workflows/plan-sync.yml](../../.github/workflows/plan-sync.yml), `check:plan-sync` script in [package.json](../../package.json), and `app.asar` exclusions for `.agents/` and `scripts/` in [forge.config.js](../../forge.config.js). Updated [AGENTS.md](../../AGENTS.md), [README.md](../../README.md), [CONTRIBUTING.md](../../CONTRIBUTING.md), and v2 planning docs.

**Verified evidence:**
- `npm.cmd run typecheck`: exit 0.
- `npm.cmd test`: exit 0, **34/34** unit tests passed (including 6 new tests in [tests/storage.test.ts](../../tests/storage.test.ts), [tests/planner.test.ts](../../tests/planner.test.ts), [tests/timer.test.ts](../../tests/timer.test.ts), [tests/session.test.ts](../../tests/session.test.ts), and [tests/plan-sync.test.ts](../../tests/plan-sync.test.ts)).
- Renderer bundle check: `dist/src/renderer/index.js` contains zero CommonJS `require`/`exports` calls.
- Packaged Windows x64 build (`out/task-delete-verify/Floating Pomodoro-win32-x64/Floating Pomodoro.exe`):
  - ASAR audit: `79` files, top-level `[".gitignore","LICENSE","assets","dist","node_modules","package.json","src"]` (excludes `.agents/`, `.github/`, `scripts/`, `plan/`, `tests/`, `out/`, `brinstorm/`, `referance/`).
  - `node tests/v2-storage.smoke.cjs`: **PASS** (verified schema `user_version = 2` and `window.planner` surface including `deleteTask`).
  - `node tests/v2-cycle.smoke.cjs`: **PASS**.
  - `node tests/v2-journey.smoke.cjs`: **PASS** (verified confirmed deletion of completed task retaining Monday 50m & Wednesday 75m History + title, deletion of an actively running task detaching smoothly to `Standalone focus`, compact-window `planner.deleteTask` rejection, and all v1 window/a11y regressions).

**Track status:** Dev 6/6 done (`TASK-013`–`TASK-016`, `TASK-021`, `TASK-022` Done) · Test 3/4 done (`TASK-017`–`TASK-019` Done; `TASK-020` In Progress).

## v0.4.1 release preflight · 2026-12-02

Bumped package version to `0.4.1` ([package.json](../../package.json), [package-lock.json](../../package-lock.json), `DEC-034`) and updated release notes in [.github/workflows/release.yml](../../.github/workflows/release.yml). Typecheck and all 34 unit tests passed. Packaged `out/v0.4.1-preflight/` passed ASAR audit (`79` files, clean exclusions) and all three packaged Windows smoke suites (`v2-storage.smoke.cjs`, `v2-cycle.smoke.cjs` with `<= 260 × 68` compact bounds guard, and `v2-journey.smoke.cjs` including task deletion and active-run detachment). `TASK-020` retains its manual installer and hardware checks.

## Published v0.4.1

[v0.4.1](https://github.com/ninjastorm24/floating-focus-timer/releases/tag/v0.4.1) is the latest release, tagged at `76d9c38`. The [release workflow](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46880280774), [Windows build](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46880279984), and [Plan sync check](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46880280005) all passed. Both published SHA-256 sidecars match the GitHub asset digests:
- `Floating-Pomodoro-0.4.1-Setup.exe` (`155,490,816` bytes) — SHA-256 `03d846b76ea4c52d732bfa16df5620fb87d34e8c4a1330308226ff62ea2230b8`
- `Floating-Pomodoro-win32-x64-0.4.1.zip` (`158,555,435` bytes) — SHA-256 `aea1ed8283ace843688436bc7e46281e8ef234eb239d630f397508f64eed455d`

## Automated 4-release retention policy · 2026-12-02

Updated [.github/workflows/release.yml](../../.github/workflows/release.yml) (`DEC-035`) with a `prune` job (runs automatically after `publish` and on manual `workflow_dispatch`, default `keep: 4`) to retain only the latest 4 published GitHub Releases while preserving Git tags, and capped temporary release-staging artifact retention at 7 days. Verified with `npm.cmd run check:plan-sync -- --strict` and `git diff --check`.

## Windows installed-app icon & Squirrel metadata fix · 2026-12-02

Diagnosed why the installed Windows app still displayed Electron's default atom icon after upgrading to v0.4.1 (`DEC-036`):
- `@electron-forge/maker-squirrel` lacked `iconUrl`, causing Squirrel to download Electron's default `electron.ico` into `%LocalAppData%\FloatingPomodoro\app.ico` (and `Uninstall\FloatingPomodoro\DisplayIcon`), while missing `win32metadata` placed Start Menu shortcuts under `GitHub, Inc.`.
- Explorer's `iconcache_32.db` also held the pre-v0.3.0 Electron icon cached for the stable Squirrel stub launcher path (`%LocalAppData%\FloatingPomodoro\Floating Pomodoro.exe`).
- Fixed [forge.config.js](../../forge.config.js) with `iconUrl` (verified HTTP 200, `34,375` bytes) and `win32metadata`, and updated [src/main/windows.ts](../../src/main/windows.ts) to point `appIconPath` at the versioned `process.execPath` while preserving the stable stub `relaunchCommand`. Verified with `npm.cmd run typecheck`, `npm.cmd test`, and `npm.cmd run check:plan-sync -- --strict`.

## Published v0.4.2

[v0.4.2](https://github.com/ninjastorm24/floating-focus-timer/releases/tag/v0.4.2) is the latest release, tagged at `09e68eb`. Preflight (`out/v0.4.2-preflight/`) verified PE metadata (`Company=Floating Pomodoro`, `Product=Floating Pomodoro`, `FileVersion=0.4.2`), typecheck, 34/34 unit tests, and `v2-journey.smoke.cjs`. The [release workflow](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46889315255), [Windows build](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46889315065), and [Plan sync check](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46889314929) all passed. The automatic `prune` job retained exactly 4 published releases (`v0.4.2`, `v0.4.1`, `v0.4.0`, `v0.3.0`). Both published SHA-256 sidecars match the GitHub asset digests:
- `Floating-Pomodoro-0.4.2-Setup.exe` (`155,490,304` bytes) — SHA-256 `5db7681148513d6484b3eb2723b76402c11697bdf6c4b8414930a4cf5f1c2cc9`
- `Floating-Pomodoro-win32-x64-0.4.2.zip` (`158,555,429` bytes) — SHA-256 `d18c9103a93a9692919a5eb5ede7b3397409232cf175f3f6da434777f357abcc`

## README showcase screenshots and walkthrough · 2026-12-02

Captured 2× live screenshots from the packaged v0.4.2 Windows build across four key views (`dashboard.png`, `floating-pill.png`, `task-dialog.png`, and `history.png`), framed on soft pastel gradient canvases under [assets/screenshots/](../../assets/screenshots/), visually inspected all four PNGs, and updated [README.md](../../README.md) with a feature overview, screen-by-screen walkthrough, keyboard shortcuts, and Windows install/portable instructions. Confirmed [forge.config.js](../../forge.config.js) ignores `assets/screenshots/` so packaged `app.asar` builds stay unchanged. Verified with `npm.cmd run check:plan-sync -- --strict` and `git diff --check`.

- 2026-12-03 — Added the interactive [AI Planner design](../v3/UI_UX_SPECIFICATION.md). An Electron preview check verified the 100-minute draft, both scripted revisions, selected-task import and duplicate prevention. Plan-sync passed.
