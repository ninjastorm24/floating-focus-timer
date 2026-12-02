import { deepStrictEqual, strictEqual, throws } from 'node:assert';
import { test } from 'node:test';
import { PlannerService } from '../src/main/planner';
import { TimerSession } from '../src/main/session';
import { FocusStore } from '../src/main/storage';

test('returns zero totals for an empty week across Monday-to-Sunday boundaries including year rollover', () => {
  const store = new FocusStore(':memory:');
  const planner = new PlannerService(store);
  try {
    // 2026-12-31 is a Thursday -> Mon 2026-12-28 through Sun 2027-01-03
    const week = planner.getWeeklyHistory('2026-12-31');
    strictEqual(week.weekStart, '2026-12-28');
    strictEqual(week.weekEnd, '2027-01-03');
    strictEqual(week.days.length, 7);
    for (const day of week.days) {
      strictEqual(day.sessionCount, 0);
      strictEqual(day.focusMinutes, 0);
    }
    strictEqual(week.selectedDay.date, '2026-12-31');
    strictEqual(week.selectedDay.sessionCount, 0);
    strictEqual(week.selectedDay.focusMinutes, 0);
    deepStrictEqual(week.selectedDay.tasks, []);

    throws(() => planner.getWeeklyHistory('2026-02-30'));
    throws(() => planner.getWeeklyHistory(null));
  } finally {
    store.close();
  }
});

test('reports actual focus minutes per day excluding breaks and preserves credit across task moves and status changes', () => {
  const store = new FocusStore(':memory:', () => 1_000);
  const planner = new PlannerService(store);
  try {
    const taskA = planner.createTask({
      title: 'Draft v2 spec',
      plannedDate: '2026-12-07',
      estimatedPomodoros: 5,
    });
    const taskB = planner.createTask({
      title: 'Review SQLite queries',
      plannedDate: '2026-12-07',
      estimatedPomodoros: 2,
    });

    // Run actual TimerSession completions (with breaks!) across Monday and Wednesday
    let elapsed = 0;
    let currentWall = new Date(2026, 11, 7, 9, 0, 0).getTime(); // Mon 2026-12-07
    const session = new TimerSession(() => elapsed, () => () => {}, {
      store,
      wallNow: () => currentWall,
    });

    // Monday: 25 min on taskA + 5 min break (must NOT count in history)
    session.setDuration(25);
    session.dispatch('start', { task: { id: taskA.id, title: taskA.title } });
    elapsed += 25 * 60_000;
    currentWall += 25 * 60_000;
    strictEqual(session.dispatch('refresh').kind, 'ShortBreak');
    // Let short break expire completely -> adds 0 focus minutes
    elapsed += 5 * 60_000;
    currentWall += 5 * 60_000;
    strictEqual(session.dispatch('refresh').phase, 'Ready');

    // Monday: 25 min on taskA + skip short break
    session.dispatch('start', { task: { id: taskA.id, title: taskA.title } });
    elapsed += 25 * 60_000;
    currentWall += 25 * 60_000;
    strictEqual(session.dispatch('refresh').kind, 'ShortBreak');
    session.dispatch('skip-break');

    // Monday: 10 min standalone focus -> enters short break, skip
    session.setDuration(10);
    session.dispatch('start', { task: null });
    elapsed += 10 * 60_000;
    currentWall += 10 * 60_000;
    strictEqual(session.dispatch('refresh').kind, 'ShortBreak');
    session.dispatch('skip-break');

    // Move taskA to Wednesday and mark it finished, then reopen and run 50 min (4th run -> 30-min long break!)
    planner.moveTask(taskA.id, '2026-12-09');
    planner.setTaskCompleted(taskA.id, true);
    planner.setTaskCompleted(taskA.id, false);

    currentWall = new Date(2026, 11, 9, 10, 0, 0).getTime(); // Wed 2026-12-09
    session.setDuration(50);
    session.dispatch('start', { task: { id: taskA.id, title: taskA.title } });
    elapsed += 50 * 60_000;
    currentWall += 50 * 60_000;
    const longBreak = session.dispatch('refresh');
    strictEqual(longBreak.kind, 'LongBreak');
    strictEqual(longBreak.configuredSeconds, 30 * 60);
    // Let 30-min long break expire -> adds 0 focus minutes
    elapsed += 30 * 60_000;
    currentWall += 30 * 60_000;
    strictEqual(session.dispatch('refresh').phase, 'Ready');

    // Wednesday: 25 min on taskB
    session.setDuration(25);
    session.dispatch('start', { task: { id: taskB.id, title: taskB.title } });
    elapsed += 25 * 60_000;
    currentWall += 25 * 60_000;
    session.dispatch('refresh');
    session.dispatch('skip-break');

    // Mark taskA finished after Wednesday work
    planner.setTaskCompleted(taskA.id, true);
    session.dispose();

    // Verify Monday history retained 50m taskA + 10m standalone = 60m (3 sessions), excluding breaks
    const monWeek = planner.getWeeklyHistory('2026-12-07');
    strictEqual(monWeek.weekStart, '2026-12-07');
    strictEqual(monWeek.weekEnd, '2026-12-13');
    strictEqual(monWeek.selectedDay.sessionCount, 3);
    strictEqual(monWeek.selectedDay.focusMinutes, 60);
    deepStrictEqual(monWeek.selectedDay.tasks, [
      { taskId: taskA.id, taskTitle: 'Draft v2 spec', sessionCount: 2, focusMinutes: 50 },
      { taskId: null, taskTitle: null, sessionCount: 1, focusMinutes: 10 },
    ]);

    // Verify Wednesday history has 50m taskA + 25m taskB = 75m (2 sessions), excluding the 30-min long break
    const wedWeek = planner.getWeeklyHistory('2026-12-09');
    strictEqual(wedWeek.selectedDay.sessionCount, 2);
    strictEqual(wedWeek.selectedDay.focusMinutes, 75);
    deepStrictEqual(wedWeek.selectedDay.tasks, [
      { taskId: taskA.id, taskTitle: 'Draft v2 spec', sessionCount: 1, focusMinutes: 50 },
      { taskId: taskB.id, taskTitle: 'Review SQLite queries', sessionCount: 1, focusMinutes: 25 },
    ]);

    // Verify Tuesday (empty day) shows 0 sessions and 0 minutes
    const tueWeek = planner.getWeeklyHistory('2026-12-08');
    strictEqual(tueWeek.selectedDay.sessionCount, 0);
    strictEqual(tueWeek.selectedDay.focusMinutes, 0);
    deepStrictEqual(tueWeek.selectedDay.tasks, []);

    // Verify previous week has 0 across all 7 days
    const prevWeek = planner.getWeeklyHistory('2026-12-02');
    strictEqual(prevWeek.weekStart, '2026-11-30');
    strictEqual(prevWeek.weekEnd, '2026-12-06');
    for (const day of prevWeek.days) {
      strictEqual(day.sessionCount, 0);
      strictEqual(day.focusMinutes, 0);
    }
  } finally {
    store.close();
  }
});
