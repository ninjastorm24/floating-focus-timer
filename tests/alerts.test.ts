import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  CompletionAlertDispatcher,
  type ChimePayload,
  type NotificationPayload,
} from '../src/main/alerts';
import { APP_PREFERENCES_FILENAME, AppPreferencesStore } from '../src/main/preferences';
import { TimerSession } from '../src/main/session';
import { FocusStore } from '../src/main/storage';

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

test('dispatches alerts once per enabled channel across focus, short break and long break for all 4 preference combinations', () => {
  const combinations: ReadonlyArray<readonly [boolean, boolean]> = [
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ];

  for (const [chimeEnabled, notificationEnabled] of combinations) {
    const scheduler = fakeSchedule();
    let nowMs = 0;
    const store = new FocusStore(':memory:', () => 1_000);
    const task = store.createTask({
      title: 'Private medical record review',
      plannedDate: '2026-12-07',
      estimatedPomodoros: 4,
    });
    const session = new TimerSession(() => nowMs, scheduler.schedule, {
      store,
      wallNow: () => Date.parse('2026-12-07T09:00:00Z') + nowMs,
    });
    const chimes: ChimePayload[] = [];
    const notifications: NotificationPayload[] = [];
    let seq = 0;
    const dispatcher = new CompletionAlertDispatcher(
      session,
      () => ({ chimeEnabled, notificationEnabled }),
      {
        playChime: (payload) => chimes.push(payload),
        showNotification: (payload) => notifications.push(payload),
      },
      () => `evt-${++seq}`,
    );

    try {
      session.setDuration(5);

      // Run 1 (Focus -> ShortBreak) with pause/resume + repeated refresh
      session.dispatch('start', { task: { id: task.id, title: task.title } });
      nowMs += 60_000;
      session.dispatch('pause');
      nowMs += 120_000;
      session.dispatch('refresh');
      session.dispatch('resume');
      nowMs += 4 * 60_000;
      scheduler.tick();
      // Repeated refresh after expiry must NOT re-fire
      session.dispatch('refresh');
      session.dispatch('refresh');

      assert.equal(chimes.length, chimeEnabled ? 1 : 0);
      assert.equal(notifications.length, notificationEnabled ? 1 : 0);
      if (chimeEnabled) assert.equal(chimes[0].kind, 'focus');
      if (notificationEnabled) {
        assert.equal(notifications[0].kind, 'focus');
        assert.equal(notifications[0].silent, true);
        assert.equal(notifications[0].title, 'Focus session complete');
        assert.equal(notifications[0].body, 'Time for a short break.');
        // Must use generic copy and never leak private task title
        assert.equal(notifications[0].title.includes('Private'), false);
        assert.equal(notifications[0].body.includes('Private'), false);
      }

      // Short break expires naturally (1 min for 5-min focus)
      nowMs += 60_000;
      scheduler.tick();
      session.dispatch('refresh');
      assert.equal(chimes.length, chimeEnabled ? 2 : 0);
      assert.equal(notifications.length, notificationEnabled ? 2 : 0);
      if (chimeEnabled) assert.equal(chimes[1].kind, 'short-break');
      if (notificationEnabled) {
        assert.equal(notifications[1].kind, 'short-break');
        assert.equal(notifications[1].silent, true);
        assert.equal(notifications[1].title, 'Short break complete');
      }
      // Natural break expiry must NOT create a focus history entry
      assert.equal(store.listCompletedFocusRuns().length, 1);

      // Advance through runs 2 and 3 (skipping breaks early must be quiet)
      for (let i = 0; i < 2; i++) {
        session.dispatch('start', { task: null });
        nowMs += 5 * 60_000;
        scheduler.tick();
        const beforeSkipChimes: number = chimes.length;
        const beforeSkipNotifs: number = notifications.length;
        session.dispatch('skip-break');
        assert.equal(chimes.length, beforeSkipChimes);
        assert.equal(notifications.length, beforeSkipNotifs);
      }

      // Run 4 (Focus -> LongBreak of 3 min for 5-min focus)
      session.dispatch('start', { task: null });
      nowMs += 5 * 60_000;
      scheduler.tick();
      if (notificationEnabled) {
        const lastFocusNotif = notifications[notifications.length - 1];
        assert.equal(lastFocusNotif.body, 'Time for a long break.');
      }

      // Long break expires naturally
      nowMs += 3 * 60_000;
      scheduler.tick();
      session.dispatch('refresh');
      if (chimeEnabled) assert.equal(chimes[chimes.length - 1].kind, 'long-break');
      if (notificationEnabled) {
        const lastBreakNotif = notifications[notifications.length - 1];
        assert.equal(lastBreakNotif.kind, 'long-break');
        assert.equal(lastBreakNotif.silent, true);
        assert.equal(lastBreakNotif.title, 'Long break complete');
      }
      assert.equal(store.listCompletedFocusRuns().length, 4);
    } finally {
      dispatcher.dispose();
      session.dispose();
      store.close();
    }
  }
});

