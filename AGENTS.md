# AI agent instructions

`plan/` is the single source of truth for this project's product and technical documentation.

## Before starting work

1. Read [plan/README.md](plan/README.md).
2. Read [plan/HANDOFF.md](plan/HANDOFF.md).
3. Read [plan/PROGRESS.md](plan/PROGRESS.md).
4. Read the technical documents relevant to the current task.

Verify the recorded state against the repository before proceeding. Check the files and test evidence behind any work you rely on.

## During development

- Follow the PRD for the affected version ([v1](plan/v1/PRD.md), [v2](plan/v2/PRD.md), [v3](plan/v3/PRD.md), [v4 / 1.1.0](plan/v4/PRD.md)), architecture for the affected version ([v1](plan/v1/ARCHITECTURE.md), [v2](plan/v2/ARCHITECTURE.md), [v3](plan/v3/ARCHITECTURE.md), [v4 / 1.1.0](plan/v4/ARCHITECTURE.md)), and implementation plan for the affected version ([v1](plan/v1/IMPLEMENTATION_PLAN.md), [v2](plan/v2/IMPLEMENTATION_PLAN.md), [v3](plan/v3/IMPLEMENTATION_PLAN.md), [v4 / 1.1.0](plan/v4/IMPLEMENTATION_PLAN.md)).
- Preserve approved architectural decisions. Record any new decision and its rationale in the decision log for the affected version ([v1](plan/v1/DECISION_LOG.md), [v2](plan/v2/DECISION_LOG.md), [v3](plan/v3/DECISION_LOG.md), [v4 / 1.1.0](plan/v4/DECISION_LOG.md)).
- Write and run tests for the affected behavior. Verify the task's acceptance criteria before marking it complete.
- Update the relevant documentation when implementation or requirements change.

## At the end of every session

- Run `npm.cmd run check:plan-sync` (or follow `.agents/skills/sync-plan/SKILL.md`; Antigravity also runs this automatically via the `Stop` hook in `.agents/hooks.json`) to verify every changed code, test, asset, or workflow area has its corresponding `plan/` documents updated if necessary.
- Update [progress](plan/PROGRESS.md) with the work performed and actual verification results.
- Reconcile task statuses in the implementation plan for the affected version ([v1](plan/v1/IMPLEMENTATION_PLAN.md), [v2](plan/v2/IMPLEMENTATION_PLAN.md), [v3](plan/v3/IMPLEMENTATION_PLAN.md), [v4 / 1.1.0](plan/v4/IMPLEMENTATION_PLAN.md)) with that evidence.
- Record any new technical decisions in the decision log for the affected version ([v1](plan/v1/DECISION_LOG.md), [v2](plan/v2/DECISION_LOG.md), [v3](plan/v3/DECISION_LOG.md), [v4 / 1.1.0](plan/v4/DECISION_LOG.md)).
- Update the [handoff](plan/HANDOFF.md) with the current state, open issues, and the next actionable task.
