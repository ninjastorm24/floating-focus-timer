# <img src="assets/mark.svg" width="36" height="36" alt=""> Floating Pomodoro

An offline-first desktop focus timer, daily task planner, weekly focus analytics workspace, and optional bring-your-own-key (BYOK) Gemini AI Planner for **Windows** and **macOS (Apple Silicon)**. Plan tasks by day, run 5–50 minute Pomodoro sessions with automatic short and long breaks, float an ultra-compact countdown above any window without losing focus, and review your weekly focus history—stored locally in SQLite with zero accounts, cloud sync, or telemetry.

[Download Latest Release](https://github.com/ninjastorm24/floating-focus-timer/releases/latest) · [All Releases](https://github.com/ninjastorm24/floating-focus-timer/releases) · [Privacy & Security](SECURITY.md) · [Code Signing Policy](CODE_SIGNING_POLICY.md) · [Contributing](CONTRIBUTING.md) · [Project Plan](plan/README.md)

![Floating Pomodoro Daily Focus Dashboard](assets/screenshots/dashboard.png)

## Why Floating Pomodoro?

- **Always-on-top compact pill:** Snap the timer to any of 6 screen corners/edges so your countdown stays visible over your editor, browser, or slides without stealing keyboard focus.
- **Task-linked or standalone focus with notes:** Attach focus blocks to daily tasks with editable multiline notes (including learning steps carried over from AI Planner imports), track Pomodoro progress with an explicit **In focus** indicator, or start a standalone run anytime.
- **Smart 4-session break cycle & opt-in completion alerts:** Pick any duration from 5 to 50 minutes (5-minute steps, 25 by default) with sculpted minute progress pills, automatic short/long breaks, and optional independent **Play a chime** and **Show a desktop notification** toggles in App Settings (both off by default).
- **Light, Dark & System appearance + 5 accent themes:** Pair Light, Dark, or OS-following System appearance with five curated accent themes (**Violet**, **Ocean**, **Sage**, **Teal**, **Rose**) synced live across both windows.
- **Optional BYOK AI Planner (Gemini):** Talk through messy goals in plain language, edit suggested tasks and Pomodoro estimates side-by-side, and import reviewed tasks (with their learning steps saved as editable notes) atomically into any planned day without interrupting a running timer.
- **Offline-first SQLite, CSV export & portable JSON backup:** Tasks, notes, completed sessions, streaks, and cycle progress live locally under your user profile. Export any Monday–Sunday week to CSV, or save and restore portable versioned JSON backups across Windows and macOS while keeping credentials and preferences local. Personal Gemini API keys are encrypted locally using Windows DPAPI or macOS Keychain (`safeStorage`).

---

## Inside the App

### 1. Daily Focus Dashboard

Your home workspace combines daily planning, live focus controls, and instant progress feedback in a single viewport:

- **Summary KPIs:** Track today's focus time, completed tasks, current consecutive-day streak, and Pomodoros with automatic deltas against yesterday.
- **Daily Tasks:** Navigate days with the calendar picker, check tasks off inline, distinguish the selected task from the currently running **In focus** task, and use the action bar to **Start focus**, **Mark finished/unfinished**, **Edit**, **Move** to another day, or **Delete** with confirmation. On empty days, jump straight in with **Add a task** or **Plan with AI**.
- **Focus Timer & Dynamic Minute Pills:** Pick your session length (`5–50 min`), preview upcoming short and long breaks, watch individual sculpted minute capsules drain smoothly, or click **Float** to switch into the compact pill.
- **Weekly Insight:** See your Monday–Sunday focus bars right below the workspace and jump straight into any day or the full History view.

### 2. Optional AI Planner (BYOK Gemini)

![AI Planner conversation and editable Task Draft](assets/screenshots/ai-planner.png)

Switch to **AI Planner** whenever you want help turning a rough goal into concrete, Pomodoro-sized tasks:

- **Conversational planning:** Describe what you want to study or build, revise estimates or scope across turns, and keep your running timer pill visible in the header the entire time.
- **Editable Task Draft:** Review every AI suggestion before anything touches your planner—toggle individual rows, edit task titles inline, adjust Pomodoro counts with the stepper, and see the destination date, selected count, and total focus minutes right beside **Add selected to Daily Tasks**.
- **Atomic batch import:** Importing writes the selected tasks in a single SQLite transaction, marks imported rows cleanly, focuses your first newly imported task on the Dashboard, and never disturbs an already running countdown.
- **Bring your own Gemini key:** Click **API Key** in the AI Planner header to store your personal Google Gemini API key encrypted locally (Windows DPAPI / macOS Keychain), optionally click **Find working models** to verify compatible models on your account, or remove your key at any time.

### 3. Always-on-Top Floating Timer

![Compact Floating Timer Pill in Focus and Break modes](assets/screenshots/floating-pill.png)

Click **Float** and choose one of six screen anchors (**Top/Bottom × Left/Middle/Right**). The full dashboard hides cleanly and is replaced by a compact, always-on-top pill that stays readable over both dark and light apps:

- **Focus mode (dark violet):** Shows your cycle slot (`Focus · 2/4`), live countdown, **Pause/Resume**, and **Expand** back to the dashboard.
- **Automatic break mode (deep teal):** Transitions automatically when a focus block finishes, adding a **Skip break** button right inside the pill so you never need to leave your current window.

### 4. Keyboard-First Task Planning

![Add Task modal with Pomodoro presets and live time preview](assets/screenshots/task-dialog.png)

Add, edit, reschedule, or delete tasks without lifting your hands from the keyboard:

- Press **Ctrl+N** from the dashboard to open **Add task**, pick an estimate using quick presets (`1`, `2`, `3`, `4`, `6`, `8`) or the stepper, and see the projected total focus time live.
- Press **Enter** or **Ctrl+Enter** to save, **Esc** to cancel, or **Delete** on a focused task row to open the confirmation modal.
- **Move** uses an inline calendar while preserving all earned Pomodoro counts on the days you originally worked.
- **Delete** removes a task from the planner while keeping past completed sessions and its title intact in History—and if you delete a task you are currently focusing on, the running timer seamlessly continues as standalone focus.

### 5. Weekly Focus History

![Weekly Focus History chart, KPIs, and Focus Mix breakdown](assets/screenshots/history.png)

Switch to **History** from the sidebar to review any Monday–Sunday week:

- **Weekly KPIs:** Review total weekly focus time (plus active-day average), completed Pomodoros, active days consistency dots, and your peak focus day.
- **Minutes & Sessions chart:** Switch between **Minutes** and **Sessions** views while keeping your selected day active, and click any bar to inspect that day's completed focus work (excluding break time).
- **Per-task breakdown & Focus Mix:** See proportional progress bars for every task (including standalone sessions and moved or deleted tasks) paired with a **Focus Mix** donut ring on multi-task days.
- If a session is running while you browse History, AI Planner, or Settings, a live timer pill stays visible in the top-right corner—click it to jump straight back to the active timer.

### 6. Settings

Open **Settings** from the sidebar. **Appearance** controls Light, Dark, System, and the accent color. **Alerts** controls the completion chime and desktop notifications. Choices save as you change them.

In **Data & storage**, choose a week to export, save a planner backup, or preview a restore. Resetting local data requires typing `RESET`. You can choose whether to remove the saved Gemini key and model during reset.

---

## Privacy & Network Use

- **Offline by default:** Startup, Daily Tasks, the Focus Timer, compact floating mode, and Focus History make **zero network requests**. All personal data lives locally in SQLite inside your user profile.
- **Explicit opt-in AI calls only:** Outbound HTTPS requests go solely to `https://generativelanguage.googleapis.com` when you explicitly send an AI Planner message or click **Find working models** using your own Gemini API key.
- **Encrypted local credentials:** Saved API keys are encrypted via Electron `safeStorage` (Windows DPAPI on Windows, macOS Keychain on macOS) and never written in plaintext or exposed back to the renderer UI. See [SECURITY.md](SECURITY.md) for full details.

## Install or Run

Download the package for your platform from the [latest GitHub Release](https://github.com/ninjastorm24/floating-focus-timer/releases/latest):

### Windows 11 (x64)

- **Windows Installer (`Floating-Pomodoro-<version>-Setup.exe`):** Per-user Squirrel.Windows installer. Run Setup, launch **Floating Pomodoro** from the Start menu, and uninstall anytime via **Settings → Apps → Installed apps**. Existing `0.4.x` and `1.0.x` profiles upgrade automatically to SQLite schema v4 without losing tasks, notes, receipts, or history.
- **Portable ZIP (`Floating-Pomodoro-win32-x64-<version>.zip`):** Extract the entire archive to a writable folder and open `Floating Pomodoro.exe`. No installer or separate Node.js/Electron runtime is required.

### macOS (Apple Silicon / arm64)

- **Disk Image (`Floating-Pomodoro-<version>-arm64.dmg`):** Open the DMG and drag **Floating Pomodoro** into your **Applications** folder.
- **Portable ZIP (`Floating-Pomodoro-darwin-arm64-<version>.zip`):** Extract and open `Floating Pomodoro.app`.

> **Note on unsigned binaries:** Release executables are currently unsigned. Verify downloads against the attached `.sha256` sidecar files before running. On Windows, SmartScreen may warn on first launch. On macOS, Gatekeeper may block first launch—right-click **Floating Pomodoro.app → Open**, or run `xattr -cr "/Applications/Floating Pomodoro.app"` once in Terminal.

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+N` / `⌘N` | Open **Add task** dialog from the Dashboard |
| `Ctrl+Enter` / `⌘Enter` / `Enter` | Submit the open task dialog (or send in AI Planner; `Shift+Enter` for newline) |
| `Esc` | Close an open dialog, calendar, or popover |
| `Delete` | Open **Delete task** confirmation for the focused task row |

## Develop Locally

Use Node `22.16.0` and npm `11.8.0` from the project pins.

```bash
npm ci
npm run typecheck
npm test
npm run dev   # live-reload development mode (or npm start)
```

- Windows x64: `npm run make -- --platform=win32 --arch=x64` builds the portable ZIP and Squirrel installer under `out/make/`.
- macOS Apple Silicon: `npm run make -- --platform=darwin --arch=arm64` builds the `.dmg` and portable `.zip` under `out/make/`.
- `npm run check:plan-sync` audits changed files against `plan/` documentation.

For packaged storage, focus-cycle, AI Planner, and UI smoke checks, follow the [contributor guide](CONTRIBUTING.md#verify-and-submit-changes).

## Project Layout

| Folder | What lives there |
|---|---|
| [src/core/](src/core/) | Timer state machine, break cycle math, and placement calculations |
| [src/main/](src/main/) | Session ownership, SQLite persistence (schema v4), completion alerts, appearance controller, CSV export, JSON backup/restore, DPAPI/Keychain key store, Gemini provider, windows, and IPC validation |
| [src/preload/](src/preload/) and [src/renderer/](src/renderer/) | Sandboxed UI bridges (`timer`, `planner`, `aiPlanner`) and full/floating views |
| [src/shared/](src/shared/) | Shared TypeScript contracts and strict payload validators |
| [assets/](assets/) | SVG logos, packaged chime WAV, multi-size icons, Windows ICO/macOS ICNS, and README showcase screenshots |
| [tests/](tests/) | Unit tests and packaged Windows smoke suites |
| [plan/](plan/) | Product requirements, architecture, roadmap, UI/UX audit, decisions, and handoff |
| [.github/](.github/) and [.agents/](.agents/) | Windows CI, Release automation, plan-sync checks, and agent workflows |

## License

Project code and documentation use the [MIT license](LICENSE). Third-party components retain their own terms. [Security & privacy policy](SECURITY.md)
