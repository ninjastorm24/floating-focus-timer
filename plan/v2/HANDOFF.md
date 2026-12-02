# Handoff · v2

## Current state · 2026-12-02

V2 tasks are split into **Dev** (`TASK-013`–`TASK-016`) and **Test** (`TASK-017`–`TASK-020`) tracks (DEC-024). Deferred v1 qualification items are folded into `TASK-020`.

- **Dev track:** 4/4 done (`TASK-013` `310e2d5`, `TASK-014` `2a62dc0`, `TASK-015` `918c247`, `TASK-016` `50c4932`)
- **Test track:** 2/4 done
  - **TASK-017 · Storage & persistence tests:** Done (`132dfc8`)
  - **TASK-018 · Planner & cycle integration tests:** Done (`tests/v2-cycle.smoke.cjs` passed against packaged Windows x64 v2 build `app.asar` SHA-256 `4F65643B39158209425F5EA1E76009D8271F1F91CE64FB823B02864A809B88B6`)
  - **TASK-019**–**TASK-020:** Not Started

## Open issues / notes

- Local `out/Floating Pomodoro-win32-x64/resources/app.asar` had a Windows file lock from another process; packaged v2 test builds live in `out/v2-package/Floating Pomodoro-win32-x64/` (`out/` is git-ignored).
- Built-in `node:sqlite` emits Node's `ExperimentalWarning` on stderr in host Node `22.16.0` (DEC-025).

## Next actionable task

Start **TASK-019 · History & v2 acceptance journey (`Test`)**:
- Add and run a packaged Windows acceptance suite (`tests/v2-journey.smoke.cjs`) against `out/v2-package/Floating Pomodoro-win32-x64/Floating Pomodoro.exe` covering:
  - The full v2 acceptance journey from `plan/v2/TEST_STRATEGY.md` (5-Pomodoro task on Monday → 2 × 25m runs → reset partial run → move task to Wednesday → 3 × 25m runs on Wednesday via controlled wall dates → verify `5 of 5`, Monday retains `50 min`, Wednesday shows `75 min`, empty Tuesday shows `0 min`, toggle finished/unfinished, restart, recheck both days and week boundaries).
  - v1 timer & windowing regressions (6 screen anchors, focus/keyboard workflow, forced colors, narrow layout, display-change/wake lifecycle recovery, 100 expand/float cycles with stable listener counts, and both exit paths).
