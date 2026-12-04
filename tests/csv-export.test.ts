import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  CSV_HEADER,
  escapeCsvCell,
  exportWeeklyHistoryCsv,
  formatWeeklyHistoryCsv,
} from '../src/main/csv-export';
import { DATABASE_FILENAME, FocusStore } from '../src/main/storage';

function withTempDir<T>(run: (dir: string) => Promise<T> | T): Promise<T> | T {
  const dir = mkdtempSync(join(tmpdir(), 'fp-csv-export-'));
  const cleanup = () => rmSync(dir, { recursive: true, force: true });
  try {
    const result = run(dir);
    if (result instanceof Promise) {
      return result.finally(cleanup);
    }
    cleanup();
    return result;
  } catch (error) {
    cleanup();
    throw error;
  }
}

test('escapes CSV punctuation, Unicode, newlines and spreadsheet formula prefixes safely', () => {
  assert.equal(escapeCsvCell('Simple task'), 'Simple task');
  assert.equal(escapeCsvCell('Café ☕ 日本語'), 'Café ☕ 日本語');
  assert.equal(escapeCsvCell('Read "Chapter 1", notes'), '"Read ""Chapter 1"", notes"');
  assert.equal(escapeCsvCell('Line 1\nLine 2'), '"Line 1\nLine 2"');
  assert.equal(escapeCsvCell('=SUM(A1:A5)'), "'=SUM(A1:A5)");
  assert.equal(escapeCsvCell('+1+2'), "'+1+2");
  assert.equal(escapeCsvCell('-10*2'), "'-10*2");
  assert.equal(escapeCsvCell('@cmd'), "'@cmd");
  assert.equal(escapeCsvCell(' =HYPERLINK("http://evil")'), `"' =HYPERLINK(""http://evil"")"`);
});

