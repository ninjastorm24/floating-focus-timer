import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildClosePromptState,
  CloseGuard,
  needsCloseConfirmation,
} from '../src/main/close-guard';
import { TimerSession } from '../src/main/session';
import { FocusStore } from '../src/main/storage';
import type { ClosePromptState } from '../src/shared/timer-api';

function fakeSchedule() {
  const active = new Set<() => void>();
  return {
    schedule(refresh: () => void) {
      active.add(refresh);
      return () => { active.delete(refresh); };
    },
    tick() {
      for (const refresh of active) refresh();
    },
  };
}

test('Ready state closes immediately without confirmation', () => {
  const scheduler = fakeSchedule();
  const session = new TimerSession(() => 0, scheduler.schedule);
  const sentPrompts: Array<ClosePromptState | null> = [];
  let nativeCalls = 0;
  let performCloseCalls = 0;

  const guard = new CloseGuard(session, {
    canPromptInFullWindow: () => true,
    sendFullPrompt: (prompt) => sentPrompts.push(prompt),
    showNativeConfirm: async () => {
      nativeCalls++;
      return false;
    },
    performClose: () => { performCloseCalls++; },
  });

  try {
    assert.equal(needsCloseConfirmation(session.dispatch('refresh')), false);
    let prevented = false;
    const allowed = guard.handleCloseAttempt(() => { prevented = true; });
    assert.equal(allowed, true);
    assert.equal(prevented, false);
    assert.equal(sentPrompts.length, 0);
    assert.equal(nativeCalls, 0);
    assert.equal(performCloseCalls, 0);
    assert.equal(guard.isPromptPending(), false);
  } finally {
    guard.dispose();
    session.dispose();
  }
});

test('Running and paused focus sessions prompt in full window, update live, support cancel/confirm, and preserve history copy', () => {
  const scheduler = fakeSchedule();
  let nowMs = 0;
  const session = new TimerSession(() => nowMs, scheduler.schedule);
  const sentPrompts: Array<ClosePromptState | null> = [];
  let performCloseCalls = 0;

  const guard = new CloseGuard(session, {
    canPromptInFullWindow: () => true,
    sendFullPrompt: (prompt) => sentPrompts.push(prompt),
    showNativeConfirm: async () => false,
    performClose: () => { performCloseCalls++; },
  });

  try {
    session.setDuration(5);
    session.dispatch('start', { task: { id: 't1', title: 'Write quarterly report' } });
    nowMs += 30_000;

    // Attempt close during running focus -> prevented and prompts full window
    let prevented = false;
    const allowed = guard.handleCloseAttempt(() => { prevented = true; });
    assert.equal(allowed, false);
    assert.equal(prevented, true);
    assert.equal(guard.isPromptPending(), true);
    assert.equal(sentPrompts.length, 1);
    assert.equal(sentPrompts[0]?.title, 'Close during focus session?');
    assert.equal(sentPrompts[0]?.subtitle, 'Write quarterly report · 04:30 left');
    assert.match(sentPrompts[0]?.message ?? '', /discard this unfinished focus session/i);
    assert.equal(sentPrompts[0]?.cancelLabel, 'Keep focusing');
    assert.equal(sentPrompts[0]?.confirmLabel, 'Close app');

    // Timer ticks while prompt is open -> live subtitle updates
    nowMs += 5_000;
    scheduler.tick();
    assert.equal(sentPrompts.at(-1)?.subtitle, 'Write quarterly report · 04:25 left');

    // Duplicate close attempt while prompt is open does not close or break pending state
    let secondPrevented = false;
    assert.equal(guard.handleCloseAttempt(() => { secondPrevented = true; }), false);
    assert.equal(secondPrevented, true);
    assert.equal(performCloseCalls, 0);

    // User cancels -> dismisses modal and timer keeps running
    guard.respondFromFullWindow(false);
    assert.equal(sentPrompts.at(-1), null);
    assert.equal(guard.isPromptPending(), false);
    assert.equal(performCloseCalls, 0);

    // Pause focus -> close attempt shows paused copy
    session.dispatch('pause');
    let pausedPrevented = false;
    assert.equal(guard.handleCloseAttempt(() => { pausedPrevented = true; }), false);
    assert.equal(pausedPrevented, true);
    const pausedPrompt = sentPrompts.at(-1);
    assert.equal(pausedPrompt?.title, 'Close paused focus session?');
    assert.equal(pausedPrompt?.subtitle, 'Write quarterly report · 04:25 paused');
    assert.equal(pausedPrompt?.cancelLabel, 'Keep session');

    // User confirms close -> marks allowClose and calls performClose; follow-up close event is allowed
    guard.respondFromFullWindow(true);
    assert.equal(performCloseCalls, 1);
    assert.equal(guard.isPromptPending(), false);
    let afterConfirmPrevented = false;
    assert.equal(guard.handleCloseAttempt(() => { afterConfirmPrevented = true; }), true);
    assert.equal(afterConfirmPrevented, false);
  } finally {
    guard.dispose();
    session.dispose();
  }
});

