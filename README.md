# <img src="assets/mark.svg" width="36" height="36" alt=""> Floating Pomodoro

An offline focus timer and daily task planner. Plan work by day, float the countdown over another window, and review completed focus time in History. [Releases](https://github.com/ninjastorm24/floating-focus-timer/releases) · [Contributing](CONTRIBUTING.md) · [Project plan](plan/README.md)

## Run the portable Windows app

Use the Windows x64 ZIP for Windows 11. Extract the entire archive to a folder you can write to, then open `Floating Pomodoro.exe`. Keep the extracted files together. The ZIP includes the runtime, so you can launch it without an installer or a separate Node.js or Electron installation.

## Plan a focus session

1. Open **Dashboard**, pick a day on the calendar, and press **Ctrl+N** to add a task. Choose an estimate in Pomodoros and press **Ctrl+Enter** to save. You can also start a standalone session.
2. Choose a duration from 5 to 50 minutes (25 by default) and start. Use **Float** to keep the countdown above your work and **Expand** to return.
3. A completed session starts a break. Every fourth completion starts a longer break. Mark a task finished when its work is done.
4. Review focus minutes, completed tasks, streak and session count on the dashboard. Open **History** to see the week or select a day for its breakdown.

Tasks, completed sessions and the next cycle position are saved locally in SQLite. Closing the app ends the active countdown. Moving or deleting a task preserves the days on which you earned its focus time, and deleting an active task continues the live countdown as standalone focus.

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

For the packaged storage, focus-cycle and UI checks, follow the [contributor guide](CONTRIBUTING.md#verify-and-submit-changes).

## Project layout

| Folder | What lives there |
|---|---|
| [src/core/](src/core/) | Timer state and placement calculations |
| [src/main/](src/main/) | Session ownership, windows, and IPC validation |
| [src/preload/](src/preload/) and [src/renderer/](src/renderer/) | The restricted UI bridge and full and floating views |
| [assets/](assets/) | SVG logos, PNG exports and the multi-size Windows icon |
| [tests/](tests/) | Unit tests and packaged Windows smoke tests |
| [plan/](plan/) | Product requirements, architecture, roadmap, and handoff |
| [.github/](.github/) | Windows CI and issue and pull request templates |

## License

Project code and documentation use the [MIT license](LICENSE). Third-party components retain their own terms. [Security reporting](SECURITY.md)
