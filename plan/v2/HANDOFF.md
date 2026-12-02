# Handoff · v2

## Current state · 2026-12-02

V2 tasks are split into **Dev** (`TASK-013`–`TASK-016`) and **Test** (`TASK-017`–`TASK-020`) tracks (DEC-024). Deferred v1 qualification items are folded into `TASK-020`.

- **Dev track:** 4/4 done (all v2 features implemented!)
  - **TASK-013 · Local storage:** Done (`310e2d5`)
  - **TASK-014 · Daily planner:** Done (`2a62dc0`)
  - **TASK-015 · Task timer:** Done (`918c247`)
  - **TASK-016 · History:** Done (`history:get-week` IPC/preload, `Daily tasks` / `History` view tabs, Monday–Sunday 7-day bar chart, week navigation, per-task focus-minute breakdown, `tests/history.test.ts`; verified with 27/27 unit tests and live Electron UI check)
- **Test track:** 0/4 done — `TASK-017` through `TASK-020` are now ready to execute.

## Open issues / notes

- Local `out/Floating Pomodoro-win32-x64/resources/app.asar` (and `out/task013-package/.../app.asar`) had a Windows file lock from another process; `out/` is git-ignored. Close any process holding `out/` locks before running `npm.cmd run package`.
- Built-in `node:sqlite` emits Node's `ExperimentalWarning` on stderr in host Node `22.16.0` (DEC-025).

## Next actionable task

Begin the **Test** track starting with **TASK-017 · Storage & persistence tests (`Test`)**:
- Build the packaged Windows x64 v2 app and verify SQLite persistence in the packaged executable across:
  - Fresh profile initialization
  - Upgrade from a v1 profile (`userData` without database)
  - Atomic focus completion credit, duplicate `runId` idempotency, and `nextCyclePosition` survival across app relaunches (`FR-012`, `FR-015`).
- Then proceed through **TASK-018** (planner & cycle integration tests), **TASK-019** (History & v2 acceptance journey + v1 timer regressions), and **TASK-020** (combined v1 + v2 release qualification).
