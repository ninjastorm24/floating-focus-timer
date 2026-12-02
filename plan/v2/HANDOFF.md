# Handoff · v2

## Current state · 2026-12-02

V2 tasks are split into **Dev** (`TASK-013`–`TASK-016`) and **Test** (`TASK-017`–`TASK-020`) tracks (DEC-024). Package version is **`0.2.0`** (DEC-026).

- **Dev track:** 4/4 done (`TASK-013` `310e2d5`, `TASK-014` `2a62dc0`, `TASK-015` `918c247`, `TASK-016` `50c4932`)
- **Test track:** 3/4 done, 1 In Progress
  - **TASK-017 · Storage & persistence tests:** Done (`132dfc8`)
  - **TASK-018 · Planner & cycle integration tests:** Done (`cc961cf`)
  - **TASK-019 · History & v2 acceptance journey:** Done (`a22e2e5`)
  - **TASK-020 · Release qualification (v1 + v2):** In Progress — all automated local `0.2.0` checks passed (`27/27` unit tests, clean `267 KiB` ASAR SHA-256 `2A0F6DF9E9FCAAE773177620A3D4985799ED9F9F193D59EAD2F580472C07026F`, `--squirrel-obsolete`, all 3 packaged smoke suites, `0` prod audit vulns, `360 ms` median warm launch, `0.095%` CPU, `0` TCP endpoints).

## Open issues / remaining TASK-020 checklist

1. Commit & push the `0.2.0` release prep changes and verify the hosted GitHub Actions `Windows build` run produces the `0.2.0` ZIP + Squirrel Setup and checksums.
2. When ready to publish `v0.2.0`, tag `v0.2.0` and push the tag to trigger `.github/workflows/release.yml` (creates the GitHub Release with unsigned-binary notes and SHA-256 sidecars).
3. Manual / hardware / policy items carried in `TASK-020`:
   - Disposable Windows desktop Setup install / Start menu launch / uninstall and clean offline Windows run.
   - Capture exact Windows installer warning text / Protection History entry and decide signing policy (`Q-03`).
   - Isolated Windows machine live sleep/wake & civil-time edit clock readings (`TASK-003`), mixed-DPI secondary-monitor unplug (`TASK-007`), cold-start measurement, and optional Narrator check (`TASK-008`).
