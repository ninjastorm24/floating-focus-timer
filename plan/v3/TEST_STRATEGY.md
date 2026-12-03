# Release acceptance for 1.0.1

| Scenario | Required evidence |
|---|---|
| Setup and isolation | Verify ordinary startup and navigation with zero provider calls. Test full-window-only handlers, secret redaction, encrypted persistence, session-only fallback, replace, forget and relaunch. Verify requests contain only the disclosed planning context. |
| Conversation | With a fake provider, inspect the second request for the first turn and edits. Exercise the two SMC topics, shorter time budget, separate practice, unclear input and a clarification. Use non-default focus length to verify selection totals. |
| Failure recovery | Exercise offline, timeout, rejected key, quota, malformed or oversized output and blocked generation. Cancel a delayed response and start a new thread. Assert the prior usable draft survives errors and late replies cannot overwrite it. |
| Import | Select a subset, edit estimates and titles, and import to a non-today date. Test invalid fields, empty selection, two rapid clicks, concurrent/replayed commands, rollback on a failed insert and replay after deletion. Check exactly the selected rows persist with zero completion credit. |
| Upgrade | Open fresh, schema-v1 and populated 0.4.2 profiles in the new build. Compare tasks, historical titles and durations, credits and cycle position before and after migration. Include a failed migration and retry. Use a backed-up profile for rollback rehearsal because older builds reject newer schemas. |
| Desktop journey | Exercise keyboard-only and narrow views, error announcement and return focus. Keep a running timer through planning, import, float and expand. Relaunch offline, start an imported task, finish a session and check Dashboard and History. |
| Build and release | Run typecheck, unit tests and existing packaged timer, storage, cycle and journey smokes. Run new mocked AI smoke offline in CI. Record a separate opt-in live Gemini smoke on Windows and the exact ZIP/Setup version, hashes and installation results. Keep credentials out of fixtures and CI output. |

Record actual outcomes in [progress](PROGRESS.md). A deterministic fixture can verify the import contract. The live check separately establishes that the selected model accepts the schema and can revise a real conversation.
