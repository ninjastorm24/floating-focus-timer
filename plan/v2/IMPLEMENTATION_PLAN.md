# Implementation Plan · v2

## Version 2 · Delivery sequence

Tasks are divided into **Dev** (feature implementation + unit tests) and **Test** (packaged Windows checks, integration journeys, and combined release qualification) so feature delivery and verification progress can be measured independently. See DEC-024. The v1 qualification items keep their recorded statuses and are folded into TASK-020 after v2 feature work finishes. TASK-011 and TASK-012 remain optional enhancements outside this milestone.

### Development track (`Dev`)

| Task | Type | Status | Depends on | Work and acceptance evidence |
|---|---|---|---|---|
| TASK-013 · Local storage | Dev | Done | Existing Electron main process | Verify SQLite availability in Electron main (including packaged sanity check), implement schema initialization and persistence for tasks, completed sessions, run durations and the shared cycle position, and add unit tests (FR-012, FR-015). |
| TASK-014 · Daily planner | Dev | Done | TASK-013 | Add day navigation, create/edit tasks, Pomodoro estimates, manual move and reversible status with IPC/preload wiring and unit tests (FR-009, FR-010). |
| TASK-015 · Task timer | Dev | Done | TASK-014 and existing TimerSession | Add the 10 duration presets (5–50m) and shared focus/short-break/long-break transitions in full and compact views, bind task runs while keeping standalone focus, and add unit tests (FR-011, FR-014, FR-015). |
| TASK-016 · History | Dev | Done | TASK-015 | Add weekly Monday–Sunday bars, date selection and per-task totals using each completed run’s focus minutes (excluding breaks) with unit tests (FR-013). |
| TASK-021 · Task deletion | Dev | Done | TASK-016 | Add confirmed task deletion in the planner UI and Full-window-only IPC (`planner:delete-task`), migrate SQLite schema to v2 (`focus_sessions.task_title`) to preserve completed History sessions and titles separately from standalone focus, detach an active focus run on the deleted task to standalone focus, and cover with unit and packaged Windows smoke tests (FR-010, FR-013, DEC-032). |
| TASK-022 · Automated plan-sync workflow | Dev | Done | TASK-016 | Add shared plan-sync analyzer (`scripts/check-plan-sync.mjs`), Antigravity `Stop` hook (`.agents/hooks.json`) + `sync-plan` skill (`.agents/skills/sync-plan/SKILL.md`), GitHub Actions workflow (`.github/workflows/plan-sync.yml`), `npm run check:plan-sync`, packaging exclusions in `forge.config.js`, and unit tests (DEC-033). |

### Testing & qualification track (`Test`)

| Task | Type | Status | Depends on | Work and acceptance evidence |
|---|---|---|---|---|
| TASK-017 · Storage & persistence tests | Test | Done | TASK-013 | Verify packaged Windows SQLite persistence across fresh install, upgrade from v1, atomic completion credit and cycle-position relaunch (FR-012, FR-015). |
| TASK-018 · Planner & cycle integration tests | Test | Done | TASK-015 | Verify unfinished tasks stay put across days/restarts, task-linked float/pause/resume/reset/expiry, standalone focus, all 10 presets, mixed durations and 4-session break cycle recovery (FR-009, FR-010, FR-011, FR-014, FR-015). |
| TASK-019 · History & v2 acceptance journey | Test | Done | TASK-016 | Run timer regressions, empty-day and week-boundary checks, moved-task historical credit checks, and the packaged Windows v2 acceptance journey (FR-013). |
| TASK-020 · Release qualification (v1 + v2) | Test | In Progress | TASK-017 through TASK-019 | v0.4.2 preflight verified installed-app Squirrel `iconUrl`, `win32metadata`, versioned taskbar `appIconPath`, and packaged v2 storage/cycle/journey checks. Portable taskbar artwork verified. Check the installed shortcut and its pinned icon during installer qualification. Complete deferred v1 manual/hardware/installer checks (TASK-003, TASK-007, TASK-008, TASK-009) and v2 packaged offline sign-off; record release disposition before closing qualification. |

The [1.0.1 roadmap](../v3/IMPLEMENTATION_PLAN.md) owns AI Planner development and its upgrade tests. TASK-020 continues to own the outstanding Windows qualification evidence.
