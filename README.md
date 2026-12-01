# Floating Pomodoro

Windows desktop focus timer built with Electron and TypeScript. The full window supports a 25-minute countdown, pause, resume, reset and completion. Choose Float to place the compact timer at one of six screen positions. Expand returns to the full window. [Project plan](plan/README.md)

## Develop on Windows

Use Node 22.16.0 and npm 11.8.0 from the project pins.

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
npm.cmd start
```

`npm.cmd run package -- --platform=win32 --arch=x64` creates the unpacked app under `out/`. `npm.cmd run make -- --platform=win32 --arch=x64` creates a ZIP under `out/make/`.

After packaging, run `node tests/full-window.smoke.cjs` to exercise the Windows timer window with keyboard input and a controlled clock.

Read [AGENTS.md](AGENTS.md) and the [handoff](plan/HANDOFF.md) before starting development.
