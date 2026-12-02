# Handoff · v2

## Current state · 2026-12-02

V2 tasks are split into **Dev** (`TASK-013`–`TASK-016`) and **Test** (`TASK-017`–`TASK-020`) tracks (DEC-024). Deferred v1 qualification items are folded into `TASK-020`.

- **Dev track:** 2/4 done
  - **TASK-013 · Local storage:** Done (`310e2d5`)
  - **TASK-014 · Daily planner:** Done (`src/main/planner.ts`, planner IPC/preload, full-window Daily tasks UI, `tests/planner.test.ts`; verified with 22/22 unit tests and live Electron UI + compact float/expand check)
- **Test track:** 0/4 done — `TASK-017` through `TASK-020` remain **Not Started**.

## Open issues / notes

- Local `out/Floating Pomodoro-win32-x64/resources/app.asar` (and `out/task013-package/.../app.asar`) had a Windows file lock from another process; `out/` is git-ignored. Close any process holding `out/` locks before running `npm.cmd run package`.
- Built-in `node:sqlite` emits Node's `ExperimentalWarning` on stderr in host Node `22.16.0` (DEC-025).

## Next actionable task

Start **TASK-015 · Task timer (`Dev`)**:
- Extend the timer state machine (`src/core/timer.ts`), `TimerSession` (`src/main/session.ts`), and IPC/preload contract with:
  - Focus duration selector (10 presets: 5–50 min in 5-min steps, default 25, locked while running).
  - Shared 4-session focus / short-break (`1/5`) / long-break (`3/5` on run 4) cycle persisted atomically via `FocusStore.recordCompletedFocusRun` on focus expiry (keyed by unique `runId`), with Pause/Resume and Skip break returning to Ready.
  - Task binding (focusing on a selected task or running standalone focus) reflected in both full and compact views, refreshing task counts on completion while leaving manual task status untouched (`FR-011`, `FR-014`, `FR-015`).
- Add unit tests covering duration selection, task-linked & standalone runs, break transitions, skip/reset rules, and exactly-once completion credit.
