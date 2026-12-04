# Screens and interactions for 1.1.0

| Surface | User interaction |
| --- | --- |
| Settings navigation | The sidebar gear opens Settings and selects the previously viewed category in this window. Appearance is the initial category. Left/Right, Home and End move between category tabs. Show the active timer shortcut in the header. |
| Add/Edit task and Daily Tasks | Place an optional labeled multiline **Note** field beside the existing task fields. Show a nonempty note in the selected task’s details. Preserve line breaks. Keep Save, Cancel and keyboard navigation accessible at narrow widths. Imported and manual tasks use the same editor. |
| App Settings · Completion alerts | Offer separate **Play a chime** and **Show a desktop notification** controls. Explain that they apply when focus or a break ends. With both off, the app stays silent. If the OS suppresses notifications, retain the timer’s existing visual phase change. |
| App Settings · Appearance | Keep the five accent swatches and add a labeled Light / Dark / System choice. Check labels, selected states, focus outlines, break indicators and chart text across Dashboard, AI Planner, History, dialogs and compact mode. |
| Data & storage · Export | Let the user select a week and see its date range before **Export history CSV**. **Back up planner data** opens a JSON save dialog. Report success or failure next to the action and return keyboard focus when a dialog closes. |
| Data & storage · Restore | **Restore from backup** opens a file picker. Show the backup date, incoming and current task/session counts, and explain that confirming replaces local planner data. Focus Cancel initially. For an active or paused session explain how to return to Ready. Keep Reset app data a separate action. |
| Data & storage · Reset | Open **Reset app data…** to review the consequences and optional Gemini credential removal. Focus Cancel initially. Require typed `RESET` to submit. Cancel or Escape returns to the initiating control. Successful reset returns to Dashboard. |

Review the full window at 360 × 560 and 720 × 560 and with keyboard-only navigation. Check compact mode while another app has keyboard focus. [Existing UX audit](../v3/UI_UX_AUDIT.md)

In Dark appearance, use a shared charcoal surface for metric cards, the timer setup, cycle steps and task details. Give primary actions dark lettering on the pastel accent fill. Use a lighter coral for warnings and a visible checkbox border against the dialog surface. System uses the same palette when the OS resolves to dark. Live appearance and accent switches cross-fade smoothly (`240ms` via the View Transitions API with CSS color-transition fallback, `pointer-events: none` so clicks stay responsive, and instant switching on initial boot or `prefers-reduced-motion: reduce`).
