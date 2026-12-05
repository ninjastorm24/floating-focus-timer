# Session handoff

**Latest release is `1.1.2` (`v1.1.2` tagged on GitHub).** Builds on `1.1.1` with active-session close confirmation for running/paused focus sessions and breaks (`TASK-038`, `FR-027`, `DEC-054`), Windows 11 notification branding (**Floating Pomodoro** + app logo) and silent toast XML fix, plus the `TASK-037` dev startup fix (`typecheck`, **80/80** unit tests, `dev-startup.smoke.cjs`, **6/6** packaged Windows smoke suites, and `check:plan-sync` passing). Native macOS Apple Silicon verification remains open when hardware is available. [1.1.x handoff](v4/HANDOFF.md) · [Windows results and checksums](v4/PROGRESS.md)

Prior releases: **1.1.1** (smooth `240ms` appearance/accent cross-fade + Light Teal default `DEC-052`), **1.1.0** (editable task notes + SQLite schema 4, opt-in completion chime & silent OS notifications, Light/Dark/System appearance + 5 accent themes, weekly CSV export, portable JSON backup/restore, dedicated Settings page; `TASK-029`–`TASK-036`), and **1.0.3** ([1.0.1 / 1.0.2 / 1.0.3 handoff](v3/HANDOFF.md); SignPath Foundation setup saved in [Code Signing Setup](CODE_SIGNING_SETUP.md)).

- [v2 · Daily tasks and history](v2/HANDOFF.md)
- [v1 · Floating timer and Windows qualification](v1/HANDOFF.md)

The v2 handoff includes the verified portable taskbar icon and its next installed-shortcut check.

Record updates in the affected version.

The v0.4.2 release fixes installed Windows branding (Squirrel `iconUrl`, Start Menu folder metadata, and versioned taskbar icon path) on top of v0.4.1's task deletion (`TASK-021`), compact floating pill fix, and plan-sync workflow (`TASK-022`). See the [v2 handoff](v2/HANDOFF.md) for current verification and remaining installer/hardware qualification.
