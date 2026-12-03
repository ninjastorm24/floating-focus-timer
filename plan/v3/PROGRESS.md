# 1.0.1 progress

## 2026-12-03 · Branch `v1.0.3` — Five Curated Accent Themes (`DEC-045`)

Added five curated themes (**Violet**, **Ocean**, **Sage**, **Teal**, **Rose**) selectable live inside **App Settings** on branch `v1.0.3`:

- **Theme persistence & window chrome sync (`src/shared/v2-types.ts`, `src/main/preferences.ts`, `src/main/windows.ts`, `src/main/index.ts`, `src/main/ipc.ts`, `src/preload/index.ts`):**
  - Added `AppPreferencesStore` persisting `{ version: 1, theme }` atomically in `<userData>/app-preferences.json` with validation and `reset()` back to `'violet'`.
  - Exposed full-window-only `planner:get-theme` and `planner:set-theme` on `window.planner` (`getTheme`, `setTheme`), updated Windows `titleBarOverlay` and full/compact window `backgroundColor` dynamically on theme switch, and mirrored to same-origin `localStorage` (`fp-theme`) with `storage`-event sync so the compact floating pill updates immediately with zero flash.
- **Full-surface theme tokenization & Theme Picker (`src/renderer/timer.css`, `src/renderer/index.html`, `src/renderer/index.ts`):**
  - Tokenized all CSS accents, ambient gradients, scrollbars, sidebar/timer waves, dynamic minute pills, animated empty-state checklist SVG, KPI icons, Weekly Insight & History bars, AI Planner bubbles, and compact floating pill colors across `:root`, `blue`, `green`, `teal` (with royal-blue Break contrast), and `rose`.
  - Added a 5-swatch `role="radiogroup"` Theme Picker (`#theme-picker`) with arrow-key navigation and `16px` vertical section spacing inside `#app-settings-dialog`, rendered a theme-adaptive inline `.brand-logo-svg` (matching `logo.svg` geometry while keeping `.brand-logo` intact for packaged asset smoke verification), updated Gemini star gradients and History donut colors/track to use theme tokens, eliminated all 77 remaining hardcoded purple/lavender hex and `rgba(...)` rules across `timer.css` (verified 0 leaks), and reset back to `violet` on **Reset app data**.
- **Flicker-free static button clicks & Start / Pause / Resume (`src/renderer/index.html`, `src/renderer/timer.css`, `src/renderer/index.ts`):**
  - Removed all click/press animations (`transform: scale(...)`, hover lifts, icon/label animations) across every button in the app, and kept a persistent translucent sheen over `background-color` on `.primary`, `.action-primary`, `.action-danger`, and `.tasks-empty-btn-primary` so clicking any button (including Start / Pause / Resume in Full and Compact windows) has zero gradient flash or movement.
  - Replaced `.primary`'s `clip-path` pseudo-element with crisp inline Play/Pause SVGs (`fill="currentColor"`, forced-colors safe), eliminated 1-second DOM overwrites on `#primary` and `#cycle-strip`, and widened narrow-viewport `.primary` `min-width` to `96px` so `Start`/`Pause`/`Resume` stay the same width.
- **Release `1.0.3` packaging & verification:**
  - Bumped `package.json` and `package-lock.json` to `1.0.3` and updated `.github/workflows/release.yml` release notes for `v1.0.3`.
  - `npm.cmd run typecheck` passed.
  - `npm.cmd test` passed all **61/61** unit tests (including `AppPreferencesStore` tests in `tests/app-reset.test.ts`).
  - Packaged Windows x64 Electron Forge `1.0.3` build (`out/v1.0.3-release-verify/`), and updated `tests/v2-storage.smoke.cjs` `window.planner` surface assertion for `getAppDataSummary`, `getTheme`, `resetAppData`, and `setTheme`; all **5/5** packaged Windows smoke suites passed against the packaged `1.0.3` executable (`tests/v2-storage.smoke.cjs`, `tests/v2-cycle.smoke.cjs`, `tests/v2-journey.smoke.cjs`, `tests/ai-planner-keys.smoke.cjs`, `tests/ai-planner-ui.smoke.cjs`).
  - Visually captured and verified the Theme Picker modal and all 4 new themes (`blue`, `green`, `teal`, `rose`) at `1160×760`.

## 2026-12-03 · Branch `v1.0.3` — App Settings modal & Reset App Data (`DEC-044`)

Implemented a safe **App Settings → Reset app data** flow on new branch `v1.0.3`:

- **Main process, core, storage & preload (`src/shared/v2-types.ts`, `src/core/timer.ts`, `src/main/session.ts`, `src/main/storage.ts`, `src/main/ai-planner-keys.ts`, `src/main/ipc.ts`, `src/preload/index.ts`):**
  - Added `FocusStore.getDataCounts()` and atomic `FocusStore.resetAllData()` (wipes `focus_sessions`, `ai_import_receipts`, `tasks`, and resets `cycle_state.next_cycle_position = 1`).
  - Added `FocusTimer.resetToCleanSlate()` & `TimerSession.resetToCleanSlate()` (stops any active refresh tick, detaches task, resets duration to `25:00` / slot `1` / `Ready` without crediting partial focus).
  - Added `AiKeyStore.resetModel()` (deletes `ai-planner-config.json` and reverts to `DEFAULT_GEMINI_MODEL`).
  - Registered full-window-only IPC channels `planner:get-data-summary` and `planner:reset-app-data` exposed on `window.planner` (`getAppDataSummary`, `resetAppData`).
- **Sidebar & App Settings UI (`src/renderer/index.html`, `src/renderer/timer.css`, `src/renderer/index.ts`):**
  - Added a subtle `#app-settings-btn` inside `.sidebar-utility` (below `.sidebar-nav` with a clean divider on desktop, compact `32×32px` icon button at `<= 520px`, keeping `360×560` above-the-fold layout intact).
  - Built `#app-settings-dialog` showing live Planned tasks, Pomodoros, and Gemini API key status, plus a Danger Zone card with an optional **"Also remove saved Gemini API key and model preference"** checkbox, typed **`RESET`** confirmation gate, **Cancel** focused by default, and full UI refresh back to today's empty Dashboard.
- **Verification:**
  - `npm.cmd run typecheck` passed.
  - `npm.cmd test` passed all **60/60** unit tests (including 3 new tests in `tests/app-reset.test.ts`).
  - `node tests/ai-planner-keys.smoke.cjs` and `node tests/ai-planner-ui.smoke.cjs` passed on live Windows Electron (verifying compact-window IPC rejection, live counts, disabled/enabled confirm gate, reset keeping AI key, and full reset clearing AI key & model).
  - Visually verified both desktop `#app-settings-dialog` and narrow `360×560` layout (`overflowX: false`, `primaryBottom: 300`, `emptyAddBottom: 508`).

## 2026-12-03 · Release 1.0.2 — macOS Apple Silicon (`.dmg` + `.zip`) support alongside Windows x64 (`DEC-043`)

Added full macOS Apple Silicon (`darwin` `arm64`) support and dual-platform CI/release packaging for `1.0.2`:

- **macOS window chrome, menu, Dock, and floating pill (`src/main/windows.ts`, `src/main/index.ts`, `src/renderer/index.ts`, `src/renderer/timer.css`):**
  - Switched full window on `darwin` to `titleBarStyle: 'hiddenInset'` with `trafficLightPosition: { x: 14, y: 12 }` (no Windows `titleBarOverlay`) and `[data-platform="darwin"]` sidebar top padding (`44px` desktop, `38px` narrow) so traffic lights never overlap the brand logo or top nav.
  - Added a native macOS Application Menu (`appMenu`, `editMenu`, `windowMenu`) so `⌘C`/`⌘V`/`⌘X`/`⌘A`/`⌘Z`/`⌘Q` work cleanly in every input, plus `app.on('activate')` -> `windows.revealActiveWindow()`.
  - Hardened the compact floating pill for macOS (`minimizable: false`, `maximizable: false`, `fullscreenable: false`, `skipTaskbar: true`, `hasShadow: true`) with `setAlwaysOnTop(true, 'floating')` and `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })` so it stays visible over full-screen apps and across macOS Spaces.
  - Updated platform-aware UI copy for macOS Keychain encryption (`src/renderer/index.html`, `src/renderer/index.ts`, `src/main/ai-planner-keys.ts`) and `⌘+Enter` delete-confirmation shortcut hint.
- **macOS icon & Electron Forge packaging (`assets/icons/app.icns`, `forge.config.js`, `package.json`, `package-lock.json`):**
  - Generated standards-compliant Retina `assets/icons/app.icns` (`213,864` bytes, 16px–1024px PNG chunks) from `assets/icons/app-*.png`.
  - Installed `@electron-forge/maker-dmg@8.0.1`, enabled `@electron-forge/maker-zip` for `['win32', 'darwin']`, added `@electron-forge/maker-dmg` (`format: 'ULFO'`) for `darwin`, added `appBundleId` / `appCategoryType`, and bumped `package.json` + `package-lock.json` to `1.0.2`.
