# Progress for 1.1.0

## 5 December 2026 · Release 1.1.2 (Active-session close confirmation, Windows notification branding & silent toast fix, dev startup fix)

Prepared clean `1.1.2` release (removed temporary dev-only 30-second alert test duration; bumped `package.json`, `package-lock.json`, and `.github/workflows/release.yml` to `1.1.2`), combining `TASK-037` (dev live-reload startup fix), `TASK-038` (active-session close confirmation for running/paused focus & breaks in Full and Compact modes, `FR-027`, `DEC-054`), and Windows desktop notification fixes (`src/main/windows-notifications.ts` AUMID display name/icon registration for non-installed runs, unpacked `app.asar.unpacked/assets/icons/app-256.png` in `forge.config.js`, and explicit `<audio silent="true"/>` + `appLogoOverride` `toastXml` in `src/main/ipc.ts` so disabling **Play a chime** stays truly silent on Windows 11).

Cleanly rebuilt Windows x64 packages (`npm.cmd run make -- --platform=win32 --arch=x64`) and verified `npm.cmd run typecheck`, **80/80** unit tests, `dev-startup.smoke.cjs`, **6/6** packaged Windows smoke suites against `out/Floating Pomodoro-win32-x64/Floating Pomodoro.exe` (`v2-storage`, `v2-cycle`, `v2-journey`, `ai-planner-keys`, `ai-planner-ui`, `v4-features`), and `npm.cmd run check:plan-sync`. Escaped Markdown backticks in `.github/workflows/release.yml`'s unquoted bash heredoc so `publish` generates `release-notes.md` cleanly on Linux runners.

| Windows x64 1.1.2 artifact | Bytes | SHA-256 |
| --- | ---: | --- |
| Floating Pomodoro-win32-x64-1.1.2.zip | 158,659,841 | `e94f798e31da9a582c33d29be64f743fc4a16d37877f4afb6ad80bad4cfc0473` |
| Floating Pomodoro-1.1.2 Setup.exe | 155,592,704 | `9e9b3d1225cc57cb46e1c514e1fe9fc6dc2f16374301c53e103c4a5320e42a97` |

## 5 December 2026 · Active-session close confirmation (TASK-038)

Added `CloseGuard` (`src/main/close-guard.ts`) wired into Full and Compact window `close` events (`src/main/windows.ts`, `src/main/index.ts`), full-window `timer:close-prompt` / `timer:respond-close-prompt` IPC (`src/main/ipc.ts`, `src/preload/index.ts`, `src/shared/timer-api.ts`), and the themed `#close-confirm-dialog` (`src/renderer/index.html`, `src/renderer/index.ts`, `src/renderer/timer.css`) per `FR-027` and `DEC-054`. Closing during a running or paused focus session or break now prompts with Cancel focused initially, live tabular remaining/paused time, distinct focus-discard vs. break-saved reassurance copy, auto-dismissal if the timer reaches `Ready`, a native `dialog.showMessageBox` fallback in Compact mode, and automatic bypass in `Ready` or on OS shutdown (`powerMonitor` `shutdown` / Windows `session-end`).

Verified with `npm.cmd run typecheck`, **79/79** unit tests (including 6 new tests in `tests/close-guard.test.ts`), `node tests/dev-startup.smoke.cjs`, `npm.cmd run package`, **6/6** packaged Windows smoke suites against `out/Floating Pomodoro-win32-x64/Floating Pomodoro.exe` (`v2-storage`, `v2-cycle`, `v2-journey`, `ai-planner-keys`, `ai-planner-ui` including Dark contrast >= 4.5:1 on `#close-confirm-heading`/`#close-confirm-message`/`#close-confirm-note`, and `v4-features` covering Full live updates, paused focus, break auto-dismiss, and Compact native dialog cancel/confirm), and `npm.cmd run check:plan-sync`.

## 5 December 2026 · Development startup (TASK-037)

Reproduced the reported `ERR_ABORTED (-3)` and exit code 1 by holding the first stylesheet request open and editing the CSS in a disposable copy of the project. After deferring the renderer watchers until the full window loads, `node tests/dev-startup.smoke.cjs` passed three consecutive times on Windows. Each run built from scratch, rendered both the startup edit and a subsequent live edit, and closed with code 0. Added the regression to the Windows desktop workflow. `npm.cmd run typecheck`, `npm.cmd test` (73/73) and `npm.cmd run check:plan-sync` passed. [Regression test](../../tests/dev-startup.smoke.cjs)

## 4 December 2026 · Release 1.1.1 (Smooth Light/Dark & accent transition + Light Teal default `DEC-052`)

