import { deepStrictEqual, strictEqual, throws } from 'node:assert';
import { test } from 'node:test';
import { TimerSession } from '../src/main/session';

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

test('starts one refresh, stops while inactive and emits completion once', (t) => {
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
  now = 1_500_001;
  scheduler.tick();
  strictEqual(scheduler.active.size, 0);
  strictEqual(session.dispatch('refresh').phase, 'Complete');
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
