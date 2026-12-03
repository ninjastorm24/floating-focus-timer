# Handoff · v2

## Current state · 2026-12-02

[v0.4.2](https://github.com/ninjastorm24/floating-focus-timer/releases/tag/v0.4.2) is the latest release, tagged at `09e68eb`. The [release workflow](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46889315255), [Windows build](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46889315065), and [Plan sync check](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46889314929) all passed. Both published SHA-256 sidecars match the GitHub asset digests, and the automatic `prune` job (`DEC-035`) retained the latest 4 published releases (`v0.4.2`, `v0.4.1`, `v0.4.0`, `v0.3.0`).

[v0.4.1](https://github.com/ninjastorm24/floating-focus-timer/releases/tag/v0.4.1) was tagged at `76d9c38`. The [release workflow](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46880280774), [Windows build](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46880279984), and [Plan sync check](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46880280005) all passed.

[v0.4.0](https://github.com/ninjastorm24/floating-focus-timer/releases/tag/v0.4.0) was tagged at `fa793cc`. The [release workflow](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46874458329) and [Windows build](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46874457705) passed. Both published SHA-256 sidecars match the GitHub asset digests.

[Floating Pomodoro v0.3.0](https://github.com/ninjastorm24/floating-focus-timer/releases/tag/v0.3.0) is published from `0bfb07d`. The [release workflow](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46866550559) and [Windows CI](https://github.com/ninjastorm24/floating-focus-timer/actions/runs/46866550352) both passed. The release includes Setup, the portable ZIP and their SHA-256 sidecars.

The released v0.4.2 build (`DEC-036`, in [forge.config.js](../../forge.config.js) and [src/main/windows.ts](../../src/main/windows.ts)) uses the [logo and app icons](../../assets/) across the title bar, sidebar, window, Squirrel `iconUrl` (`app.ico` / Settings → Apps), `Floating Pomodoro` Start Menu folder (`win32metadata`), and versioned taskbar `appIconPath` to bust stale Windows Explorer icon caches on upgrade.

**Task deletion, icon polish, compact pill fix, and automated plan-sync workflow shipped in v0.4.1 (`DEC-032`, `DEC-033`, `DEC-034`):**
- Added confirmed task deletion (`#delete-task` right-aligned trash icon action + icons across task/timer/modal buttons + `Delete` key on focused task rows + `#task-dialog` delete mode) wired through Full-window-only `planner:delete-task` IPC and `window.planner.deleteTask`, SQLite schema v2 (`focus_sessions.task_title` with in-place v1→v2 migration) so deleted tasks retain their History focus minutes and titles separately from standalone focus, `TimerSession.detachTask` so deleting an active task continues the countdown as standalone focus, and fixed compact floating pill CSS cascade/sizing (`<= 260 × 68` guarded in `v2-cycle.smoke.cjs`).
- Added automated plan-sync workflow (`scripts/check-plan-sync.mjs`, `.agents/hooks.json` `Stop` hook, `.agents/skills/sync-plan/SKILL.md`, `.github/workflows/plan-sync.yml`, and `npm run check:plan-sync`), excluded from `app.asar` in `forge.config.js`.
- Verified with `npm.cmd run typecheck`, `npm.cmd test` (**34/34** passed), ASAR audit (`79` files, clean exclusions), and all three packaged Windows smoke suites (`v2-storage.smoke.cjs`, `v2-cycle.smoke.cjs`, `v2-journey.smoke.cjs`) against `out/v0.4.1-preflight/`.

**Modern sidebar dashboard UI refresh implemented and verified locally (`DEC-027`, dashboard shipped in v0.3.0, calendar and dialog updates shipped in v0.4.0):**
- Added SQLite-backed `planner:get-dashboard` metrics (Focus Time, Completed Tasks, Current Streak, Pomodoros, yesterday deltas, and embedded `Weekly Insight` chart), slim lavender sidebar navigation, custom lavender date-picker popover and redesigned keyboard-first Add/Edit/Move task modals (stepper, quick-pick presets, live duration projection, focus trap, `Ctrl+N`), inline task checkboxes, integrated Windows `titleBarOverlay` lavender title bar, `100dvh` viewport-fit layout (zero outer scroll at default and maximized sizes), arrow-free custom translucent lavender scrollbars, custom 2-column duration popover, elevated timer card, refreshed History view, and polished dark compact pill.
- Verified with `npm.cmd run typecheck`, `npm.cmd test` (**28/28** passed), multi-viewport visual & containment checks (`1440×860`, `1160×760`, `1080×670`, `1000×660`, `720×520`), and all three packaged Windows smoke suites (`v2-storage.smoke.cjs`, `v2-cycle.smoke.cjs`, `v2-journey.smoke.cjs`) against `out/ui-refresh-v12/`.

**Previous GitHub Release (`v0.2.0`, pre-UI refresh):**
- [Floating Pomodoro v0.2.0](https://github.com/ninjastorm24/floating-focus-timer/releases/tag/v0.2.0) (`d487216`, Release run `46856223202`, Windows build run `46856155568`)
- `Floating-Pomodoro-win32-x64-0.2.0.zip` — SHA-256 `e41b342a94d2255ac058b65af554df01b2d2385d0c7aad3962bddabb682fe5d1`
- `Floating-Pomodoro-0.2.0-Setup.exe` — SHA-256 `e2041e00701b288bd472a599bf206d4758dafa2e80cf3b6750a6d71f03b1dc8b`

### Track summary
- **Dev track (`6 / 6` Done):** `TASK-013` (`310e2d5`), `TASK-014` (`2a62dc0`), `TASK-015` (`918c247`), `TASK-016` (`50c4932`), `TASK-021` (`76d9c38`), `TASK-022` (`76d9c38`)
- **Test track (`3 / 4` Done, `1` In Progress):**
  - `TASK-017` (`132dfc8`), `TASK-018` (`cc961cf`), `TASK-019` (`a22e2e5`) — **Done**
  - `TASK-020` — **In Progress** (all automated checks + CI release complete; only manual/hardware/signing items remain)

## Remaining manual / hardware / policy items (`TASK-020`)

1. Test the latest release’s Setup executable (install, Start menu launch, uninstall) and portable ZIP offline run on a disposable Windows desktop.
2. Capture exact Windows installer warning text / Protection History entry and decide signing policy (`Q-03`).
3. On an isolated Windows machine / dual-monitor setup: record live sleep/wake & civil-time edit clock readings (`TASK-003`), mixed-DPI secondary-monitor unplug (`TASK-007`), cold-start time, and optional Narrator check (`TASK-008`).

- The [AI Planner design](../v3/UI_UX_SPECIFICATION.md) is ready for design review. Try the SMC conversation and review the draft-to-Daily-Tasks interaction. Gemini integration is a proposed feature.
