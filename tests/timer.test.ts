import { deepStrictEqual, strictEqual, throws } from 'node:assert';
import { test } from 'node:test';
import { focusDurationPresets } from '../src/core/focus';
import { FocusTimer } from '../src/core/timer';

test('starts at 25:00, rounds up without moving the deadline on duplicate Start, and enters short break on expiry', () => {
  const timer = new FocusTimer({ generateRunId: () => 'run-1' });
  strictEqual(timer.advance('refresh', 0).snapshot.phase, 'Ready');
  strictEqual(timer.advance('start', 0).snapshot.displayText, '25:00');
  strictEqual(timer.advance('start', 999).snapshot.displayText, '25:00');
  strictEqual(timer.advance('refresh', 1000).snapshot.displayText, '24:59');

  const expired = timer.advance('start', 1_500_000);
  strictEqual(expired.completed, true);
  strictEqual(expired.completedFocus?.runId, 'run-1');
  strictEqual(expired.completedFocus?.durationMinutes, 25);
  strictEqual(expired.completedFocus?.completedPosition, 1);
  strictEqual(expired.completedFocus?.nextCyclePosition, 2);
  strictEqual(expired.snapshot.phase, 'Running');
  strictEqual(expired.snapshot.kind, 'ShortBreak');
  strictEqual(expired.snapshot.displayText, '05:00');
  strictEqual(expired.snapshot.cyclePosition, 1);
  strictEqual(expired.snapshot.nextCyclePosition, 2);
});

test('preserves fractional milliseconds across pause and resume and resets partial focus without credit', () => {
  const timer = new FocusTimer();
  timer.advance('start', 100, { task: { id: 't-1', title: 'Write tests' } });
  const pause = timer.advance('pause', 10_350.5).snapshot;
  strictEqual(pause.remainingMs, 1_489_749.5);
  strictEqual(pause.displayText, '24:50');
  deepStrictEqual(pause.activeTask, { id: 't-1', title: 'Write tests' });
  deepStrictEqual(timer.advance('pause', 70_350.5).snapshot, pause);

  const resumed = timer.advance('resume', 70_350.5).snapshot;
  strictEqual(resumed.remainingMs, pause.remainingMs);
  deepStrictEqual(resumed.activeTask, { id: 't-1', title: 'Write tests' });
  strictEqual(timer.advance('refresh', 71_350.5).snapshot.displayText, '24:49');

  const reset = timer.advance('reset', 71_400);
  strictEqual(reset.completed, false);
  strictEqual(reset.snapshot.phase, 'Ready');
  strictEqual(reset.snapshot.kind, 'Focus');
  strictEqual(reset.snapshot.displayText, '25:00');
  strictEqual(reset.snapshot.cyclePosition, 1);
  strictEqual(reset.snapshot.activeTask, null);
  deepStrictEqual(timer.advance('reset', 71_500).snapshot, reset.snapshot);
});

test('settles focus expiry once before Pause, supports break pause/resume/skip, and waits in Ready for manual start', () => {
  let seq = 0;
  const timer = new FocusTimer({ generateRunId: () => `run-${++seq}` });
  timer.advance('start', 0);

  // Pause arriving at exact focus expiry settles focus into short break without pausing the break
  const expired = timer.advance('pause', 1_500_000);
  strictEqual(expired.completed, true);
  strictEqual(expired.snapshot.kind, 'ShortBreak');
  strictEqual(expired.snapshot.phase, 'Running');
  strictEqual(expired.snapshot.displayText, '05:00');

  // Repeat refresh cannot re-emit completion
  strictEqual(timer.advance('refresh', 1_501_000).completed, false);

  // Pause and resume during break preserve fractional milliseconds
  const breakPaused = timer.advance('pause', 1_510_250.5).snapshot;
  strictEqual(breakPaused.kind, 'ShortBreak');
  strictEqual(breakPaused.phase, 'Paused');
  strictEqual(breakPaused.remainingMs, 289_749.5);
  strictEqual(timer.advance('resume', 1_520_250.5).snapshot.remainingMs, 289_749.5);

  // Skip break returns to Ready at cycle position 2 with no focus completion
  const skipped = timer.advance('skip-break', 1_521_000);
  strictEqual(skipped.completed, false);
  strictEqual(skipped.snapshot.phase, 'Ready');
  strictEqual(skipped.snapshot.kind, 'Focus');
  strictEqual(skipped.snapshot.cyclePosition, 2);
  strictEqual(skipped.snapshot.displayText, '25:00');

  // Manual start begins focus position 2
  const run2 = timer.advance('start', 1_522_000).snapshot;
  strictEqual(run2.phase, 'Running');
  strictEqual(run2.kind, 'Focus');
  strictEqual(run2.cyclePosition, 2);
});

