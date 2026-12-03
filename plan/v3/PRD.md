# Product requirements for 1.0.1

Turn an informal description of the day into a manageable list the user can review and import. A person who prefers manual planning can launch and use the dashboard offline.

| Requirement | Acceptance example |
|---|---|
| FR-016 · Optional Gemini setup | Open AI Planner after Dashboard. Supply a personal Gemini API key, see what Send shares with Google, replace or forget the key. Opening the app or tab alone makes zero provider requests. |
| FR-017 · Plan from the conversation | Type “Today I want to learn SMC order blocks and mitigation blocks.” Get two independently actionable draft tasks, each with a short learning step and a positive whole Pomodoro estimate. A follow-up such as “make chart practice separate” revises the current plan using the preceding turns. A vague message may produce a clarifying question. |
| FR-018 · Review estimates and time | At 25 minutes per Pomodoro, two tasks estimated at two each show 100 focus minutes. “I only have 50 minutes” can revise this to one per topic. Use the chosen session duration and sum selected estimates locally. Explain when the requested work exceeds the budget. Estimates guide planning and exclude breaks. |
| FR-019 · Import the chosen tasks | Review the destination date, edit titles or estimates and select rows. One confirmation adds the selection as ordinary unfinished Daily Tasks. An unchecked suggestion stays available. Replaying the same import creates each selected row once. |
| FR-020 · Recover without losing work | Navigating between views keeps the thread and draft for this app session. Cancellation, a provider error or an invalid response preserves the last usable draft and input. An active focus or break keeps running throughout. |

The initial release covers text conversations and one in-memory planning thread. The user starts a fresh thread explicitly. Imported tasks persist across restarts. Calendar scheduling, attachments, chat-history sync and autonomous changes to existing tasks are outside this milestone.
