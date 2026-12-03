# Proposed data and API contracts

| Boundary | Shape and ownership |
|---|---|
| Full-window preload | Expose key status, set/forget key, get/reset session, send/cancel turn and import selection as named methods. Return sanitized errors for missing/invalid key, quota, unavailable provider, invalid reply, stale draft and storage failure. Validate payload shape and size in main. |
| Send turn | Main accepts text, current draft revision and reviewed local edits. Capture the destination local date and focus duration from the planner context. Append a user turn once on retry and retain prior accepted turns. |
| Provider output | Require a plain-text reply and a bounded array of suggestions with title, short learning step and integer estimatedPomodoros. An empty array with a question keeps the prior draft. Treat generated strings as text. Main assigns draft and row identifiers. |
| Import | Submit draft revision, selected row identifiers, edited titles and estimates, local date and a client-generated operation ID retained across retries. Resolve rows against the current draft. Apply existing CreateTaskInput rules (trimmed title 1–100 characters, valid local date, integer estimate 1–999). Never trust a provider-supplied date or ID. |

Reuse the existing task table and task record shape. Learning steps explain the draft during review. The persisted task contains its reviewed title, date and estimate. A new task starts unfinished with zero credited sessions.

Proposed schema v3 adds a durable import receipt with a unique operation ID, canonical payload fingerprint and ordered created task IDs. In one transaction check for an existing receipt, validate and create all rows, then record the receipt. A replay with the same payload returns the recorded result even if the draft has since advanced. Reject reuse of an ID with a different payload. Serialize imports per draft and track committed row IDs in session so overlapping selections cannot import an accepted row twice. Deletion of an imported task must never cause an old retry to recreate it.

Migrate fresh, schema-v1 and schema-v2 databases sequentially. The current initializer writes the current version inside older branches. Test that every path creates the receipt table before advancing the version. Preserve task IDs, sessions, titles and cycle position. Persist only receipt metadata and encrypted credential material alongside existing product data. Keep chat, learning steps and unimported drafts in memory.
