import { strictEqual } from 'node:assert';
import { test } from 'node:test';
import { defaultFocusSeconds } from '../src/core/focus';

test('the shell exposes the approved 25-minute focus duration', () => {
  strictEqual(defaultFocusSeconds, 1500);
});
