# 1.0.1 / 1.0.2 / 1.0.3 handoff

- **`main` (`v1.0.3`):** Ships Windows 11 (`x64`) + macOS Apple Silicon (`arm64`) `.dmg` & `.zip` builds (`DEC-043`), **App Settings → Reset app data** (`DEC-044`), **Five Curated Accent Themes** (`DEC-045`: Violet, Ocean Blue, Sage Green, Teal, Rose Red persisted in `app-preferences.json`, mirrored via `localStorage` to both Full and Compact windows, syncing Windows `titleBarOverlay`, waves, minute pills, theme-adaptive inline logo, empty-state SVG, charts, AI Planner, and compact pill, and resetting to Violet on Reset App Data), bottom-anchored sidebar Settings button, non-selectable dialog/checkbox labels, and flicker-free static button interactions across Full and Compact windows. Verified with `npm.cmd run typecheck`, **61/61** unit tests, and **5/5** packaged Windows Electron smoke suites (`v2-storage`, `v2-cycle`, `v2-journey`, `ai-planner-keys`, `ai-planner-ui`). SignPath Foundation code-signing setup is saved in [CODE_SIGNING_SETUP.md](../CODE_SIGNING_SETUP.md).

**Next actionable steps:**
1. Confirm GitHub Actions `Release` workflow publishes the `v1.0.3` Windows x64 + macOS Apple Silicon assets cleanly.
2. When ready to eliminate Windows SmartScreen warnings, follow [Code Signing Setup](../CODE_SIGNING_SETUP.md) (SignPath Foundation application + `.github/workflows/release.yml` wiring; `CODE_SIGNING_POLICY.md` is already live on `main`).
3. Perform hands-on macOS Apple Silicon verification of the `.dmg` / `.app` when a Mac is available, plus optional Windows installer/hardware qualification tracked under `TASK-020`.
