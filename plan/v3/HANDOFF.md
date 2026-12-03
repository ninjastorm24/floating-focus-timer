# 1.0.1 handoff

Release **1.0.1** is prepared, verified, merged to `main`, and tagged `v1.0.1` for automated GitHub Release publication (`.github/workflows/release.yml`):

- All tasks in the 1.0.1 roadmap (**TASK-023** through **TASK-028**) and all five improvements from [UI_UX_AUDIT.md](UI_UX_AUDIT.md) (plus dynamic 1-pill-per-minute timer capsules, redesigned Daily Tasks empty state, and `API Key` header pill) are complete.
- Temporary Focus History demo preview has been completely removed (`src/renderer/` has zero demo references).
- `README.md` features updated 1.0.1 showcase screenshots (`dashboard.png`, `ai-planner.png`, `task-dialog.png`, `history.png`), and `package.json`, `package-lock.json`, `SECURITY.md`, `CONTRIBUTING.md`, `.github/ISSUE_TEMPLATE/bug_report.md`, and `.github/workflows/release.yml` reflect 1.0.1 and optional BYOK Gemini network use.
- Verification: `npm.cmd run typecheck`, `npm.cmd test` (**57/57**), and all **5/5** packaged Windows smoke suites (`v2-storage`, `v2-cycle`, `v2-journey`, `ai-planner-keys`, `ai-planner-ui`) passed against packaged `1.0.1` (`Floating Pomodoro.exe`).

**Next actionable steps:**
1. Verify the automated GitHub Actions `Release` workflow for tag `v1.0.1` publishes the ZIP, Squirrel Setup, and `.sha256` sidecar checksums cleanly.
2. Perform optional post-release manual Windows hardware/installer qualification tracked under inherited `TASK-020` ([v2 handoff](../v2/HANDOFF.md)), and scope future features (task notes, daily budgets, reusable routines, plan-vs-actual reporting) in a new milestone when ready.
