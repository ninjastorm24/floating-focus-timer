# Floating Pomodoro product requirements

## Executive summary

Floating Pomodoro is a proposed desktop focus timer for people who spend a timed work session inside another application. Checking an ordinary timer can mean leaving a document, editor or call. The product would keep the remaining time and a pause control in a small, user-positioned window, then return to the full controls without interrupting the session.

Both supplied images show 25:00. The owner approved the desktop mockup as the visual baseline and Windows 11 x64 as the first release target for Electron. The second image informs later duration and display options. The packaged full window supports the core timer controls. The compact window supports six placements and expansion. Usage data and user research are pending. [Decision log](DECISION_LOG.md) · [Discovery evidence](README.md)

## Vision, audience and objectives

Keep a focus session legible and controllable wherever the user is working. The initial business objective is to validate demand for an unobtrusive desktop timer before funding more platforms or session types. Pricing, budget, release date, and sales channel are unspecified.

| Provisional persona | Problem and desired outcome |
|---|---|
| Writer or developer working in one application | Checking time breaks concentration. Glance at remaining time and pause for an interruption without reopening a dashboard. |
| Student working between notes and lecture material | A timer can cover important content. Choose an edge or corner and return to the larger controls when needed. |
| Keyboard or assistive-technology user | Icon-only or pointer-only controls can hide essential actions. Operate the full session by keyboard and hear meaningful state changes. |

One local desktop user controls the timer under their ordinary OS account. No product accounts, admin role, shared sessions or remote access are proposed. Each application instance owns one session.

## Functional requirements

P0 is required for the approved MVP. P1 is the first candidate for a follow-up. P2 is discretionary. Each row is a proposed capability.

| ID and feature | User story | Expected behaviour and business rules | Acceptance criteria |
|---|---|---|---|
| FR-001 · Focus countdown · P0 | As a worker, I can start a focus block in one action. | Open in full view, Ready, Focus, 25:00. Start runs the configured duration. Render remaining time as zero-padded MM:SS rounded up. | On fresh launch Start begins at 25:00. After exactly one elapsed second the model reports 24:59. Repeated Start while running preserves the original deadline. |
| FR-002 · Pause, resume and reset · P0 | As a worker, I can interrupt a session without losing my place, or discard it deliberately. | Pause holds the precise remainder. Resume consumes only subsequent running time. Reset in full view returns to Ready at the configured duration from any state. | Pause after 10 s, wait 60 s and resume. The display holds at 24:50 and reaches 24:49 one running second later. Reset twice yields the same Ready state. |
| FR-003 · Finish once · P0 | As a user in another app, I can see when focus time is over. | At the deadline show 00:00 and a persistent Complete cue in the current view. The app plays no alarm. Give one accessible completion announcement per run. Start begins a fresh block. | Advance beyond expiry, repaint repeatedly and switch views. One completion is recorded, time stays at zero and the foreground application retains focus on expiry. |
| FR-004 · Float at a chosen position · P0 | As a reader, I can place the timer where it leaves my text visible. | Float offers top/bottom crossed with left/middle/right. Choosing one shows a compact window above ordinary desktop windows on the full window's monitor. Choosing placement preserves the timer state. | Select each of six positions. The window lies inside the monitor work area, avoids a docked taskbar, and remains visible when another ordinary window is active. Esc dismisses the menu without changing position or state. |
| FR-005 · Compact controls and expand · P0 | As a busy user, I can control the timer while floating and return to the full controls. | Compact shows time, the state-appropriate primary action and Expand. Expand restores the full window and its normal z-order. One session drives both presentations. | Start, float, pause, resume and expand. Exactly one surface is visible throughout each settled state, the session continues, and expanded controls show the same time within elapsed time. |
| FR-006 · Desktop lifecycle and recovery · P0 | As a laptop user, I can recover my timer after sleep or disconnecting a display. | Sleep counts as elapsed running time. Pause survives sleep. Minimize keeps the session alive. Reposition on work-area or DPI change. Close exits and discards this instance's state. | Unplug the float monitor and find all controls on a remaining monitor. Resume past expiry and see Complete once. Close and relaunch into Ready at 25:00. Placement failure leaves a reachable full view and retry. |
| FR-007 · Set duration · P1 | As a student, I can choose a shorter block. | Optional follow-up based on the screenshot. In Ready, accept whole minutes 0–99 and seconds 0–59 with total greater than zero. Retain the choice until exit. | 00:01 and 99:59 start correctly. 00:00, 100 minutes, 60 seconds and blank values explain the error and leave the last valid duration intact. Reset restores the chosen duration. |
| FR-008 · Circular time display · P2 | As a visual thinker, I can gauge the fraction of time left. | Optional full-view Numeric / Time Timer choice. The ring represents remaining/configured duration and retains a text equivalent. Compact stays numeric. | At start, halfway and expiry the ring shows full, half and empty respectively. Switching display while paused or running preserves exact session state. |

