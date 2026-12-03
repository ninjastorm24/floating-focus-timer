# 1.0.1 handoff

All five UI/UX improvements from [UI_UX_AUDIT.md](UI_UX_AUDIT.md) are implemented and verified on branch `v3-ui-ux-audit` (57/57 unit tests + `tests/ai-planner-keys.smoke.cjs` + expanded `tests/ai-planner-ui.smoke.cjs` + visual captures at `360×560`, `720×560`, and `1162×762`). **TASK-024**, **TASK-025**, and **TASK-026** are Done; temporary in-memory History demo preview remains tracked for removal in **TASK-028**.

**Next actionable steps:**
1. Review branch `v3-ui-ux-audit` visually (Dashboard at desktop & narrow sizes, Task A running + importing Task B, AI Planner setup/reply/draft footer, and History Minutes/Sessions toggle + empty week) and merge into `main` when ready.
2. Proceed to **TASK-027** (packaged Windows acceptance: package build + full regression smokes + mocked AI smoke against the packaged executable) and **TASK-028** (strip temporary History demo preview + update README/privacy copy + prepare release 1.0.1). See the [roadmap](IMPLEMENTATION_PLAN.md).
