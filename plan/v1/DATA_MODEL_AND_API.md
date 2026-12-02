# Session data and component contracts

The supplied workspace contains no schema, API or storage. The proposed MVP stores its session in main-process memory and uses Electron IPC for renderer requests. HTTP endpoints, auth headers, database tables, migrations, retention jobs and third-party API responses are inapplicable. The Windows user controls the process. Closing it discards all session and view data.

## Proposed state

| Owner / field | Type and invariant |
|---|---|
| Session.configuredDuration | Positive whole seconds. Fixed at 1500 in MVP. With FR-007 the valid total is 1–5999. |
| Session.phase | Ready, Running, Paused or Complete. One phase at a time. |
| Session.deadline | Optional monotonic timestamp in milliseconds, present only while Running. Convert configured seconds to milliseconds when constructing the deadline. |
| Session.heldRemaining | Exact duration held in Ready or Paused. Ready equals configured duration. Complete has zero remaining. Running derives its remainder from deadline. |
| Snapshot | Read-only phase, configured duration, precise remaining duration and formatted MM:SS. Display seconds = ceiling(max(0, remaining seconds)). |
| Shell presentation | Full or Compact, selected anchor (six values), previous full bounds and normal/maximized state. Initial full view. Top right is the proposed initial menu highlight. |
| Placement input | Work-area rectangle with signed origin in DIP, measured DIP width/height, DIP margin and a valid anchor. |
| Relationship | Electron main owns one session. The full and compact renderers read its snapshot. Placement data belongs to the shell and does not affect the deadline. |

## Local commands and outcomes

Serialize commands and refreshes in Electron main. The now parameter below is supplied by the main clock. Before applying an action, settle any expired Running session and emit a single transition to Complete. Requests return the updated snapshot or presentation result. An unavailable timer command has no effect. The UI exposes only applicable controls.

| Request | Valid origin | Result |
|---|---|---|
| Start(now) | Ready, Complete | Set deadline = now + configured duration, phase Running. |
| Pause(now) | Running | Hold deadline minus now at full precision, clear deadline, phase Paused. |
| Resume(now) | Paused | Add held duration to now, phase Running. |
| Reset(now) | Any phase | Clear deadline, restore configured duration, phase Ready. |
| Refresh(now) | Any phase | Derive remaining. On first crossing of zero, enter Complete. Later refreshes return the same completed state. |
| Float(anchor) | Full | Validate anchor and work area, prepare and place the compact window, return Compact with selected anchor. |
| Expand() | Compact | Restore full presentation and previous bounds clamped to a current work area, including previous maximized state if applicable. |
| SetDuration(minutes, seconds) | Ready, optional FR-007 | Validate both fields atomically, update configured and held duration. Other phases keep current configuration. |
| SetDisplay(style) | Full, optional FR-008 | Accept Numeric or Time Timer. Repaint from snapshot and retain presentation choice within this instance. |

For example, with a 1500 s duration and a clock reading of 100 s, Start produces Running with deadline 1600 s. At 110.25 s Pause holds 1489.75 s and displays 24:50. Resume at 200 s sets deadline 1689.75 s. Refresh at 1690 s returns Complete, 00:00, plus one completion event. Repeating that request yields zero new events.

## IPC contract

Published snapshots carry a `placementFailed` boolean. Main sets it when automatic placement falls back to the full window and clears it on a successful Float. This lets a reloaded full renderer show the retry instruction even while the timer is paused and emits no ticks.

The full window exposes `getSnapshot()`, `start()`, `pause()`, `resume()`, `reset()` and `onSnapshot(callback)` through its sandboxed preload. Main checks the window, top-level frame, exact document URL and empty argument list for each invoke. These methods resolve to a versioned timer snapshot. Rejected requests surface as a retry message. Each published phase or displayed-second change advances the revision. The renderer subscribes before hydration and ignores revisions it has already applied. Float and Expand return a placement result. Both windows receive the selected anchor and active presentation with their timer snapshots. A hidden renderer may hydrate but cannot control the session.

Expose a small `window.timer` API through each preload. Map start(), pause(), resume(), reset(), float(anchor), expand() and getSnapshot() to fixed invoke channels. A renderer never supplies a clock reading, window ID, native coordinates or arbitrary channel. The optional duration and display methods ship only with their respective features. [Electron IPC](https://www.electronjs.org/docs/latest/tutorial/ipc)

| Direction | Payload and result |
|---|---|
| Renderer → main | Timer actions have no arguments. Float takes one enum value such as `top-right`. Validate exact shape, active sender, expected local document and top-level frame. Preparing windows may request their initial snapshot. |
| Main → caller | Timer commands return the current versioned snapshot. An unavailable timer transition from a valid sender is idempotent. Placement commands return an ok flag and publish the resulting presentation through the snapshot stream. Failures include an error code such as INVALID_INPUT, UNAVAILABLE or PLACEMENT_FAILED. Reject untrusted senders before handling. |
| Main → renderer | Each timer snapshot carries revision, phase, configuredSeconds, remainingMs and displayText. Each snapshot also includes presentation and selectedAnchor. Increment revision when publishing a change. The renderer subscribes before requesting its initial snapshot and ignores older revisions. Hydration displays the current phase silently. |
| Subscription | onSnapshot(callback) forwards plain snapshot data and returns an unsubscribe function. The preload retains the Electron event object and listener identity internally. Clean up on unload. |

## Validation and failure contracts

- An invalid placement value, empty work rectangle, compact window larger than the usable area or failed OS call returns a placement failure. Restore reachable full controls, keep the timer, and present a retry message. Negative monitor origins are valid.
- On display removal choose a remaining work area and remeasure. Discard any cached coordinates for the departed monitor. Cap the recovery retry at one per placement request.
- Blank, fractional and out-of-range duration fields in the optional editor return a field-specific validation message and preserve the last valid value. Invalid input cannot start a session.
- A closing window releases subscriptions. Queued callbacks after shutdown have no side effects. There are no remote retries, server error codes or secrets in this contract.

[Timer and placement requirements](PRD.md) · [Verification cases](TEST_STRATEGY.md)
