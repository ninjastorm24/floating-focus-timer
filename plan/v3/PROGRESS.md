# 1.0.1 progress

## 2026-12-03 · Release planning and baseline audit

Reviewed the v1 and v2 roadmaps, package and release configuration, authorized IPC, renderer navigation and CSP, planner validators, SQLite initialization, local mockup and existing test inventory. The package declares 0.4.2 and the database declares schema version 2. The planner creates one task per command. Live chat, key management and batch import require implementation. The old roadmap records portable and automated checks and leaves manual Windows qualification open.

Added the requirements, screen flow, proposed contracts and delivery sequence for 1.0.1. Extended sync-plan recommendations to include this milestone for AI Planner files or a diff touching its plan. Existing v2 recommendations remain available for shared modules. The checker remains advisory.

Verification on the planning change: `npm.cmd run typecheck` passed. `npm.cmd test` passed all 35 tests, including the new milestone-routing regression. `npm.cmd run check:plan-sync` and `git diff --check` passed. All relative file targets in Markdown links under plan/ resolved. Live Gemini and packaged 1.0.1 checks belong to TASK-023 and TASK-027.
