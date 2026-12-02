# Decision Log · v2

## DEC-022 · Second product version · 2026-12-02

The owner designated the daily task planner, task-linked Pomodoros and history as v2. Use the existing focus timer so a task has the same full and compact controls as standalone focus. Plan local SQLite storage for tasks and completed sessions because moving a planned task must preserve the dates on which work happened. The package version and release tag will be chosen at release time.

## DEC-023 · Focus duration and break cycle

The owner approved the interactive cycle for v2. Use ten duration presets and count four completed runs across tasks so changing work preserves break progress. Base each break on the run just finished so a 25-minute run earns five minutes, or fifteen on the fourth completion. Sum actual focus minutes independently of the Pomodoro count.

## DEC-024 · Separate Dev and Test tasks for v2 · 2026-12-02

The owner requested separating feature development (`Dev`) from verification and qualification (`Test`) tasks so progress on each track can be measured independently, while deferring remaining v1 qualification checks until after v2 feature development completes. Development tasks (`TASK-013`–`TASK-016`) include typecheck and unit tests; packaged integration, end-to-end journeys, and combined v1/v2 qualification live in `TASK-017`–`TASK-020`.

## DEC-025 · Use built-in `node:sqlite` (`DatabaseSync`) for local storage · 2026-12-02

Selected Node's built-in `node:sqlite` (`DatabaseSync`) instead of a third-party native addon (`better-sqlite3`). Both host Node `22.16.0` and Electron `45.5.0`'s embedded Node `24.22.3` ship `node:sqlite` with `STRICT` tables and WAL support, avoiding native C++ build dependencies, ABI rebuilds, and `asarUnpack` packaging complexity. Verified directly inside a packaged Windows x64 `app.asar` build during TASK-013.

## DEC-026 · v2 package version `0.2.0` · 2026-12-02

The owner selected `0.2.0` (release tag `v0.2.0`) as the package version for the v2 daily tasks, focus cycle, and History release.

## DEC-027 · Modern sidebar dashboard UI refresh · 2026-12-02

Adopted a soft-lavender modern desktop dashboard design using pure HTML/CSS and inline SVGs (zero added dependencies, zero SQLite schema changes): an integrated Windows `titleBarOverlay` light lavender title bar and slim translucent scrollbars, a slim left sidebar (`Dashboard` / `History`) with decorative lavender wave that collapses on narrow widths, four real SQLite-backed KPI summary cards (`Today's Focus Time`, `Completed Tasks`, `Current Streak`, `Pomodoros`) plus an embedded interactive `Weekly Insight` chart exposed via Full-window-only `planner:get-dashboard` IPC, inline task checkboxes with integrated task detail actions, an elevated timer card with a custom anchored 2-column duration popover synced to `#focus-duration` (preserving all 10 presets and the 4-session automatic break cycle), and a lightly polished ultra-compact dark floating pill.

## DEC-028 · Shared orbit-clock artwork · 2026-12-02

Retain the dashboard's violet orbital motif and give it clock hands for recognition at small sizes. The renderer loads one local SVG for both brand placements. Windows packaging uses the multi-resolution ICO for the executable and Setup, while BrowserWindow uses its 256 px PNG export.

## DEC-029 · Windows taskbar grouping · 2026-12-02

Keep the installed app's Squirrel shortcut identity and stable launcher path for taskbar relaunch. Give the portable executable and development shell distinct identities so Explorer can select each build's own artwork and relaunch target when multiple copies are running. Both timer windows use the same details within each build.

## DEC-030 · Dashboard release v0.3.0 · 2026-12-02

Ship the new dashboard metrics, refreshed UI and Windows taskbar branding as a minor release of the v2 product. The package version distinguishes these user-facing additions from v0.2.0.

## DEC-031 · Calendar and task-dialog release v0.4.0 · 2026-12-02

Use a minor release for the new calendar and keyboard-first task workflows. Keep product copy platform-neutral and identify the supported platform on each download.

## DEC-032 · Task deletion with preserved history and active-run detachment · 2026-12-02

Add confirmed task deletion to the Daily Tasks workflow without erasing historical focus metrics or interrupting an active timer. Bump the SQLite schema to version 2 by adding a nullable `task_title` column to `focus_sessions` (migrated in-place via `ALTER TABLE` from v1 databases). Inside the deletion transaction, snapshot the task's title onto linked `focus_sessions` and clear `task_id` before deleting the `tasks` row so History keeps both earned focus minutes and the deleted task's name distinct from standalone focus. If the deleted task is attached to a live running or paused focus session, detach the timer cleanly to standalone focus via `TimerSession.detachTask` so expiry commits without a foreign-key violation.

## DEC-033 · Automated plan-sync workflow · 2026-12-02

Keep `plan/` synchronized with repository changes via a single zero-dependency analyzer ([scripts/check-plan-sync.mjs](../../scripts/check-plan-sync.mjs)) wired into three surfaces: (1) an Antigravity `Stop` lifecycle hook ([.agents/hooks.json](../../.agents/hooks.json)) paired with the [sync-plan skill](../../.agents/skills/sync-plan/SKILL.md) that automatically prompts once per turn when code/test/packaging files change without `plan/` updates, (2) a GitHub Actions workflow ([.github/workflows/plan-sync.yml](../../.github/workflows/plan-sync.yml)) that posts a step summary and advisory warning on PRs and pushes when `plan/` was not touched, and (3) `npm run check:plan-sync` for manual checks. Exclude `.agents/` and `scripts/` from `app.asar` in [forge.config.js](../../forge.config.js).

## DEC-034 · Task deletion, icon polish, and compact pill release v0.4.1 · 2026-12-02

Ship confirmed task deletion (SQLite schema v2 migration with preserved History titles and active-run detachment), consistent button iconography, the compact floating pill sizing fix, and the automated plan-sync workflow as patch release `0.4.1` (tag `v0.4.1`).

## DEC-035 · Keep latest 4 GitHub Releases automatically · 2026-12-02

GitHub imposes no cap on total release count or bandwidth, and offers no built-in repository setting to limit the number of published releases. Per owner preference, configure `.github/workflows/release.yml` with a `prune` job that automatically retains only the 4 most recent published (non-draft) GitHub Releases after every release—and supports manual `workflow_dispatch` runs—deleting older GitHub Release entries and their binary assets while preserving Git tags in repository history. Set temporary staging artifact retention to 7 days.

## DEC-036 · Windows Squirrel `iconUrl`, PE metadata, and versioned taskbar icon path · 2026-12-02

Set `iconUrl` in `@electron-forge/maker-squirrel` ([forge.config.js](../../forge.config.js)) to the repository's `assets/icons/app.ico` so Squirrel no longer downloads Electron's default atom icon into `%LocalAppData%\FloatingPomodoro\app.ico` (Settings → Apps). Add `win32metadata` (`CompanyName` / `ProductName` / `FileDescription: 'Floating Pomodoro'`) so Squirrel places Start Menu shortcuts under `Floating Pomodoro` rather than Electron's default `GitHub, Inc.`. In [src/main/windows.ts](../../src/main/windows.ts), keep `relaunchCommand` on the stable Squirrel stub launcher while pointing `appIconPath` to the versioned `process.execPath` so Windows Explorer's icon cache refreshes cleanly across app upgrades.
