import { deepStrictEqual, strictEqual } from 'node:assert';
import { test } from 'node:test';
import {
  breakMinutesForRun,
  defaultFocusMinutes,
  defaultFocusSeconds,
  focusDurationPresets,
  getWeekDates,
  isValidFocusDurationMinutes,
  isValidLocalDate,
  nextCyclePosition,
} from '../src/core/focus';

test('the shell exposes the approved 25-minute focus duration', () => {
  strictEqual(defaultFocusMinutes, 25);
  strictEqual(defaultFocusSeconds, 1500);
});

test('duration presets and break durations follow the four-session cycle rules', () => {
  deepStrictEqual([...focusDurationPresets], [5, 10, 15, 20, 25, 30, 35, 40, 45, 50]);
  strictEqual(isValidFocusDurationMinutes(25), true);
  strictEqual(isValidFocusDurationMinutes(5), true);
  strictEqual(isValidFocusDurationMinutes(50), true);
  strictEqual(isValidFocusDurationMinutes(0), false);
  strictEqual(isValidFocusDurationMinutes(12), false);
  strictEqual(isValidFocusDurationMinutes(55), false);

  strictEqual(breakMinutesForRun(25, 1), 5);
  strictEqual(breakMinutesForRun(25, 2), 5);
  strictEqual(breakMinutesForRun(25, 3), 5);
  strictEqual(breakMinutesForRun(25, 4), 15);

  strictEqual(breakMinutesForRun(5, 1), 1);
  strictEqual(breakMinutesForRun(5, 4), 3);

  strictEqual(breakMinutesForRun(10, 2), 2);
  strictEqual(breakMinutesForRun(50, 4), 30);

  strictEqual(nextCyclePosition(1), 2);
  strictEqual(nextCyclePosition(2), 3);
  strictEqual(nextCyclePosition(3), 4);
  strictEqual(nextCyclePosition(4), 1);
});

test('local date validation and Monday-to-Sunday week calculation handle boundaries', () => {
  strictEqual(isValidLocalDate('2026-12-02'), true);
  strictEqual(isValidLocalDate('2024-02-29'), true);
  strictEqual(isValidLocalDate('2026-02-29'), false);
  strictEqual(isValidLocalDate('2026-13-01'), false);
  strictEqual(isValidLocalDate('not-a-date'), false);

  deepStrictEqual(getWeekDates('2026-12-02'), [
    '2026-11-30',
    '2026-12-01',
    '2026-12-02',
    '2026-12-03',
    '2026-12-04',
    '2026-12-05',
    '2026-12-06',
  ]);
  deepStrictEqual(getWeekDates('2026-12-06'), [
    '2026-11-30',
    '2026-12-01',
    '2026-12-02',
    '2026-12-03',
    '2026-12-04',
    '2026-12-05',
    '2026-12-06',
  ]);
});
