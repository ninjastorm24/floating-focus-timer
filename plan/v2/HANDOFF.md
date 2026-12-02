# Handoff · v2

## Current state · 2026-12-02

V2 tasks are split into **Dev** (`TASK-013`–`TASK-016`) and **Test** (`TASK-017`–`TASK-020`) tracks (DEC-024). Deferred v1 qualification items are folded into `TASK-020` so feature development can proceed smoothly.

- **Dev track:** 1/4 done — **TASK-013 · Local storage** is **Done** (`src/core/focus.ts`, `src/shared/v2-types.ts`, `src/main/storage.ts`, wired into `src/main/index.ts`, verified with 19/19 unit tests and a packaged Windows x64 `node:sqlite` sanity check under `app.asar`).
- **Test track:** 0/4 done — `TASK-017` through `TASK-020` remain **Not Started**.

## Open issues / notes

- Local `out/Floating Pomodoro-win32-x64/resources/app.asar` (and the temporary `out/task013-package/.../app.asar`) had a Windows file lock when unlinking during packaging; `out/` is git-ignored. Close any process holding `out/` locks before running `npm.cmd run package` cleanly.
- Built-in `node:sqlite` emits Node's `ExperimentalWarning` on stderr in host Node `22.16.0` (DEC-025).

## Next actionable task

Start **TASK-014 · Daily planner (`Dev`)**:
- Expose named planner commands over main IPC and the sandboxed preload (`listTasksByDate`, `createTask`, `updateTask`, `moveTask`, `setTaskCompleted`) backed by `FocusStore`.
- Build the Daily tasks view (day navigation, task list, create/edit/move dialog, reversible finished/unfinished status, selected task detail panel) while keeping v1 timer controls intact.
- Add unit tests for the planner IPC/controller behavior (`FR-009`, `FR-010`).
