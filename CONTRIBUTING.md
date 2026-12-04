# Contributing to Floating Pomodoro

Small fixes, documentation improvements, and Windows compatibility reports are welcome. Use an [issue](https://github.com/ninjastorm24/floating-focus-timer/issues) to discuss changes to the timer workflow or architecture before implementing them. The roadmap for the affected version ([v1](plan/v1/IMPLEMENTATION_PLAN.md), [v2](plan/v2/IMPLEMENTATION_PLAN.md), [v3](plan/v3/IMPLEMENTATION_PLAN.md), [v4 / 1.1.0](plan/v4/IMPLEMENTATION_PLAN.md)) and [handoff](plan/HANDOFF.md) show what is already in progress.

## Get started

Use Windows 11 x64 for desktop testing, Node 22.16.0 and npm 11.8.0. Fork the repository, clone your fork, and create a branch from `main`.

```powershell
npm.cmd ci
npm.cmd run dev   # live-reload development mode (or npm.cmd start)
```

Read the [project map](README.md#project-layout), the architecture for the affected version ([v1](plan/v1/ARCHITECTURE.md), [v2](plan/v2/ARCHITECTURE.md), [v3](plan/v3/ARCHITECTURE.md), [v4 / 1.1.0](plan/v4/ARCHITECTURE.md)), and the relevant product requirements ([v1](plan/v1/PRD.md), [v2](plan/v2/PRD.md), [v3](plan/v3/PRD.md), [v4 / 1.1.0](plan/v4/PRD.md)). Electron main owns the timer, deadlines, SQLite writes, encrypted Gemini API keys (`safeStorage`), and AI Planner sessions. Dashboard, AI Planner, and History communicate through strict named preload bridges (`window.timer`, `window.planner`, `window.aiPlanner`). When changing how focus time is counted, check both Dashboard and History against the same completed sessions, including a task moved to a different day.

For brand changes, use [mark.svg](assets/mark.svg) for the mark and [logo.svg](assets/logo.svg) for the sidebar. Keep the matching PNG exports, [Windows ICO](assets/icons/app.ico), and [macOS ICNS](assets/icons/app.icns) in sync with artwork changes. Forge embeds the ICO on Windows and the ICNS on macOS. The runtime artwork is allowlisted in [forge.config.js](forge.config.js) and renderer image URLs are registered in [src/main/index.ts](src/main/index.ts).

## Verify and submit changes

1. Run `npm.cmd run typecheck` and `npm.cmd test`. Add regression coverage for behavior you change.
2. For desktop, storage, AI Planner, or preload changes, package on interactive Windows and run the suites covering the affected behavior:

   ```powershell
   npm.cmd run package -- --platform=win32 --arch=x64
   node tests/v2-storage.smoke.cjs
   node tests/v2-cycle.smoke.cjs
   node tests/v2-journey.smoke.cjs
   node tests/ai-planner-keys.smoke.cjs
   node tests/ai-planner-ui.smoke.cjs
   node tests/v4-features.smoke.cjs
   ```

   Each suite accepts the packaged executable path as its first argument for custom output directories. For Windows icon changes, check the running taskbar button and identify whether you launched the portable, installed or development build. Record the Windows version and display scale.
3. Open a pull request describing the user-facing change and what you verified. Run `npm.cmd run check:plan-sync` to see which `plan/` documents correspond to your changes (GitHub Actions also runs `.github/workflows/plan-sync.yml` automatically on PRs and pushes). Update the relevant plan section if requirements or behavior change, and record any major product or architecture decision in the decision log for the affected version ([v1](plan/v1/DECISION_LOG.md), [v2](plan/v2/DECISION_LOG.md), [v3](plan/v3/DECISION_LOG.md), [v4 / 1.1.0](plan/v4/DECISION_LOG.md)).

Keep discussions respectful and feedback focused on the work. Never paste personal API keys in issues, PRs, logs, or screenshots. Report security concerns privately using the [security policy](SECURITY.md). Contributions to the project code and documentation are distributed under the [MIT license](LICENSE).
