# Handoff for 1.1.0

**Next task: TASK-032 · Weekly CSV export.** TASK-029 (Editable task notes), TASK-030 (Completion alerts), and TASK-031 (Light, Dark and System appearance) are Done (`typecheck`, 68/68 unit tests, Electron UI smoke passing). Next: add weekly per-run history query + RFC-4180 UTF-8 CSV formatter (with formula-prefix neutralization and atomic sibling-file writes via native save dialog in main) and week selector + **Export history CSV** controls in App Settings. [Implementation plan](IMPLEMENTATION_PLAN.md)

Branch `v1.1.0` tracks 1.1.0 implementation above `v1.0.3`. Packaged Windows/macOS qualification runs under TASK-034. Prior release results are available in the [1.0.3 handoff](../v3/HANDOFF.md).
