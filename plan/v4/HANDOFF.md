# Handoff for 1.1.x

**Release `v1.1.2` prepared and tagged on `main`.** Ships `TASK-037` (dev live-reload startup fix), `TASK-038` (active-session close confirmation in Full & Compact modes, `FR-027`, `DEC-054`), and Windows 11 notification fixes (app name/logo branding via Windows `AppUserModelId` + unpacked `app-256.png`, plus explicit `<audio silent="true"/>` `toastXml` so disabling **Play a chime** suppresses Windows' default toast ding). Verified on Windows x64 (`typecheck`, **80/80** unit tests, `dev-startup.smoke.cjs`, **6/6** packaged smoke suites, and `check:plan-sync`). [Results and checksums](PROGRESS.md) · [Implementation plan](IMPLEMENTATION_PLAN.md)

**Prior release `v1.1.1`:** Smooth `240ms` Light/Dark/System and accent cross-fade transition plus **Light Teal** as the default look for fresh installs and Reset (`DEC-052`).

**Next actionable steps (when resuming development):**
1. Confirm GitHub Actions `Release` workflow publishes the `v1.1.2` Windows x64 (`Setup.exe` + `.zip`) and macOS Apple Silicon (`arm64` `.dmg` + `.zip`) assets and checksums cleanly.
2. Verify native appearance, notification delivery, active-session close prompt, and cross-platform backup restore on macOS Apple Silicon when hardware is available.
3. Optional: complete Windows code signing setup in [Code Signing Setup](../CODE_SIGNING_SETUP.md) or pick the next milestone items from the [feature list](<../1.1.0 feature list.md>).
