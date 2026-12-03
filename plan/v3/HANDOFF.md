# 1.0.1 / 1.0.2 / 1.0.3 handoff

- **`main` (`v1.0.2`):** Ships Windows 11 (`x64`) + macOS Apple Silicon (`arm64`) `.dmg` & `.zip` builds (`DEC-043`), with SignPath Foundation code-signing setup saved in [CODE_SIGNING_SETUP.md](../CODE_SIGNING_SETUP.md).
- **Active feature branch `v1.0.3`:** Implemented **App Settings → Reset app data** (`DEC-044`) and **Five Curated Accent Themes** (`DEC-045`: Violet, Ocean Blue, Sage Green, Teal, Rose Red persisted in `app-preferences.json`, mirrored via `localStorage` to both Full and Compact windows, syncing Windows `titleBarOverlay` + waves + minute pills + empty-state SVG + compact pill, and resetting to Violet on Reset App Data). Verified with `npm.cmd run typecheck`, **61/61** unit tests, live Windows Electron smokes (`ai-planner-keys` + `ai-planner-ui`), and visual captures of all themes. Ready for additional `1.0.3` features before version bump & release.

**Next actionable steps:**
1. Continue adding planned `1.0.3` features on branch `v1.0.3`, then bump `package.json` / `package-lock.json` to `1.0.3`, merge to `main`, and tag `v1.0.3` when ready to ship.
2. When ready to eliminate Windows SmartScreen warnings, follow [Code Signing Setup](../CODE_SIGNING_SETUP.md) (SignPath Foundation application + `.github/workflows/release.yml` wiring; `CODE_SIGNING_POLICY.md` is already live on `main`).
3. Perform hands-on macOS Apple Silicon verification of the `.dmg` / `.app` when a Mac is available, plus optional Windows installer/hardware qualification tracked under `TASK-020`.
