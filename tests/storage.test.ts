import { deepStrictEqual, strictEqual, throws } from 'node:assert';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { CURRENT_SCHEMA_VERSION, DATABASE_FILENAME, FocusStore } from '../src/main/storage';

function withTempDir(run: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'floating-pomodoro-storage-'));
  try {
    run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('initializes a fresh and v1-upgrade profile with empty planner and cycle position 1', () => {
  withTempDir((dir) => {
    // Simulate a pre-existing v1 userData folder with Electron profile files and no database yet.
    writeFileSync(join(dir, 'Preferences'), '{}', 'utf8');
    const dbPath = join(dir, DATABASE_FILENAME);
    const store = new FocusStore(dbPath, () => 1_700_000_000_000);
    try {
      strictEqual(store.getSchemaVersion(), CURRENT_SCHEMA_VERSION);
      deepStrictEqual(store.listTasksByDate('2026-12-02'), []);
      deepStrictEqual(store.listCompletedFocusRuns(), []);
      deepStrictEqual(store.getCycleState(), {
        nextCyclePosition: 1,
        updatedAt: 1_700_000_000_000,
      });
    } finally {
      store.close();
    }
  });
});

test('creates, edits, toggles, moves and validates tasks across restarts', () => {
  withTempDir((dir) => {
    const dbPath = join(dir, DATABASE_FILENAME);
    let clock = 1_000;
    const store = new FocusStore(dbPath, () => ++clock);
    let taskId: string;
    try {
      const created = store.createTask({
        title: '  Draft proposal  ',
        plannedDate: '2026-12-07',
        estimatedPomodoros: 5,
      });
      taskId = created.id;
      strictEqual(created.title, 'Draft proposal');
      strictEqual(created.plannedDate, '2026-12-07');
      strictEqual(created.estimatedPomodoros, 5);
      strictEqual(created.completed, false);
      strictEqual(created.completedSessions, 0);

      const edited = store.updateTask({
        id: taskId,
        title: 'Finalize proposal',
        estimatedPomodoros: 4,
      });
      strictEqual(edited.title, 'Finalize proposal');
      strictEqual(edited.estimatedPomodoros, 4);

      const finished = store.setTaskCompleted(taskId, true);
      strictEqual(finished.completed, true);
      const reopened = store.setTaskCompleted(taskId, false);
      strictEqual(reopened.completed, false);

      const moved = store.moveTask(taskId, '2026-12-09');
      strictEqual(moved.plannedDate, '2026-12-09');
      deepStrictEqual(store.listTasksByDate('2026-12-07'), []);
      strictEqual(store.listTasksByDate('2026-12-09').length, 1);

      throws(() => store.createTask({ title: '   ', plannedDate: '2026-12-07', estimatedPomodoros: 1 }));
      throws(() => store.createTask({ title: 'Bad estimate', plannedDate: '2026-12-07', estimatedPomodoros: 0 }));
      throws(() => store.createTask({ title: 'Bad date', plannedDate: '2026-02-31', estimatedPomodoros: 1 }));
      throws(() => store.moveTask('missing-id', '2026-12-09'));
    } finally {
      store.close();
    }

    const reopenedStore = new FocusStore(dbPath);
    try {
      const restored = reopenedStore.getTask(taskId);
      strictEqual(restored?.title, 'Finalize proposal');
      strictEqual(restored?.plannedDate, '2026-12-09');
      strictEqual(restored?.estimatedPomodoros, 4);
      strictEqual(restored?.completed, false);
    } finally {
      reopenedStore.close();
    }
  });
});

test('commits focus runs and cycle position atomically, enforces runId idempotency, and persists across restarts', () => {
  withTempDir((dir) => {
    const dbPath = join(dir, DATABASE_FILENAME);
    const store = new FocusStore(dbPath, () => 10_000);
    let taskAId: string;
    try {
      const taskA = store.createTask({
        title: 'Task A',
        plannedDate: '2026-12-07',
        estimatedPomodoros: 3,
      });
      taskAId = taskA.id;

      // Run 1: task A, 5 min -> slot 1, next slot 2
      const r1 = store.recordCompletedFocusRun({
        runId: 'run-1',
        taskId: taskA.id,
        completedAt: 11_000,
        completionDay: '2026-12-07',
        durationMinutes: 5,
      });
      strictEqual(r1.recorded, true);
      strictEqual(r1.completedPosition, 1);
      strictEqual(r1.nextCyclePosition, 2);

      // Duplicate retry of run-1 must not add credit or advance cycle
      const duplicate = store.recordCompletedFocusRun({
        runId: 'run-1',
        taskId: taskA.id,
        completedAt: 11_500,
        completionDay: '2026-12-07',
        durationMinutes: 5,
      });
      strictEqual(duplicate.recorded, false);
      strictEqual(duplicate.completedPosition, 1);
      strictEqual(duplicate.nextCyclePosition, 2);
      strictEqual(store.getTask(taskA.id)?.completedSessions, 1);

      // Run 2: standalone focus, 10 min -> slot 2, next slot 3
      const r2 = store.recordCompletedFocusRun({
        runId: 'run-2',
        taskId: null,
        completedAt: 12_000,
        completionDay: '2026-12-07',
        durationMinutes: 10,
      });
      strictEqual(r2.recorded, true);
      strictEqual(r2.completedPosition, 2);
      strictEqual(r2.nextCyclePosition, 3);

      // Invalid foreign key rolls back transaction without moving cycle position
      throws(() =>
        store.recordCompletedFocusRun({
          runId: 'run-bad-fk',
          taskId: 'nonexistent-task',
          completedAt: 12_500,
          completionDay: '2026-12-07',
          durationMinutes: 25,
        }),
      );
      strictEqual(store.getCycleState().nextCyclePosition, 3);

      // Run 3: task A, 25 min -> slot 3, next slot 4
      const r3 = store.recordCompletedFocusRun({
        runId: 'run-3',
        taskId: taskA.id,
        completedAt: 13_000,
        completionDay: '2026-12-07',
        durationMinutes: 25,
      });
      strictEqual(r3.completedPosition, 3);
      strictEqual(r3.nextCyclePosition, 4);

      // Late duplicate of run-1 still leaves nextCyclePosition untouched at 4
      const lateDup = store.recordCompletedFocusRun({
        runId: 'run-1',
        taskId: taskA.id,
        completedAt: 13_500,
        completionDay: '2026-12-07',
        durationMinutes: 5,
      });
      strictEqual(lateDup.recorded, false);
      strictEqual(lateDup.nextCyclePosition, 4);
    } finally {
      store.close();
    }

    // Reopen database and finish slot 4 -> wraps cleanly back to 1
    const reopened = new FocusStore(dbPath);
    try {
      strictEqual(reopened.getCycleState().nextCyclePosition, 4);
      const r4 = reopened.recordCompletedFocusRun({
        runId: 'run-4',
        taskId: taskAId,
        completedAt: 14_000,
        completionDay: '2026-12-07',
        durationMinutes: 50,
      });
      strictEqual(r4.recorded, true);
      strictEqual(r4.completedPosition, 4);
      strictEqual(r4.nextCyclePosition, 1);

      // Mixed durations 5 + 10 + 25 + 50 = 90 focus minutes across 4 sessions
      const history = reopened.getDayHistory('2026-12-07');
      strictEqual(history.sessionCount, 4);
      strictEqual(history.focusMinutes, 90);
      strictEqual(reopened.getTask(taskAId)?.completedSessions, 3);
    } finally {
      reopened.close();
    }
  });
});

test('preserves historical day totals and per-task focus minutes after moving a task and changing status', () => {
  withTempDir((dir) => {
    const dbPath = join(dir, DATABASE_FILENAME);
    const store = new FocusStore(dbPath, () => 20_000);
    let taskId: string;
    try {
      const task = store.createTask({
        title: 'Write v2 architecture notes',
        plannedDate: '2026-12-07',
        estimatedPomodoros: 5,
      });
      taskId = task.id;

      // Two 25-minute sessions on Monday (50 min)
      store.recordCompletedFocusRun({
        runId: 'mon-1',
        taskId,
        completedAt: 21_000,
        completionDay: '2026-12-07',
        durationMinutes: 25,
      });
      store.recordCompletedFocusRun({
        runId: 'mon-2',
        taskId,
        completedAt: 22_000,
        completionDay: '2026-12-07',
        durationMinutes: 25,
      });

      // Move task to Wednesday and complete three more 25-minute sessions (75 min)
      store.moveTask(taskId, '2026-12-09');
      store.recordCompletedFocusRun({
        runId: 'wed-1',
        taskId,
        completedAt: 23_000,
        completionDay: '2026-12-09',
        durationMinutes: 25,
      });
      store.recordCompletedFocusRun({
        runId: 'wed-2',
        taskId,
        completedAt: 24_000,
        completionDay: '2026-12-09',
        durationMinutes: 25,
      });
      store.recordCompletedFocusRun({
        runId: 'wed-3',
        taskId,
        completedAt: 25_000,
        completionDay: '2026-12-09',
        durationMinutes: 25,
      });

      store.setTaskCompleted(taskId, true);
    } finally {
      store.close();
    }

    const reopened = new FocusStore(dbPath);
    try {
      const restored = reopened.getTask(taskId);
      strictEqual(restored?.completedSessions, 5);
      strictEqual(restored?.estimatedPomodoros, 5);
      strictEqual(restored?.completed, true);
      strictEqual(restored?.plannedDate, '2026-12-09');

      const week = reopened.getWeeklyHistory('2026-12-09');
      strictEqual(week.weekStart, '2026-12-07');
      strictEqual(week.weekEnd, '2026-12-13');
      deepStrictEqual(
        week.days.map((d) => ({ date: d.date, sessions: d.sessionCount, minutes: d.focusMinutes })),
        [
          { date: '2026-12-07', sessions: 2, minutes: 50 },
          { date: '2026-12-08', sessions: 0, minutes: 0 },
          { date: '2026-12-09', sessions: 3, minutes: 75 },
          { date: '2026-12-10', sessions: 0, minutes: 0 },
          { date: '2026-12-11', sessions: 0, minutes: 0 },
          { date: '2026-12-12', sessions: 0, minutes: 0 },
          { date: '2026-12-13', sessions: 0, minutes: 0 },
        ],
      );
      strictEqual(week.selectedDay.sessionCount, 3);
      strictEqual(week.selectedDay.focusMinutes, 75);
      deepStrictEqual(week.selectedDay.tasks, [
        {
          taskId,
          taskTitle: 'Write v2 architecture notes',
          sessionCount: 3,
          focusMinutes: 75,
        },
      ]);

      const monday = reopened.getDayHistory('2026-12-07');
      strictEqual(monday.sessionCount, 2);
      strictEqual(monday.focusMinutes, 50);

      const emptyDay = reopened.getDayHistory('2026-12-08');
      strictEqual(emptyDay.sessionCount, 0);
      strictEqual(emptyDay.focusMinutes, 0);
      deepStrictEqual(emptyDay.tasks, []);
    } finally {
      reopened.close();
    }
  });
});

test('deletes a task while preserving completed focus history, captured title, and standalone separation across restarts', () => {
  withTempDir((dir) => {
    const dbPath = join(dir, DATABASE_FILENAME);
    const store = new FocusStore(dbPath, () => 30_000);
    try {
      const task = store.createTask({
        title: 'Audit release notes',
        plannedDate: '2026-12-07',
        estimatedPomodoros: 3,
      });
      const keepTask = store.createTask({
        title: 'Keep me',
        plannedDate: '2026-12-07',
        estimatedPomodoros: 1,
      });

      store.recordCompletedFocusRun({
        runId: 'del-run-1',
        taskId: task.id,
        completedAt: 31_000,
        completionDay: '2026-12-07',
        durationMinutes: 25,
      });
      store.recordCompletedFocusRun({
        runId: 'del-run-2',
        taskId: null,
        completedAt: 32_000,
        completionDay: '2026-12-07',
        durationMinutes: 15,
      });
      store.setTaskCompleted(task.id, true);

      const deleted = store.deleteTask(task.id);
      strictEqual(deleted.id, task.id);
      strictEqual(deleted.title, 'Audit release notes');
      strictEqual(deleted.completedSessions, 1);
      strictEqual(store.getTask(task.id), null);
      deepStrictEqual(store.listTasksByDate('2026-12-07').map((t) => t.id), [keepTask.id]);
      throws(() => store.deleteTask(task.id), /Task not found/);
      throws(() => store.deleteTask('   '));
    } finally {
      store.close();
    }

    const reopened = new FocusStore(dbPath);
    try {
      const day = reopened.getDayHistory('2026-12-07');
      strictEqual(day.sessionCount, 2);
      strictEqual(day.focusMinutes, 40);
      deepStrictEqual(day.tasks, [
        { taskId: null, taskTitle: 'Audit release notes', sessionCount: 1, focusMinutes: 25 },
        { taskId: null, taskTitle: null, sessionCount: 1, focusMinutes: 15 },
      ]);

      const metrics = reopened.getDashboardMetrics('2026-12-07');
      strictEqual(metrics.focusMinutes, 40);
      strictEqual(metrics.sessionCount, 2);
      strictEqual(metrics.totalTasks, 1);
      strictEqual(metrics.completedTasks, 0);
      strictEqual(metrics.currentStreakDays, 1);
    } finally {
      reopened.close();
    }
  });
});

test('migrates a schema v1 database cleanly to v2 and preserves deleted task titles in History', () => {
  withTempDir((dir) => {
    const dbPath = join(dir, DATABASE_FILENAME);
    const v1Db = new DatabaseSync(dbPath);
    v1Db.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE tasks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        planned_date TEXT NOT NULL,
        estimated_pomodoros INTEGER NOT NULL,
        completed INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE focus_sessions (
        run_id TEXT PRIMARY KEY,
        task_id TEXT NULL REFERENCES tasks(id),
        completed_at INTEGER NOT NULL,
        completion_day TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL,
        cycle_position INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE cycle_state (
        id INTEGER PRIMARY KEY CHECK(id = 1),
        next_cycle_position INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;
      INSERT INTO tasks VALUES ('t-v1', 'Legacy task', '2026-12-01', 2, 0, 100, 100);
      INSERT INTO focus_sessions VALUES ('r-v1', 't-v1', 200, '2026-12-01', 25, 1);
      INSERT INTO cycle_state VALUES (1, 2, 200);
      PRAGMA user_version = 1;
    `);
    v1Db.close();

    const store = new FocusStore(dbPath);
    try {
      strictEqual(store.getSchemaVersion(), CURRENT_SCHEMA_VERSION);
      strictEqual(store.getTask('t-v1')?.completedSessions, 1);
      store.deleteTask('t-v1');
      strictEqual(store.getTask('t-v1'), null);
      const history = store.getDayHistory('2026-12-01');
      strictEqual(history.focusMinutes, 25);
      deepStrictEqual(history.tasks, [
        { taskId: null, taskTitle: 'Legacy task', sessionCount: 1, focusMinutes: 25 },
      ]);
    } finally {
      store.close();
    }
  });
});

test('refuses to open a database created by a newer unsupported schema version', () => {
  withTempDir((dir) => {
    const dbPath = join(dir, DATABASE_FILENAME);
    const futureDb = new DatabaseSync(dbPath);
    futureDb.exec(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION + 1}`);
    futureDb.close();

    throws(() => new FocusStore(dbPath), /Unsupported database schema version/);
  });
});
