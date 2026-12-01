# Contributing to Floating Pomodoro

Small fixes, documentation improvements, and Windows compatibility reports are welcome. Use an [issue](https://github.com/ninjastorm24/floating-focus-timer/issues) to discuss changes to the timer workflow or architecture before implementing them. The [roadmap](plan/IMPLEMENTATION_PLAN.md) and [handoff](plan/HANDOFF.md) show what is already in progress.

## Get started

Use Windows 11 x64 for desktop testing, Node 22.16.0 and npm 11.8.0. Fork the repository, clone your fork, and create a branch from `main`.

```powershell
npm.cmd ci
npm.cmd start
```

Read the [project map](README.md#project-layout), the [architecture](plan/ARCHITECTURE.md), and the relevant [product requirements](plan/PRD.md). Keep timer state and deadlines in Electron main. Use the existing named preload bridge for UI actions.

## Verify and submit changes

1. Run `npm.cmd run typecheck` and `npm.cmd test`. Add regression coverage for behavior you change.
2. For changes to the desktop or preload, run `npm.cmd run package -- --platform=win32 --arch=x64`, then `node tests/full-window.smoke.cjs` on interactive Windows. Record Windows version and display scaling for desktop-specific results.
3. Open a pull request describing the user-facing change and what you verified. Update the relevant plan section if requirements or behavior change. Record a major product or architecture decision in the [decision log](plan/DECISION_LOG.md).

Keep discussions respectful and feedback focused on the work. Share screenshots only when you have permission and remove private information first. Report security concerns privately using the [security policy](SECURITY.md). Contributions to the project code and documentation are distributed under the [MIT license](LICENSE).
