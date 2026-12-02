# Handoff · v2

## Current state · 2026-12-02

V2 tasks are split into **Dev** (`TASK-013`–`TASK-016`) and **Test** (`TASK-017`–`TASK-020`) tracks (DEC-024). Deferred v1 qualification items are folded into `TASK-020`.

- **Dev track:** 3/4 done
  - **TASK-013 · Local storage:** Done (`310e2d5`)
  - **TASK-014 · Daily planner:** Done (`2a62dc0`)
  - **TASK-015 · Task timer:** Done (`src/core/timer.ts`, `src/main/session.ts`, `src/main/ipc.ts`, `src/preload/index.ts`, `src/renderer/*`, `tests/timer.test.ts`, `tests/session.test.ts`; verified with 25/25 unit tests and live Electron UI + compact check)
- **Test track:** 0/4 done — `TASK-017` through `TASK-020` remain **Not Started**.

## Open issues / notes

- Local `out/Floating Pomodoro-win32-x64/resources/app.asar` (and `out/task013-package/.../app.asar`) had a Windows file lock from another process; `out/` is git-ignored. Close any process holding `out/` locks before running `npm.cmd run package`.
- Built-in `node:sqlite` emits Node's `ExperimentalWarning` on stderr in host Node `22.16.0` (DEC-025).

## Next actionable task

Start **TASK-016 · History (`Dev`)**:
- Expose a Full-window-only history IPC query (`history:get-week`) via preload (`window.historyApi` or `window.planner.getWeeklyHistory(selectedDay)`) backed by `FocusStore.getWeeklyHistory(selectedDay)` with strict date validation.
- Add view tabs (`Daily tasks` / `History`) in the full window so switching views preserves the active timer and cycle position.
- Render the Monday–Sunday 7-day bar chart with week navigation (`←` / `→`, disabling future weeks), selectable day bars, daily total sessions + formatted focus minutes (excluding breaks), and per-task focus-minute breakdown (including zero-state empty days and standalone focus sessions).
- Add unit tests covering History IPC validation, week boundaries, empty days, mixed durations, and retained historical credit after task moves (`FR-013`).
