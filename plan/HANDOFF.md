# Session handoff

TASK-023 provider adapter, Windows `safeStorage` key lifecycle, and full-window-only `window.aiPlanner` IPC are implemented and verified locally; run the opt-in live Gemini spike (`scripts/verify-gemini-spike.mjs`) with a personal `GEMINI_API_KEY` or proceed to TASK-024 / TASK-025. [AI Planner handoff](v3/HANDOFF.md)

- [v2 · Daily tasks and history](v2/HANDOFF.md)
- [v1 · Floating timer and Windows qualification](v1/HANDOFF.md)

The v2 handoff includes the verified portable taskbar icon and its next installed-shortcut check.

Record updates in the affected version.

The v0.4.2 release fixes installed Windows branding (Squirrel `iconUrl`, Start Menu folder metadata, and versioned taskbar icon path) on top of v0.4.1's task deletion (`TASK-021`), compact floating pill fix, and plan-sync workflow (`TASK-022`). See the [v2 handoff](v2/HANDOFF.md) for current verification and remaining installer/hardware qualification.
