# Data Model And Api · v2

## Version 2 · Persistent records

A task has a stable ID, title, planned local date, estimated session count and manual completion status. Each completed focus session has a unique run ID, optional task ID, optional snapshotted task title (schema version 2, migrated cleanly from schema version 1), completion timestamp, local completion day and focus duration. Moving a task updates its planned date. Deleting a task atomically copies its title onto linked `focus_sessions`, sets their `task_id` to `NULL`, and deletes the task row. History groups session records by their captured completion day, task ID, and resolved title (`COALESCE(tasks.title, focus_sessions.task_title)`), keeping deleted-task sessions separate from standalone focus (`NULL` title) and summing recorded durations. Enforce run ID uniqueness so a retried completion write cannot add duplicate credit. An in-progress run follows the existing close-and-relaunch behavior.

Capture the chosen duration at Start. Persist the next focus position (1–4, initially 1) atomically with the completed run. Key the write by run ID so a duplicate expiry cannot advance the cycle twice. A live break displays the position of the run just finished. Relaunch enters Ready at the stored next position. Group task history by completion day and sum focus durations in minutes. Break transitions create no focus records.

The dashboard calls `window.planner.getDashboardMetrics(selectedDay)` through the named `planner:get-dashboard` IPC handler. Main validates the local date and reads the existing task and session tables. Session totals use the completion day, finished-task totals use the planned date, and Weekly Insight uses the same weekly history query as History.

Task deletion calls `window.planner.deleteTask(id)` through the Full-window-only `planner:delete-task` IPC handler. Main validates the non-empty task ID, removes the task while preserving historical `focus_sessions` and their captured title, and calls `TimerSession.detachTask(id)` so an active focus run on that task continues as standalone focus.
