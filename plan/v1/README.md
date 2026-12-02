# Floating Pomodoro project plan

Start each session here, then read [Handoff](HANDOFF.md) and [Progress](PROGRESS.md). The exact next task is in the handoff. The roadmap owns task definitions and statuses, the PRD owns product acceptance criteria, and the decision log records changes to either baseline.

New contributors can start with the [contributor guide](../../CONTRIBUTING.md) and [repository map](../../README.md#project-layout).

**Framework decision.** The product owner selected Electron on 2026-12-01. The plan uses a TypeScript main process, a sandboxed preload bridge, local HTML/CSS views and Electron Forge packaging. The owner confirmed Windows 11 x64 and the desktop mockup for the fixed 25-minute MVP in DEC-009. The packaged full window supports start, pause, resume, reset and completion. The compact view supports six float positions, timer controls and expansion. [Decision history](DECISION_LOG.md)

## Discovery baseline · 2026-12-01

| Evidence | What the next developer can rely on |
|---|---|
| Desktop mockup reviewed during discovery | A window titled Floating Pomodoro, Focus at 25:00, Start, Reset, six Float placements, and a small 24:59 overlay with pause and expand controls. Top right was highlighted. |
| Countdown screenshot reviewed during discovery | A separate page titled Float Pomodoro with minute/second inputs, Start and Stop, a circular timer, Numeric and Time Timer choices, a Product Hunt badge and a creator credit. Its duration editor and circular display inform the follow-up tasks. |
| Workspace inventory | These two PNGs were the entire workspace before planning. No hidden project files, root README, source, manifest, tests, build, deployment configuration, or Git history were found. There are no existing coding conventions or executable features to carry forward. |

**Verified** means observed in the workspace or checked by an actual command. **Proposed** means specified for future implementation. **Assumed** identifies an inference used to make the plan actionable. **Open** identifies a choice with an owner and a point by which it matters. A reference image establishes appearance only. The project name follows the desktop title. The workspace directory is spelled `floating-promodoro`.

## Document map

| Question | Authoritative document |
|---|---|
| Who is this for, and what must work? | [Product requirements](PRD.md) |
| What should be built first, and how is it accepted? | [Implementation plan](IMPLEMENTATION_PLAN.md) |
| Which components own time, views and Windows integration? | [Architecture](ARCHITECTURE.md) |
| Which states, commands and errors cross component boundaries? | [Data model and API](DATA_MODEL_AND_API.md) |
| What does each control do in each state? | [UI and interaction specification](UI_UX_SPECIFICATION.md) |
| How do we prove a release is ready? | [Test strategy](TEST_STRATEGY.md) |
| How do we build, deliver and recover a release? | [Deployment and operations](DEPLOYMENT_AND_OPERATIONS.md) |
| What access and resource budgets does the timer need? | [Security and performance](SECURITY_AND_PERFORMANCE.md) |
| Which assumptions could change the design? | [Risks and open questions](RISKS_AND_OPEN_QUESTIONS.md) |
| Why was a direction chosen, and who has confirmed it? | [Decision log](DECISION_LOG.md) |
| What has actually happened? | [Progress](PROGRESS.md) and [session handoff](HANDOFF.md) |

## Working agreement

1. Before modifying a feature, read its PRD entry, roadmap task, design contract and test cases. Start with the recorded decisions. Keep changes within the task and justify any new dependency.
2. Preserve established architecture and conventions. Record the reason, alternatives and consequences of a material change in the decision log and update affected requirements and tests in the same session.
3. Implement to the acceptance criteria. Exercise the normal entry point and failure paths. Capture the exact command or manual procedure, environment and result before marking a task Done.
4. End **every development session** by reconciling task statuses in the roadmap and progress ledger, updating the handoff, recording new decisions, risks and known issues, and naming the exact next task. Include failed and unrun tests, and identify the evidence needed to resume blocked work.
5. Use Not Started / In Progress / Blocked / Done in the roadmap. The progress ledger renders these as [ ], [~], [!] and [x]. Record deployment only after verifying the delivered artifact.
