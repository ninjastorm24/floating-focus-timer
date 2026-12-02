# Implementation roadmap

The Electron shell is available. Paths in pending tasks describe expected locations. A task becomes Done only when its acceptance evidence is recorded in [Progress](PROGRESS.md). No duration or calendar estimates are available.

## Sequencing

The main dependency chain is TASK-001 → TASK-002 → TASK-003 → TASK-004 → TASK-006 → TASK-007 → TASK-008 → TASK-009 → TASK-010. TASK-005 branches from TASK-002 and must also finish before TASK-006. Both branches gate the release. Actual schedule criticality depends on measured durations. Test fixtures accompany each task. After the pilot, TASK-011 and TASK-012 are independent options. Q-03 gates external distribution, not local development.

## Phase 1 · Confirm scope and establish the build

### TASK-001 · Confirm the product baseline

| Field | Delivery contract |
|---|---|
| Objective | Product scope. |
| Description | Resolve Q-01 and Q-02 with the owner. Compare both images and confirm the pilot OS/build, focus rules and MVP boundaries. Carry the approved Electron decision forward. |
| Dependencies | None |
| Files/modules | plan/v1/PRD.md, DECISION_LOG.md, RISKS_AND_OPEN_QUESTIONS.md |
| Acceptance criteria | The owner’s platform and scope choices are recorded with their source. The PRD and roadmap agree on the release gate. |
| Testing | Walk through Start → Float → Pause → Expand → expiry with the owner. Check both reference images against the disposition. |
| Priority | Critical |
| Status | Done |

The owner confirmed the desktop walkthrough and Windows 11 x64 target in DEC-009. FR-001 through FR-006 form the MVP gate. TASK-008 verifies the P0 journeys and engineering checks, and TASK-009 verifies the packaged artifact. [Scope review](PROGRESS.md)

### TASK-002 · Create a buildable Electron shell

| Field | Delivery contract |
|---|---|
| Objective | An executable shell and repeatable test entry point. |
| Description | Create a strict TypeScript Electron project with separate main, preload, renderer and pure core modules. Pin compatible Node/npm, Electron and Forge versions, commit package-lock.json and expose the documented scripts. Load only local production assets, enable context isolation and sandboxing, and disable renderer Node integration. Establish source control and ignore generated outputs. |
| Dependencies | TASK-001 |
| Files/modules | package.json, package-lock.json, tsconfig.json, forge.config.js, .gitignore, src/, tests/, root README.md |
| Acceptance criteria | A clean npm ci, typecheck and test pass. Forge produces a launchable packaged shell. A standard user can launch it and the sandboxed renderer can use only the documented bridge. |
| Testing | Record node --version, npm.cmd --version, npm.cmd ci, npm.cmd run typecheck, npm.cmd test and npm.cmd run package results plus an interactive Windows launch (NFR-008). |
| Priority | Critical |
| Status | Done |

## Phase 2 · Deliver the focus timer

### TASK-003 · Implement the session state machine and clock

| Field | Delivery contract |
|---|---|
| Objective | One accurate session independent of rendering. |
| Description | Build the deterministic session engine and main-owned scheduler. Inject clock readings, preserve millisecond remainders and settle expiry before commands. Qualify the proposed monotonic clock across real Windows sleep and a civil-time edit on the pinned runtime. If a platform binding is needed, package and test it. |
| Dependencies | TASK-002 |
| Files/modules | src/core/timer.ts, src/main/clock.ts, src/main/session.ts, tests/ timer fixtures |
| Acceptance criteria | FR-001 through FR-003 and NFR-001 pass for core transitions. Record clock readings across sleep, wall-clock changes and any packaging implications. Multiple refreshes cannot duplicate completion. |
| Testing | T-01 and T-02, including fractional pause, repeated Start and reset with a pending refresh. |
| Priority | Critical |
| Status | In Progress |

Core and scheduler tests, the Win32 clock comparison and the packaged shell smoke passed. A real sleep/resume and a system wall-clock edit on an isolated Windows test machine remain the clock acceptance checks. [Verification record](PROGRESS.md)

### TASK-004 · Build the full timer and accessible commands

| Field | Delivery contract |
|---|---|
| Objective | Complete a session from the ordinary window. |
| Description | Wire validated main IPC handlers and method-specific sandboxed preload actions to semantic HTML controls. Render one authoritative snapshot from main. Announce phase changes in the visible view, keep digits quiet and make keyboard focus visible. |
| Dependencies | TASK-003 |
| Files/modules | src/main/ipc.ts, src/shared/, src/preload/, src/renderer/ full view, tests/ bridge and renderer contracts |
| Acceptance criteria | FR-001–003 pass through actual controls. Completion is announced once. Reset restores Ready and the UI refresh stops. |
| Testing | T-01, T-02 and full-window subset of T-06. Verify keyboard-only operation and timer refresh disposal. |
| Priority | High |
| Status | Done |

