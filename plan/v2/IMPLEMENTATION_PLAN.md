# Implementation Plan · v2

## Version 2 · Delivery sequence

All five tasks are planned. The v1 qualification items keep their recorded statuses. TASK-011 and TASK-012 remain optional enhancements outside this milestone.

| Task | Depends on | Work and acceptance evidence |
|---|---|---|
| TASK-013 · Local storage | Existing Electron main process | Verify SQLite in packaged Electron on Windows. Implement schema initialization and persistence for tasks, run durations and the shared cycle position. Test fresh install, upgrade from v1 and relaunch (FR-012, FR-015). |
| TASK-014 · Daily planner | TASK-013 | Add day navigation, create/edit, estimates, manual move and reversible status. Verify unfinished tasks stay put across days and restarts (FR-009, FR-010). |
| TASK-015 · Task timer | TASK-014 and existing TimerSession | Add the duration selector and shared focus/short-break/long-break transitions in full and compact views. Bind task runs to the selected task. Verify float, pause, resume, reset, expiry, and exactly-once completion. Exercise standalone focus too (FR-011, FR-014, FR-015). |
| TASK-016 · History | TASK-015 | Add weekly bars, date selection and per-task totals using each completed run’s focus minutes. Exclude breaks. Test empty days, week boundaries and historical credit after moving a task (FR-013). |
| TASK-017 · Qualify v2 | TASK-013 through TASK-016 | Run timer regressions and the packaged Windows v2 journey and four-session cycle checks in the test strategy. Record evidence and release disposition before tagging. |
