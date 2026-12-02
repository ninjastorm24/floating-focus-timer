# Electron desktop architecture

Electron (DEC-007) runs the Windows 11 x64 pilot (DEC-009). The framed window renders a main-owned timer with versioned snapshots and named sandboxed preload actions. The frameless compact window shares the session and can occupy any of six work-area anchors. Main listens for display changes, system resume and restore of either window. Live Windows sleep and mixed-DPI undocking await qualification.

## Ownership and data flow

```mermaid
flowchart LR
    Full["Full renderer"] --> Bridge["Sandboxed preload per window"]
    Compact["Compact renderer"] --> Bridge
    Bridge -->|named commands| Main["Electron main"]
    Main --> Core["Pure timer and placement logic"]
    Main --> OS["BrowserWindow, screen, powerMonitor"]
    Main -->|versioned snapshots via preload| Full
    Main -->|versioned snapshots via preload| Compact
```

| Proposed location | Responsibility |
|---|---|
| `src/core/` | Pure TypeScript state transitions and anchor geometry. Accept time and rectangles as inputs. Runs under a unit-test runner without Electron. |
| `src/main/` | Own the single in-memory session per app instance, clock, update scheduler, validated IPC handlers, window references and lifecycle. Only main reads the native screen or changes window bounds. |
| `src/preload/` | Bundle a sandbox-compatible preload exposing named actions, initial snapshot and a subscription with cleanup through contextBridge. Pass only plain values. |
| `src/renderer/` | Packaged local HTML, CSS and TypeScript. Share time display and controls across full and compact layouts. Render snapshots and send intent over the bridge. |
| `src/shared/` and `tests/` | Command, result and snapshot types shared at compile time. Runtime validation lives at main ingress. Test clocks and synthetic work areas isolate deterministic logic. |

The main process owns the timer so a hidden, throttled or reloaded renderer cannot change elapsed time. Only the visible renderer announces phase changes. A new renderer hydrates from the latest snapshot. No network service, third-party API, account, database or session persistence is required. [Electron process model](https://www.electronjs.org/docs/latest/tutorial/process-model) · [Electron IPC](https://www.electronjs.org/docs/latest/tutorial/ipc)

## Countdown and power

Store a deadline in monotonic milliseconds. Pause captures the unrounded remainder. The main scheduler samples while Running, emits a snapshot when the displayed second or phase changes and stops at expiry. Refresh immediately on resume, restore and attachment. Re-read the current session at dispatch so a delayed callback after Reset is harmless.

The Windows clock adapter reads Node's `os.uptime()` and converts it to integer milliseconds. The bundled Windows libuv uses `GetTickCount64`, whose elapsed time includes sleep. The adapter samples matched the Win32 counter in the packaged Electron runtime. Live sleep and system clock adjustment checks remain part of TASK-003. Electron resume triggers immediate reconciliation. [Windows interrupt time](https://learn.microsoft.com/en-us/windows/win32/sysinfo/interrupt-time) · [Bundled Node version's libuv source](https://github.com/nodejs/node/blob/v24.22.3/deps/uv/src/win/util.c) · [Electron powerMonitor](https://www.electronjs.org/docs/latest/api/power-monitor)

## Window lifecycle

Use a framed BrowserWindow for the full view and lazily create a frameless compact BrowserWindow. This preserves native full-window controls and permits a small overlay. Keep at most these two windows. They share the same session, and exactly one is visible in each settled state.

1. On Float, remember the full window’s normal bounds and maximized state. Use screen.getDisplayMatching on the current bounds. Compute the requested anchor within display.workArea in device-independent pixels (DIP).
2. Prepare the destination hidden. Once its preload, first snapshot and layout are ready, apply bounds and always-on-top to compact mode, switch visibility and move keyboard focus when the user initiates the switch. Serialize transitions and leave the source reachable if preparation fails.
3. On Expand, clear compact always-on-top, restore the full window inside a current work area, restore maximized state when applicable and hide the compact window. Passive time updates and expiry never request activation.
4. Listen for display removal and metrics changes. Re-anchor at the saved selection, retry on a remaining display once, then fall back to reachable full mode with a retry message. If a renderer reloads, hydrate from main. Closing the active presentation quits and disposes both windows, handlers and scheduler. Hiding for a switch is distinct from closing.

Display addition also schedules a layout pass. Each pass reads current screens and measures compact content. Main retains the selected display ID while it exists and uses the nearest current display when it disappears. Events received during a switch request one further pass against the latest layout. A minimized timer waits for restore. An empty display list waits for the next desktop event. Passive fallback opens the full view with `showInactive()` and publishes the recovery notice through the existing snapshot stream.

Use a 12 DIP preferred margin, align horizontally at left, center or right, and vertically at top or bottom. Clamp margins for tight work areas and reject rectangles too small to contain the overlay. Use signed origins. Electron window bounds and work areas share DIP units. Avoid a second scale-factor conversion. The proposed visibility guarantee covers ordinary windows in the pilot environment. Other platforms need their own qualification, particularly Wayland compositor restrictions. [Electron screen](https://www.electronjs.org/docs/latest/api/screen) · [Electron BrowserWindow](https://www.electronjs.org/docs/latest/api/browser-window)

## Build boundary

Keep Electron calls behind the main/preload interfaces and keep the renderer independent of Node. Package production assets with the runtime. Pin compatible versions and record the clean-machine evidence during implementation. [IPC and data contract](DATA_MODEL_AND_API.md) · [Security controls](SECURITY_AND_PERFORMANCE.md) · [Build and release](DEPLOYMENT_AND_OPERATIONS.md)
