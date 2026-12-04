import { randomBytes } from 'node:crypto';
import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { isValidLocalDate } from '../core/focus';
import type { ExportHistoryCsvResult } from '../shared/v2-types';
import type { FocusStore, WeeklyExportData } from './storage';

export const CSV_HEADER = 'completion_day,completed_at,task_title,focus_minutes,cycle_position';
export const STANDALONE_TASK_LABEL = 'Standalone focus';

const FORMULA_PREFIX_PATTERN = /^[\t\r ]*[=+\-@]|^[\t\r]/;

export function escapeCsvCell(rawValue: string): string {
  const safe = FORMULA_PREFIX_PATTERN.test(rawValue) ? `'${rawValue}` : rawValue;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function formatWeeklyHistoryCsv(data: WeeklyExportData): string {
  const lines: string[] = [CSV_HEADER];
  for (const row of data.rows) {
    const label = row.taskTitle === null ? STANDALONE_TASK_LABEL : row.taskTitle;
    const timestamp = new Date(row.completedAt).toISOString();
    lines.push(
      [
        escapeCsvCell(row.completionDay),
        escapeCsvCell(timestamp),
        escapeCsvCell(label),
        String(row.durationMinutes),
        String(row.cyclePosition),
      ].join(','),
    );
  }
  return `${lines.join('\r\n')}\r\n`;
}

export function writeFileAtomically(targetPath: string, content: string): void {
  const dir = dirname(targetPath);
  mkdirSync(dir, { recursive: true });
  const tempPath = `${targetPath}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    writeFileSync(tempPath, content, { encoding: 'utf8' });
    renameSync(tempPath, targetPath);
  } catch (error) {
    try {
      rmSync(tempPath, { force: true });
    } catch {
      // Best-effort cleanup
    }
    throw error;
  }
}

export interface CsvExportAdapters {
  chooseSavePath(defaultFileName: string): Promise<string | null>;
  writeTextFile?: (targetPath: string, content: string) => void;
}

export async function exportWeeklyHistoryCsv(
  store: FocusStore,
  rawSelectedDay: unknown,
  adapters: CsvExportAdapters,
): Promise<ExportHistoryCsvResult> {
  if (!isValidLocalDate(rawSelectedDay)) {
    return { ok: false, error: 'Choose a valid week to export.' };
  }

  let data: WeeklyExportData;
  try {
    data = store.getWeeklyExportData(rawSelectedDay);
  } catch {
    return { ok: false, error: 'Could not read focus history for that week.' };
  }

  const defaultFileName = `floating-pomodoro-history-${data.weekStart}-to-${data.weekEnd}.csv`;
  let targetPath: string | null;
  try {
    targetPath = await adapters.chooseSavePath(defaultFileName);
  } catch {
    return { ok: false, error: 'Could not open the save dialog.' };
  }

  if (!targetPath) {
    return { ok: true, canceled: true };
  }

  // Re-read fresh snapshot right before writing so exported data reflects the latest committed state
  try {
    data = store.getWeeklyExportData(rawSelectedDay);
    const csv = formatWeeklyHistoryCsv(data);
    const writeFn = adapters.writeTextFile ?? writeFileAtomically;
    writeFn(targetPath, csv);
    const totalFocusMinutes = data.rows.reduce((sum, row) => sum + row.durationMinutes, 0);
    return {
      ok: true,
      canceled: false,
      weekStart: data.weekStart,
      weekEnd: data.weekEnd,
      rowCount: data.rows.length,
      totalFocusMinutes,
    };
  } catch {
    return { ok: false, error: 'Could not write the CSV file. Check folder permissions and try again.' };
  }
}