test('Short and long breaks prompt with saved-session reassurance and auto-dismiss when break expires into Ready', () => {
  const scheduler = fakeSchedule();
  let nowMs = 0;
  const store = new FocusStore(':memory:', () => 1_000);
  const session = new TimerSession(() => nowMs, scheduler.schedule, {
    store,
    wallNow: () => Date.parse('2026-12-07T09:00:00Z') + nowMs,
  });
  const sentPrompts: Array<ClosePromptState | null> = [];
  let performCloseCalls = 0;

  const guard = new CloseGuard(session, {
    canPromptInFullWindow: () => true,
    sendFullPrompt: (prompt) => sentPrompts.push(prompt),
    showNativeConfirm: async () => false,
    performClose: () => { performCloseCalls++; },
  });

  try {
    session.setDuration(5);
    session.dispatch('start', { task: null });
    nowMs += 5 * 60_000;
    scheduler.tick();

    // Now in ShortBreak (01:00)
    let prevented = false;
    assert.equal(guard.handleCloseAttempt(() => { prevented = true; }), false);
    assert.equal(prevented, true);
    const shortBreakPrompt = sentPrompts.at(-1);
    assert.equal(shortBreakPrompt?.title, 'Close during short break?');
    assert.equal(shortBreakPrompt?.subtitle, 'Short break · 01:00 left');
    assert.match(shortBreakPrompt?.detail ?? '', /already saved/i);
    assert.equal(shortBreakPrompt?.cancelLabel, 'Keep break running');

    // Pause short break while prompt open -> live update to paused break copy
    session.dispatch('pause');
    assert.equal(sentPrompts.at(-1)?.title, 'Close paused short break?');
    assert.equal(sentPrompts.at(-1)?.subtitle, 'Short break · 01:00 paused');

    // Resume and let short break expire naturally while prompt is open -> auto-dismisses modal
    session.dispatch('resume');
    nowMs += 60_000;
    scheduler.tick();
    assert.equal(sentPrompts.at(-1), null);
    assert.equal(guard.isPromptPending(), false);
    assert.equal(performCloseCalls, 0);

    // Advance to 4th run -> LongBreak (03:00)
    for (let i = 0; i < 3; i++) {
      session.dispatch('start', { task: null });
      nowMs += 5 * 60_000;
      scheduler.tick();
      if (i < 2) session.dispatch('skip-break');
    }

    const longPrompt = buildClosePromptState(session.dispatch('refresh'));
    assert.equal(longPrompt.title, 'Close during long break?');
    assert.equal(longPrompt.subtitle, 'Long break · 03:00 left');
    assert.match(longPrompt.detail, /already saved/i);
  } finally {
    guard.dispose();
    session.dispose();
    store.close();
  }
});

