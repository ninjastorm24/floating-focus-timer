# Decision Log · v2

## DEC-022 · Second product version · 2026-12-02

The owner designated the daily task planner, task-linked Pomodoros and history as v2. Use the existing focus timer so a task has the same full and compact controls as standalone focus. Plan local SQLite storage for tasks and completed sessions because moving a planned task must preserve the dates on which work happened. The package version and release tag will be chosen at release time.

## DEC-023 · Focus duration and break cycle

The owner approved the interactive cycle for v2. Use ten duration presets and count four completed runs across tasks so changing work preserves break progress. Base each break on the run just finished so a 25-minute run earns five minutes, or fifteen on the fourth completion. Sum actual focus minutes independently of the Pomodoro count.

## DEC-024 · Separate Dev and Test tasks for v2 · 2026-12-02

The owner requested separating feature development (`Dev`) from verification and qualification (`Test`) tasks so progress on each track can be measured independently, while deferring remaining v1 qualification checks until after v2 feature development completes. Development tasks (`TASK-013`–`TASK-016`) include typecheck and unit tests; packaged integration, end-to-end journeys, and combined v1/v2 qualification live in `TASK-017`–`TASK-020`.

## DEC-025 · Use built-in `node:sqlite` (`DatabaseSync`) for local storage · 2026-12-02

Selected Node's built-in `node:sqlite` (`DatabaseSync`) instead of a third-party native addon (`better-sqlite3`). Both host Node `22.16.0` and Electron `45.5.0`'s embedded Node `24.22.3` ship `node:sqlite` with `STRICT` tables and WAL support, avoiding native C++ build dependencies, ABI rebuilds, and `asarUnpack` packaging complexity. Verified directly inside a packaged Windows x64 `app.asar` build during TASK-013.

## DEC-026 · v2 package version `0.2.0` · 2026-12-02

The owner selected `0.2.0` (release tag `v0.2.0`) as the package version for the v2 daily tasks, focus cycle, and History release.