test('early skip-break and reset stay strictly quiet, and failing notification leaves chime and timer working', () => {
  const scheduler = fakeSchedule();
  let nowMs = 0;
  const session = new TimerSession(() => nowMs, scheduler.schedule);
  const chimes: ChimePayload[] = [];
  let notifAttempts = 0;
  const dispatcher = new CompletionAlertDispatcher(
    session,
    () => ({ chimeEnabled: true, notificationEnabled: true }),
    {
      playChime: (payload) => chimes.push(payload),
      showNotification: () => {
        notifAttempts++;
        throw new Error('OS notifications unavailable');
      },
    },
  );

  try {
    session.setDuration(5);

    // Partial focus reset -> quiet
    session.dispatch('start');
    nowMs += 120_000;
    session.dispatch('reset');
    assert.equal(chimes.length, 0);
    assert.equal(notifAttempts, 0);

    // Natural focus completion -> notification throws, chime still fires, timer enters ShortBreak cleanly
    session.dispatch('start');
    nowMs += 5 * 60_000;
    const afterFocus = session.dispatch('refresh');
    assert.equal(afterFocus.kind, 'ShortBreak');
    assert.equal(afterFocus.phase, 'Running');
    assert.equal(chimes.length, 1);
    assert.equal(notifAttempts, 1);

    // Reset during break -> quiet
    nowMs += 15_000;
    const afterBreakReset = session.dispatch('reset');
    assert.equal(afterBreakReset.phase, 'Ready');
    assert.equal(chimes.length, 1);
    assert.equal(notifAttempts, 1);

    // Start next run to confirm timer remains completely usable after notification error
    const restarted = session.dispatch('start');
    assert.equal(restarted.phase, 'Running');
    assert.equal(restarted.cyclePosition, 2);
  } finally {
    dispatcher.dispose();
    session.dispose();
  }
});

test('AppPreferencesStore upgrades legacy theme-only preferences and preserves untouched fields across saves and reload', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fp-prefs-alerts-'));
  const prefsPath = join(dir, APP_PREFERENCES_FILENAME);
  try {
    // Seed a legacy 1.0.3 theme-only file
    writeFileSync(prefsPath, JSON.stringify({ version: 1, theme: 'teal' }), 'utf8');

    const store = new AppPreferencesStore(prefsPath);
    assert.deepEqual(store.getPreferences(), {
      theme: 'teal',
      appearance: 'light',
      chimeEnabled: false,
      notificationEnabled: false,
    });

    // Enable chime only -> preserves theme and notificationEnabled=false
    const afterChime = store.setAlertSettings({ chimeEnabled: true });
    assert.deepEqual(afterChime, {
      theme: 'teal',
      appearance: 'light',
      chimeEnabled: true,
      notificationEnabled: false,
    });

    // Enable notification only -> preserves chimeEnabled=true and theme
    const afterNotif = store.setAlertSettings({ notificationEnabled: true });
    assert.deepEqual(afterNotif, {
      theme: 'teal',
      appearance: 'light',
      chimeEnabled: true,
      notificationEnabled: true,
    });

    // Changing theme preserves alert settings
    assert.equal(store.setTheme('rose'), 'rose');
    assert.deepEqual(store.getPreferences(), {
      theme: 'rose',
      appearance: 'light',
      chimeEnabled: true,
      notificationEnabled: true,
    });

    // Validation rejects malformed alert payloads
    assert.throws(() => store.setAlertSettings({}), RangeError);
    assert.throws(() => store.setAlertSettings({ chimeEnabled: 'yes' }), RangeError);
    assert.throws(() => store.setAlertSettings({ chimeEnabled: true, extra: 1 }), RangeError);

    // Reload preserves everything
    const reloaded = new AppPreferencesStore(prefsPath);
    assert.deepEqual(reloaded.getPreferences(), {
      theme: 'rose',
      appearance: 'light',
      chimeEnabled: true,
      notificationEnabled: true,
    });

    // Reset clears back to defaults
    assert.equal(reloaded.reset(), 'violet');
    assert.deepEqual(reloaded.getPreferences(), {
      theme: 'violet',
      appearance: 'light',
      chimeEnabled: false,
      notificationEnabled: false,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
