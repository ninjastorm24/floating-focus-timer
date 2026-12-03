# 1.0.1 progress

## 2026-12-03 · TASK-026 AI Planner UI, header Settings key dialog and Dashboard integration

Committed TASK-025 at `0803866` and completed TASK-026 (`DEC-041`):

- Added the **AI Planner** navigation tab between Dashboard and History in `src/renderer/index.html`, styled in `src/renderer/timer.css` (lavender theme, viewport-fit desktop split panes, narrow-window stacking + jump-to-draft control, compact floating pill untouched) and wired in `src/renderer/index.ts`.
- Added the **Gemini API status/settings pill** (`#ai-settings-btn`, showing the curved Gemini 4-point star, cog icon, and live `API Key Saved` / `Session Key` / `Add API Key` status) in the AI Planner topbar opening `#ai-settings-dialog` (stored-key card with masked preview + **Update** and **Delete** buttons, model picker with opt-in **Load available models** backed by `GET /v1beta/models?pageSize=100` and persisted selection in `ai-planner-config.json` per `DEC-042`, styled rounded API key input with show/hide toggle while typing and immediate clear on submit, session-only fallback when Windows encryption is unavailable, and shield-icon Google data-sharing disclosure).
- Built the full conversation pane (empty-state prompt chips, plain-text bubbles, multiline composer, Send/Cancel/Retry, turn limit display, and `#ai-reset-dialog` confirmation before discarding unimported drafts) and task draft pane (destination date + Pomodoro basis, clean inline title editing, custom pill `−` / `+` Pomodoro stepper with soft violet duration badge, pending-revision conflict controls, imported-row state, idempotent `operationId` batch import, and destination-day Dashboard refresh with focus return).
- Preserved `#active-timer-pill` visibility and non-disruptive timer updates across AI Planner editing and import.
- Added zero-dependency dev live-reload workflow (`npm run dev` / `scripts/dev.mjs` + dev-only `!app.isPackaged && FLOATING_POMODORO_DEV === '1'` renderer watcher in `src/main/index.ts` and `sessionStorage` tab restore across renderer reloads).
- Added end-to-end mocked Electron smoke test `tests/ai-planner-ui.smoke.cjs`.

Verification:
- `npm.cmd run typecheck` passed.
- `npm.cmd test` passed all **55/55** unit tests.
- `node tests/ai-planner-keys.smoke.cjs` passed against live Windows Electron.
- `node tests/ai-planner-ui.smoke.cjs` passed against live Windows Electron (verified sidebar order, zero startup/nav network requests, Settings icon key modal, running timer continuity, SMC conversation, inline edit + subset import, Dashboard refresh, imported-row state, narrow `720×560` zero-overflow layout + jump-to-draft, compact pill bounds `<= 260×68`, and relaunch persistence).

## 2026-12-03 · TASK-025 atomic draft import and schema v3 migration

Committed TASK-024 at `6e853dd` and completed TASK-025 (`DEC-039`):

- Upgraded `FocusStore` (`src/main/storage.ts`) to `CURRENT_SCHEMA_VERSION = 3` with sequential fresh (0 → 3), v1 (1 → 2 → 3), and v2 (2 → 3) migrations creating `ai_import_receipts` (`operation_id`, `payload_fingerprint`, `planned_date`, `created_task_ids_json`, `row_task_map_json`, `created_at`) and added single-transaction `importTasksBatch` with SHA-256 canonical payload fingerprinting and `ImportReceiptConflictError`.
- Extended `PlannerService` (`src/main/planner.ts`), `AiPlannerService` (`src/main/ai-planner-session.ts`), `src/shared/ai-planner-types.ts`, `src/main/ipc.ts`, and `src/preload/index.ts` with serialized, receipt-backed `importDraft` (`ai-planner:import-draft`).
- Updated `tests/v2-storage.smoke.cjs` and `tests/ai-planner-keys.smoke.cjs` for schema v3 and `importDraft`, and added 4 comprehensive tests in `tests/ai-planner-import.test.ts` covering fresh/v1/v2 sequential upgrades, failed-migration rollback and retry, reviewed subset import to a non-today date, replay after draft reset and task deletion, payload conflict rejection, serialized concurrent/overlapping submissions, and mid-batch rollback.

Verification:
- `npm.cmd run typecheck` passed.
- `npm.cmd test` passed all **55/55** unit tests.
- `node tests/ai-planner-keys.smoke.cjs` passed against live Windows Electron.

## 2026-12-03 · TASK-024 conversation service, draft revisions and stale-response handling

Committed TASK-023 at `3949196` and completed TASK-024:

- Implemented `AiPlannerService` in `src/main/ai-planner-session.ts` owning the in-memory conversation thread, main-assigned draft revisions and row IDs, reviewed local edit preservation (`pendingDraft` + `resolvePendingRevision`), single-append explicit retry (`pendingMessage`), single in-flight cancellable request with epoch-based stale-completion discarding, `forgetKey()` cancellation hook, and thread turn/character bounds.
- Extended `src/shared/ai-planner-types.ts`, `src/main/index.ts`, `src/main/ipc.ts`, and `src/preload/index.ts` with full-window-only `getSession`, `resetSession`, `sendTurn`, `cancelTurn`, and `resolvePendingRevision` methods on `window.aiPlanner`.
- Added 6 deterministic fixture tests in `tests/ai-planner-session.test.ts` covering the SMC two-topic conversation, 50-minute budget revision, separate chart practice, non-default 45-minute focus length, clarifying-question draft preservation, local-edit `pendingDraft` protection, explicit single-append retry after provider failure, cancellation/reset/forget stale-response discarding, and turn bounds.

Verification:
- `npm.cmd run typecheck` passed.
- `npm.cmd test` passed all **51/51** unit tests.
- `node tests/ai-planner-keys.smoke.cjs` passed (verified updated `window.aiPlanner` preload methods, Windows `safeStorage`, compact-window rejection, and zero startup network requests).

## 2026-12-03 · TASK-023 provider adapter, key store and Windows safeStorage verification

Committed the v3 planning baseline at `e512acf`. Implemented the TASK-023 main-process provider adapter and credential lifecycle (`DEC-040`):

- Added shared contracts and bounds in `src/shared/ai-planner-types.ts` (default model `gemini-3.5-flash-lite`; limits: 20 turns, 2,000 chars/turn, 16,000 total chars, 12 draft items/suggestions, 240-char learning steps, 100-char task titles, 1–999 Pomodoro estimates, 32 KiB request cap, 64 KiB response cap, 30 s timeout).
- Added Electron `safeStorage` key store in `src/main/ai-planner-keys.ts` (`gemini-api-key.enc` atomic encrypted persistence, status-only return shape, replace, forget with cancel hook, refusal of plaintext writes when encryption is unavailable, explicit `sessionOnly` fallback, corrupt-file fail-closed handling, and `redactSecrets`).
- Added fixed-endpoint Gemini REST adapter in `src/main/ai-planner-provider.ts` (`https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent`, `x-goog-api-key` header, `redirect: 'error'`, structured `responseMimeType` + `responseSchema`, `thought: true` part filtering, bounded response reading, timeout/cancel handling, sanitized error mapping, and injectable `AiHttpTransport`).
- Wired full-window-only key IPC (`ai-planner:get-key-status`, `ai-planner:set-api-key`, `ai-planner:forget-api-key`) in `src/main/ipc.ts`, `src/main/index.ts`, and `window.aiPlanner` in `src/preload/index.ts`.
- Added opt-in live verification harness `scripts/verify-gemini-spike.mjs` for running the non-sensitive SMC two-topic prompt and 50-minute budget revision against a personal `GEMINI_API_KEY`.

Verification:
- `npm.cmd run typecheck` passed.
- `npm.cmd test` passed all **45/45** tests (including 4 new key-store tests in `tests/ai-planner-keys.test.ts` and 6 new fake-transport provider tests in `tests/ai-planner-provider.test.ts`).
- `node tests/ai-planner-keys.smoke.cjs` passed against live Electron on Windows: confirmed `safeStorage.isEncryptionAvailable() === true`, opaque encrypted file on disk, persistence across relaunch, replace, forget, compact-window IPC rejection (`Invalid planner sender`), intact `window.planner` surface, and zero startup network requests.
- `GEMINI_API_KEY` was not set in the local environment, so the opt-in live Gemini API spike remains open to close out TASK-023.

## 2026-12-03 · Release planning and baseline audit

Reviewed the v1 and v2 roadmaps, package and release configuration, authorized IPC, renderer navigation and CSP, planner validators, SQLite initialization, local mockup and existing test inventory. The package declares 0.4.2 and the database declares schema version 2. The planner creates one task per command. Live chat, key management and batch import require implementation. The old roadmap records portable and automated checks and leaves manual Windows qualification open.

Added the requirements, screen flow, proposed contracts and delivery sequence for 1.0.1. Extended sync-plan recommendations to include this milestone for AI Planner files or a diff touching its plan. Existing v2 recommendations remain available for shared modules. The checker remains advisory.

Verification on the planning change: `npm.cmd run typecheck` passed. `npm.cmd test` passed all 35 tests, including the new milestone-routing regression. `npm.cmd run check:plan-sync` and `git diff --check` passed. All relative file targets in Markdown links under plan/ resolved. Live Gemini and packaged 1.0.1 checks belong to TASK-023 and TASK-027.