Added a unified `240ms cubic-bezier(0.22, 1, 0.36, 1)` GPU cross-fade (`document.startViewTransition` with scoped CSS color-transition fallback and `::view-transition { pointer-events: none }`) for live Light/Dark/System and accent theme switches in `src/renderer/index.ts` and `src/renderer/timer.css`, while keeping initial boot, Reset app data, and `prefers-reduced-motion: reduce` instant and flushing any pending mutation safely on rapid clicks. Changed the fresh-install and Reset default look to **Light Teal** (`DEFAULT_APP_THEME = 'teal'`, `<html lang="en" data-theme="teal">`, `DEC-052`) while preserving existing saved user accents. Bumped `package.json`, `package-lock.json`, and `.github/workflows/release.yml` to `1.1.1`, rebuilt Windows x64 packages (`npm.cmd run make -- --platform=win32 --arch=x64`), and verified `npm.cmd run typecheck`, **73/73** unit tests, **6/6** packaged Windows smoke suites (`v2-storage`, `v2-cycle`, `v2-journey`, `ai-planner-keys`, `ai-planner-ui`, `v4-features`), and `npm.cmd run check:plan-sync` before pushing `main` and tag `v1.1.1`.

| Windows x64 1.1.1 artifact | Bytes | SHA-256 |
| --- | ---: | --- |
| Floating Pomodoro-win32-x64-1.1.1.zip | 158,655,924 | `ebcb166bd5d3dd76885201b396a24d09a349341a84839ccacfd6880308f4e47a` |
| Floating Pomodoro-1.1.1 Setup.exe | 155,588,608 | `f6a4b662a02bfdc20755102f23e42aa40060f08de2a64e02ef4fec2ba4b48059` |

## 4 December 2026 · Cleanup and 1.1.0 release

Removed unused `assets/logo.png`, stale prototype ignore rules in `.gitignore` and `forge.config.js`, and 35 stale local build/prototype folders (`~12.3 GB` under `out/`, `brinstorm/`, and `referance/`), updated `.github/workflows/release.yml` release notes for the dedicated Settings page (`TASK-036`), verified `npm.cmd run typecheck`, **73/73** unit tests, and `npm.cmd run check:plan-sync`, merged `v1.1.0` into `main`, and pushed tag `v1.1.0` to trigger GitHub Actions release publication for Windows x64 and macOS Apple Silicon (`arm64`).

## 4 December 2026 · TASK-036 Settings page

Moved the full-window settings controls into Appearance, Alerts and Data & storage. The active timer shortcut works from Settings. Reset and restore each have a confirmation dialog with Cancel focused initially. Export and backup results appear beside their respective actions.

`npm.cmd run typecheck` passed, `npm.cmd test` passed all 73 tests, and `npm.cmd run make -- --platform=win32 --arch=x64` built both Windows artifacts. All six smoke suites passed against the rebuilt `out/Floating Pomodoro-win32-x64/Floating Pomodoro.exe`: `v2-storage`, `v2-cycle`, `v2-journey`, `ai-planner-keys`, `ai-planner-ui` and `v4-features`. Parallel launches exposed an early inspector attachment in the storage and v4 scripts. Both now wait for the Electron main module before setting the test clock.

The UI smoke covers category navigation, the active timer shortcut, 360 × 560 and 720 × 560 layout, cancel-and-return focus, reset with and without credential removal, and 55 visible dark text samples across five accents (each at least 4.5:1), plus the compact primary action. The v4 smoke covers weekly CSV, JSON backup, restore cancellation, confirmation and offline relaunch. Light and dark views were also inspected at desktop and narrow widths.

| Current Windows x64 candidate | Bytes | SHA-256 |
| --- | ---: | --- |
| Floating Pomodoro-win32-x64-1.1.0.zip | 158,655,274 | `b6884d2df67c5759dd399637e9d67b6c097ed7a24c5db1578cfa8b339d308b3e` |
| Floating Pomodoro-1.1.0 Setup.exe | 155,588,096 | `9778be7bae6b27c67ef05091eaad50b201b9d5f98a45402cf155df2ab12d8558` |

## 4 December 2026 · TASK-035 release 1.1.0 candidate prepared (untagged)

Bumped `package.json` and `package-lock.json` to `1.1.0` and updated `README.md`, `CONTRIBUTING.md`, `SECURITY.md`, and `.github/workflows/release.yml` release notes for all five `1.1.0` features (editable task notes + SQLite schema 4, opt-in completion chime & silent OS notifications, Light/Dark/System appearance across 5 accent themes, weekly CSV export, and portable JSON backup/restore). Verified `npm.cmd run typecheck`, **73/73** unit tests, `npm.cmd run make -- --platform=win32 --arch=x64`, and `node tests/v4-features.smoke.cjs` against the versioned `1.1.0` packaged Windows x64 executable (`Microsoft Windows NT 10.0.26300.0`).

