# Desktop interaction specification

The [desktop mockup](../floating-pomodoro-mockup.png) is the approved visual baseline. The [second reference](../Screenshot%202026-12-01%20081320.png) informs the optional duration editor and ring. The initial release uses local HTML buttons and labels in Electron windows, with native window chrome on the full view. The wallpaper, background application, badge and creator attribution in the examples are contextual imagery.

## Surfaces and navigation

| Surface | Layout and actions | Entry, exit and focus |
|---|---|---|
| Full window | Native title bar and system controls. Center Focus or phase label above large tabular MM:SS digits. One row contains primary action, Reset and Float. | Launch or Expand. Give primary action initial keyboard focus. Standard minimize, maximize, restore and close work through Windows. |
| Float menu | Two rows of three labeled choices, in reading order. A monitor icon with a dot depicts each anchor. The selected choice also has a visible check or selection border. | Enter or Space on Float opens. Focus current choice. Arrows navigate cells, Enter selects, Esc or outside click dismisses. Esc returns focus to Float. |
| Compact window | Tight horizontal group with digits, one primary action and Expand. Show Paused or Complete using text or an equally clear accessible visual label. Keep seconds aligned as digits change. | Selecting an anchor enters compact even before Start. Focus the primary action on keyboard entry. Expand restores full mode and focus to Float. Passive updates leave focus alone. |

| Phase | Full primary action | Compact primary action | Time and feedback |
|---|---|---|---|
| Ready | Start | Start | 25:00 with Focus label in full view. Ready is the initial empty state. |
| Running | Pause | Pause | Live remaining time, no blinking. |
| Paused | Resume | Resume | Frozen digits and visible Paused cue. |
| Complete | Start | Start | 00:00 with Complete cue until Start or Reset. |

Reset is available in full view. To change anchor from compact, expand and reopen Float. Close from full view or use the standard system close command from either presentation. Exiting discards the session. There is no account, onboarding, history or loading screen. Hydrate each renderer from main before revealing it. Returning to a running session shows its current snapshot immediately.

## Visual and adaptive behaviour

Use the Windows system UI font, high-contrast digits, a light surface, dark text, indigo primary action and a visible focus outline, as suggested by the desktop mockup. Use system colour keywords and CSS forced-colors support in contrast themes. Keep shadow and rounded edges decorative. Use the same timer display and action semantics across views. Accessible names for icon buttons include Pause timer, Resume timer, Start timer and Expand timer.

Use CSS pixels at the default zoom for renderer layout and Electron DIP for window placement. At narrow full-window widths, allow the action row to wrap before clipping labels. Size compact mode to its measured content, including the completion label. Re-anchor when measured size changes. Keep interactive targets at least 32 × 32 DIP as a proposed minimum. Fit the menu to the current work area, opening above Float if needed. Restore normal bounds inside the nearest available monitor.

## Feedback and accessibility checks

- Tab order follows the rendered controls. Enter/Space activates buttons. Screen readers can query the time on demand. Keep digits outside live regions. Use a dedicated status region in the visible renderer for phase transitions and suppress an announcement when hydrating either view.
- Keep visible focus and text labels or non-colour selection cues in light and Windows contrast themes. Verify keyboard traversal, Narrator output, legibility and reachability at 200% scale.
- A failure to place the compact window leaves the full timer reachable. Show “Couldn’t place the timer on this display. Choose a position to try again.” Return focus to Float. Closing the message leaves the time intact.
- For optional custom time, label fields Minutes and Seconds. Explain invalid input beside the affected field. For the optional ring, retain numeric text and a selected-state indicator for each display mode.

[Product acceptance criteria](PRD.md) · [Desktop test matrix](TEST_STRATEGY.md)
