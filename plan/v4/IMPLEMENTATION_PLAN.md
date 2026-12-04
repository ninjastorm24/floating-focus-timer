# Implementation plan for 1.1.0

Build from tag `v1.0.3` (`b74f2bc`). Start with notes because they fix a visible loss of information and become part of the backup format. The sequence below is a delivery order. The dependency column identifies which earlier work each task actually needs.

| Task | Status | Depends on | Deliverable and completion evidence |
| --- | --- | --- | --- |
| TASK-029 · Editable task notes | Done | Existing task and AI import services | FR-021. Shipped SQLite schema 4 (`tasks.note TEXT NOT NULL DEFAULT ''`), manual create/edit/clear/title-only preserve, AI learning-step import with 1.0.3-compatible receipt fingerprints, and shared dialog/details UI. Verified fresh and v1/v2/v3→v4 migrations (with rollback/retry), replay after edit/deletion, 62/62 unit tests, and Electron `ai-planner-ui.smoke.cjs` offline relaunch. |
| TASK-030 · Completion alerts | Done | Existing timer and preference store | FR-022. Added explicit `CompletedBreakEvent` in `src/core/timer.ts`, `breakComplete` emission in `TimerSession`, packaged local chime `assets/chime.wav`, `CompletionAlertDispatcher` (`src/main/alerts.ts`) with silent generic OS notifications and single-window chime IPC, extended `AppPreferencesStore` with opt-in `chimeEnabled`/`notificationEnabled` (default off, upgrading legacy theme-only files), and independent App Settings toggles. Verified with `typecheck`, 65/65 unit tests (including all 4 preference combos, natural focus/short/long break expiry, quiet skip/reset, and notification failure resilience), and Electron `ai-planner-ui.smoke.cjs`. |
| TASK-031 · Light, Dark and System appearance | Not Started | Existing accent themes and preference store | FR-023. Apply appearance to both windows and native chrome. Verify the settings migration preserves the accent and alert choices, including after relaunch. |
| TASK-032 · Weekly CSV export | Not Started | Existing session history | FR-024. Export per-run rows through App Settings. Compare the selected week to History, including standalone and deleted-task sessions. |
| TASK-033 · JSON backup and restore | Not Started | TASK-029 | FR-025. Round-trip the completed task schema and receipts. Verify preview, explicit replacement, rollback, restored cycle position and cross-platform portability. |
| TASK-034 · Packaged acceptance | Not Started | TASK-029–033 | Run the feature matrix and inherited regressions with disposable profiles. Record app version, OS, artifact and result for Windows x64 and macOS arm64. [Test strategy](TEST_STRATEGY.md) |
| TASK-035 · Prepare release 1.1.0 | Not Started | TASK-034 | Update package and lockfile version, release notes and user-facing docs. Build the versioned Windows and macOS artifacts, confirm the candidate matches qualified code, and record checksums and release disposition. |

## Begin TASK-029

1. Extend the existing AI import test. Import a reviewed learning step, edit the saved note, replay the original operation, and assert one task with the edited note. [Import tests](../../tests/ai-planner-import.test.ts)
2. Implement fresh and upgraded SQLite storage, then thread the note through task reads, manual writes and the AI transaction. Exercise title-only edits and pre-1.1.0 receipts. [Planner](../../src/main/planner.ts) · [Storage](../../src/main/storage.ts)
3. Connect the shared task dialog and selected-task details. In a packaged app, import a step, edit it, close and relaunch offline. Record the observed text and migration result in [progress](PROGRESS.md). [AI UI smoke](../../tests/ai-planner-ui.smoke.cjs)
