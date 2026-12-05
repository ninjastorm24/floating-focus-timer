# Project progress

**5 December 2026 · Release 1.1.2 shipped (`main` tagged `v1.1.2`).** Shipped active-session close confirmation (`TASK-038`, `FR-027`, `DEC-054`), Windows 11 notification branding (**Floating Pomodoro** + app logo via `AppUserModelId` & unpacked `app-256.png`) and explicit silent Windows `toastXml` (`<audio silent="true"/>`) so disabling **Play a chime** stays silent, plus the `TASK-037` dev startup fix. Cleanly built and checksummed Windows x64 ZIP (`158,659,841 bytes`) and Squirrel Setup (`155,592,704 bytes`), verified `typecheck`, **80/80** unit tests, `dev-startup.smoke.cjs`, **6/6** packaged Windows smoke suites, and `check:plan-sync`, and pushed `main` + tag `v1.1.2`. [1.1.x progress](v4/PROGRESS.md)

**5 December 2026 · Development startup.** Fixed the first-launch `ERR_ABORTED` in `npm run dev`. Three clean Windows runs passed with live editing, along with type checking and all 73 unit tests. [Regression evidence](v4/PROGRESS.md)

**4 December 2026 · Release 1.1.1 shipped (`main` tagged `v1.1.1`).** Shipped the `240ms` View Transitions API cross-fade (with CSS fallback and `prefers-reduced-motion` instant bypass) for live Light/Dark/System and accent switches, and set **Light Teal** as the default look for fresh installs and after Reset app data (`DEC-052`). Bumped `package.json`, `package-lock.json`, and `.github/workflows/release.yml` to `1.1.1`, built and checksummed Windows x64 ZIP (`158,655,924 bytes`) and Squirrel Setup (`155,588,608 bytes`), verified `typecheck`, **73/73** unit tests, **6/6** packaged Windows smoke suites, and `check:plan-sync`, and pushed `main` + tag `v1.1.1`. [1.1.x progress](v4/PROGRESS.md)

**4 December 2026 · Release 1.1.0 shipped (`main` tagged `v1.1.0`).** Completed workspace cleanup (removed `assets/logo.png`, stale prototype ignore rules, and ~12.3 GB of old local builds), finalized `TASK-036` Settings page and `1.1.0` release notes (`typecheck`, **73/73** unit tests, **6/6** packaged Windows smoke suites, `check:plan-sync` passing), merged `v1.1.0` into `main`, and pushed tag `v1.1.0` to trigger GitHub Actions dual-platform Windows + macOS release publication. [1.1.0 progress](v4/PROGRESS.md) · [Implementation plan](v4/IMPLEMENTATION_PLAN.md)

**4 December 2026 · TASK-036.** Settings is a full-window page with three categories. Type checking, 73 unit tests, and six packaged Windows smoke suites passed. The current ZIP and installer include the new page. [Evidence and checksums](v4/PROGRESS.md) · [Implementation plan](v4/IMPLEMENTATION_PLAN.md)

