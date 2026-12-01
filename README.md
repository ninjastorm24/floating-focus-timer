# Floating Pomodoro

Windows desktop focus timer built with Electron and TypeScript. The current shell displays the default focus duration. The roadmap tracks delivery of the countdown and floating controls. [Project plan](plan/README.md)

## Develop on Windows

Use Node 22.16.0 and npm 11.8.0 from the project pins.

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
npm.cmd start
```

`npm.cmd run package -- --platform=win32 --arch=x64` creates the unpacked app under `out/`. `npm.cmd run make -- --platform=win32 --arch=x64` creates a ZIP under `out/make/`.

Read [AGENTS.md](AGENTS.md) and the [handoff](plan/HANDOFF.md) before starting development.
