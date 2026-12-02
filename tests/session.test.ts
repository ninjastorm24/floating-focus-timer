import { deepStrictEqual, strictEqual, throws } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { TimerSession } from '../src/main/session';
import { DATABASE_FILENAME, FocusStore } from '../src/main/storage';

function fakeSchedule() {
  const active = new Set<() => void>();
  return {
    active,
    schedule(refresh: () => void) {
      active.add(refresh);
      return () => { active.delete(refresh); };
    },
    tick() {
      for (const refresh of active) refresh();
    },
  };
}

test('publishes display changes and catches up after a 90-second refresh gap', (t) => {
  const scheduler = fakeSchedule();
  let now = 0;
  const session = new TimerSession(() => now, scheduler.schedule);
  t.after(() => session.dispose());
  const snapshots: string[] = [];
  session.onSnapshot((snapshot) => snapshots.push(snapshot.displayText));
  session.dispatch('start');

  now = 250;
  scheduler.tick();
  now = 90_250;
  scheduler.tick();
  deepStrictEqual(snapshots, ['25:00', '23:30']);
});

test('starts one refresh, runs through break, stops in Ready and emits focus completion once', (t) => {
  const scheduler = fakeSchedule();
  let now = 0;
  const session = new TimerSession(() => now, scheduler.schedule);
  t.after(() => session.dispose());
  let completions = 0;
  session.onComplete(() => completions++);
  strictEqual(scheduler.active.size, 0);
  session.dispatch('start');
  session.dispatch('start');
  strictEqual(scheduler.active.size, 1);
  session.dispatch('pause');
  strictEqual(scheduler.active.size, 0);
  session.dispatch('resume');
  strictEqual(scheduler.active.size, 1);

  // Focus expires -> immediately enters 5-min short break, still ticking
  now = 1_500_001;
  scheduler.tick();
  strictEqual(scheduler.active.size, 1);
  const inBreak = session.dispatch('refresh');
  strictEqual(inBreak.kind, 'ShortBreak');
  strictEqual(inBreak.phase, 'Running');
  strictEqual(completions, 1);

  // Break expires -> stops ticking and returns to Ready at slot 2
  now += 300_001;
  scheduler.tick();
  strictEqual(scheduler.active.size, 0);
  const ready = session.dispatch('refresh');
  strictEqual(ready.phase, 'Ready');
  strictEqual(ready.kind, 'Focus');
  strictEqual(ready.cyclePosition, 2);
  strictEqual(completions, 1);
});

test('ignores queued callbacks after reset, restart and disposal', () => {
  const scheduler = fakeSchedule();
  let samples = 0;
  const session = new TimerSession(() => {
    samples++;
    return 0;
  }, scheduler.schedule);
  session.dispatch('start');
  const queued = [...scheduler.active][0];
  session.dispatch('reset');
  queued();
  strictEqual(samples, 2);
  strictEqual(scheduler.active.size, 0);
  session.dispatch('start');
  queued();
  strictEqual(samples, 3);
  const nextQueued = [...scheduler.active][0];
  session.dispose();
  nextQueued();
  strictEqual(samples, 3);
  strictEqual(scheduler.active.size, 0);
  throws(() => session.dispatch('refresh'), /disposed/);
});

test('persists task and standalone completions atomically with cycle position across restarts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'floating-pomodoro-session-'));
  try {
    const dbPath = join(dir, DATABASE_FILENAME);
    const store = new FocusStore(dbPath, () => 1_000);
    const taskA = store.createTask({
      title: 'Implement task timer',
      plannedDate: '2026-12-07',
      estimatedPomodoros: 3,
    });

    const scheduler = fakeSchedule();
    let elapsed = 0;
    const wallTime = new Date(2026, 11, 7, 10, 0, 0).getTime();
    const session = new TimerSession(() => elapsed, scheduler.schedule, {
      store,
      wallNow: () => wallTime + elapsed,
    });

    // Partial focus reset records zero sessions and keeps cycle position 1
    session.setDuration(5);
    session.dispatch('start', { task: { id: taskA.id, title: taskA.title } });
    elapsed += 60_000;
    session.dispatch('reset');
    strictEqual(store.getTask(taskA.id)?.completedSessions, 0);
    strictEqual(store.getCycleState().nextCyclePosition, 1);

    // Complete Run 1 (5 min, task A) -> enters 1-min short break, persists position 2 & 1 session, task stays unfinished
    session.dispatch('start', { task: { id: taskA.id, title: taskA.title } });
    elapsed += 5 * 60_000;
    const break1 = session.dispatch('refresh');
    strictEqual(break1.kind, 'ShortBreak');
    strictEqual(break1.configuredSeconds, 60);
    strictEqual(store.getTask(taskA.id)?.completedSessions, 1);
    strictEqual(store.getTask(taskA.id)?.completed, false);
    strictEqual(store.getCycleState().nextCyclePosition, 2);

    // Skip break -> Ready at slot 2, no extra session credit
    session.dispatch('skip-break');
    strictEqual(store.listCompletedFocusRuns().length, 1);

    // Complete Run 2 (10 min, standalone) -> enters 2-min short break, persists position 3
    session.setDuration(10);
    session.dispatch('start', { task: null });
    elapsed += 10 * 60_000;
    const break2 = session.dispatch('refresh');
    strictEqual(break2.kind, 'ShortBreak');
    strictEqual(break2.configuredSeconds, 120);
    strictEqual(store.getCycleState().nextCyclePosition, 3);
    strictEqual(store.listCompletedFocusRuns().length, 2);

    // Simulate closing app during a live break and relaunching -> Ready at stored next position (3)
    session.dispose();
    store.close();

    const reopenedStore = new FocusStore(dbPath);
    const relaunched = new TimerSession(() => elapsed, scheduler.schedule, {
      store: reopenedStore,
      wallNow: () => wallTime + elapsed,
    });
    try {
      const snap = relaunched.dispatch('refresh');
      strictEqual(snap.phase, 'Ready');
      strictEqual(snap.kind, 'Focus');
      strictEqual(snap.cyclePosition, 3);
      strictEqual(reopenedStore.getDayHistory('2026-12-07').focusMinutes, 15);
      strictEqual(reopenedStore.getDayHistory('2026-12-07').sessionCount, 2);
      strictEqual(reopenedStore.getTask(taskA.id)?.completedSessions, 1);
    } finally {
      relaunched.dispose();
      reopenedStore.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
