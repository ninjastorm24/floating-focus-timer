# Implementation roadmap for release 1.0.1

All product and release tasks below are **Not Started**. The brainstorm is a design fixture. The current package version remains 0.4.2 until release preparation.

| Task | Depends on | Deliverable and completion evidence |
|---|---|---|
| TASK-023 · Provider and key setup | Existing Electron main and authorized IPC | Verify a currently supported Gemini model, endpoint and structured-output schema using a personal key and a non-sensitive prompt. Implement the main adapter and key lifecycle with a fake transport for tests. Exercise missing key, replacement, forgetting and unavailable encryption. Record the model, request limits and redacted outcome. FR-016. |
| TASK-024 · Conversation and revisions | TASK-023 | Add main session ownership, bounds, typed preload methods, draft validation, cancellation and stale-response handling. Verify the two-topic conversation, budget revision and request for separate practice against deterministic fixtures. FR-017, FR-018, FR-020. |
| TASK-025 · Atomic import and migration | Existing v2 planner and storage | Extend shared contracts, PlannerService and FocusStore. Validate and import the reviewed rows in one transaction. Test fresh and upgraded databases, duplicate delivery, concurrent submissions and rollback. FR-019. Can proceed alongside TASK-023. |
| TASK-026 · Planner UI and dashboard integration | TASK-024, TASK-025 | Build the sidebar view, setup, free-text composer, draft editor, states and destination-day refresh. Verify keyboard and narrow-window flows, imported-row state, persistence after relaunch and active-timer continuity. FR-016–020. |
| TASK-027 · Packaged acceptance | TASK-026 | Run the regression suite, mocked provider acceptance in the packaged Windows app, one separately recorded live round trip and the offline journeys. Capture results against the test matrix. |
| TASK-028 · Prepare release 1.0.1 | TASK-027 | Update package.json and package-lock.json together. Update README, security/privacy guidance and release workflow copy describing network use. Build Windows x64 ZIP and Setup, record hashes, verify upgrade from 0.4.2 using a disposable profile and exercise installation and launch. Record inherited TASK-020 disposition. Match the v1.0.1 tag to the qualified package before publication. |

The [v2 roadmap](../v2/IMPLEMENTATION_PLAN.md) owns the outstanding manual qualification work. The [v1 roadmap](../v1/IMPLEMENTATION_PLAN.md) owns the clock, display and pilot evidence. Record new measurements in those tracks only when actually obtained.