test('Focus expiring while close prompt is open updates prompt seamlessly to break copy and records focus run', () => {
  const scheduler = fakeSchedule();
  let nowMs = 0;
  const store = new FocusStore(':memory:', () => 1_000);
  const session = new TimerSession(() => nowMs, scheduler.schedule, {
    store,
    wallNow: () => Date.parse('2026-12-07T09:00:00Z') + nowMs,
  });
  const sentPrompts: Array<ClosePromptState | null> = [];

  const guard = new CloseGuard(session, {
    canPromptInFullWindow: () => true,
    sendFullPrompt: (prompt) => sentPrompts.push(prompt),
    showNativeConfirm: async () => false,
    performClose: () => {},
  });

  try {
    session.setDuration(5);
    session.dispatch('start', { task: null });
    nowMs += 4 * 60_000 + 55_000;
    guard.handleCloseAttempt(() => {});
    assert.equal(sentPrompts.at(-1)?.title, 'Close during focus session?');

    // 5 seconds pass -> focus finishes, saved to SQLite, enters ShortBreak
    nowMs += 5_000;
    scheduler.tick();
    assert.equal(store.listCompletedFocusRuns().length, 1);
    assert.equal(guard.isPromptPending(), true);
    assert.equal(sentPrompts.at(-1)?.title, 'Close during short break?');
    assert.match(sentPrompts.at(-1)?.detail ?? '', /already saved/i);
  } finally {
    guard.dispose();
    session.dispose();
    store.close();
  }
});

test('Compact mode uses native confirmation fallback, deduplicates concurrent close events, and honors confirm/cancel', async () => {
  const scheduler = fakeSchedule();
  let nowMs = 0;
  const session = new TimerSession(() => nowMs, scheduler.schedule);
  let resolveNative: ((value: boolean) => void) | undefined;
  let nativeCalls = 0;
  let lastNativePrompt: ClosePromptState | undefined;
  let performCloseCalls = 0;

  const guard = new CloseGuard(session, {
    canPromptInFullWindow: () => false,
    sendFullPrompt: () => {
      throw new Error('Should not send full prompt in compact mode');
    },
    showNativeConfirm: (prompt) => {
      nativeCalls++;
      lastNativePrompt = prompt;
      return new Promise<boolean>((resolve) => {
        resolveNative = resolve;
      });
    },
    performClose: () => { performCloseCalls++; },
  });

  try {
    session.setDuration(5);
    session.dispatch('start', { task: null });

    let prevented1 = false;
    let prevented2 = false;
    assert.equal(guard.handleCloseAttempt(() => { prevented1 = true; }), false);
    // Simulate Cmd+Q firing close on a second window while native dialog is already open
    assert.equal(guard.handleCloseAttempt(() => { prevented2 = true; }), false);
    assert.equal(prevented1, true);
    assert.equal(prevented2, true);
    assert.equal(nativeCalls, 1);
    assert.equal(lastNativePrompt?.title, 'Close during focus session?');

    // Cancel native dialog -> stays open
    resolveNative!(false);
    await Promise.resolve();
    assert.equal(guard.isPromptPending(), false);
    assert.equal(performCloseCalls, 0);

    // Trigger again and confirm -> closes cleanly
    guard.handleCloseAttempt(() => {});
    assert.equal(nativeCalls, 2);
    resolveNative!(true);
    await Promise.resolve();
    assert.equal(performCloseCalls, 1);
    assert.equal(guard.handleCloseAttempt(() => {}), true);
  } finally {
    guard.dispose();
    session.dispose();
  }
});

test('System shutdown bypasses close confirmation immediately even while focus is running', () => {
  const scheduler = fakeSchedule();
  const session = new TimerSession(() => 0, scheduler.schedule);
  const sentPrompts: Array<ClosePromptState | null> = [];

  const guard = new CloseGuard(session, {
    canPromptInFullWindow: () => true,
    sendFullPrompt: (prompt) => sentPrompts.push(prompt),
    showNativeConfirm: async () => false,
    performClose: () => {},
  });

  try {
    session.setDuration(5);
    session.dispatch('start', { task: null });
    guard.bypassForSystemShutdown();

    let prevented = false;
    assert.equal(guard.handleCloseAttempt(() => { prevented = true; }), true);
    assert.equal(prevented, false);
    assert.equal(sentPrompts.length, 0);
  } finally {
    guard.dispose();
    session.dispose();
  }
});
