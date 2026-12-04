import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { AiKeyStore, AI_CONFIG_FILENAME, AI_KEY_FILENAME } from '../src/main/ai-planner-keys';
import { APP_PREFERENCES_FILENAME, AppPreferencesStore } from '../src/main/preferences';
import { TimerSession } from '../src/main/session';
import { DATABASE_FILENAME, FocusStore } from '../src/main/storage';
import { DEFAULT_GEMINI_MODEL } from '../src/shared/ai-planner-types';

test('FocusStore getDataCounts and resetAllData wipe tasks, sessions, receipts, and cycle state atomically', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fp-reset-store-'));
  const dbPath = join(dir, DATABASE_FILENAME);
  try {
    const store = new FocusStore(dbPath);
    const t1 = store.createTask({ title: 'Study notes', plannedDate: '2026-12-03', estimatedPomodoros: 2 });
    store.recordCompletedFocusRun({
      runId: 'run-reset-1',
      taskId: t1.id,
      completedAt: Date.parse('2026-12-03T10:00:00Z'),
      completionDay: '2026-12-03',
      durationMinutes: 25,
    });
    store.importTasksBatch({
      operationId: 'op-reset-1',
      plannedDate: '2026-12-03',
      items: [{ rowId: 'row-1', title: 'Imported task', estimatedPomodoros: 1 }],
    });

    assert.deepEqual(store.getDataCounts(), { taskCount: 2, completedSessionCount: 1 });
    assert.equal(store.getCycleState().nextCyclePosition, 2);

    store.resetAllData();

    assert.deepEqual(store.getDataCounts(), { taskCount: 0, completedSessionCount: 0 });
    assert.equal(store.getCycleState().nextCyclePosition, 1);
    assert.deepEqual(store.listTasksByDate('2026-12-03'), []);
    store.close();

    // Verify clean state persists after reopening SQLite
    const reopened = new FocusStore(dbPath);
    assert.deepEqual(reopened.getDataCounts(), { taskCount: 0, completedSessionCount: 0 });
    assert.equal(reopened.getCycleState().nextCyclePosition, 1);
    reopened.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('TimerSession resetToCleanSlate stops active run, clears task, resets duration to 25m and cycle slot to 1 without crediting', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fp-reset-timer-'));
  const dbPath = join(dir, DATABASE_FILENAME);
  try {
    const store = new FocusStore(dbPath);
    const task = store.createTask({ title: 'Active task', plannedDate: '2026-12-03', estimatedPomodoros: 3 });

    let nowMs = 1_000;
    let activeTimers = 0;
    const published: string[] = [];
    const session = new TimerSession(
      () => nowMs,
      () => {
        activeTimers++;
        return () => { activeTimers--; };
      },
      { store, initialCyclePosition: 3 },
    );
    session.onSnapshot((snap) => published.push(`${snap.phase}:${snap.focusMinutes}:${snap.cyclePosition}:${snap.activeTask?.id ?? 'none'}`));

    session.setDuration(50);
    session.dispatch('start', { task: { id: task.id, title: task.title } });
    nowMs += 60_000;
    assert.equal(activeTimers, 1);

    const resetSnap = session.resetToCleanSlate();
    assert.equal(activeTimers, 0);
    assert.equal(resetSnap.phase, 'Ready');
    assert.equal(resetSnap.kind, 'Focus');
    assert.equal(resetSnap.focusMinutes, 25);
    assert.equal(resetSnap.configuredSeconds, 1500);
    assert.equal(resetSnap.displayText, '25:00');
    assert.equal(resetSnap.cyclePosition, 1);
    assert.equal(resetSnap.activeTask, null);
    assert.equal(resetSnap.lastCompletedRunId, null);
    assert.equal(store.getDataCounts().completedSessionCount, 0);
    assert.equal(published.at(-1), 'Ready:25:1:none');

    session.dispose();
    store.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('AiKeyStore resetModel removes persisted model config and reverts to default model', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fp-reset-model-'));
  const keyPath = join(dir, AI_KEY_FILENAME);
  const configPath = join(dir, AI_CONFIG_FILENAME);
  const fakeSafeStorage = {
    isEncryptionAvailable: () => true,
    encryptString: (v: string) => Buffer.from(`enc:${v}`, 'utf8'),
    decryptString: (b: Buffer) => b.toString('utf8').replace(/^enc:/, ''),
  };
  try {
    const store = new AiKeyStore(keyPath, fakeSafeStorage);
    const saved = store.setModel('gemini-3.8-flash');
    assert.equal(saved.ok, true);
    assert.equal(existsSync(configPath), true);
    assert.equal(store.getModel(), 'gemini-3.8-flash');

    store.resetModel();
    assert.equal(existsSync(configPath), false);
    assert.equal(store.getModel(), DEFAULT_GEMINI_MODEL);

    const reloaded = new AiKeyStore(keyPath, fakeSafeStorage);
    assert.equal(reloaded.getModel(), DEFAULT_GEMINI_MODEL);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('AppPreferencesStore persists valid themes across reload, rejects invalid themes, and resets to teal', () => {
  const dir = mkdtempSync(join(tmpdir(), 'fp-theme-prefs-'));
  const prefsPath = join(dir, APP_PREFERENCES_FILENAME);
  try {
    const store = new AppPreferencesStore(prefsPath);
    assert.equal(store.getTheme(), 'teal');

    for (const theme of ['violet', 'blue', 'green', 'teal', 'rose'] as const) {
      assert.equal(store.setTheme(theme), theme);
      assert.equal(store.getTheme(), theme);
    }
    assert.throws(() => store.setTheme('neon-pink'), RangeError);
    assert.equal(store.getTheme(), 'rose');

    const reloaded = new AppPreferencesStore(prefsPath);
    assert.equal(reloaded.getTheme(), 'rose');

    assert.equal(reloaded.reset(), 'teal');
    assert.equal(existsSync(prefsPath), false);
    assert.equal(new AppPreferencesStore(prefsPath).getTheme(), 'teal');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
