# Session handoff

The [1.0.1 UI and UX audit](v3/UI_UX_AUDIT.md) is available for product review alongside the existing qualification work.

`main` is at release **1.0.2** (Windows `x64` + macOS Apple Silicon `arm64`, with SignPath Foundation setup saved in [Code Signing Setup](CODE_SIGNING_SETUP.md)). Active branch **`v1.0.3`** has **App Settings → Reset app data** (`DEC-044`) and **Five Curated Accent Themes** (`DEC-045`: Violet, Ocean, Sage, Teal, Rose; 61/61 unit tests + live Electron smokes passing) ready for additional `1.0.3` features. [1.0.1 / 1.0.2 / 1.0.3 handoff](v3/HANDOFF.md)

- [v2 · Daily tasks and history](v2/HANDOFF.md)
- [v1 · Floating timer and Windows qualification](v1/HANDOFF.md)

The v2 handoff includes the verified portable taskbar icon and its next installed-shortcut check.

Record updates in the affected version.

The v0.4.2 release fixes installed Windows branding (Squirrel `iconUrl`, Start Menu folder metadata, and versioned taskbar icon path) on top of v0.4.1's task deletion (`TASK-021`), compact floating pill fix, and plan-sync workflow (`TASK-022`). See the [v2 handoff](v2/HANDOFF.md) for current verification and remaining installer/hardware qualification.
