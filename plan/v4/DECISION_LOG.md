# Decisions for 1.1.0

These are planning assumptions for implementation review. The implementation plan tracks delivery separately.

| ID | Proposed choice | Rationale |
| --- | --- | --- |
| DEC-046 | Use the four-feature bundle from the proposal and implement notes first. | The current import loses actionable text and notes belong in the portable backup format. |
| DEC-047 | Store an optional plain-text task note in SQLite. On the first import, main copies the matched learning step. | Manual and imported tasks share one editor, while existing import receipts can replay after a draft is gone. |
| DEC-048 | Make completion alerts independently opt-in and dispatch them from genuine main-owned expiry events. | Silent mode is the shipped default, and both windows observe the same timer. |
| DEC-049 | Preserve Light as the initial appearance for new and existing profiles. Offer System explicitly and keep the accent independent. | An upgrade preserves the familiar dashboard and chosen accent. |
| DEC-050 | Export one week of history as CSV. Use a versioned JSON backup for portable planner data and a previewed, transactional replacement while the timer is Ready. | CSV is immediately readable. A consistent backup can preserve IDs, deleted-task history, import retries and the next cycle position across platforms. |
| DEC-051 | Make Settings a full-window destination with category tabs. Reserve modal confirmation for reset and backup replacement. | Appearance, alerts and data management can grow independently. People can continue a running session and reach other views directly. |
| DEC-052 | Set Light Teal (`appearance: 'light'`, `theme: 'teal'`) as the default look for fresh installs and after Reset app data. | Owner-directed default palette; existing profiles with a saved accent in `app-preferences.json` retain their chosen theme. |
| DEC-053 | Start renderer live reload after the first successful navigation in development. | Calling Electron's reload API during the initial navigation can cancel it. Waiting for completion also preserves startup error reporting if the page genuinely fails to load. |
| DEC-054 | Warn before closing during any active (`Running` or `Paused`) focus session or break using a themed in-app modal in full view and a native OS dialog fallback in compact mode; allow immediate close in `Ready` and on OS shutdown. | Unfinished focus runs live only in memory and would be lost on an accidental close, while active breaks protect the user's break countdown and alerts. Letting main own prompt state keeps Full and Compact copy identical, updates the countdown live, and avoids blocking OS restarts or double-prompting on quit. |