The full-window workflow passed against the packaged app with a controlled elapsed clock. TASK-003 still tracks live sleep and system time verification. [Verification record](PROGRESS.md)

## Phase 3 · Float and recover on the desktop

### TASK-005 · Implement six-position placement

| Field | Delivery contract |
|---|---|
| Objective | Produce a reachable screen rectangle for any permitted anchor. |
| Description | Build pure anchor arithmetic in DIP and an Electron screen adapter using getDisplayMatching and workArea. Accept negative origins, clamp margins and report impossible fits as recoverable failures. |
| Dependencies | TASK-002 |
| Files/modules | src/core/placement.ts, src/main/displays.ts, tests/ placement fixtures |
| Acceptance criteria | All six expected rectangles match fixtures for primary and secondary monitors, including side taskbars and odd widths. Empty or undersized areas return failure. |
| Testing | T-03 geometry tests for FR-004 and NFR-007. Compare one actual work-area reading to Windows display settings. |
| Priority | High |
| Status | Done |

### TASK-006 · Connect the Float menu, compact view and Expand

| Field | Delivery contract |
|---|---|
| Objective | Operate the same session above another application. |
| Description | Keep the full BrowserWindow framed and prepare a frameless compact window on demand. Apply bounds and setAlwaysOnTop in main. Hydrate the destination before switching, restore normal or maximized bounds on Expand and handle focus, duplicate requests and placement failure. |
| Dependencies | TASK-004, TASK-005 |
| Files/modules | src/main/windows.ts, src/preload/, src/renderer/ compact view and Float menu, tests/ presentation |
| Acceptance criteria | FR-004 and FR-005 pass in each timer phase. A placement failure restores full controls. State and time survive repeated switches. |
| Testing | T-03, T-04 and relevant T-06 cases. Switch focus to an ordinary editor and inspect visibility and keyboard focus. |
| Priority | Critical |
| Status | Done |

### TASK-007 · Handle sleep, display changes and exit

| Field | Delivery contract |
|---|---|
| Objective | Keep controls reachable for the desktop lifecycle. |
| Description | Use powerMonitor resume and screen display events to settle the session and re-anchor. Hydrate reloaded renderers with a versioned snapshot. Treat close of the active view as app exit, including the hidden window. Unsubscribe window, IPC, scheduler and display handlers. |
| Dependencies | TASK-006 |
| Files/modules | src/main/ lifecycle and windows, src/preload/ subscription cleanup, tests/ lifecycle fixtures |
| Acceptance criteria | All FR-006 cases pass. The timer stays reachable after unplug, remains paused across sleep when appropriate and terminates on exit. |
| Testing | T-05 with both fake time and a physical or virtual Windows desktop. Repeat transitions for T-08. |
| Priority | High |
| Status | In Progress |

Lifecycle handling is implemented. Packaged checks include native restore and work-area changes. The owner reported that real sleep/wake and live scaling on the primary display worked. Unplugging a removable secondary display remains for T-05. [Verification record](PROGRESS.md)

## Phase 4 · Qualify and package

### TASK-008 · Qualify the integrated desktop workflow

| Field | Delivery contract |
|---|---|
| Objective | Establish repeatable release-quality evidence. |
| Description | Qualify the packaged Electron app against the P0 matrix. Measure complete-process-tree CPU and memory, cold launch and scheduler disposal. Review preload surface, IPC sender checks, local assets and actual package behaviour. Fix regressions and rerun affected cases. |
| Dependencies | TASK-007 |
| Files/modules | tests/, affected src/ modules, plan/v1/PROGRESS.md, HANDOFF.md |
| Acceptance criteria | Every P0 and engineering NFR check in the test strategy passes with evidence. No unresolved defect prevents the main journey. |
| Testing | T-01 through T-08. Document machine, build, input, observations and failing cases. |
| Priority | Critical |
| Status | In Progress |

Local qualification can begin on the packaged build. Closing TASK-008 still requires TASK-007 native lifecycle evidence and the remaining release matrix. [Verification record](PROGRESS.md)

### TASK-009 · Package and verify a release candidate

| Field | Delivery contract |
|---|---|
| Objective | Deliver a reproducible, recoverable Windows candidate. |
| Description | Set up Windows CI in the chosen host. Use Electron Forge make with a win32 x64 ZIP maker, sign if required, hash the versioned archive and test the exact bytes offline. Resolve Q-03 before external distribution and rehearse rollback. |
| Dependencies | TASK-008 |
| Files/modules | CI workflow, package.json, forge.config.js, root README.md, plan/v1/DEPLOYMENT_AND_OPERATIONS.md |
| Acceptance criteria | A clean offline standard-user environment runs the staged binary. Archive size, artifact identity, smoke evidence and rollback rehearsal are recorded. |
| Testing | T-09. Re-run P0 smoke against the extracted artifact, including second launch and exit. Compare hashes. If distributing Setup, also verify installation, installed launch and uninstall as a standard user. |
| Priority | High |
| Status | In Progress |