Windows x64 candidate artifacts (ready for owner verification on branch `v1.1.0`; **no git tag created yet**):
- `Floating Pomodoro-win32-x64-1.1.0.zip` (`158,653,967 bytes`) · SHA-256: `55ac7325f9e7d6fa73083376c01be726fc08d8896dabfb6bf003ab9df3fb1fd2`
- `Floating Pomodoro-1.1.0 Setup.exe` (`155,587,072 bytes`) · SHA-256: `5ffcb29b6da0388138744db35c9a72f2751c1cf1a92b2f8380024361a7bd683b`

macOS Apple Silicon (`arm64`) `.dmg` and `.zip` artifacts will be built by GitHub Actions (`macos-15`) once branch `v1.1.0` is verified, merged to `main`, and tagged `v1.1.0`.

## 4 December 2026 · TASK-034 packaged Windows acceptance completed

Allowlisted `assets/chime.wav` in `forge.config.js`, added `tests/v4-features.smoke.cjs`, updated `tests/ai-planner-keys.smoke.cjs` for the expanded `window.planner` surface, and verified the packaged Windows x64 binary (`out/Floating Pomodoro-win32-x64/Floating Pomodoro.exe`, Electron `45.5.0`, OS `Microsoft Windows NT 10.0.26300.0`, disposable profiles, zero-network enforcement) across **all 6/6 packaged smoke suites** plus `npm.cmd run typecheck` and **73/73** unit tests:
- `tests/v2-storage.smoke.cjs` — PASS (fresh schema 4 + `tasks.note`, v1 upgrade, multiline note create/edit/relaunch, cycle persistence)
- `tests/v2-cycle.smoke.cjs` — PASS (compact pill fit, 10 duration presets, 4-session focus/break cycles)
- `tests/v2-journey.smoke.cjs` — PASS (Mon→Wed move, 50m/75m history, v1 window/timer regressions)
- `tests/ai-planner-keys.smoke.cjs` — PASS (Windows DPAPI `safeStorage`, compact isolation, zero startup network traffic)
- `tests/ai-planner-ui.smoke.cjs` — PASS (AI Planner import of learning step as note, multiline edit + offline relaunch, 50 dark-mode WCAG AA contrast checks >= 4.5:1 across all 5 accents, Dark+Teal compact sync, Reset app data)
- `tests/v4-features.smoke.cjs` — PASS (packaged `app://timer/chime.wav` audio decode under CSP `media-src 'self'`, one-shot focus completion chime + quiet skip-break, Dark + 5 accents, weekly CSV export reconciled against History with formula neutralization, JSON backup export + preview with Cancel focused + transactional restore into second profile preserving local theme/appearance + offline relaunch)

Native macOS Apple Silicon (`arm64`) packaged verification remains open until Mac hardware or CI release artifacts are checked.

## 4 December 2026 · TASK-031 dark contrast

Replaced the pale Dashboard cards, timer setup and cycle steps in Dark appearance with shared charcoal surfaces. Added a dark foreground for filled accent controls and brighter warning labels. Compared the Violet dashboard metric value before and after in Windows Electron using disposable profiles. Its text contrast increased from 1.01:1 to 13.89:1, and its supporting label increased from 2.00:1 to 8.77:1. Ten sampled Light foreground/background pairs matched the preceding build.

Typecheck and all 73 unit tests passed. The development and packaged Windows x64 AI Planner UI smokes passed, including the new 50 dark text-pair checks, the compact primary action and System preference resolution. Inspected the populated Dashboard, History, AI Planner and floating timer in the Windows package. Native macOS visual verification remains open. [UI smoke](../../tests/ai-planner-ui.smoke.cjs)

## 4 December 2026 · TASK-033 completed (JSON backup and restore)

Implemented FR-025: added single-snapshot export and transactional `replaceAllFromBackup` in `FocusStore`, `BackupService` (`src/main/backup.ts`) with format-1 (`floating-pomodoro-backup`, version 1) validation, opaque preview IDs, Ready-timer enforcement, stale-destination state token refresh, and post-commit AI session reset + `TimerSession.syncRestoredCyclePosition`, main-owned native save/open dialog IPC (`planner:export-backup-json`, `planner:preview-restore-backup`, `planner:cancel-restore-backup`, `planner:confirm-restore-backup`), and App Settings **Back up planner data**, **Restore from backup**, and **Restore preview** confirmation dialog (Cancel focused by default). Verified with `npm.cmd run typecheck`, **73/73** unit tests (`tests/backup.test.ts` covering cross-profile round-trip of tasks, multiline notes, deleted-task history snapshots, durable receipts, and cycle slot 4→LongBreak wrap, local credential/preference preservation, active-timer block, stale preview detection, cancel, mid-transaction rollback, and corrupt/unsupported file rejection), and Electron `ai-planner-ui.smoke.cjs`.

