import { deepStrictEqual, ok, strictEqual, throws } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { AI_KEY_FILENAME, AiKeyStore, type SafeStorageAdapter } from '../src/main/ai-planner-keys';
import type { AiPlanProvider } from '../src/main/ai-planner-provider';
import { AiPlannerService } from '../src/main/ai-planner-session';
import { PlannerService } from '../src/main/planner';
import {
  CURRENT_SCHEMA_VERSION,
  DATABASE_FILENAME,
  FocusStore,
  ImportReceiptConflictError,
} from '../src/main/storage';
import { DEFAULT_GEMINI_MODEL } from '../src/shared/ai-planner-types';

const memorySafeStorage: SafeStorageAdapter = {
  isEncryptionAvailable: () => true,
  encryptString: (text) => Buffer.from(`enc:${text}`, 'utf8'),
  decryptString: (buf) => buf.toString('utf8').replace(/^enc:/, ''),
};

function withTempDir<T>(run: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'floating-pomodoro-ai-import-'));
  try {
    return run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function withTempDirAsync<T>(run: (dir: string) => Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'floating-pomodoro-ai-import-'));
  try {
    return await run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('migrates fresh, schema v1 and populated schema v2 (0.4.2) databases sequentially to v3 and handles failed migration retry', () => {
  withTempDir((dir) => {
    // 1. Fresh database -> v3
    const freshPath = join(dir, 'fresh.sqlite');
    const fresh = new FocusStore(freshPath, () => 1_000);
    try {
      strictEqual(fresh.getSchemaVersion(), CURRENT_SCHEMA_VERSION);
      strictEqual(fresh.getSchemaVersion(), 3);
      strictEqual(fresh.hasImportReceipt('missing'), false);
    } finally {
      fresh.close();
    }

    // 2. Schema v1 database -> sequentially 1 -> 2 -> 3
    const v1Path = join(dir, 'v1.sqlite');
    const rawV1 = new DatabaseSync(v1Path);
    rawV1.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE tasks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        planned_date TEXT NOT NULL,
        estimated_pomodoros INTEGER NOT NULL,
        completed INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE focus_sessions (
        run_id TEXT PRIMARY KEY,
        task_id TEXT NULL REFERENCES tasks(id),
        completed_at INTEGER NOT NULL,
        completion_day TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL,
        cycle_position INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE cycle_state (
        id INTEGER PRIMARY KEY CHECK(id = 1),
        next_cycle_position INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;
      INSERT INTO tasks VALUES ('t-v1', 'V1 Task', '2026-12-01', 2, 0, 100, 100);
      INSERT INTO focus_sessions VALUES ('r-v1', 't-v1', 200, '2026-12-01', 25, 1);
      INSERT INTO cycle_state VALUES (1, 3, 200);
      PRAGMA user_version = 1;
    `);
    rawV1.close();

    const migratedV1 = new FocusStore(v1Path, () => 2_000);
    try {
      strictEqual(migratedV1.getSchemaVersion(), 3);
      strictEqual(migratedV1.getCycleState().nextCyclePosition, 3);
      strictEqual(migratedV1.getTask('t-v1')?.completedSessions, 1);
      // Both v2 task_title migration and v3 receipt table must exist
      migratedV1.deleteTask('t-v1');
      strictEqual(migratedV1.getDayHistory('2026-12-01').tasks[0].taskTitle, 'V1 Task');
      const imported = migratedV1.importTasksBatch({
        operationId: 'op-v1-check',
        plannedDate: '2026-12-05',
        items: [{ rowId: 'r1', title: 'Imported after v1 upgrade', estimatedPomodoros: 1 }],
      });
      strictEqual(imported.createdTaskIds.length, 1);
    } finally {
      migratedV1.close();
    }

    // 3. Populated schema v2 (0.4.2) database + failed migration rollback & retry -> v3
    const v2Path = join(dir, 'v2.sqlite');
    const rawV2 = new DatabaseSync(v2Path);
    rawV2.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE tasks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        planned_date TEXT NOT NULL,
        estimated_pomodoros INTEGER NOT NULL,
        completed INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE focus_sessions (
        run_id TEXT PRIMARY KEY,
        task_id TEXT NULL REFERENCES tasks(id),
        task_title TEXT NULL,
        completed_at INTEGER NOT NULL,
        completion_day TEXT NOT NULL,
        duration_minutes INTEGER NOT NULL,
        cycle_position INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE cycle_state (
        id INTEGER PRIMARY KEY CHECK(id = 1),
        next_cycle_position INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      ) STRICT;
      INSERT INTO tasks VALUES ('t-v2', 'V2 Task', '2026-12-02', 3, 1, 300, 300);
      INSERT INTO focus_sessions VALUES ('r-v2-live', 't-v2', NULL, 400, '2026-12-02', 25, 1);
      INSERT INTO focus_sessions VALUES ('r-v2-del', NULL, 'Deleted V2 Task', 500, '2026-12-02', 15, 2);
      INSERT INTO cycle_state VALUES (1, 3, 500);
      -- Simulate an obstacle that causes v2->v3 table creation to fail cleanly:
      CREATE VIEW ai_import_receipts AS SELECT 1 AS blocker;
      PRAGMA user_version = 2;
    `);
    rawV2.close();

    // Opening while obstacle view exists fails and must keep user_version at 2
    throws(() => new FocusStore(v2Path));
    const checkAfterFail = new DatabaseSync(v2Path);
    strictEqual(checkAfterFail.prepare('PRAGMA user_version').get()?.user_version, 2);
    checkAfterFail.exec('DROP VIEW ai_import_receipts');
    checkAfterFail.close();

    // Retry migration succeeds cleanly and preserves all v2 data
    const migratedV2 = new FocusStore(v2Path, () => 3_000);
    try {
      strictEqual(migratedV2.getSchemaVersion(), 3);
      strictEqual(migratedV2.getCycleState().nextCyclePosition, 3);
      const task = migratedV2.getTask('t-v2');
      strictEqual(task?.title, 'V2 Task');
      strictEqual(task?.completed, true);
      strictEqual(task?.completedSessions, 1);
      const history = migratedV2.getDayHistory('2026-12-02');
      strictEqual(history.focusMinutes, 40);
      deepStrictEqual(
        history.tasks.map((t) => ({ title: t.taskTitle, min: t.focusMinutes })),
        [
          { title: 'V2 Task', min: 25 },
          { title: 'Deleted V2 Task', min: 15 },
        ],
      );
    } finally {
      migratedV2.close();
    }
  });
});

test('imports reviewed subset atomically, keeps unchecked rows available, handles replay after draft advance or deletion, and rejects payload conflicts', async () => {
  await withTempDirAsync(async (dir) => {
    const dbPath = join(dir, DATABASE_FILENAME);
    const store = new FocusStore(dbPath, () => 10_000);
    const planner = new PlannerService(store);
    const keys = new AiKeyStore(join(dir, AI_KEY_FILENAME), memorySafeStorage);
    keys.setKey({ apiKey: 'AIzaSyFakeImportTestKey000000001' });

    const provider: AiPlanProvider = {
      model: DEFAULT_GEMINI_MODEL,
      async generatePlan() {
        return {
          ok: true,
          model: DEFAULT_GEMINI_MODEL,
          response: {
            reply: 'Two SMC tasks ready for review.',
            suggestions: [
              { title: 'Learn SMC order blocks', learningStep: 'Mark 2 charts', estimatedPomodoros: 2 },
              { title: 'Learn SMC mitigation blocks', learningStep: 'Mark 1 chart', estimatedPomodoros: 2 },
              { title: 'Optional chart drill', learningStep: 'Extra practice', estimatedPomodoros: 1 },
            ],
          },
        };
      },
    };

    try {
      const service = new AiPlannerService(keys, provider);
      const turn = await service.sendTurn({
        text: 'Plan SMC study',
        destinationDate: '2026-12-03',
        focusDurationMinutes: 25,
        draftRevision: null,
      });
      strictEqual(turn.ok, true);
      const draft = turn.session.draft!;
      strictEqual(draft.rows.length, 3);

      // Select subset (rows 0 and 1), edit title & estimate, import to a non-today date (2026-12-05)
      const importInput = {
        operationId: 'op-subset-1',
        draftRevision: draft.revision,
        plannedDate: '2026-12-05',
        rows: [
          { rowId: draft.rows[0].rowId, title: 'Order blocks (edited)', estimatedPomodoros: 3 },
          { rowId: draft.rows[1].rowId, title: 'Mitigation blocks (edited)', estimatedPomodoros: 1 },
        ],
      };

      const first = await service.importDraft(importInput, planner);
      strictEqual(first.ok, true);
      if (!first.ok) return;
      strictEqual(first.outcome.replayed, false);
      strictEqual(first.outcome.plannedDate, '2026-12-05');
      strictEqual(first.outcome.tasks.length, 2);
      strictEqual(first.outcome.tasks[0].title, 'Order blocks (edited)');
      strictEqual(first.outcome.tasks[0].estimatedPomodoros, 3);
      strictEqual(first.outcome.tasks[0].completed, false);
      strictEqual(first.outcome.tasks[0].completedSessions, 0);
      strictEqual(first.outcome.tasks[1].title, 'Mitigation blocks (edited)');
      strictEqual(first.outcome.tasks[1].estimatedPomodoros, 1);

      // Unchecked third suggestion remains available while rows 0 & 1 are marked imported
      const updatedRows = first.session.draft!.rows;
      strictEqual(updatedRows[0].imported, true);
      strictEqual(updatedRows[1].imported, true);
      strictEqual(updatedRows[2].imported, false);

      // Reusing same operationId with a DIFFERENT payload is rejected
      const conflict = await service.importDraft(
        {
          ...importInput,
          rows: [{ rowId: draft.rows[0].rowId, title: 'Different title', estimatedPomodoros: 2 }],
        },
        planner,
      );
      strictEqual(conflict.ok, false);
      if (!conflict.ok) strictEqual(conflict.error.code, 'INVALID_INPUT');

      // Delete one of the imported tasks AND reset the AI session (draft advances/clears)
      const deletedTaskId = first.outcome.createdTaskIds[0];
      planner.deleteTask(deletedTaskId);
      service.resetSession();

      // Replaying the original operationId + payload returns the durable receipt WITHOUT recreating the deleted task!
      const replay = await service.importDraft(importInput, planner);
      strictEqual(replay.ok, true);
      if (replay.ok) {
        strictEqual(replay.outcome.replayed, true);
        deepStrictEqual(replay.outcome.createdTaskIds, first.outcome.createdTaskIds);
        strictEqual(replay.outcome.tasks.length, 1);
        strictEqual(replay.outcome.tasks[0].id, first.outcome.createdTaskIds[1]);
      }
      strictEqual(store.getTask(deletedTaskId), null);
      strictEqual(planner.listTasksByDate('2026-12-05').length, 1);
    } finally {
      store.close();
    }
  });
});

test('serializes concurrent submissions so identical retries replay and overlapping selections cannot duplicate rows', async () => {
  await withTempDirAsync(async (dir) => {
    const dbPath = join(dir, DATABASE_FILENAME);
    const store = new FocusStore(dbPath, () => 20_000);
    const planner = new PlannerService(store);
    const keys = new AiKeyStore(join(dir, AI_KEY_FILENAME), memorySafeStorage);
    keys.setKey({ apiKey: 'AIzaSyFakeConcurrentKey000000001' });

    const provider: AiPlanProvider = {
      model: DEFAULT_GEMINI_MODEL,
      async generatePlan() {
        return {
          ok: true,
          model: DEFAULT_GEMINI_MODEL,
          response: {
            reply: 'Ready.',
            suggestions: [
              { title: 'Row A', learningStep: 'Step A', estimatedPomodoros: 1 },
              { title: 'Row B', learningStep: 'Step B', estimatedPomodoros: 2 },
            ],
          },
        };
      },
    };

    try {
      const service = new AiPlannerService(keys, provider);
      const turn = await service.sendTurn({
        text: 'Two rows',
        destinationDate: '2026-12-06',
        focusDurationMinutes: 25,
        draftRevision: null,
      });
      strictEqual(turn.ok, true);
      const [rowA, rowB] = turn.session.draft!.rows;

      // Two concurrent clicks with the same operationId -> one commits, one replays
      const samePayload = {
        operationId: 'op-double-click',
        draftRevision: 1,
        plannedDate: '2026-12-06',
        rows: [{ rowId: rowA.rowId, title: 'Row A', estimatedPomodoros: 1 }],
      };
      const [r1, r2] = await Promise.all([
        service.importDraft(samePayload, planner),
        service.importDraft(samePayload, planner),
      ]);
      strictEqual(r1.ok, true);
      strictEqual(r2.ok, true);
      if (r1.ok && r2.ok) {
        strictEqual(r1.outcome.replayed, false);
        strictEqual(r2.outcome.replayed, true);
        deepStrictEqual(r1.outcome.createdTaskIds, r2.outcome.createdTaskIds);
      }
      strictEqual(planner.listTasksByDate('2026-12-06').length, 1);

      // Two concurrent requests with DIFFERENT operationIds overlapping on rowB -> exactly one succeeds
      const [o1, o2] = await Promise.all([
        service.importDraft(
          {
            operationId: 'op-overlap-1',
            draftRevision: 1,
            plannedDate: '2026-12-06',
            rows: [{ rowId: rowB.rowId, title: 'Row B', estimatedPomodoros: 2 }],
          },
          planner,
        ),
        service.importDraft(
          {
            operationId: 'op-overlap-2',
            draftRevision: 1,
            plannedDate: '2026-12-06',
            rows: [{ rowId: rowB.rowId, title: 'Row B', estimatedPomodoros: 2 }],
          },
          planner,
        ),
      ]);
      strictEqual(o1.ok, true);
      strictEqual(o2.ok, false);
      if (!o2.ok) strictEqual(o2.error.code, 'STALE_DRAFT');
      strictEqual(planner.listTasksByDate('2026-12-06').length, 2);
    } finally {
      store.close();
    }
  });
});

test('rolls back the entire batch transaction on mid-batch failure and rejects invalid import payloads', () => {
  withTempDir((dir) => {
    const dbPath = join(dir, DATABASE_FILENAME);
    const store = new FocusStore(dbPath, () => 30_000);
    store.close();

    // Inject a trigger that aborts when inserting a task titled 'BOOM'
    const raw = new DatabaseSync(dbPath);
    raw.exec(`
      CREATE TRIGGER fail_on_boom
      BEFORE INSERT ON tasks
      WHEN NEW.title = 'BOOM'
      BEGIN
        SELECT RAISE(ABORT, 'Simulated mid-batch failure');
      END;
    `);
    raw.close();

    const reopened = new FocusStore(dbPath, () => 31_000);
    try {
      throws(
        () =>
          reopened.importTasksBatch({
            operationId: 'op-rollback',
            plannedDate: '2026-12-07',
            items: [
              { rowId: 'r1', title: 'Valid first row', estimatedPomodoros: 1 },
              { rowId: 'r2', title: 'BOOM', estimatedPomodoros: 2 },
            ],
          }),
        /Simulated mid-batch failure/,
      );

      // Neither the first task nor the import receipt may exist
      deepStrictEqual(reopened.listTasksByDate('2026-12-07'), []);
      strictEqual(reopened.hasImportReceipt('op-rollback'), false);

      // Validation errors reject cleanly
      throws(() =>
        reopened.importTasksBatch({
          operationId: 'op-empty',
          plannedDate: '2026-12-07',
          items: [],
        }),
      );
      throws(() =>
        reopened.importTasksBatch({
          operationId: 'op-dup',
          plannedDate: '2026-12-07',
          items: [
            { rowId: 'same', title: 'One', estimatedPomodoros: 1 },
            { rowId: 'same', title: 'Two', estimatedPomodoros: 1 },
          ],
        }),
      );

      // Direct conflict test on FocusStore
      const okBatch = reopened.importTasksBatch({
        operationId: 'op-conflict-direct',
        plannedDate: '2026-12-07',
        items: [{ rowId: 'r1', title: 'Original', estimatedPomodoros: 2 }],
      });
      ok(okBatch.createdTaskIds.length === 1);
      throws(
        () =>
          reopened.importTasksBatch({
            operationId: 'op-conflict-direct',
            plannedDate: '2026-12-07',
            items: [{ rowId: 'r1', title: 'Tampered', estimatedPomodoros: 2 }],
          }),
        ImportReceiptConflictError,
      );
    } finally {
      reopened.close();
    }
  });
});