The staged portable ZIP passed checksum and local smoke checks, and the owner reported the offline smoke passed for that candidate. GitHub now hosts the unsigned `v0.1.0` portable ZIP and Squirrel.Windows Setup. TASK-009 remains In Progress pending verification of installation, Start menu launch and uninstall using the published Setup, and resolution of Q-03 for signing and distribution. [Delivery procedure](DEPLOYMENT_AND_OPERATIONS.md)

## Phase 5 · Pilot and release decision

### TASK-010 · Run the pilot and record the release decision

| Field | Delivery contract |
|---|---|
| Objective | Learn whether the floating timer earns a place on the desktop. |
| Description | Use an authorized pilot channel and the tested artifact. Observe the unassisted scenario, ask whether participants would use it next session, log aggregate counts and prioritize recurring problems. Record ship, revise or hold with a reason. |
| Dependencies | TASK-009 |
| Files/modules | plan/v1/PROGRESS.md, HANDOFF.md, RISKS_AND_OPEN_QUESTIONS.md, DECISION_LOG.md |
| Acceptance criteria | Pilot task results and intent counts include denominators. Owner records a release decision and the next prioritized task, including action for missed targets. |
| Testing | T-10. Compare observations to NFR-004 and PRD targets. Reproduce reported defects on the identified artifact. |
| Priority | Medium |
| Status | Not Started |

The owner plans a three-day personal trial of `v0.1.0`. Formal TASK-010 still awaits TASK-009 and the T-10 usability sessions. [Owner trial](PROGRESS.md#three-day-owner-trial--2026-12-01)

## Phase 6 · Conditional follow-up

### TASK-011 · Add configurable duration if selected

| Field | Delivery contract |
|---|---|
| Objective | Support different-length focus blocks. |
| Description | If prioritized at pilot review, add Ready-only minute/second fields, validate atomically and retain the valid duration until exit. Update reset, completion restart and all display tests. |
| Dependencies | TASK-010 |
| Files/modules | src/core/ duration validation, src/shared/ IPC contract, src/preload/, src/renderer/ full view, tests/ duration fixtures |
| Acceptance criteria | FR-007 passes from the full view at both range boundaries. Failed edits preserve the last valid duration and explain correction. |
| Testing | T-11 duration cases and rerun the P0 timer suite with a short duration. |
| Priority | Medium |
| Status | Not Started |

### TASK-012 · Add the optional circular display if selected

| Field | Delivery contract |
|---|---|
| Objective | Show remaining time as a fraction in full view. |
| Description | If prioritized, add a full-view display choice and ring driven by the existing snapshot. Retain numeric text and accessible state on both modes. Compact remains numeric. |
| Dependencies | TASK-010 |
| Files/modules | src/renderer/ full display and accessible ring, tests/ presentation |
| Acceptance criteria | FR-008 passes at full, half and zero. View and display changes preserve the same deadline and paused remainder. |
| Testing | T-11 display cases, keyboard check and P0 full/compact regression. |
| Priority | Low |
| Status | Not Started |

## Traceability

| Requirement | Implement or decide | Verify |
|---|---|---|
| FR-001, FR-002, FR-003 | TASK-003, TASK-004 | TASK-008 |
| FR-004 | TASK-005, TASK-006 | TASK-008 |
| FR-005 | TASK-006 | TASK-008 |
| FR-006 | TASK-007 | TASK-008, TASK-009 |
| FR-007 | TASK-011 | TASK-011 |
| FR-008 | TASK-012 | TASK-012 |
| NFR-001 | TASK-003, TASK-007 | TASK-008 |
| NFR-002 | TASK-004 | TASK-008 |
| NFR-003 | TASK-004, TASK-006 | TASK-008 |
| NFR-004 | TASK-004, TASK-006 | TASK-010 |
| NFR-005, NFR-006 | TASK-002, TASK-009 | TASK-008, TASK-009 |
| NFR-007 | TASK-005, TASK-007 | TASK-008, TASK-009 |
| NFR-008 | TASK-002, TASK-003, TASK-005 | TASK-008, TASK-009 |
| NFR-009 | TASK-004, TASK-006, TASK-007 | TASK-008 |

[Product requirements](PRD.md) · [Test cases and gates](TEST_STRATEGY.md) · [Release workflow](DEPLOYMENT_AND_OPERATIONS.md)
