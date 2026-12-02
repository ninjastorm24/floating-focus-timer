# Test Strategy · v2

## Version 2 · Packaged acceptance journey

Use a fresh profile and a v1 profile. Create a five-Pomodoro task, complete two 25-minute sessions, reset a partial run, then move the task to a later day. Complete three sessions on the later day using controlled dates in integration tests. Verify the task reads 5 of 5, the original day retains 50 minutes and the later day shows 75 minutes. Toggle finished and unfinished, restart, and recheck both days. Repeat a completion notification and confirm the total stays at five. In the Windows package verify offline storage, full/compact controls, standalone focus and retained history after relaunch.

## Focus and break acceptance cases

| Scenario | Expected evidence |
|---|---|
| Four 25-minute sessions across two tasks | Break countdowns start at 5, 5, 5 and 15 minutes. History gains four sessions and 100 focus minutes. After the long break, manual Start begins position 1. |
| Four 5-minute sessions | Breaks are 1, 1, 1 and 3 minutes. History gains 20 focus minutes. |
| Mixed durations of 5, 10, 25 and 50 minutes | Breaks are 1, 2, 5 and 30 minutes. History gains 90 focus minutes. |
| Controls and recovery | Verify all ten presets and 25-minute default. Pause/resume, switch views, reset partial focus, skip a short break and let a long break expire. Confirm exact session credit and manual next start. Repeat an expiry callback and relaunch during a break. The completed run appears once and the next cycle position survives restart. |
| Task deletion and schema migration | Delete a completed task via the confirmation modal; verify it disappears from the planner while History retains its focus minutes and task title separately from standalone focus. Delete a task while actively focusing on it; verify the timer continues running as standalone focus and commits cleanly at expiry. Verify schema v1 databases migrate cleanly to v2 and compact mode rejects `planner:delete-task`. |