## Non-functional requirements and proposed release targets

| ID | Quality | Measure |
|---|---|---|
| NFR-001 | Reliability | After a 90 s callback gap or system clock adjustment, the next refresh reflects elapsed running time within one displayed second. Zero duplicate completions in the transition suite. |
| NFR-002 | Performance | On the recorded Windows 11 x64 pilot machine, median cold launch to usable controls ≤2 s over five runs and average running CPU across the Electron process tree ≤1% of total machine capacity over five minutes. |
| NFR-003 | Accessibility | Every P0 action works by keyboard, exposes an accessible name and visible focus, and remains usable at 200% scaling and with Windows contrast themes. Announce transitions, suppress per-second speech. |
| NFR-004 | Usability | At least four of five proposed pilot participants start, float top right, pause and expand unassisted within 60 s. Record time and first point of confusion. |
| NFR-005 | Security | Run as a standard user. No elevation request, network listener, global input hook or credentials in the distribution. The renderer runs sandboxed with access limited to named preload actions. |
| NFR-006 | Privacy | The release build performs the complete focus workflow offline, with zero application-initiated outbound connections or persisted session history. |
| NFR-007 | Compatibility | Pass the P0 workflow on the agreed Windows 11 x64 build at 100%, 150% and 200%, including a mixed-DPI pair and a secondary monitor left of primary. |
| NFR-008 | Maintainability | Core transitions and placement arithmetic run against deterministic fixtures without desktop automation. A clean npm ci from the committed lockfile, TypeScript check, test run and Electron package follow the recorded commands. |
| NFR-009 | Resource growth | After 100 full/compact cycles exactly one active countdown update source exists while running and zero while paused or complete. Closing terminates the Electron app and its child processes and releases subscriptions. |

## User journeys

- **Focus with another app open.** Launch → Start → Float → Top right → work in the other app → Pause → Resume → Expand → Reset. Returning to the app between ticks must show the same deadline.
- **Start from compact.** Float while Ready → Start → reach 00:00 → see Complete → Start again. Completion does not move the window.
- **Change the placement.** Expand → Float → another position. Escape from the menu returns focus to Float. A failed placement returns the timer to a reachable full window with a retry action.
- **Interruption near the boundary.** If time is already exhausted when Pause arrives, settle completion before handling Pause. A queued refresh after Reset cannot resurrect the old run.
- **Exit.** Minimize and restore within a session, or close and relaunch for a fresh session. The MVP treats an OS shutdown like exit.

## MVP scope and success measures

The must-haves are FR-001 through FR-006. FR-007 is a should-have for consideration after the pilot. FR-008 is a nice-to-have. Automatic breaks, streaks, analytics, sound, cloud sync, a browser edition, badge integration and a store launch are outside the initial scope. Neither image establishes those commitments.

The proposed technical release gates are all P0 acceptance cases passing, the NFR engineering checks passing and zero unresolved defects that prevent completing the P0 journey. Pilot KPIs are unassisted task success (NFR-004) and the number of users who say they would use the floating view in their next focus session (proposed learning target ≥3/5). Collect voluntary observations with task counts and denominators. There is no baseline or measured result yet. Pilot results inform the next iteration.

## Assumptions and constraints

The owner confirmed Windows 11 x64, a fixed 25-minute countdown, six float positions and silent completion. Working lifecycle defaults are that sleep consumes running time, pause holds during sleep and relaunch starts fresh at 25:00. The exact tested OS revision belongs in each qualification record. Confirm distribution, signing and reference-asset rights before public release. [Open questions](RISKS_AND_OPEN_QUESTIONS.md) · [Delivery tasks](IMPLEMENTATION_PLAN.md)
