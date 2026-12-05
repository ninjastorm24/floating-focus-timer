# Architecture for 1.1.0

Electron main continues to own SQLite, the live timer, file operations and app preferences. The full window edits tasks and settings through named preload methods. Compact mode renders the effective appearance and controls the same timer. [Timer architecture](../v1/ARCHITECTURE.md) · [Storage ownership](../v2/ARCHITECTURE.md)

| Feature | Planned change |
| --- | --- |
| Settings | The full renderer routes Settings through the same navigation as Dashboard, AI Planner and History. Category tabs select local panels. The renderer reads the local data summary when Data & storage opens and delegates preference writes and file actions to the existing preload methods. |
| Notes | Extend the task record in the existing store and planner. For the first successful import, main resolves the reviewed row to its draft learning step and inserts the note in the existing task-and-receipt transaction. Keep the client request fingerprint compatible with 1.0.3 so replay works even after the draft is gone. [Import service](../../src/main/ai-planner-session.ts) |
| Alerts | In the timer core, distinguish natural break expiry from an early skip or reset. Use the main session’s successful focus completion and the explicit break event to dispatch each enabled alert channel once. Use generic notification text, a packaged local chime and a silent native notification so the chime setting controls sound. A window switch, new subscriber or renderer reload cannot replay an event. [Timer session](../../src/main/session.ts) |
| Appearance | Extend the atomic preferences store with appearance and alert settings. Main resolves System from the OS and applies native window colors when it changes. Both renderers use the resolved appearance and existing accent tokens. Hydrate a newly opened window before showing it. [Preferences](../../src/main/preferences.ts) · [Windows](../../src/main/windows.ts) |
| Export and restore | Use native file pickers in main. Write exports from a consistent database read to a temporary sibling file and finalize only after success. For restore, validate once, preview the parsed data, then replace the database contents within one SQLite transaction. Require a Ready timer at confirmation so a running or paused session can be resumed or finished first. Refresh timer cycle state, planner, history and draft state after commit. [Store](../../src/main/storage.ts) · [IPC](../../src/main/ipc.ts) |

Keep the existing full-window sender checks for task, settings and file operations. The renderer receives counts and results. File paths, credential storage and direct database access stay in main.

During `npm run dev`, main starts watching renderer files after the full window's first `loadURL` resolves. Subsequent UI edits reload the open windows. Closing the full window cancels any pending reload and closes the watchers. [Window startup](../../src/main/index.ts)
