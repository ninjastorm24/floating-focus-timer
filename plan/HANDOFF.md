# Session handoff

The [1.0.1 UI and UX audit](v3/UI_UX_AUDIT.md) is available for product review alongside the existing qualification work.

Release **1.0.2** adds full **macOS Apple Silicon (`arm64`)** `.dmg` + `.zip` support alongside **Windows 11 (`x64`)** (verified locally on Windows with 57/57 unit tests + live Electron smokes, and tagged `v1.0.2` to trigger dual-platform GitHub Actions `windows-2025` + `macos-15` release builds). Free Windows EV code signing via SignPath Foundation is prepared (`CODE_SIGNING_POLICY.md` live on `main`) and deferred until the owner applies—see [Code Signing Setup](CODE_SIGNING_SETUP.md). [1.0.1 / 1.0.2 handoff](v3/HANDOFF.md)

- [v2 · Daily tasks and history](v2/HANDOFF.md)
- [v1 · Floating timer and Windows qualification](v1/HANDOFF.md)

The v2 handoff includes the verified portable taskbar icon and its next installed-shortcut check.

Record updates in the affected version.

The v0.4.2 release fixes installed Windows branding (Squirrel `iconUrl`, Start Menu folder metadata, and versioned taskbar icon path) on top of v0.4.1's task deletion (`TASK-021`), compact floating pill fix, and plan-sync workflow (`TASK-022`). See the [v2 handoff](v2/HANDOFF.md) for current verification and remaining installer/hardware qualification.