- **Dual-platform GitHub Actions CI & Release (`.github/workflows/windows-build.yml`, `.github/workflows/release.yml`):**
  - Added `build-macos` (`macos-15`, `arm64`) alongside `build-windows` (`windows-2025`, `x64`) in CI and Release workflows, staging `Floating-Pomodoro-1.0.2-arm64.dmg`, `Floating-Pomodoro-darwin-arm64-1.0.2.zip`, `Floating-Pomodoro-1.0.2-Setup.exe`, `Floating-Pomodoro-win32-x64-1.0.2.zip`, and verified `.sha256` sidecars in one unified GitHub Release.
- **Documentation:** Updated `README.md`, `SECURITY.md`, `CONTRIBUTING.md`, and `.github/ISSUE_TEMPLATE/bug_report.md` with macOS installation, Gatekeeper note, macOS Keychain encryption, and macOS shortcuts.

## 2026-12-03 · TASK-027 & TASK-028 release 1.0.1 preparation, demo cleanup, screenshots, and packaged acceptance

Completed **TASK-027** and **TASK-028** for Floating Pomodoro `1.0.1`:

- **Removed temporary History demo preview:** Deleted `#history-demo-btn`, `buildHistoryDemoSummary`, `historyDemoMode`, and `.history-demo-btn` from `src/renderer/index.html`, `src/renderer/index.ts`, and `src/renderer/timer.css` (verified zero demo references remain in `src/renderer/`), and updated `tests/ai-planner-ui.smoke.cjs` to assert `#history-demo-btn === null`.
- **Release 1.0.1 version & open-source repo metadata:** Updated `package.json` and `package-lock.json` together to `1.0.1`, added open-source `homepage`, `repository`, `bugs`, and `keywords` metadata, updated `.github/workflows/release.yml` with accurate 1.0.1 release notes and explicit Privacy & Network Use disclosure, and refreshed `SECURITY.md`, `CONTRIBUTING.md`, and `.github/ISSUE_TEMPLATE/bug_report.md`.
- **Refreshed README showcase screenshots:** Captured crisp 2x DPI framed screenshots directly from the 1.0.1 app into `assets/screenshots/dashboard.png`, `assets/screenshots/ai-planner.png`, `assets/screenshots/task-dialog.png`, and `assets/screenshots/history.png`, and updated `README.md` with the new AI Planner, dynamic minute pills, upgraded Focus History, and Privacy & Network Use documentation.
- **Preflight Windows x64 build & packaged acceptance:**
  - `npm.cmd run typecheck` passed.
  - `npm.cmd test` passed all **57/57** unit tests.
  - Built Windows x64 ZIP and Squirrel Setup via Electron Forge (`out/v1.0.1-preflight/`):
    - `Floating Pomodoro-win32-x64-1.0.1.zip` (`158,596,609` bytes) — SHA-256 `bc60243a51ff620f67fec900a062762ac012cc02c7f97f3713eed6ab63fd094c`
    - `Floating Pomodoro-1.0.1 Setup.exe` (`155,530,240` bytes) — SHA-256 `9ab1b0b15aeb6ee0a0cb7781900474a33833bdea1895c7ec9a22ea020d1bc895`
  - Passed all **5/5** packaged Windows smoke suites against `out/v1.0.1-preflight/Floating Pomodoro-win32-x64/Floating Pomodoro.exe`:
    - `tests/v2-storage.smoke.cjs` — PASS
    - `tests/v2-cycle.smoke.cjs` — PASS
    - `tests/v2-journey.smoke.cjs` — PASS
    - `tests/ai-planner-keys.smoke.cjs` — PASS
    - `tests/ai-planner-ui.smoke.cjs` — PASS

## 2026-12-03 · UI/UX Audit 5-item pass (`v3-ui-ux-audit` branch)

Implemented all five prioritized improvements from [UI_UX_AUDIT.md](UI_UX_AUDIT.md) on branch `v3-ui-ux-audit` while preserving the in-progress History redesign, seamless single-logo header, floating toast feedback, and Task Draft checkbox/stepper polish:

