---
name: sync-plan
description: >-
  Automatically audit repository changes and update the affected documents under plan/
  (PRD, Architecture, Data Model & API, UI/UX, Test Strategy, Implementation Plan,
  Decision Log, Progress, and Handoff) whenever code, tests, assets, or workflows change.
---

# Sync Plan Documentation Workflow

Use this workflow after implementing any new feature, behavior change, schema/API update, UI change, test suite update, or packaging/CI change.

## 1. Detect affected plan documents

Run the workspace plan-sync checker:

```powershell
npm.cmd run check:plan-sync
```

Inspect the changed files and map each changed area to the affected version folder (see the milestone index in `plan/README.md`). For 1.0.1 AI Planner changes, review `plan/v3/`. Review v2 planner contracts and v1 qualification records when their behavior or evidence changes:

| Changed files | `plan/` documents to review and update if behavior changed |
|---|---|
| `src/core/*` | `PRD.md`, `ARCHITECTURE.md`, `DECISION_LOG.md` |
| `src/main/storage.ts`, `src/main/planner.ts`, `src/main/ipc.ts`, `src/preload/*`, `src/shared/*` | `DATA_MODEL_AND_API.md`, `ARCHITECTURE.md`, `PRD.md`, `DECISION_LOG.md` |
| `src/main/session.ts`, `src/main/windows.ts`, `src/main/index.ts` | `ARCHITECTURE.md`, `UI_UX_SPECIFICATION.md`, `DECISION_LOG.md` |
| `src/renderer/*`, `assets/*` | `UI_UX_SPECIFICATION.md`, `PRD.md` |
| `tests/*` | `TEST_STRATEGY.md`, `PROGRESS.md` |
| `package.json`, `forge.config.js`, `.github/workflows/*` | `IMPLEMENTATION_PLAN.md`, `PROGRESS.md`, `HANDOFF.md` |

## 2. Update only what actually changed

1. **Requirements (`PRD.md`)**: Update or add `FR-*` acceptance examples when user-visible behavior changes. Keep IDs unique across versions.
2. **Architecture (`ARCHITECTURE.md`)**: Update ownership, invariants, or process interactions if changed.
3. **Data Model & API (`DATA_MODEL_AND_API.md`)**: Update SQLite schema version, migrations, preload methods, and IPC channel names when storage or bridge contracts change.
4. **UI / UX (`UI_UX_SPECIFICATION.md`)**: Update controls, dialogs, keyboard shortcuts, and visual states when renderer UX changes.
5. **Test Strategy (`TEST_STRATEGY.md`)**: Add or update acceptance scenarios when new behavior or regressions are covered.
6. **Decision Log (`DECISION_LOG.md`)**: Append a new `DEC-*` entry with rationale for any new product, schema, architecture, or workflow decision.
7. **Implementation Plan (`IMPLEMENTATION_PLAN.md`)**: Add or reconcile `TASK-*` statuses strictly against verified evidence.
8. **Progress (`PROGRESS.md` + root `plan/PROGRESS.md`)**: Record work performed and exact verification commands/results actually run.
9. **Handoff (`HANDOFF.md` + root `plan/HANDOFF.md`)**: Update current state, open issues, and the next actionable item.

## 3. Skip cleanly when unnecessary

Do not invent doc churn for purely internal refactors or formatting edits that preserve all requirements, contracts, UI, and test expectations—only update `PROGRESS.md` / `HANDOFF.md` if session work should be logged.

## 4. Verify

- Re-run `npm.cmd run check:plan-sync` and confirm affected `plan/` documents are updated.
- Check that all relative links inside `plan/` resolve and `git diff --check` passes cleanly.
