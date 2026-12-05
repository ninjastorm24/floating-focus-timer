# Session handoff

**Development since 1.1.1.** TASK-037 fixes the first-launch development crash. The Windows startup smoke passed locally and runs in desktop CI on pull requests and pushes to `main`. [1.1.x handoff](v4/HANDOFF.md)

**Latest release is `1.1.1` (`v1.1.1` tagged on GitHub).** Builds on `1.1.0` with a smooth `240ms` View Transitions cross-fade for Light/Dark/System and accent switching plus **Light Teal** as the default look for fresh installs and Reset app data (`DEC-052`; `typecheck`, **73/73** unit tests, **6/6** packaged Windows smoke suites, and `check:plan-sync` passing). Native macOS Apple Silicon verification remains open when hardware is available. [1.1.x handoff](v4/HANDOFF.md) · [Windows results and checksums](v4/PROGRESS.md)

Prior release: **1.1.0** (editable task notes + SQLite schema 4, opt-in completion chime & silent OS notifications, Light/Dark/System appearance + 5 accent themes, weekly CSV export, portable JSON backup/restore, dedicated Settings page; `TASK-029`–`TASK-036`) and **1.0.3** ([1.0.1 / 1.0.2 / 1.0.3 handoff](v3/HANDOFF.md); SignPath Foundation setup saved in [Code Signing Setup](CODE_SIGNING_SETUP.md)).

- [v2 · Daily tasks and history](v2/HANDOFF.md)
- [v1 · Floating timer and Windows qualification](v1/HANDOFF.md)

The v2 handoff includes the verified portable taskbar icon and its next installed-shortcut check.

Record updates in the affected version.

The v0.4.2 release fixes installed Windows branding (Squirrel `iconUrl`, Start Menu folder metadata, and versioned taskbar icon path) on top of v0.4.1's task deletion (`TASK-021`), compact floating pill fix, and plan-sync workflow (`TASK-022`). See the [v2 handoff](v2/HANDOFF.md) for current verification and remaining installer/hardware qualification.
