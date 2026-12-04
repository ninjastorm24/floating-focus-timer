import { deepStrictEqual, strictEqual, throws } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { PlannerService } from '../src/main/planner';
import { DATABASE_FILENAME, FocusStore } from '../src/main/storage';

function withTempDir(run: (dir: string) => void): void {
  const dir = mkdtempSync(join(tmpdir(), 'floating-pomodoro-planner-'));
  try {
    run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('creates, edits, toggles and keeps unfinished tasks on their scheduled day across restarts', () => {
  withTempDir((dir) => {
    const dbPath = join(dir, DATABASE_FILENAME);
    const store = new FocusStore(dbPath, () => 1_000);
    const planner = new PlannerService(store);
    let taskId: string;
    try {
      const created = planner.createTask({
        title: '  Draft roadmap  ',
        plannedDate: '2026-12-07',
        estimatedPomodoros: 5,
      });
      taskId = created.id;
      strictEqual(created.title, 'Draft roadmap');
      strictEqual(created.estimatedPomodoros, 5);
      strictEqual(created.completed, false);
      strictEqual(created.completedSessions, 0);

      // Unfinished task stays on Monday; Tuesday is empty
      strictEqual(planner.listTasksByDate('2026-12-07').length, 1);
      deepStrictEqual(planner.listTasksByDate('2026-12-08'), []);

      // Reversible manual completion works at zero sessions
      const markedDone = planner.setTaskCompleted(taskId, true);
      strictEqual(markedDone.completed, true);
      const markedUndone = planner.setTaskCompleted(taskId, false);
      strictEqual(markedUndone.completed, false);

      // Edit title and estimate while keeping session count
      store.recordCompletedFocusRun({
        runId: 'run-a',
        taskId,
        completedAt: 2_000,
        completionDay: '2026-12-07',
        durationMinutes: 25,
      });
      const edited = planner.updateTask({
        id: taskId,
        title: 'Draft v2 roadmap',
        estimatedPomodoros: 1,
      });
      strictEqual(edited.title, 'Draft v2 roadmap');
      strictEqual(edited.estimatedPomodoros, 1);
      strictEqual(edited.completedSessions, 1);

      // Task may take more sessions than estimated
      store.recordCompletedFocusRun({
        runId: 'run-b',
        taskId,
        completedAt: 3_000,
        completionDay: '2026-12-07',
        durationMinutes: 25,
      });
      strictEqual(planner.listTasksByDate('2026-12-07')[0].completedSessions, 2);
    } finally {
      store.close();
    }

    const reopenedStore = new FocusStore(dbPath);
    const reopenedPlanner = new PlannerService(reopenedStore);
    try {
      const monday = reopenedPlanner.listTasksByDate('2026-12-07');
      strictEqual(monday.length, 1);
      strictEqual(monday[0].id, taskId);
      strictEqual(monday[0].title, 'Draft v2 roadmap');
      strictEqual(monday[0].estimatedPomodoros, 1);
      strictEqual(monday[0].completedSessions, 2);
      strictEqual(monday[0].completed, false);
      deepStrictEqual(reopenedPlanner.listTasksByDate('2026-12-08'), []);
    } finally {
      reopenedStore.close();
    }
  });
});

test('manual move carries estimate, status and completed count without shifting historical day totals', () => {
  const store = new FocusStore(':memory:', () => 5_000);
  const planner = new PlannerService(store);
  try {
    const task = planner.createTask({
      title: 'Prepare release notes',
      plannedDate: '2026-12-07',
      estimatedPomodoros: 5,
    });
    store.recordCompletedFocusRun({
      runId: 'move-run-1',
      taskId: task.id,
      completedAt: 6_000,
      completionDay: '2026-12-07',
      durationMinutes: 25,
    });
    store.recordCompletedFocusRun({
      runId: 'move-run-2',
      taskId: task.id,
      completedAt: 7_000,
      completionDay: '2026-12-07',
      durationMinutes: 25,
    });
    planner.setTaskCompleted(task.id, true);

    const moved = planner.moveTask(task.id, '2026-12-09');
    strictEqual(moved.plannedDate, '2026-12-09');
    strictEqual(moved.estimatedPomodoros, 5);
    strictEqual(moved.completed, true);
    strictEqual(moved.completedSessions, 2);

    deepStrictEqual(planner.listTasksByDate('2026-12-07'), []);
    strictEqual(planner.listTasksByDate('2026-12-09').length, 1);
    strictEqual(store.getDayHistory('2026-12-07').focusMinutes, 50);
    strictEqual(store.getDayHistory('2026-12-09').focusMinutes, 0);
  } finally {
    store.close();
  }
});

test('strictly validates planner IPC payloads and rejects malformed input', () => {
  const store = new FocusStore(':memory:');
  const planner = new PlannerService(store);
  try {
    const task = planner.createTask({
      title: 'Valid task',
      plannedDate: '2026-12-07',
      estimatedPomodoros: 2,
    });

    throws(() => planner.listTasksByDate('2026-02-30'));
    throws(() => planner.listTasksByDate(20261207));

    throws(() => planner.createTask(null));
    throws(() => planner.createTask({
      title: 'Extra key',
      plannedDate: '2026-12-07',
      estimatedPomodoros: 1,
      extra: true,
    }));
    throws(() => planner.createTask({
      title: '   ',
      plannedDate: '2026-12-07',
      estimatedPomodoros: 1,
    }));
    throws(() => planner.createTask({
      title: 'x'.repeat(101),
      plannedDate: '2026-12-07',
      estimatedPomodoros: 1,
    }));
    throws(() => planner.createTask({
      title: 'Fractional',
      plannedDate: '2026-12-07',
      estimatedPomodoros: 1.5,
    }));
    throws(() => planner.createTask({
      title: 'Too high',
      plannedDate: '2026-12-07',
      estimatedPomodoros: 1000,
    }));

    throws(() => planner.updateTask({ id: task.id, title: 'Missing estimate' }));
    throws(() => planner.updateTask({ id: 'unknown', title: 'Missing task', estimatedPomodoros: 1 }));
    throws(() => planner.moveTask('', '2026-12-08'));
    throws(() => planner.moveTask(task.id, 'not-a-date'));
    throws(() => planner.setTaskCompleted(task.id, 'yes'));
    throws(() => planner.setTaskCompleted('unknown', true));
    throws(() => planner.deleteTask(''));
    throws(() => planner.deleteTask(123));
    throws(() => planner.deleteTask('unknown'));

    const deleted = planner.deleteTask(task.id);
    strictEqual(deleted.id, task.id);
    deepStrictEqual(planner.listTasksByDate('2026-12-07'), []);

    // Manual task notes: create with/without note, multiline normalization, title-only preserve, clear, and bounds
    const withoutNote = planner.createTask({
      title: 'No note task',
      plannedDate: '2026-12-08',
      estimatedPomodoros: 1,
    });
    strictEqual(withoutNote.note, '');

    const withNote = planner.createTask({
      title: 'Manual noted task',
      note: '  First step\r\nSecond step  ',
      plannedDate: '2026-12-08',
      estimatedPomodoros: 2,
    });
    strictEqual(withNote.note, 'First step\nSecond step');

    const titleOnlyEdit = planner.updateTask({
      id: withNote.id,
      title: 'Manual noted task updated',
      estimatedPomodoros: 3,
    });
    strictEqual(titleOnlyEdit.note, 'First step\nSecond step');

    const clearedNote = planner.updateTask({
      id: withNote.id,
      title: 'Manual noted task updated',
      note: '',
      estimatedPomodoros: 3,
    });
    strictEqual(clearedNote.note, '');

    throws(() =>
      planner.createTask({
        title: 'Overlong note',
        note: 'a'.repeat(2001),
        plannedDate: '2026-12-08',
        estimatedPomodoros: 1,
      }),
    );
    throws(() =>
      planner.updateTask({
        id: withNote.id,
        title: 'Bad note type',
        note: 42 as unknown as string,
        estimatedPomodoros: 1,
      }),
    );
  } finally {
    store.close();
  }
});