## 4 December 2026 · TASK-032 completed (Weekly CSV export)

Implemented FR-024: added `FocusStore.getWeeklyExportData` matching History's local Monday–Sunday window, `src/main/csv-export.ts` with UTF-8 RFC-4180 quoting, spreadsheet formula-prefix neutralization, and atomic temporary-sibling writes, main-owned native save dialog IPC (`planner:export-weekly-csv`, returning counts only), and the week picker + **Export history CSV** button with inline status feedback and focus return in App Settings. Verified with `npm.cmd run typecheck`, **71/71** unit tests (`tests/csv-export.test.ts` reconciling exported rows and minutes against `getWeeklyHistory`, renamed/deleted/standalone labels, header-only empty weeks, Unicode/formulas/newlines, canceled save, and write-error safety), and Electron `ai-planner-ui.smoke.cjs`.

## 4 December 2026 · TASK-031 completed (Light, Dark and System appearance)

Implemented FR-023: added `AppearanceController` (`src/main/appearance.ts`) resolving `light` / `dark` / `system` via Electron `nativeTheme`, updated `TimerWindows` with Light & Dark native window backgrounds and Windows `titleBarOverlay` palettes across all 5 accent themes, added `timer:get-appearance` / `timer:appearance` hydration and live broadcast for both Full and Compact windows before showing, added the Light/Dark/System segmented selector in App Settings, and built complete `:root[data-appearance="dark"]` token and surface styling for all 5 accents. Verified with `npm.cmd run typecheck`, **68/68** unit tests (`tests/appearance.test.ts` covering explicit & System resolution, live OS updates, legacy theme-only upgrades, and Reset), and Electron `ai-planner-ui.smoke.cjs` (verifying Dark + Teal in both Full & Compact pill during an active focus run, relaunch persistence, and Reset to Light/Violet).

## 4 December 2026 · TASK-030 completed (Completion alerts)

Implemented FR-022: added `CompletedBreakEvent` in `src/core/timer.ts` (natural break expiry only; early skip/reset stays quiet), `breakComplete` emission in `TimerSession`, packaged harmonic chime `assets/chime.wav` served via `app://timer/chime.wav` (`media-src 'self'`), main-owned `CompletionAlertDispatcher` (`src/main/alerts.ts`) firing silent generic OS notifications and single-window `timer:play-chime` events once per expiry, extended `AppPreferencesStore` (`chimeEnabled`/`notificationEnabled`, defaulting off and preserving legacy themes), and independent App Settings checkboxes. Verified with `npm.cmd run typecheck`, **65/65** unit tests (`tests/alerts.test.ts` covering all 4 channel combinations, focus/short/long break natural expiry, repeated refresh, pause/resume, quiet skip/reset, notification failure fallback, and legacy preference upgrades), and Electron `ai-planner-ui.smoke.cjs` (persistence across relaunch and Reset app data).

## 4 December 2026 · TASK-029 completed (Editable task notes)

Implemented FR-021 across SQLite schema 4 (`tasks.note TEXT NOT NULL DEFAULT ''`, 2,000-char limit), `FocusStore` fresh/v1/v2/v3→v4 migrations, `PlannerService` optional `note` create/update/clear validation (omission preserves saved notes), `AiPlannerService` first-import learning-step copying with 1.0.3-compatible receipt fingerprints, and the shared Add/Edit task dialog + selected-task details panel (rendering multiline notes literally). Verified with `npm.cmd run typecheck`, **62/62** unit tests (covering schema v1/v2/v3→v4 upgrades with rollback/retry, pre-1.1.0 receipt replay, manual note create/edit/clear, and AI step import + edit + replay + relaunch), and Electron `node tests/ai-planner-ui.smoke.cjs` (observed imported step `"Read an introduction and label two chart examples."`, edited to `"Label two 15m chart examples\nReview liquidity sweep"`, persisted across offline relaunch).

## 4 December 2026 · Milestone opened

Created the requirements, delivery sequence, data contracts and acceptance plan from the four-feature proposal. Verified the starting tag `v1.0.3` at `b74f2bc`, schema 3, the theme-only preferences file and the AI service’s receipt-first replay path. Application implementation begins with [TASK-029](IMPLEMENTATION_PLAN.md#begin-task-029).

Updated the plan-sync checker and its regression assertions so code changes surface relevant v4 documents alongside inherited contracts. On Windows, `npm.cmd run typecheck`, `npm.cmd test` (61/61), `npm.cmd run check:plan-sync` and `git diff --check` passed. Verified local Markdown link targets and matched all five product requirements to the seven-task roadmap. Packaged 1.1.0 acceptance is scheduled under TASK-034.
