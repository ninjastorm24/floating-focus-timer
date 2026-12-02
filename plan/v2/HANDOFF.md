# Handoff · v2

## Current state · 2026-12-02

V2 tasks are split into **Dev** (`TASK-013`–`TASK-016`) and **Test** (`TASK-017`–`TASK-020`) tracks (DEC-024). Deferred v1 qualification items are folded into `TASK-020`.

- **Dev track:** 4/4 done
  - **TASK-013 · Local storage:** Done (`310e2d5`)
  - **TASK-014 · Daily planner:** Done (`2a62dc0`)
  - **TASK-015 · Task timer:** Done (`918c247`)
  - **TASK-016 · History:** Done (`50c4932`)
- **Test track:** 1/4 done
  - **TASK-017 · Storage & persistence tests:** Done (`tests/v2-storage.smoke.cjs` passed against packaged Windows x64 v2 build `app.asar` SHA-256 `4F65643B39158209425F5EA1E76009D8271F1F91CE64FB823B02864A809B88B6`)
  - **TASK-018**–**TASK-020:** Not Started

## Open issues / notes

- Local `out/Floating Pomodoro-win32-x64/resources/app.asar` had a Windows file lock from another process; packaged v2 test builds currently live in `out/v2-package/Floating Pomodoro-win32-x64/` (`out/` is git-ignored).
- Built-in `node:sqlite` emits Node's `ExperimentalWarning` on stderr in host Node `22.16.0` (DEC-025).

## Next actionable task

Start **TASK-018 · Planner & cycle integration tests (`Test`)**:
- Add and run a packaged Windows integration suite (`tests/v2-cycle.smoke.cjs`) against `out/v2-package/Floating Pomodoro-win32-x64/Floating Pomodoro.exe` covering:
  - Unfinished tasks staying put across days and restarts (`FR-009`, `FR-010`)
  - Task-linked float/pause/resume/reset/expiry & standalone focus (`FR-011`)
  - All 10 duration presets (`5`–`50` min), four 25-min runs across two tasks (`5/5/5/15m` breaks, 100 focus min), four 5-min runs (`1/1/1/3m` breaks, 20 focus min), mixed durations (`5/10/25/50m` → `1/2/5/30m` breaks, 90 focus min), compact view during Focus & Break (including `Skip break` fit & zero overflow), and duplicate-expiry / relaunch recovery (`FR-014`, `FR-015`).
