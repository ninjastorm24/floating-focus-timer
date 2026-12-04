# Handoff for 1.1.0

**Release `v1.1.0` merged to `main` and tagged on GitHub.** `TASK-029` through `TASK-036` (editable task notes + SQLite schema 4, opt-in completion alerts + chime, Light/Dark/System appearance + 5 accent themes, weekly CSV export, portable JSON backup/restore, dedicated Settings page, and workspace cleanup) are verified on Windows x64 (`typecheck`, **73/73** unit tests, **6/6** packaged smoke suites) and pushed to `main` with tag `v1.1.0`. [Results and checksums](PROGRESS.md) · [Implementation plan](IMPLEMENTATION_PLAN.md)

**Next actionable steps:**
1. Confirm GitHub Actions `Release` workflow publishes the `v1.1.0` Windows x64 (`Setup.exe` + `.zip`) and macOS Apple Silicon (`arm64` `.dmg` + `.zip`) assets and checksums cleanly.
2. Verify native appearance, notification delivery, and cross-platform backup restore on macOS Apple Silicon when hardware is available.
3. Optional: complete Windows code signing setup in [Code Signing Setup](../CODE_SIGNING_SETUP.md) or pick the next milestone items from the [feature list](<../1.1.0 feature list.md>).
