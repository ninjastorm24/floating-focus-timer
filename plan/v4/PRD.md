# Product requirements for 1.1.0

Someone who asks Gemini for a plan should still know the next step when they start work offline tomorrow. Someone who plans manually gets the same note field. The other three features help people notice the end of a session, read the timer comfortably, and take their work to another installation.

| Requirement | Acceptance example |
| --- | --- |
| FR-021 · Editable task notes | Import “Review chapter 3” with “Solve exercises 2 and 4” as the learning step. Open the saved task, edit the note and relaunch offline. The edited note appears in task details. Manual tasks support the same add, edit and clear actions. Existing tasks open with an empty note. Retrying an import preserves later edits. |
| FR-022 · Opt-in completion alerts | In App Settings, independently enable a chime and a native notification. Both start off. An enabled channel signals once when focus, a short break or a long break expires naturally, including in compact mode with another app in front. An early skip or reset is quiet. An unavailable notification leaves the timer usable. |
| FR-023 · Appearance | Choose Light, Dark or System independently of the five accent colors. Change the OS appearance during a running session with System selected. Both windows reflect the change, preserve the accent and keep counting. Relaunch retains the choice. |
| FR-024 · History CSV export | Export a selected local Monday–Sunday week from App Settings. A week with one 15-minute task run and one 25-minute standalone run produces two rows totaling 40 focus minutes. A deleted task retains its historical title. An empty week produces a header-only file. |
| FR-025 · Local backup and restore | Save a versioned JSON file on Windows and restore it on a Mac, or vice versa. Preview incoming and current counts, confirm replacement, then verify tasks, notes, completed sessions and the next cycle position after relaunch. Canceling, a damaged file or a failed transaction preserves the destination data. The destination keeps its own credentials and preferences. |
| FR-026 · Settings page | Open Settings from the full-window sidebar during a focus session. Switch among Appearance, Alerts and Data & storage with the keyboard and return to the running timer. Preferences save immediately. Reset starts a separate confirmation, and canceling returns to the data controls. |

The [feature list](<../1.1.0 feature list.md>) retains the broader backlog. The existing Windows installer and hardware checks continue under [TASK-020](../v2/IMPLEMENTATION_PLAN.md).
