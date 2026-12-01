# Desktop interaction specification

The [desktop mockup](../floating-pomodoro-mockup.png) is the approved visual baseline. The [second reference](../Screenshot%202026-12-01%20081320.png) informs the optional duration editor and ring. The initial release uses local HTML buttons and labels in Electron windows, with native window chrome on the full view. The wallpaper, background application, badge and creator attribution in the examples are contextual imagery.

## Surfaces and navigation

| Surface | Layout and actions | Entry, exit and focus |
|---|---|---|
| Full window | Native title bar and system controls. The readout shows the phase, configured session length, large tabular digits and a segmented remaining-time bar. The action row contains the primary action, Reset and Float. | Launch or Expand. Give primary action initial keyboard focus. Standard minimize, maximize, restore and close work through Windows. |
| Float menu | Two rows of three labeled choices above Float. A monitor icon depicts each anchor and a selected border identifies the current choice. | Enter or Space on Float opens. Focus current choice. Arrows navigate cells, Enter selects, Esc or outside click dismisses. Esc returns focus to Float. |
| Compact window | Dark, single-row overlay with phase and digits beside two circular buttons for the primary action and Expand. All timer text and controls fit inside the viewport without scrolling in each phase. | Selecting an anchor enters compact even before Start. Focus the primary action on keyboard entry. Expand restores full mode and focus to Float. Passive updates leave focus alone. |

| Phase | Full primary action | Compact primary action | Time and feedback |
|---|---|---|---|
| Ready | Start | Start | 25:00 with Focus label in full view. Ready is the initial empty state. |
| Running | Pause | Pause | Live remaining time, no blinking. |
| Paused | Resume | Resume | Frozen digits and visible Paused cue. |
| Complete | Start | Start | 00:00 with Complete cue until Start or Reset. |

Reset is available in full view. To change anchor from compact, expand and reopen Float. Close from full view or use the standard system close command from either presentation. Exiting discards the session. There is no account, onboarding, history or loading screen. Hydrate each renderer from main before revealing it. Returning to a running session shows its current snapshot immediately.

## Visual and adaptive behaviour

Use Segoe UI Variable with a Segoe UI fallback. The full window uses a light lavender readout and indigo primary action. The compact window uses light digits and controls on a dark surface. Use CSS forced-colors support and a visible focus outline in both. The segmented bar in full view conveys elapsed session progress visually. Remaining time is available to assistive technology through the timer text. Accessible names for icon buttons include Pause timer, Resume timer, Start timer and Expand timer.

Use CSS pixels at the default zoom for renderer layout and Electron DIP for window placement. At narrow full-window widths, allow the action row to wrap. Measure the compact content at its intrinsic size, independent of the window viewport. Reserve room for the longest phase label and keep the compact dimensions stable through timer transitions. Keep interactive targets at least 32 × 32 DIP. Bound the menu to the visible full viewport. Restore normal bounds inside the nearest available monitor.

## Feedback and accessibility checks

- Tab order follows the rendered controls. Enter/Space activates buttons. Screen readers can query the time on demand. Keep digits outside live regions. Use a dedicated status region in the visible renderer for phase transitions and suppress an announcement when hydrating either view.
- Keep visible focus and text labels or non-colour selection cues in light and Windows contrast themes. Verify keyboard traversal, Narrator output, legibility and reachability at 200% scale.
- A failure to place the compact window leaves the full timer reachable. Show “Couldn’t place the timer on this display. Choose a position to try again.” Return focus to Float. Closing the message leaves the time intact.
- For optional custom time, label fields Minutes and Seconds. Explain invalid input beside the affected field. For the optional ring, retain numeric text and a selected-state indicator for each display mode.

[Product acceptance criteria](PRD.md) · [Desktop test matrix](TEST_STRATEGY.md)