**4 December 2026 · TASK-035 completed (1.1.0 release candidate prepared on branch `v1.1.0`, untagged).** Bumped version to `1.1.0`, updated `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, and `.github/workflows/release.yml`, built and checksummed Windows x64 ZIP (`158,653,967 bytes`) and Squirrel Setup (`155,587,072 bytes`), and re-verified `typecheck`, **73/73** unit tests, and packaged `v4-features.smoke.cjs`. Ready for owner verification before merging to `main` and tagging `v1.1.0`. [1.1.0 progress](v4/PROGRESS.md) · [Implementation plan](v4/IMPLEMENTATION_PLAN.md)

**4 December 2026 · TASK-034 completed (Packaged Windows acceptance).** Allowlisted `assets/chime.wav` in `forge.config.js`, added `tests/v4-features.smoke.cjs`, and verified `out/Floating Pomodoro-win32-x64/Floating Pomodoro.exe` on `Microsoft Windows NT 10.0.26300.0` with `typecheck`, **73/73** unit tests, and **6/6** packaged smoke suites (`v2-storage`, `v2-cycle`, `v2-journey`, `ai-planner-keys`, `ai-planner-ui`, `v4-features`). Next: **TASK-035 · Prepare release 1.1.0**. [1.1.0 progress](v4/PROGRESS.md) · [Implementation plan](v4/IMPLEMENTATION_PLAN.md)

**4 December 2026 · Dark appearance contrast.** Dashboard metric text improved from 1.01:1 to 13.89:1 in Violet. All 73 unit tests and the packaged Windows UI smoke passed. [Measurements and coverage](v4/PROGRESS.md)

**4 December 2026 · TASK-033 completed (JSON backup and restore).** Shipped versioned format-1 JSON backup export, validated preview + Ready-timer + stale-destination + transactional restore (`src/main/backup.ts`), cycle-position timer sync, and App Settings Backup & Restore UI on branch `v1.1.0` (`typecheck`, 73/73 unit tests, Electron `ai-planner-ui.smoke.cjs` passing). Next: **TASK-034 · Packaged acceptance**. [1.1.0 progress](v4/PROGRESS.md) · [Implementation plan](v4/IMPLEMENTATION_PLAN.md)

**4 December 2026 · TASK-032 completed (Weekly CSV export).** Shipped weekly per-run history export (`src/main/csv-export.ts`), RFC-4180 quoting + formula neutralization, atomic save dialog IPC, and App Settings week picker + CSV export UI on branch `v1.1.0` (`typecheck`, 71/71 unit tests, Electron `ai-planner-ui.smoke.cjs` passing). Next: **TASK-033 · JSON backup and restore**. [1.1.0 progress](v4/PROGRESS.md) · [Implementation plan](v4/IMPLEMENTATION_PLAN.md)

**4 December 2026 · TASK-031 completed (Light, Dark and System appearance).** Shipped `AppearanceController`, native Light/Dark window chrome for all 5 accents, pre-show hydration + live broadcast to Full & Compact windows, App Settings Light/Dark/System selector, and full dark-mode styling on branch `v1.1.0` (`typecheck`, 68/68 unit tests, Electron `ai-planner-ui.smoke.cjs` passing). Next: **TASK-032 · Weekly CSV export**. [1.1.0 progress](v4/PROGRESS.md) · [Implementation plan](v4/IMPLEMENTATION_PLAN.md)

**4 December 2026 · TASK-030 completed (Completion alerts).** Shipped explicit natural break expiry events, packaged chime `assets/chime.wav`, silent generic OS notifications, extended `AppPreferencesStore`, and independent App Settings toggles on branch `v1.1.0` (`typecheck`, 65/65 unit tests, Electron `ai-planner-ui.smoke.cjs` passing). Next: **TASK-031 · Light, Dark and System appearance**. [1.1.0 progress](v4/PROGRESS.md) · [Implementation plan](v4/IMPLEMENTATION_PLAN.md)

**4 December 2026 · TASK-029 completed (Editable task notes).** Shipped SQLite schema 4, manual/AI task notes, 1.0.3-compatible receipt replay, and shared dialog/details UI on branch `v1.1.0` (`typecheck`, 62/62 unit tests, Electron `ai-planner-ui.smoke.cjs` passing). Next: **TASK-030 · Completion alerts**. [1.1.0 progress](v4/PROGRESS.md) · [Implementation plan](v4/IMPLEMENTATION_PLAN.md)

**4 December 2026 · 1.1.0 release planned.** Opened the fourth milestone and connected it to plan-sync and the contributor instructions. Typecheck, 61/61 unit tests and the plan-sync check passed. The first feature task is editable task notes. [1.1.0 progress](v4/PROGRESS.md) · [Implementation plan](v4/IMPLEMENTATION_PLAN.md)

**4 December 2026 · 1.1.0 kickoff review.** Verified that local `main` is tagged `v1.0.3`, reviewed the inherited timer and planner contracts and checked the active schema and AI import path. Typecheck and all 61 unit tests passed on that baseline. The project index now explains milestone ownership, and the feature list includes a [task-notes implementation kickoff](<1.1.0 feature list.md#starting-implementation>).

**4 December 2026 · 1.1.0 feature proposal.** Combined the product review, the four feature candidates from the UX audit and the floating quick-capture proposal into a single list. The recommended bundle covers task notes, completion alerts, dark mode and export/backup. The plan-sync check passed and all 30 local Markdown links in the four edited documents resolved. [1.1.0 feature list](<1.1.0 feature list.md>)

**4 December 2026 · Feature review.** Checked the 1.0.3 task, import and history code against the [UI and UX audit](v3/UI_UX_AUDIT.md). Gemini drafts contain a learning step, but the import saves only the task title, date and estimate. Editable task notes are the first recommendation for product review.

The [Windows UI and UX audit](v3/UI_UX_AUDIT.md) records the three-size Dashboard check and verified AI Planner journey.

Release **1.0.3** (`main`) ships **Windows 11 (`x64`)** + **macOS Apple Silicon (`arm64`)** `.dmg`/`.zip` with **App Settings → Reset app data** (`DEC-044`), **Five Curated Accent Themes** (`DEC-045`: Violet, Ocean, Sage, Teal, Rose), anchored bottom-sidebar Settings button, and flicker-free button clicks (**61/61** unit tests + **5/5** packaged Windows smokes passing). [1.0.1 / 1.0.2 / 1.0.3 progress](v3/PROGRESS.md)

- [v2 · Daily tasks and history](v2/PROGRESS.md)
- [v1 · Floating timer and Windows qualification](v1/PROGRESS.md)

Record updates in the affected version.

The [v2 progress log](v2/PROGRESS.md) records the Windows logo exports, packaged logo test and embedded executable icon checks and a live Windows taskbar capture.

The v2 release record tracks v0.4.2 (installed Windows icon/Squirrel metadata fix and 4-release retention) alongside v0.4.1, v0.4.0, and v0.3.0 verification. See the [v2 release record](v2/PROGRESS.md).