test('supports all 10 duration presets in Ready, locks duration during active runs, and computes 4-session breaks', () => {
  const timer = new FocusTimer();
  for (const preset of focusDurationPresets) {
    const snap = timer.setDuration(preset, 0);
    strictEqual(snap.focusMinutes, preset);
    strictEqual(snap.configuredSeconds, preset * 60);
  }
  throws(() => timer.setDuration(12 as never, 0));

  // Mixed durations across one 4-session cycle: 5, 10, 25, 50 -> breaks 1, 2, 5, 30
  let now = 0;
  const plan: Array<{ minutes: 5 | 10 | 25 | 50; expectedBreak: number; expectedKind: 'ShortBreak' | 'LongBreak'; slot: 1 | 2 | 3 | 4; nextSlot: 1 | 2 | 3 | 4 }> = [
    { minutes: 5, expectedBreak: 1, expectedKind: 'ShortBreak', slot: 1, nextSlot: 2 },
    { minutes: 10, expectedBreak: 2, expectedKind: 'ShortBreak', slot: 2, nextSlot: 3 },
    { minutes: 25, expectedBreak: 5, expectedKind: 'ShortBreak', slot: 3, nextSlot: 4 },
    { minutes: 50, expectedBreak: 30, expectedKind: 'LongBreak', slot: 4, nextSlot: 1 },
  ];

  for (const step of plan) {
    timer.setDuration(step.minutes, now);
    const started = timer.advance('start', now).snapshot;
    strictEqual(started.cyclePosition, step.slot);

    // Duration is locked while running
    const locked = timer.setDuration(50, now + 1000);
    strictEqual(locked.focusMinutes, step.minutes);
    strictEqual(locked.configuredSeconds, step.minutes * 60);

    now += step.minutes * 60_000;
    const done = timer.advance('refresh', now);
    strictEqual(done.completed, true);
    strictEqual(done.snapshot.kind, step.expectedKind);
    strictEqual(done.snapshot.configuredSeconds, step.expectedBreak * 60);
    strictEqual(done.snapshot.cyclePosition, step.slot);
    strictEqual(done.snapshot.nextCyclePosition, step.nextSlot);

    // Let break expire naturally -> returns to Ready at nextSlot and waits for manual start
    now += step.expectedBreak * 60_000;
    const afterBreak = timer.advance('start', now);
    strictEqual(afterBreak.completed, false);
    strictEqual(afterBreak.breakCompleted, true);
    strictEqual(afterBreak.snapshot.phase, 'Ready');
    strictEqual(afterBreak.snapshot.kind, 'Focus');
    strictEqual(afterBreak.snapshot.cyclePosition, step.nextSlot);
  }
});

test('syncs renamed active task title without disturbing the running countdown', () => {
  const timer = new FocusTimer();
  timer.advance('start', 0, { task: { id: 'task-1', title: 'Old title' } });
  const updated = timer.syncTaskTitle('task-1', 'New title', 5_000);
  deepStrictEqual(updated?.activeTask, { id: 'task-1', title: 'New title' });
  strictEqual(updated?.remainingMs, 1_495_000);
  strictEqual(timer.syncTaskTitle('other-task', 'Ignored', 6_000), null);
});

test('detaches a deleted active task to standalone focus without disturbing the countdown', () => {
  const timer = new FocusTimer();
  timer.advance('start', 0, { task: { id: 'task-1', title: 'To delete' } });
  strictEqual(timer.detachTask('other-task', 4_000), null);
  const detached = timer.detachTask('task-1', 5_000);
  strictEqual(detached?.activeTask, null);
  strictEqual(detached?.phase, 'Running');
  strictEqual(detached?.remainingMs, 1_495_000);

  // Also works while paused
  timer.advance('reset', 6_000);
  timer.advance('start', 10_000, { task: { id: 'task-2', title: 'Paused task' } });
  timer.advance('pause', 20_000);
  const pausedDetached = timer.detachTask('task-2', 25_000);
  strictEqual(pausedDetached?.activeTask, null);
  strictEqual(pausedDetached?.phase, 'Paused');
  strictEqual(pausedDetached?.remainingMs, 1_490_000);
});
