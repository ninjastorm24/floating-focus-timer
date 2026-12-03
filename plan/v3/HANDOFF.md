# 1.0.1 / 1.0.2 handoff

Release **1.0.2** adds full **macOS Apple Silicon (`arm64`)** support (`.dmg` + `.zip`) alongside **Windows 11 (`x64`)** (Squirrel Setup + `.zip`), building on the completed 1.0.1 milestone (`TASK-023`–`TASK-028`, `DEC-043`):

- Implemented macOS window chrome (`hiddenInset` + `trafficLightPosition` + `[data-platform="darwin"]` sidebar clearance), native macOS `Menu` (`appMenu`/`editMenu`/`windowMenu`), `activate` window reveal, compact pill floating across macOS Spaces & full-screen apps, macOS Keychain encryption wording, and `⌘+Enter` shortcut hints.
- Added Retina `assets/icons/app.icns`, `@electron-forge/maker-dmg@8.0.1`, updated `forge.config.js`, and added parallel `macos-15` (`arm64`) + `windows-2025` (`x64`) jobs to `.github/workflows/windows-build.yml` and `.github/workflows/release.yml`.
- Bumped `package.json` & `package-lock.json` to `1.0.2`, refreshed `README.md`, `SECURITY.md`, `CONTRIBUTING.md`, and `.github/ISSUE_TEMPLATE/bug_report.md`, verified locally on Windows (`typecheck`, 57/57 unit tests, live Electron smokes, `check:plan-sync`), and tagged `v1.0.2` to trigger dual-platform GitHub Release publication.

**Next actionable steps:**
1. Confirm the `Release` workflow for `v1.0.2` completes both `build-windows` and `build-macos` jobs cleanly and publishes all four artifacts (`Setup.exe`, Windows `.zip`, macOS `.dmg`, macOS `.zip`) with `.sha256` checksums.
2. When ready to eliminate Windows SmartScreen warnings, follow [Code Signing Setup](../CODE_SIGNING_SETUP.md) (SignPath Foundation application + `.github/workflows/release.yml` wiring; `CODE_SIGNING_POLICY.md` is already live on `main`).
3. Perform hands-on macOS Apple Silicon verification of the `.dmg` / `.app` (traffic lights, `⌘C`/`⌘V`, Keychain key save, and compact pill over a full-screen Space) when a Mac is available, plus optional Windows installer/hardware qualification tracked under `TASK-020`.