1. **Narrow Dashboard work-first reorder (`360×560` & `720×560`):** Below `900px`, placed the date header, compact timer (**Start/Resume**, **Skip break** during breaks, **Reset**, **Float**), and Daily Tasks (**+ Add Task**, plus inline **Add a task** and **Plan with AI** on empty days) above the KPI statistics and hid the vacant `#task-detail-card` until a task is selected. Preserved the side-by-side desktop layout (`> 900px`).
2. **Selection vs active focus & imported-task keyboard focus:** Replaced `aria-pressed` on `role="listitem"` with a dedicated `.task-select-btn` alongside `.task-check` (`24×24px` target), reserved the solid violet **In focus** badge exclusively for the task attached to the active focus run (`snapshot.activeTask.id`), kept ordinary selection on `.is-selected` highlight + details, and updated `performImportDraft()` to move keyboard focus to the first *newly imported* task by `data-task-id` while preserving an active task's running countdown.
3. **AI Planner setup, model discovery notice, and inline draft feedback:** Made the unconfigured header entry a quiet `API Key` pill with one prominent **Set up API key** CTA in the conversation pane, added `"Checks available models with Google (separate from sending a conversation)."` right beside **Find working models**, hid the empty draft footer until suggestions arrive, placed inline live feedback (`#ai-draft-feedback`, e.g. `2 tasks ready`) beside the **Task Draft** heading (dismissing any floating toast so `#ai-import-btn` stays unobstructed), and displayed destination date + selected count + focus minutes together beside Import.
4. **History single-question 7-day chart & empty-week simplification:** Made the 7-day bar chart the main interaction with clearly labeled **Minutes** (default) and **Sessions** views preserving the selected day, showed the Focus Mix donut only when multiple contributors exist (`tasks.length > 1`), hid zero-valued KPIs and the unit toggle on empty weeks leaving one clear **Start focusing** CTA, and kept the temporary in-memory **Preview demo** toggle tracked for removal under **TASK-028**.
5. **Contrast, visual hierarchy, sidebar polish, dynamic timer pills, empty-state design, reduced motion, forced colors, and compact pill stability:** Raised all muted metadata, privacy notices, keyboard hints, and placeholders to WCAG AA (`>= 4.5:1`, e.g., `--muted: #5a5270`, `--muted-soft: #665e7d`) with minimum `12px` supporting labels, kept both the signature timer wave and matching sidebar wave while upgrading sidebar navigation items to elevated white-to-lavender active pills with a rounded violet left indicator and constant `font-weight: 600` (zero text jitter on tab switch), replaced the fixed 25-segment CSS mask on `#reserve` with dynamic sculpted `#reserve-pills` (1 rounded capsule per configured minute across 5–50 min focus and 1–15 min breaks, adaptive spacing/height density, glossy vertical gradient fills with smooth sub-minute draining and active-pill glow, hidden in compact pill, and high-contrast `forced-colors` rules), upgraded the Daily Tasks empty state (`.tasks-empty-box`) to fill the full card height on desktop with a CSS-animated floating checklist SVG illustration, refined headline/subtitle hierarchy, and elevated `+ Add a task` / `Plan with AI` buttons (scaling down cleanly at `<= 900px` / `<= 640px` height so all actions remain above the fold at `360×560` and `720×560`), enforced `>= 24×24px` targets on checkboxes and steppers, stabilized `#primary` and `#expand` order in the dark compact pill across focus and break, and expanded `@media (prefers-reduced-motion: reduce)` and `@media (forced-colors: active)`.

Verification:
- `npm.cmd run typecheck` passed.
- `npm.cmd test` passed all **57/57** unit tests.
- `node tests/ai-planner-keys.smoke.cjs` passed on live Windows Electron.
- `node tests/ai-planner-ui.smoke.cjs` passed on live Windows Electron (expanded to assert `360×560` & `720×560` Start/Add Task above-the-fold visibility, Task A running + importing Task B focusing B while A keeps `In focus` and active countdown, quiet Settings label, model-discovery disclosure, hidden empty draft footer, inline `2 tasks ready` badge with unobstructed Import button, History empty-week simplification, Minutes/Sessions toggle preserving selected day, compact pill `<= 260×68`, and relaunch persistence).
- Visual screenshot & metric verification confirmed: `360×560` empty (`startBottom: 300px`, `addBottom: 366px`, `emptyAddBottom: 456px`), `720×560` empty (`startBottom: 324px`, `addBottom: 394px`), `360×560` populated 5 tasks (`startBottom: 300px`, `addBottom: 366px`, `.task-check: 24px`), `1162×762` side-by-side desktop (`tasksLeft: 228`, `focusLeft: 700`), zero horizontal overflow across all tested viewports.

## 2026-12-03 · Product UI and UX audit

The [audit report](UI_UX_AUDIT.md) records measured Dashboard action positions at three sizes, a mocked SMC planning/import journey and a prioritized feature shortlist. All 57 unit tests and the instrumented development AI Planner smoke passed.

