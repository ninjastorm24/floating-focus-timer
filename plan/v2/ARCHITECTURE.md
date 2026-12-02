# Architecture · v2

## Version 2 · Storage and timer ownership

The app uses one local SQLite database under Electron's per-user app data directory. Main owns database access and the single timer. Expose named task commands and history queries through preload. Keep scheduling and navigation independent of the active run. TASK-013 verifies the SQLite binding and packaging before the UI depends on it.

Main owns the phase, run duration and cycle position. Both windows render the same snapshot. Handle focus expiry once, commit the completion and next cycle position together, and enter the corresponding break. Break expiry returns to Ready. The scheduler uses the existing elapsed clock for both countdowns.

Deleting a task runs inside a single SQLite transaction that snapshots the task title onto any linked `focus_sessions` rows and clears their `task_id` foreign key before removing the task row. If the deleted task is currently attached to a running or paused focus session, Main detaches the active run to standalone focus and broadcasts the updated snapshot so the countdown and completion write succeed without interruption.
