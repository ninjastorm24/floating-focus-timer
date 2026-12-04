import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { AI_KEY_FILENAME, AiKeyStore, type SafeStorageAdapter } from '../src/main/ai-planner-keys';
import {
  BACKUP_FORMAT_ID,
  BACKUP_FORMAT_VERSION,
  BackupService,
  parseBackupDocument,
} from '../src/main/backup';
import { APP_PREFERENCES_FILENAME, AppPreferencesStore } from '../src/main/preferences';
import { TimerSession } from '../src/main/session';
import { DATABASE_FILENAME, FocusStore } from '../src/main/storage';

const fakeSafeStorage: SafeStorageAdapter = {
  isEncryptionAvailable: () => true,
  encryptString: (text) => Buffer.from(`enc:${text}`, 'utf8'),
  decryptString: (buf) => buf.toString('utf8').replace(/^enc:/, ''),
};

async function withTempDir<T>(run: (dir: string) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'fp-backup-test-'));
  try {
    return await run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('round-trips tasks, multiline notes, deleted-task history, receipts, and cycle position while keeping destination credentials and preferences local', async () => {
  await withTempDir(async (dir) => {
    const sourceDbPath = join(dir, 'source.sqlite');
    const destDbPath = join(dir, 'dest.sqlite');
    const backupFilePath = join(dir, 'floating-pomodoro-backup.json');

    // 1. Populate source profile with manual task+note, AI imported tasks (one later deleted), sessions, and cycle slot 4
    const sourceStore = new FocusStore(sourceDbPath, () => 10_000);
    let keptTaskId: string;
    let deletedImportedTaskId: string;
    let keptImportedTaskId: string;
    try {
      const manualTask = sourceStore.createTask({
        title: 'Write 1.1.0 release notes',
        note: 'Highlight notes\nCheck macOS and Windows parity',
        plannedDate: '2026-12-08',
        estimatedPomodoros: 3,
      });
      keptTaskId = manualTask.id;

      const imported = sourceStore.importTasksBatch({
        operationId: 'op-backup-receipt',
        plannedDate: '2026-12-08',
        items: [
          { rowId: 'r-1', title: 'Deleted imported task', estimatedPomodoros: 1, note: 'Original step 1' },
          { rowId: 'r-2', title: 'Kept imported task', estimatedPomodoros: 2, note: 'Original step 2' },
        ],
      });
      deletedImportedTaskId = imported.createdTaskIds[0]!;
      keptImportedTaskId = imported.createdTaskIds[1]!;

      // 3 completed focus runs -> nextCyclePosition becomes 4
      sourceStore.recordCompletedFocusRun({
        runId: 'run-src-1',
        taskId: keptTaskId,
        completedAt: Date.parse('2026-12-08T09:00:00Z'),
        completionDay: '2026-12-08',
        durationMinutes: 25,
      });
      sourceStore.recordCompletedFocusRun({
        runId: 'run-src-2',
        taskId: deletedImportedTaskId,
        completedAt: Date.parse('2026-12-08T10:00:00Z'),
        completionDay: '2026-12-08',
        durationMinutes: 15,
      });
      sourceStore.recordCompletedFocusRun({
        runId: 'run-src-3',
        taskId: null,
        completedAt: Date.parse('2026-12-08T11:00:00Z'),
        completionDay: '2026-12-08',
        durationMinutes: 20,
      });
      assert.equal(sourceStore.getCycleState().nextCyclePosition, 4);

      // Delete one imported task so receipt legitimately holds a deleted task ID and focus_sessions holds task_title snapshot
      sourceStore.deleteTask(deletedImportedTaskId);

      const sourceBackup = new BackupService(
        sourceStore,
        () => true,
        () => {},
        () => Date.parse('2026-12-08T12:00:00Z'),
      );
      const exported = await sourceBackup.exportBackup({
        chooseSavePath: async () => backupFilePath,
      });
      assert.deepEqual(exported, {
        ok: true,
        canceled: false,
        exportedAt: '2026-12-08T12:00:00.000Z',
        taskCount: 2,
        sessionCount: 3,
        receiptCount: 1,
      });
      assert.equal(existsSync(backupFilePath), true);

      // Ensure exported JSON contains no credentials or device preferences
      const rawJson = readFileSync(backupFilePath, 'utf8');
      const doc = JSON.parse(rawJson);
      assert.equal(doc.format, BACKUP_FORMAT_ID);
      assert.equal(doc.version, BACKUP_FORMAT_VERSION);
      assert.equal('apiKey' in doc, false);
      assert.equal('preferences' in doc, false);
    } finally {
      sourceStore.close();
    }

    // 2. Seed destination profile with its own existing tasks, API key, and preferences
    const destStore = new FocusStore(destDbPath, () => 20_000);
    const destKeys = new AiKeyStore(join(dir, AI_KEY_FILENAME), fakeSafeStorage);
    destKeys.setKey({ apiKey: 'AIzaSyDestinationLocalKey000001' });
    destKeys.setModel('gemini-3.8-flash');
    const destPrefs = new AppPreferencesStore(join(dir, APP_PREFERENCES_FILENAME));
    destPrefs.setTheme('rose');
    destPrefs.setAppearance('dark');
    destPrefs.setAlertSettings({ chimeEnabled: true, notificationEnabled: true });

    let nowMs = 0;
    const destSession = new TimerSession(() => nowMs, () => () => {}, {
      store: destStore,
      wallNow: () => Date.parse('2026-12-09T09:00:00Z') + nowMs,
    });
    let restoredCallbackCount = 0;
    const destBackup = new BackupService(
      destStore,
      () => destSession.isReady(),
      (nextPos) => {
        restoredCallbackCount++;
        destSession.syncRestoredCyclePosition(nextPos);
      },
    );

    try {
      destStore.createTask({
        title: 'Destination existing task',
        plannedDate: '2026-12-09',
        estimatedPomodoros: 1,
      });

      const previewRes = await destBackup.previewRestore({
        chooseOpenPath: async () => backupFilePath,
      });
      assert.equal(previewRes.ok, true);
      if (!previewRes.ok || previewRes.canceled) return;
      assert.equal(previewRes.preview.incomingTaskCount, 2);
      assert.equal(previewRes.preview.incomingSessionCount, 3);
      assert.equal(previewRes.preview.incomingReceiptCount, 1);
      assert.equal(previewRes.preview.incomingNextCyclePosition, 4);
      assert.equal(previewRes.preview.currentTaskCount, 1);
      assert.equal(previewRes.preview.currentSessionCount, 0);

      const confirmed = destBackup.confirmRestore(previewRes.preview.previewId);
      assert.deepEqual(confirmed, {
        ok: true,
        taskCount: 2,
        sessionCount: 3,
        receiptCount: 1,
        nextCyclePosition: 4,
      });
      assert.equal(restoredCallbackCount, 1);

      // Verify restored timer starts at slot 4 -> completing one run enters LongBreak and wraps to slot 1!
      const snapBeforeRun = destSession.dispatch('refresh');
      assert.equal(snapBeforeRun.cyclePosition, 4);
      destSession.setDuration(5);
      destSession.dispatch('start', { task: null });
      nowMs += 5 * 60_000;
      const afterRun4 = destSession.dispatch('refresh');
      assert.equal(afterRun4.kind, 'LongBreak');
      assert.equal(afterRun4.nextCyclePosition, 1);
      assert.equal(destStore.getCycleState().nextCyclePosition, 1);

      // Verify restored receipt replays cleanly WITHOUT recreating deletedImportedTaskId
      const replayed = destStore.importTasksBatch({
        operationId: 'op-backup-receipt',
        plannedDate: '2026-12-08',
        items: [
          { rowId: 'r-1', title: 'Deleted imported task', estimatedPomodoros: 1 },
          { rowId: 'r-2', title: 'Kept imported task', estimatedPomodoros: 2 },
        ],
      });
      assert.equal(replayed.replayed, true);
      assert.deepEqual(replayed.createdTaskIds, [deletedImportedTaskId!, keptImportedTaskId!]);
      assert.equal(destStore.getTask(deletedImportedTaskId!), null);
      assert.equal(destStore.getTask(keptImportedTaskId!)?.note, 'Original step 2');

      // Destination credentials & preferences stayed untouched!
      assert.equal(destKeys.getKey(), 'AIzaSyDestinationLocalKey000001');
      assert.equal(destKeys.getModel(), 'gemini-3.8-flash');
      assert.deepEqual(destPrefs.getPreferences(), {
        theme: 'rose',
        appearance: 'dark',
        chimeEnabled: true,
        notificationEnabled: true,
      });
    } finally {
      destSession.dispose();
      destStore.close();
    }

    // 3. Reopen restored DB offline and verify tasks, notes, and deleted-task history survive relaunch
    const reopened = new FocusStore(destDbPath);
    try {
      const manualRestored = reopened.getTask(keptTaskId!);
      assert.equal(manualRestored?.title, 'Write 1.1.0 release notes');
      assert.equal(manualRestored?.note, 'Highlight notes\nCheck macOS and Windows parity');
      assert.equal(manualRestored?.completedSessions, 1);

      const history = reopened.getDayHistory('2026-12-08');
      assert.equal(history.sessionCount, 3);
      assert.equal(history.focusMinutes, 60);
      assert.deepEqual(
        history.tasks.map((t) => ({ title: t.taskTitle, min: t.focusMinutes })),
        [
          { title: 'Write 1.1.0 release notes', min: 25 },
          { title: 'Deleted imported task', min: 15 },
          { title: null, min: 20 },
        ],
      );
    } finally {
      reopened.close();
    }
  });
});

test('enforces active-timer check, stale preview refresh, cancel safety, mid-transaction rollback, and strict file validation', async () => {
  await withTempDir(async (dir) => {
    const dbPath = join(dir, DATABASE_FILENAME);
    const store = new FocusStore(dbPath, () => 30_000);
    let timerReady = true;
    const backup = new BackupService(
      store,
      () => timerReady,
      () => {},
    );

    const validBackupPath = join(dir, 'valid.json');
    const validDoc = {
      format: BACKUP_FORMAT_ID,
      version: BACKUP_FORMAT_VERSION,
      exportedAt: '2026-12-08T10:00:00.000Z',
      data: {
        tasks: [
          {
            id: 'incoming-1',
            title: 'Incoming Task',
            note: 'Incoming note',
            plannedDate: '2026-12-08',
            estimatedPomodoros: 2,
            completed: false,
            createdAt: 1000,
            updatedAt: 1000,
          },
        ],
        focusSessions: [],
        cycleState: { nextCyclePosition: 2, updatedAt: 1000 },
        aiImportReceipts: [],
      },
    };
    writeFileSync(validBackupPath, JSON.stringify(validDoc), 'utf8');

    try {
      const existing = store.createTask({
        title: 'Local task to protect',
        plannedDate: '2026-12-08',
        estimatedPomodoros: 1,
      });

      // Invalid/corrupt files rejected cleanly
      assert.equal(parseBackupDocument('not-json').ok, false);
      assert.equal(parseBackupDocument(JSON.stringify({ ...validDoc, format: 'other' })).ok, false);
      assert.equal(parseBackupDocument(JSON.stringify({ ...validDoc, version: 99 })).ok, false);
      assert.equal(
        parseBackupDocument(
          JSON.stringify({
            ...validDoc,
            data: {
              ...validDoc.data,
              tasks: [validDoc.data.tasks[0], validDoc.data.tasks[0]],
            },
          }),
        ).ok,
        false,
      );
      assert.equal(
        parseBackupDocument(
          JSON.stringify({
            ...validDoc,
            data: {
              ...validDoc.data,
              focusSessions: [
                {
                  runId: 'orphan-run',
                  taskId: 'missing-task-id',
                  taskTitle: null,
                  completedAt: 1200,
                  completionDay: '2026-12-08',
                  durationMinutes: 25,
                  cyclePosition: 1,
                },
              ],
            },
          }),
        ).ok,
        false,
      );

      // Preview -> active timer blocks confirm until Ready
      const p1 = await backup.previewRestore({ chooseOpenPath: async () => validBackupPath });
      assert.equal(p1.ok, true);
      if (!p1.ok || p1.canceled) return;

      timerReady = false;
      const blocked = backup.confirmRestore(p1.preview.previewId);
      assert.equal(blocked.ok, false);
      if (!blocked.ok) assert.equal(blocked.code, 'TIMER_ACTIVE');
      assert.equal(store.getTask(existing.id)?.title, 'Local task to protect');

      // Return to Ready, then mutate destination data after preview -> DESTINATION_CHANGED refreshes counts
      timerReady = true;
      store.createTask({
        title: 'Added after preview',
        plannedDate: '2026-12-08',
        estimatedPomodoros: 1,
      });
      const stale = backup.confirmRestore(p1.preview.previewId);
      assert.equal(stale.ok, false);
      if (!stale.ok) {
        assert.equal(stale.code, 'DESTINATION_CHANGED');
        assert.equal(stale.preview?.currentTaskCount, 2);
      }

      // Cancel discards pending preview and preserves destination data
      backup.cancelRestore(p1.preview.previewId);
      const afterCancel = backup.confirmRestore(p1.preview.previewId);
      assert.equal(afterCancel.ok, false);
      if (!afterCancel.ok) assert.equal(afterCancel.code, 'INVALID_PREVIEW');
      assert.equal(store.getDataCounts().taskCount, 2);
    } finally {
      store.close();
    }

    // Inject mid-transaction failure trigger and verify full rollback preserves existing 2 tasks
    const raw = new DatabaseSync(dbPath);
    raw.exec(`
      CREATE TRIGGER fail_incoming_restore
      BEFORE INSERT ON tasks
      WHEN NEW.id = 'incoming-1'
      BEGIN
        SELECT RAISE(ABORT, 'Simulated restore failure');
      END;
    `);
    raw.close();

    const reopenedStore = new FocusStore(dbPath, () => 40_000);
    const reopenedBackup = new BackupService(reopenedStore, () => true, () => {});
    try {
      const p2 = await reopenedBackup.previewRestore({ chooseOpenPath: async () => validBackupPath });
      assert.equal(p2.ok, true);
      if (!p2.ok || p2.canceled) return;
      const failed = reopenedBackup.confirmRestore(p2.preview.previewId);
      assert.equal(failed.ok, false);
      if (!failed.ok) assert.equal(failed.code, 'RESTORE_FAILED');
      assert.equal(reopenedStore.getDataCounts().taskCount, 2);
    } finally {
      reopenedStore.close();
    }
  });
});