## 2026-12-03 · Focus History analytics charts, empty-state polish, and temporary Demo preview

Upgraded the Focus History view (`src/renderer/index.html`, `src/renderer/timer.css`, `src/renderer/index.ts`) and AI Planner Task Draft controls:

- **Focus History charts & KPIs:** Added a 4-card weekly summary KPI strip (Weekly Focus Time + active-day average, Weekly Pomodoros + average session length, Active Days with 7-day consistency dots, and Peak Focus Day), a smooth inline SVG **Daily Focus Rhythm** area/line trend curve with mathematically round nodes aligned above Mon–Sun, upgraded interactive 7-day bar cards showing Pomodoro counts + minutes, a two-column bottom row pairing the selected day's per-task breakdown (color-coded dots, proportional progress bars, and `% of week` share pill) with an inline SVG **Focus Mix** donut ring chart and legend.
- **Calm empty state & quick actions:** Replaced the bare empty breakdown area with an icon-centered `.history-empty-box` (preserving exact `#history-records.textContent === 'No completed sessions on this day.'`) plus sibling quick actions (**Start focusing** and **Preview demo data**).
- **Temporary in-memory Demo Preview:** Added `#history-demo-btn` / `buildHistoryDemoSummary()` (no top banner, so toggling demo causes zero vertical layout shift) so sample weekly + per-task focus history can be previewed interactively without touching SQLite; recorded its removal explicitly under **TASK-028** in `plan/v3/IMPLEMENTATION_PLAN.md` before final 1.0.1 release.
- **Seamless desktop header:** Removed the duplicate `[icon] Floating Pomodoro` titlebar branding (`src/renderer/index.html`, `src/renderer/timer.css`, `src/main/windows.ts`, `tests/v2-journey.smoke.cjs`) so the sidebar runs full height with a single brand logo while keeping a seamless 36px top drag strip and matching `#f5f3fb` `titleBarOverlay`.
- **Floating toast feedback:** Replaced the bottom-inline `#planner-feedback` / `#planner-status` text strip with a fixed bottom-right floating toast pill (`3.2s` auto-dismiss, reduced-motion safe, zero layout shift across Dashboard, AI Planner, and History, and matching coral alert toast for errors).
- **AI Planner Task Draft polish:** Fixed global `input[type="number"]` / `input[type="text"]` specificity overriding `.ai-draft-estimate-input` and `.ai-draft-title-input`, slimmed `.ai-draft-stepper` to a `30px` pill, and matched `.ai-draft-check` 1:1 with Daily Tasks' `.task-check` rounded SVG checkbox.

Verification:
- `npm.cmd run typecheck` passed.
- `npm.cmd test` passed all **57/57** unit tests.
- `node tests/ai-planner-ui.smoke.cjs` passed on live Windows Electron.
- Visually captured and verified both empty and Demo Preview states at `1440×900` (`overflowX: false`, exact empty-state `textContent`, clean demo exit restoring real history).

## 2026-12-03 · TASK-026 AI Planner UI, header Settings key dialog and Dashboard integration

Committed TASK-025 at `0803866` and completed TASK-026 (`DEC-041`):

- Added the **AI Planner** navigation tab between Dashboard and History in `src/renderer/index.html`, styled in `src/renderer/timer.css` (lavender theme, viewport-fit desktop split panes, narrow-window stacking + jump-to-draft control, compact floating pill untouched) and wired in `src/renderer/index.ts`.
- Added the **Gemini API status/settings pill** (`#ai-settings-btn`, showing the curved Gemini 4-point star, cog icon, and live `API Key Saved` / `Session Key` / `Add API Key` status) in the AI Planner topbar opening `#ai-settings-dialog` (stored-key card with masked preview + **Update** and **Delete** buttons, custom lavender model picker with opt-in **Find working models** structured-output probing and persisted selection in `ai-planner-config.json` per `DEC-042`, styled rounded API key input with show/hide toggle while typing and immediate clear on submit, session-only fallback when Windows encryption is unavailable, and shield-icon Google data-sharing disclosure).
- Built the full conversation pane (empty-state prompt chips, plain-text bubbles, multiline composer, Send/Cancel/Retry, turn limit display, and `#ai-reset-dialog` confirmation before discarding unimported drafts) and task draft pane (destination date + Pomodoro basis, clean borderless inline title editing, compact `30px` pill `−` / `+` Pomodoro stepper without inner input border/shadow leakage, soft violet duration badge, pending-revision conflict controls, imported-row state, idempotent `operationId` batch import, and destination-day Dashboard refresh with focus return).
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
