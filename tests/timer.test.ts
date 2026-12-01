import { deepStrictEqual, strictEqual } from 'node:assert';
import { test } from 'node:test';
import { FocusTimer } from '../src/core/timer';

test('starts at 25:00 and rounds up without moving the deadline on duplicate Start', () => {
  const timer = new FocusTimer();
  strictEqual(timer.advance('refresh', 0).snapshot.phase, 'Ready');
  strictEqual(timer.advance('start', 0).snapshot.displayText, '25:00');
  strictEqual(timer.advance('start', 999).snapshot.displayText, '25:00');
  strictEqual(timer.advance('refresh', 1000).snapshot.displayText, '24:59');
  strictEqual(timer.advance('start', 1_500_000).snapshot.phase, 'Complete');
});

test('preserves fractional milliseconds across pause and resume and resets idempotently', () => {
  const timer = new FocusTimer();
  timer.advance('start', 100);
  const pause = timer.advance('pause', 10_350.5).snapshot;
  strictEqual(pause.remainingMs, 1_489_749.5);
  strictEqual(pause.displayText, '24:50');
  deepStrictEqual(timer.advance('pause', 70_350.5).snapshot, pause);
  strictEqual(timer.advance('resume', 70_350.5).snapshot.remainingMs, pause.remainingMs);
  strictEqual(timer.advance('refresh', 71_350.5).snapshot.displayText, '24:49');
  const reset = timer.advance('reset', 71_400).snapshot;
  strictEqual(reset.phase, 'Ready');
  strictEqual(reset.displayText, '25:00');
  deepStrictEqual(timer.advance('reset', 71_500).snapshot, reset);
});

test('settles expiry once before Pause and supports a fresh run after completion', () => {
  const timer = new FocusTimer();
  timer.advance('start', 0);
  const expired = timer.advance('pause', 1_500_000);
  strictEqual(expired.completed, true);
  strictEqual(expired.snapshot.phase, 'Complete');
  strictEqual(expired.snapshot.displayText, '00:00');
  strictEqual(expired.snapshot.remainingMs, 0);
  strictEqual(timer.advance('refresh', 1_501_000).completed, false);
  strictEqual(timer.advance('start', 1_502_000).snapshot.displayText, '25:00');
  strictEqual(timer.advance('refresh', 3_002_000).completed, true);
});
