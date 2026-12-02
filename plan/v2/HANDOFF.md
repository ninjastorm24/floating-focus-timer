# Handoff · v2

## Current state · 2026-12-02

V2 tasks are split into **Dev** (`TASK-013`–`TASK-016`) and **Test** (`TASK-017`–`TASK-020`) tracks (DEC-024). Deferred v1 qualification items are folded into `TASK-020`.

- **Dev track:** 4/4 done (`TASK-013` `310e2d5`, `TASK-014` `2a62dc0`, `TASK-015` `918c247`, `TASK-016` `50c4932`)
- **Test track:** 3/4 done
  - **TASK-017 · Storage & persistence tests:** Done (`132dfc8`)
  - **TASK-018 · Planner & cycle integration tests:** Done (`cc961cf`)
  - **TASK-019 · History & v2 acceptance journey:** Done (`tests/v2-journey.smoke.cjs` passed on fresh & v1 profiles plus all v1 windowing/lifecycle/accessibility regressions against `app.asar` SHA-256 `4F65643B39158209425F5EA1E76009D8271F1F91CE64FB823B02864A809B88B6`)
  - **TASK-020 · Release qualification (v1 + v2):** Not Started

## Open issues / notes

- Local `out/Floating Pomodoro-win32-x64/resources/app.asar` had a Windows file lock from another process; packaged v2 test builds live in `out/v2-package/Floating Pomodoro-win32-x64/` (`out/` is git-ignored).
- Built-in `node:sqlite` emits Node's `ExperimentalWarning` on stderr in host Node `22.16.0` (DEC-025).

## Next actionable task

Start **TASK-020 · Release qualification (v1 + v2) (`Test`)**:
- Automated local checks we can run right away:
  - Build release ZIP + Squirrel Setup (and verify SHA-256 checksums, ASAR inventory, `npm audit`, warm launch baseline, 5-minute CPU/memory tree check on the v2 build).
  - Verify GitHub Actions Windows build/release workflows still pass cleanly on v2.
- Manual / hardware / policy items requiring the owner or isolated Windows hardware:
  - Capture the Windows installer warning details (SmartScreen vs Defender) and resolve signing policy (`Q-03`).
  - Disposable Windows desktop Setup install, Start menu launch, and uninstall check; clean offline Windows run; cold-start measurement.
  - Real sleep/wake + civil-clock edit readings on an isolated Windows machine (`TASK-003`), mixed-DPI secondary-monitor unplug (`TASK-007`), and optional Narrator check.
  - Choose v2 package version (`0.2.0` vs `2.0.0`) and release tag before publishing.
