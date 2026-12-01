# Security and performance budgets

## Proposed trust boundary

Electron main runs as the interactive OS user and treats renderer messages as untrusted. OS display bounds and power events are external inputs and can change between measurement and placement. The release archive and build dependencies are the main supply-chain boundaries. No backend, accounts, passwords, OAuth, remote permissions or product data store are planned. The only integration at runtime is the desktop OS.

| Concern | Engineering control | Evidence |
|---|---|---|
| Privileges and privacy | Use ordinary desktop-user rights. Operate the app’s own windows, subscribe only to needed OS events and keep remaining time in memory. Omit telemetry, network clients, global keyboard hooks and external assets at runtime. | Inspect manifest and dependencies, then run a published session offline and inspect process-tree connections and writes (T-07). |
| Input and event integrity | Validate anchors, finite positive rectangle sizes and optional time fields at their boundaries. Serialize UI commands. Ignore unavailable actions, dispose old subscriptions and settle expiration once. | Domain fixtures, invalid input, rapid commands, repeated view changes and forced positioning failure (T-01–05). |
| Secrets and dependencies | Runtime requires no secrets. Pin Electron and the host Node/npm toolchain, commit the lockfile and use npm ci. Review package additions and servicing updates. Restrict any future signing identity to the release job. Keep signing material out of source, logs and archives. | Clean npm ci, inspect dependency graph, verify release hash and signing status according to channel (T-07, T-09). |
| Sensitive diagnostics | Use version, OS build, scale and timer phase in voluntary reproduction reports. Keep session history, other applications' titles and personal content out of logs. | Review the release workflow and sample a support report. |
| Resource exhaustion | Keep one refresh source per running session. Stop it at pause, completion, reset or close. Debounce redundant layout work and cap placement recovery retries. | Instrument source/subscription counts across 100 toggles and inspect process exit (T-08). |

Serve packaged assets from a restricted local app origin, with a strict Content Security Policy allowing only required local scripts/styles and no network connections. Disable Node integration in renderers and enable sandboxing, context isolation and web security. Deny new windows, unexpected navigation and unneeded permissions. Validate IPC payloads, the sender webContents, its main frame and the exact expected document. Expose named methods only, with no raw IPC, event objects, filesystem or shell access through preload. T-07 exercises these settings in the packaged app. [Electron security guide](https://www.electronjs.org/docs/latest/tutorial/security)

Remote authentication, HTTP service rate limiting and server-side caches are inapplicable. Rate-bound the local UI refresh instead. A proposed 250 ms main timer samples up to four times per second while running. Repaint the digits only on a displayed-second or phase change. Recompute layout on presentation, DPI or work-area changes. Cache only derived view values within the live instance.

## Measurement protocol

Use the packaged Electron app without DevTools on the agreed Windows 11 x64 pilot machine. Record OS, logical CPU count, memory, power profile, app version and measurement tool with results. Use the proposed PRD budgets as qualification targets and record actual measurements in TASK-008.

- **Launch.** Use five comparable cold starts (fresh boot or equivalent documented cold-cache setup per trial). Measure process launch to the first full view that accepts Start. Report all samples and the median. Target ≤2 s.
- **CPU.** After settling, run a five-minute countdown with another window active. Sum CPU-time deltas across the Electron process tree, including main, both renderers, GPU and utility children. Record working set in full and compact modes and the process list used for the measurement. Normalize consumed CPU seconds by elapsed seconds × logical processors and report as a percentage. Target average ≤1% of total machine capacity.
- **Accuracy.** Delay refreshes by 90 s and change civil time. At the next refresh compare the readout with expected ceiling-rounded remaining time. Allow one displayed second and zero duplicate completion events. Sleep/resume requires a real OS check as well as fake-clock tests.
- **Growth.** Exercise 100 compact/full round trips. Inspect live refresh count (one running, zero paused/complete), stable subscription counts and eventual process exit. Capture unexplained memory growth for investigation.
- **Scale.** Cost is bounded by one timer session per app instance and the number of connected displays during layout changes. Additional users run independent local copies. Reassess privacy, authorization, storage and load only if a subsequent decision introduces shared services.

[Quality targets](PRD.md) · [Test cases](TEST_STRATEGY.md) · [Build and release](DEPLOYMENT_AND_OPERATIONS.md)
