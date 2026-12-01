# Verification and release gates

The TASK-002 shell has a Node unit test for the default focus duration and a verified unpacked Windows build. The product cases below remain planned. Record executions, including failures and skipped cases, in [Progress](PROGRESS.md). The [roadmap](IMPLEMENTATION_PLAN.md) identifies the task that must supply each result.

## Test matrix

| Case | Layer and requirements | Procedure and pass condition |
|---|---|---|
| T-01 | Unit and full-window integration · FR-001, FR-002 | Use an injected clock. At start, +999 ms and +1000 ms expect 25:00, 25:00 and 24:59. Pause at a fractional second, advance one minute, resume, then reset twice. Check the exact held remainder and that duplicate Start leaves the deadline intact. Repeat through buttons. |
| T-02 | Unit and integration · FR-003, NFR-001 | Advance directly across expiry, refresh several times and issue Pause at the boundary. Expect one completion and 00:00. Restart, enqueue a refresh, reset, deliver the refresh and expect Ready. Jump civil time while elapsed time advances normally. Test a 90 s main-loop scheduling gap and subsequent refresh. |
| T-03 | Geometry and desktop integration · FR-004, NFR-007 | Table-test six anchors, nonzero and negative origins, odd work widths, left/bottom taskbars and three scaling factors. Compare calculated and measured window bounds in Electron DIP allowing 1 DIP for rounding. Simulate stale monitor and impossible fit. Confirm reachable full fallback and retry. |
| T-04 | End-to-end on Windows · FR-004, FR-005 | In Ready, Running, Paused and Complete, float then expand. Validate time and phase, restoration of full bounds including maximized state, keyboard focus and normal z-order on return. Float above another ordinary editor, type there and observe that ticks and completion leave it focused. |
| T-05 | OS lifecycle · FR-006, NFR-001, NFR-007 | Sleep across a running deadline and again while paused. Restore after minimizing. Undock the active display, change DPI and move the taskbar. Locate all controls and ensure exactly one completion when applicable. Close in compact and full modes, verify process exit and fresh state on relaunch. |
| T-06 | UI/accessibility · NFR-003 | Complete the journey by Tab, arrows, Enter/Space and Esc. Inspect button names with UI Automation and listen with Narrator. Require named controls, visible focus, six distinct choices, a single completion announcement and silent per-second redraws. Test 200% and contrast themes. |
| T-07 | Security and privacy · NFR-005, NFR-006 | Exercise the published build as an offline standard user. Inspect manifest, packaged files, process-tree connections and app-owned writes during a full session. Check sandbox, context isolation, disabled Node integration, CSP, navigation and pop-up denial. Use fixtures for invalid payloads, inactive senders and unexpected frames. Confirm that the preload exposes only the documented methods. Require no elevation, network listeners, app-initiated network requests, input hooks, credentials or saved session records. |
| T-08 | Performance and longevity · NFR-002, NFR-009 | Use the measurement protocol in Security and Performance. Verify launch and CPU budgets. Toggle compact/full 100 times, pause, expire and exit. Instrument active update source and handler counts in a test build. Measure CPU and memory across the Electron process tree. Verify stable listener counts and that all app processes exit in the packaged build. |
| T-09 | Build, packaging and recovery · NFR-007, NFR-008 | From a clean checkout run npm ci, typecheck, tests and Forge make on Windows. Extract the staged archive to a clean standard-user machine without a separately installed Node or Electron. Check hash, run P0 smoke offline, exit, replace with prior known-good version and repeat. For first release rehearse withdrawal and clean removal. |
| T-10 | Pilot usability · NFR-004 | With five consenting intended users, request Start → float top right → pause → expand. Time from first actionable screen, count unassisted successes within 60 s, record anonymized obstacles and next-session intent. Report both numerators and denominators. |
| T-11 | Conditional follow-up · FR-007, FR-008 | For the editor, test valid bounds, blank, noninteger, overflow, zero total and edits while running. For the ring, compare full, half and zero against the shared snapshot and toggle while paused. For either change, rerun P0 workflows. |

## Environments and coverage

Windows 11 x64 is the approved target. The available development machine runs Windows 11 Pro x64 build 26300.10075, the initial shell smoke-test target. Record the installed build and update revision for each future execution. Discovery alone establishes no runtime compatibility result.

Run deterministic TypeScript core tests on every change and exercise main IPC handlers with sender/frame and clock fixtures. On Windows, drive controls in a real Electron instance through its preload bridge. Verify a renderer reload during a running session, reject stale snapshot revisions, and repeat in the packaged build. Use an interactive smoke test until equivalent automation exists. Geometry fixtures exercise the OS-independent formula. A real interactive Windows session is required for topmost, Narrator, mixed DPI, monitor removal and resume. Record the tested Windows build, display arrangement, DPI and artifact hash. Require 100%, 150%, 200%, a left-of-primary secondary display and at least one mixed-DPI pair. Record uncovered combinations as open gaps.

Require a named passing case for every P0 criterion, every legal timer transition, unavailable command families, expiry boundary and every anchor. Cover non-happy paths via fake clocks and a failing display adapter. Use desktop UI Automation for stable controls or a recorded manual procedure for OS behaviours. App-facing HTTP API tests are inapplicable. Local command/result contracts in [Data model and API](DATA_MODEL_AND_API.md) receive unit and integration coverage. No line-coverage percentage substitutes for the scenario matrix.

## Exit criteria

1. Before packaging, pass T-01 through T-08 on the agreed matrix, resolve defects that block a P0 journey, and record actual results.
2. Before pilot distribution, verify the exact staged archive using T-09, resolve channel and signing requirements and document recovery.
3. After the pilot, record T-10 results, compare to PRD goals, and have the product owner record the release disposition. Deferred FR-007 and FR-008 enter regression coverage only if selected.
