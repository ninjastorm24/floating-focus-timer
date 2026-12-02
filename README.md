# <img src="assets/mark.svg" width="36" height="36" alt=""> Floating Pomodoro

An offline desktop focus timer and daily task planner for Windows. Plan tasks by day, run 5–50 minute Pomodoro sessions with automatic short and long breaks, float an ultra-compact countdown above any window without losing focus, and review your weekly focus history—all stored locally in SQLite with zero accounts or network requests.

[Download Latest Release](https://github.com/ninjastorm24/floating-focus-timer/releases/latest) · [All Releases](https://github.com/ninjastorm24/floating-focus-timer/releases) · [Contributing](CONTRIBUTING.md) · [Project Plan](plan/README.md)

![Floating Pomodoro Daily Focus Dashboard](assets/screenshots/dashboard.png)

## Why Floating Pomodoro?

- **Always-on-top compact pill:** Snap the timer to any of 6 screen corners/edges so your countdown stays visible over your editor, browser, or slides without stealing keyboard focus.
- **Task-linked or standalone focus:** Attach focus blocks to daily tasks to track Pomodoro progress, or start a standalone run anytime.
- **Smart 4-session break cycle:** Pick any duration from 5 to 50 minutes (5-minute steps, 25 by default). Runs 1–3 automatically start a short break (1/5 of the run) and run 4 starts a long break (3/5 of the run).
- **100% offline & local:** Tasks, completed sessions, streaks, and cycle progress live in a local SQLite database under your user profile—no cloud sync, no telemetry, no sign-in.

---

## Inside the App

### 1. Daily Focus Dashboard

Your home workspace combines daily planning, live focus controls, and instant progress feedback in a single viewport:

- **Summary KPIs:** Track today's focus time, completed tasks, current consecutive-day streak, and Pomodoros with automatic deltas against yesterday.
- **Daily Tasks:** Navigate days with the calendar picker, check tasks off inline, and use the action bar to **Start focus**, **Mark finished/unfinished**, **Edit**, **Move** to another day, or **Delete** with confirmation.
- **Focus Timer & 4-Session Preview:** Pick your session length (`5–50 min`), preview upcoming short and long breaks, pause/reset, or click **Float** to switch into the compact pill.
- **Weekly Insight:** See your Monday–Sunday focus bars right below the workspace and jump straight into any day or the full History view.

### 2. Always-on-Top Floating Timer

![Compact Floating Timer Pill in Focus and Break modes](assets/screenshots/floating-pill.png)

Click **Float** and choose one of six screen anchors (**Top/Bottom × Left/Middle/Right**). The full dashboard hides cleanly and is replaced by a compact, always-on-top pill that stays readable over both dark and light apps:

- **Focus mode (dark violet):** Shows your cycle slot (`Focus · 2/4`), live countdown, **Pause/Resume**, and **Expand** back to the dashboard.
- **Automatic break mode (deep teal):** Transitions automatically when a focus block finishes, adding a **Skip break** button right inside the pill so you never need to leave your current window.

### 3. Keyboard-First Task Planning

![Add Task modal with Pomodoro presets and live time preview](assets/screenshots/task-dialog.png)

Add, edit, reschedule, or delete tasks without lifting your hands from the keyboard:

- Press **Ctrl+N** from the dashboard to open **Add task**, pick an estimate using quick presets (`1`, `2`, `3`, `4`, `6`, `8`) or the stepper, and see the projected total focus time live.
- Press **Enter** or **Ctrl+Enter** to save, **Esc** to cancel, or **Delete** on a focused task row to open the confirmation modal.
- **Move** uses an inline calendar while preserving all earned Pomodoro counts on the days you originally worked.
- **Delete** removes a task from the planner while keeping past completed sessions and its title intact in History—and if you delete a task you are currently focusing on, the running timer seamlessly continues as standalone focus.

### 4. Weekly Focus History

![Weekly Focus History chart and per-task breakdown](assets/screenshots/history.png)

Switch to **History** from the sidebar to review any Monday–Sunday week:

- Click any day's bar to inspect total completed Pomodoros, exact focus minutes (excluding break time), and the per-task breakdown (including standalone sessions and moved or deleted tasks).
- If a session is running while you browse History, a live timer pill appears in the top-right corner—click it to jump straight back to the active timer.

---

## Install or Run on Windows 11 (x64)

Download either package from the [latest GitHub Release](https://github.com/ninjastorm24/floating-focus-timer/releases/latest):

- **Windows Installer (`Floating-Pomodoro-<version>-Setup.exe`):** Per-user Squirrel.Windows installer. Run Setup, launch **Floating Pomodoro** from the Start menu, and uninstall anytime via **Settings → Apps → Installed apps**.
- **Portable ZIP (`Floating-Pomodoro-win32-x64-<version>.zip`):** Extract the entire archive to a writable folder and open `Floating Pomodoro.exe`. No installer or separate Node.js/Electron runtime is required.

> **Note on unsigned binaries:** Release executables are currently unsigned, so Windows SmartScreen may show a warning on first launch. Verify downloads against the attached `.sha256` sidecar files before running.

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+N` | Open **Add task** dialog from the Dashboard |
| `Ctrl+Enter` / `Enter` | Submit the open task dialog |
| `Esc` | Close an open dialog, calendar, or popover |
| `Delete` | Open **Delete task** confirmation for the focused task row |

## Develop on Windows

Use Node `22.16.0` and npm `11.8.0` from the project pins.

```powershell
npm.cmd ci
npm.cmd run typecheck
npm.cmd test
npm.cmd start
```

- `npm.cmd run package -- --platform=win32 --arch=x64` creates the unpacked Windows app under `out/`.
- `npm.cmd run make -- --platform=win32 --arch=x64` creates the portable ZIP and Windows installer under `out/make/`.
- `npm.cmd run check:plan-sync` audits changed files against `plan/` documentation.

For packaged storage, focus-cycle, and UI smoke checks, follow the [contributor guide](CONTRIBUTING.md#verify-and-submit-changes).

## Project Layout

| Folder | What lives there |
|---|---|
| [src/core/](src/core/) | Timer state machine, break cycle math, and placement calculations |
| [src/main/](src/main/) | Session ownership, SQLite persistence, windows, and IPC validation |
| [src/preload/](src/preload/) and [src/renderer/](src/renderer/) | Sandboxed UI bridge and full/floating views |
| [assets/](assets/) | SVG logos, multi-size icons, Windows ICO, and README showcase screenshots |
| [tests/](tests/) | Unit tests and packaged Windows smoke suites |
| [plan/](plan/) | Product requirements, architecture, roadmap, decisions, and handoff |
| [.github/](.github/) and [.agents/](.agents/) | Windows CI, Release automation, plan-sync checks, and agent workflows |

## License

Project code and documentation use the [MIT license](LICENSE). Third-party components retain their own terms. [Security reporting](SECURITY.md)
