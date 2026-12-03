# AI Planner screen and interactions

In the full window, show Dashboard, **AI Planner**, then History in the existing violet sidebar. Keep the timer indicator available as on History. The full-width heading names the view and the selected dashboard date. The compact window continues to show the timer.

| Conversation pane | Task draft pane |
|---|---|
| A multiline composer asks “What would you like to work on?” Send accepts free text. The first send explains that Google receives this thread and the planning duration. | Show the local destination date, minutes per Pomodoro and an empty draft until there are suggestions. |
| **You** — “Today I’m learning SMC order blocks and mitigation blocks.” | **Learn order blocks** · 2 Pomodoros. Read an introduction and label two chart examples. |
| **Gemini** — “I’d split this into one learning task per topic, with time to practice each.” | **Learn mitigation blocks** · 2 Pomodoros. Review a worked example and mark one independently. |
| Type “I have 50 minutes” or “Separate chart practice.” While waiting, show Cancel and keep the previous draft visible. | Check individual tasks, edit the title and estimate inline, and see “2 selected · 100 min of focus” update immediately. **Add selected to Daily Tasks** opens the destination day's dashboard after success. |

Stack conversation above draft at narrow sizes with a jump-to-draft control after a reply. Use labeled fields, keyboard-operable selection, visible focus and a status announcement for replies, errors and import counts. Return focus to the composer after sending and to Daily Tasks after importing. Disable import for an empty or invalid selection. Mark imported rows and keep remaining suggestions when returning to the tab.

Provide a Gemini status/settings pill in the AI Planner header (with the Gemini 4-point star, gear icon, and live `API Key Saved` / `Session Key` / `Add API Key` status) that opens the Gemini API Settings modal. Inside that dialog show the stored-key status card (masked indicator with **Update** and **Delete** actions when configured), a custom lavender **Model** picker with an explicit **Find working models** button (which probes account models with a minimal structured-output check so only working models appear), a styled masked key input with show/hide toggle while typing (cleared on submit), Save / Update actions, session-only fallback if encryption is unavailable, and the Google data-sharing disclosure. Keep the conversation and draft workspace uncluttered; if no key is configured when opening AI Planner or pressing Send, show a concise prompt/action to open API Settings. Show a correction linking back to API Settings for a rejected key, a retry time for a rate limit when provided, and Retry for connection failures. Retry uses the pending message once. If a revision would replace local edits, preserve the edited draft until the user accepts the revision. New conversation asks before discarding an unimported draft.

The local design reference is `brinstorm/ai-planner.html` (git-ignored). This specification also covers the free-text composer, key setup and failure states beyond that scripted preview.
