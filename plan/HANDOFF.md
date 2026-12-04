# Session handoff

**Next implementation task for 1.1.0 (`v1.1.0` branch).** `TASK-029`–`TASK-034` are Done on Windows x64 (**73/73** unit tests + **6/6** packaged smoke suites passing). Begin **TASK-035 · Prepare release 1.1.0** (version bump, release docs, Windows candidate artifact build + checksums, stopping before git tag for owner verification). [1.1.0 handoff](v4/HANDOFF.md) · [Implementation plan](v4/IMPLEMENTATION_PLAN.md) · [1.0.3 release qualification](v3/HANDOFF.md)

Dark appearance has been rechecked in the Windows x64 package, including five accent palettes. The remaining native appearance check is on macOS Apple Silicon. [Verification](v4/PROGRESS.md)

The [1.0.1 UI and UX audit](v3/UI_UX_AUDIT.md) is available for product review alongside the existing qualification work.

`main` is at release **1.0.3** (Windows `x64` + macOS Apple Silicon `arm64`, adding **App Settings → Reset app data** (`DEC-044`), **Five Curated Accent Themes** (`DEC-045`: Violet, Ocean, Sage, Teal, Rose), anchored sidebar Settings button, and flicker-free button clicks; SignPath Foundation setup saved in [Code Signing Setup](CODE_SIGNING_SETUP.md)). [1.0.1 / 1.0.2 / 1.0.3 handoff](v3/HANDOFF.md)

- [v2 · Daily tasks and history](v2/HANDOFF.md)
- [v1 · Floating timer and Windows qualification](v1/HANDOFF.md)

The v2 handoff includes the verified portable taskbar icon and its next installed-shortcut check.

Record updates in the affected version.

The v0.4.2 release fixes installed Windows branding (Squirrel `iconUrl`, Start Menu folder metadata, and versioned taskbar icon path) on top of v0.4.1's task deletion (`TASK-021`), compact floating pill fix, and plan-sync workflow (`TASK-022`). See the [v2 handoff](v2/HANDOFF.md) for current verification and remaining installer/hardware qualification.
