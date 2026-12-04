# Handoff for 1.1.x

**Release `v1.1.1` pushed to `main` and tagged on GitHub.** Builds on `v1.1.0` (`TASK-029`–`TASK-036`) with a smooth `240ms` Light/Dark/System and accent cross-fade transition plus **Light Teal** as the default look for fresh installs and Reset (`DEC-052`), verified on Windows x64 (`typecheck`, **73/73** unit tests, **6/6** packaged smoke suites, and `check:plan-sync`). [Results and checksums](PROGRESS.md) · [Implementation plan](IMPLEMENTATION_PLAN.md)

**Next actionable steps (when resuming development):**
1. Confirm GitHub Actions `Release` workflow publishes the `v1.1.1` Windows x64 (`Setup.exe` + `.zip`) and macOS Apple Silicon (`arm64` `.dmg` + `.zip`) assets and checksums cleanly.
2. Verify native appearance, notification delivery, and cross-platform backup restore on macOS Apple Silicon when hardware is available.
3. Optional: complete Windows code signing setup in [Code Signing Setup](../CODE_SIGNING_SETUP.md) or pick the next milestone items from the [feature list](<../1.1.0 feature list.md>).
