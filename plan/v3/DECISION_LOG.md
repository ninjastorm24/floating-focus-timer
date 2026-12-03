# 1.0.1 decisions

| ID | Status | Decision and rationale |
|---|---|---|
| DEC-037 | Owner-directed | Release 1.0.1 adds a Gemini planner that breaks a conversation into estimated Daily Tasks. The third milestone lives in plan/v3 to retain the repository’s milestone numbering. |
| DEC-038 | Proposed implementation | Use a personal key, a main-owned provider adapter and session-only conversation history. This fits the desktop architecture and bounds what leaves the device. TASK-023 verifies the provider and credential choices. |
| DEC-039 | Proposed implementation | Use a local, reviewed batch import with durable receipts. Users can import offline and retry an interrupted response without duplicating tasks. TASK-025 verifies migration and atomicity. |
