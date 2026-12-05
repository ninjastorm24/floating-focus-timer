# Data and API contracts for 1.1.0

## Tasks and AI import

- Target SQLite schema **4**. Add `tasks.note TEXT NOT NULL DEFAULT ''` to both fresh initialization and the migration from schema 3. Check every supported entry path (fresh, 1, 2, 3). Advance the recorded version only after the matching schema exists. Keep task IDs, session history, cycle position and import receipts.
- Return a plain-text `note` on task reads. Accept an optional note on the existing create and update commands. Omission on create means empty, omission on update preserves the saved value, and an explicit empty string clears it. Proposed limit is 2,000 characters. Render multiline text literally.
- Keep the client import rows and receipt fingerprint over the reviewed date, row IDs, titles and estimates. On first import only, main obtains the learning step from the matched draft row. Carry it separately to the insert. On replay return the recorded task IDs, including when a task has since been edited or deleted. Existing receipts must still match. [1.0.3 import contract](../v3/DATA_MODEL_AND_API.md)

## Preferences and events

- Read the current version-1 `app-preferences.json` and retain its accent. Extend the stored format with `appearance` (light, dark or system), `chimeEnabled` and `notificationEnabled`. Defaults are Light, Teal (`DEC-052`) and both channels off. Reset returns to those defaults (Light + Teal). Preserve other fields when saving one setting.
- Keep the existing accent commands compatible. Add full-window settings reads and validated writes. Both windows need the effective appearance at startup and when main observes a change.
- Keep durable focus credit separate from delivering an alert. Represent natural short- and long-break completion explicitly in the timer result. Neither break produces a focus-history record.
- Expose full-window close-confirmation events and responses on `window.timer`: main pushes `ClosePromptState | null` over `timer:close-prompt` (`onClosePrompt`) when an active focus or break close attempt occurs, updates it live on timer snapshots, sends `null` if the timer returns to Ready, and accepts a validated boolean response over full-window-only `timer:respond-close-prompt` (`respondToClosePrompt`).

## History files

| File | Proposed contents and behavior |
| --- | --- |
| CSV | UTF-8 with one header and one row per completed run. Columns are completion day, completion timestamp, task title, focus minutes and cycle position. Use the stored local completion day for the chosen week, preserve standalone and deleted-task labels, quote embedded commas, quotes and newlines, and treat spreadsheet formula prefixes in titles as literal text. |
| JSON format 1 | Include a format identifier, format version, export timestamp, task records with notes, completed sessions with stable IDs and historical titles, cycle state, and durable import receipts. Read these in one snapshot. Credentials, model configuration, preferences, provider conversations and in-flight runs are device-local. |

The full window requests CSV export for a selected date, JSON backup, restore preview, cancellation or confirmation. Main owns the chosen file and gives the preview an opaque identifier bound to its validated contents. Validate record shapes, dates, bounds, unique IDs, session links and receipt maps before writing. Receipts may legitimately contain IDs of since-deleted tasks. If destination data changes after preview, refresh the counts and obtain confirmation against the new state. Cancel or a failed write discards pending work safely. On commit, clear stale AI drafts and requests, load the restored cycle position and refresh visible data.
