# 1.0.1 handoff

**TASK-024**, **TASK-025**, and **TASK-026** are Done (55/55 unit tests + `tests/ai-planner-keys.smoke.cjs` + `tests/ai-planner-ui.smoke.cjs` pass).

**Next actionable steps:**
1. Launch the app (`npm.cmd start`), open **AI Planner**, click the **Settings gear icon** in the top right, save your personal Gemini API key, and run one live SMC conversation + revision round trip to close out the live-provider check in **TASK-023** (and record the confirmed model & redacted outcome in [progress](PROGRESS.md)).
2. Proceed to **TASK-027** (packaged Windows acceptance: package build + full regression smokes + mocked AI smoke against the packaged executable) and **TASK-028** (prepare release 1.0.1). See the [roadmap](IMPLEMENTATION_PLAN.md).
