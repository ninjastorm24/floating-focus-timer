# Floating Pomodoro

Windows 11 desktop focus timer built with Electron and TypeScript. Start a 25-minute countdown and float it above your work. [Releases](https://github.com/ninjastorm24/floating-focus-timer/releases) · [Contributing](CONTRIBUTING.md) · [Project plan](plan/README.md)

## Run the portable Windows app

Use the Windows x64 ZIP for Windows 11. Extract the entire archive to a folder you can write to, then open `Floating Pomodoro.exe`. Keep the extracted files together. The ZIP includes the runtime, so you can launch it without an installer or a separate Node.js or Electron installation.

Select **Start** to begin a 25-minute focus session. Select **Float** to keep the timer visible while you work and **Expand** to return to the full controls. The app works offline. Closing the app ends the current session and relaunching opens a fresh timer.

## Install on Windows

When Setup is available for a release, download its `Setup.exe` and open Floating Pomodoro from the Start menu after installation. Use **Settings → Apps → Installed apps** to uninstall it.

## Develop on Windows

Use Node 22.16.0 and npm 11.8.0 from the project pins.

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
npm.cmd start
```

`npm.cmd run package -- --platform=win32 --arch=x64` creates the unpacked app under `out/`. `npm.cmd run make -- --platform=win32 --arch=x64` creates the portable ZIP and the Windows installer under `out/make/`.

After packaging, run `node tests/full-window.smoke.cjs` to exercise the Windows timer window with keyboard input and a controlled clock.

## Project layout

| Folder | What lives there |
|---|---|
| [src/core/](src/core/) | Timer state and placement calculations |
| [src/main/](src/main/) | Session ownership, windows, and IPC validation |
| [src/preload/](src/preload/) and [src/renderer/](src/renderer/) | The restricted UI bridge and full and floating views |
| [tests/](tests/) | Unit tests and packaged Windows smoke tests |
| [plan/](plan/) | Product requirements, architecture, roadmap, and handoff |
| [.github/](.github/) | Windows CI and issue and pull request templates |

## License

Project code and documentation use the [MIT license](LICENSE). Third-party components retain their own terms. [Security reporting](SECURITY.md)