test('exports selected local Monday-Sunday week matching History totals, renamed/deleted tasks, standalone runs, and empty weeks', async () => {
  await withTempDir(async (dir) => {
    const store = new FocusStore(join(dir, DATABASE_FILENAME), () => 1_000);
    try {
      // Target week: Mon 2026-12-07 through Sun 2026-12-13
      const keptTask = store.createTask({
        title: 'Original title',
        plannedDate: '2026-12-07',
        estimatedPomodoros: 2,
      });
      const deletedTask = store.createTask({
        title: '=Review, "Q4" budget',
        plannedDate: '2026-12-09',
        estimatedPomodoros: 1,
      });

      // Sunday BEFORE week (2026-12-06) - must NOT appear
      store.recordCompletedFocusRun({
        runId: 'prev-sun',
        taskId: null,
        completedAt: Date.parse('2026-12-06T22:00:00Z'),
        completionDay: '2026-12-06',
        durationMinutes: 25,
      });

      // Monday 2026-12-07: 15-min task run (later renamed)
      store.recordCompletedFocusRun({
        runId: 'mon-task',
        taskId: keptTask.id,
        completedAt: Date.parse('2026-12-07T09:00:00Z'),
        completionDay: '2026-12-07',
        durationMinutes: 15,
      });
      // Rename keptTask after completing run
      store.updateTask({
        id: keptTask.id,
        title: 'Renamed Café task',
        estimatedPomodoros: 2,
      });

      // Wednesday 2026-12-09: 20-min run on task that gets deleted
      store.recordCompletedFocusRun({
        runId: 'wed-del',
        taskId: deletedTask.id,
        completedAt: Date.parse('2026-12-09T14:30:00Z'),
        completionDay: '2026-12-09',
        durationMinutes: 20,
      });
      store.deleteTask(deletedTask.id);

      // Sunday 2026-12-13: 25-min standalone run (last day of target week)
      store.recordCompletedFocusRun({
        runId: 'sun-standalone',
        taskId: null,
        completedAt: Date.parse('2026-12-13T18:15:00Z'),
        completionDay: '2026-12-13',
        durationMinutes: 25,
      });

      // Monday AFTER week (2026-12-14) - must NOT appear
      store.recordCompletedFocusRun({
        runId: 'next-mon',
        taskId: null,
        completedAt: Date.parse('2026-12-14T08:00:00Z'),
        completionDay: '2026-12-14',
        durationMinutes: 30,
      });

      // Reconcile against History weekly summary
      const history = store.getWeeklyHistory('2026-12-10');
      const historyMinutes = history.days.reduce((sum, d) => sum + d.focusMinutes, 0);
      const historySessions = history.days.reduce((sum, d) => sum + d.sessionCount, 0);
      assert.equal(historyMinutes, 60);
      assert.equal(historySessions, 3);

      const outPath = join(dir, 'week.csv');
      const result = await exportWeeklyHistoryCsv(store, '2026-12-10', {
        chooseSavePath: async (defaultName) => {
          assert.equal(defaultName, 'floating-pomodoro-history-2026-12-07-to-2026-12-13.csv');
          return outPath;
        },
      });

      assert.deepEqual(result, {
        ok: true,
        canceled: false,
        weekStart: '2026-12-07',
        weekEnd: '2026-12-13',
        rowCount: 3,
        totalFocusMinutes: 60,
      });

      const content = readFileSync(outPath, 'utf8');
      const lines = content.split('\r\n');
      assert.equal(lines[0], CSV_HEADER);
      assert.equal(lines[1], '2026-12-07,2026-12-07T09:00:00.000Z,Renamed Café task,15,2');
      assert.equal(lines[2], `2026-12-09,2026-12-09T14:30:00.000Z,"'=Review, ""Q4"" budget",20,3`);
      assert.equal(lines[3], '2026-12-13,2026-12-13T18:15:00.000Z,Standalone focus,25,4');
      assert.equal(lines[4], '');

      // Empty week produces header-only CSV
      const emptyPath = join(dir, 'empty.csv');
      const emptyResult = await exportWeeklyHistoryCsv(store, '2026-11-18', {
        chooseSavePath: async () => emptyPath,
      });
      assert.deepEqual(emptyResult, {
        ok: true,
        canceled: false,
        weekStart: '2026-11-16',
        weekEnd: '2026-11-22',
        rowCount: 0,
        totalFocusMinutes: 0,
      });
      assert.equal(readFileSync(emptyPath, 'utf8'), `${CSV_HEADER}\r\n`);
    } finally {
      store.close();
    }
  });
});

test('handles canceled save, failed write without corrupting existing file, and invalid week input', async () => {
  await withTempDir(async (dir) => {
    const store = new FocusStore(join(dir, DATABASE_FILENAME), () => 2_000);
    try {
      const invalid = await exportWeeklyHistoryCsv(store, '2026-02-31', {
        chooseSavePath: async () => join(dir, 'never.csv'),
      });
      assert.equal(invalid.ok, false);

      const cancelPath = join(dir, 'canceled.csv');
      const canceled = await exportWeeklyHistoryCsv(store, '2026-12-07', {
        chooseSavePath: async () => null,
      });
      assert.deepEqual(canceled, { ok: true, canceled: true });
      assert.equal(existsSync(cancelPath), false);

      // Existing file must remain untouched on write failure and no .tmp residue left
      const existingPath = join(dir, 'existing.csv');
      writeFileSync(existingPath, 'keep-me', 'utf8');
      const failed = await exportWeeklyHistoryCsv(store, '2026-12-07', {
        chooseSavePath: async () => existingPath,
        writeTextFile: () => {
          throw new Error('EACCES: permission denied');
        },
      });
      assert.equal(failed.ok, false);
      assert.equal(readFileSync(existingPath, 'utf8'), 'keep-me');
      assert.equal(
        readdirSync(dir).some((name) => name.endsWith('.tmp')),
        false,
      );

      // Direct formatting check for header-only empty dataset
      assert.equal(
        formatWeeklyHistoryCsv({ weekStart: '2026-12-07', weekEnd: '2026-12-13', rows: [] }),
        `${CSV_HEADER}\r\n`,
      );
    } finally {
      store.close();
    }
  });
});
