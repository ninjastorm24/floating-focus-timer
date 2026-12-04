import { randomUUID } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import {
  formatLocalDate,
  isValidCyclePosition,
  isValidFocusDurationMinutes,
  isValidLocalDate,
  MAX_TASK_ESTIMATE,
  MAX_TASK_NOTE_LENGTH,
  MAX_TASK_TITLE_LENGTH,
  MIN_TASK_ESTIMATE,
  type CyclePosition,
} from '../core/focus';
import type {
  ConfirmRestoreBackupResult,
  ExportBackupJsonResult,
  PreviewRestoreBackupResult,
  RestoreBackupPreview,
} from '../shared/v2-types';
import { writeFileAtomically } from './csv-export';
import type {
  BackupDatabaseSnapshot,
  BackupFocusSessionRecord,
  BackupImportReceiptRecord,
  BackupTaskRecord,
  FocusStore,
} from './storage';

export const BACKUP_FORMAT_ID = 'floating-pomodoro-backup' as const;
export const BACKUP_FORMAT_VERSION = 1 as const;
export const MAX_BACKUP_FILE_BYTES = 16 * 1024 * 1024;

export interface BackupDocumentV1 {
  readonly format: typeof BACKUP_FORMAT_ID;
  readonly version: typeof BACKUP_FORMAT_VERSION;
  readonly exportedAt: string;
  readonly data: BackupDatabaseSnapshot;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

function isNonEmptyString(value: unknown, maxLength = 256): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= maxLength;
}

export function buildBackupDocument(
  store: FocusStore,
  now: () => number = () => Date.now(),
): BackupDocumentV1 {
  const exportedAt = new Date(now()).toISOString();
  const data = store.exportBackupSnapshot();
  return {
    format: BACKUP_FORMAT_ID,
    version: BACKUP_FORMAT_VERSION,
    exportedAt,
    data,
  };
}

export function parseBackupDocument(
  rawText: string,
): { ok: true; document: BackupDocumentV1 } | { ok: false; error: string } {
  const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

  if (Buffer.byteLength(rawText, 'utf8') > MAX_BACKUP_FILE_BYTES) {
    return fail('This backup file is too large to restore.');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return fail('This file is not valid JSON.');
  }

  if (!isPlainRecord(parsed)) {
    return fail('Backup file format is invalid.');
  }
  if (parsed.format !== BACKUP_FORMAT_ID) {
    return fail('This file is not a Floating Pomodoro backup.');
  }
  if (parsed.version !== BACKUP_FORMAT_VERSION) {
    return fail(`Unsupported backup format version (${String(parsed.version)}).`);
  }
  if (typeof parsed.exportedAt !== 'string' || Number.isNaN(Date.parse(parsed.exportedAt))) {
    return fail('Backup export timestamp is missing or invalid.');
  }
  if (!isPlainRecord(parsed.data)) {
    return fail('Backup data section is missing or invalid.');
  }

  const { tasks: rawTasks, focusSessions: rawSessions, cycleState: rawCycle, aiImportReceipts: rawReceipts } =
    parsed.data;

  if (!Array.isArray(rawTasks) || !Array.isArray(rawSessions) || !Array.isArray(rawReceipts)) {
    return fail('Backup collections are missing or corrupted.');
  }

  const taskIds = new Set<string>();
  const tasks: BackupTaskRecord[] = [];
  for (const item of rawTasks) {
    if (!isPlainRecord(item)) return fail('Backup contains an invalid task entry.');
    if (!isNonEmptyString(item.id, 128) || taskIds.has(item.id)) {
      return fail('Backup contains a missing or duplicate task ID.');
    }
    if (typeof item.title !== 'string') return fail('Backup contains an invalid task title.');
    const title = item.title.trim();
    if (title.length === 0 || title.length > MAX_TASK_TITLE_LENGTH) {
      return fail('Backup contains a task title outside allowed length bounds.');
    }
    if (typeof item.note !== 'string') return fail('Backup contains an invalid task note.');
    const normalizedNote = item.note.replace(/\r\n?/g, '\n');
    if (normalizedNote.length > MAX_TASK_NOTE_LENGTH) {
      return fail('Backup contains a task note exceeding 2,000 characters.');
    }
    if (!isValidLocalDate(item.plannedDate)) {
      return fail('Backup contains an invalid task planned date.');
    }
    if (
      typeof item.estimatedPomodoros !== 'number' ||
      !Number.isInteger(item.estimatedPomodoros) ||
      item.estimatedPomodoros < MIN_TASK_ESTIMATE ||
      item.estimatedPomodoros > MAX_TASK_ESTIMATE
    ) {
      return fail('Backup contains an invalid Pomodoro estimate.');
    }
    if (typeof item.completed !== 'boolean') {
      return fail('Backup contains an invalid task completion status.');
    }
    if (!isNonNegativeInt(item.createdAt) || !isNonNegativeInt(item.updatedAt)) {
      return fail('Backup contains invalid task timestamps.');
    }
    taskIds.add(item.id);
    tasks.push({
      id: item.id,
      title,
      note: normalizedNote.trim().length === 0 ? '' : normalizedNote.trim(),
      plannedDate: item.plannedDate,
      estimatedPomodoros: item.estimatedPomodoros,
      completed: item.completed,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    });
  }

  const runIds = new Set<string>();
  const focusSessions: BackupFocusSessionRecord[] = [];
  for (const item of rawSessions) {
    if (!isPlainRecord(item)) return fail('Backup contains an invalid focus session entry.');
    if (!isNonEmptyString(item.runId, 128) || runIds.has(item.runId)) {
      return fail('Backup contains a missing or duplicate focus session ID.');
    }
    let taskId: string | null;
    if (item.taskId === null) {
      taskId = null;
    } else if (isNonEmptyString(item.taskId, 128)) {
      if (!taskIds.has(item.taskId)) {
        return fail('Backup contains a focus session referencing a missing task.');
      }
      taskId = item.taskId;
    } else {
      return fail('Backup contains an invalid session task reference.');
    }
    let taskTitle: string | null;
    if (item.taskTitle === null || item.taskTitle === undefined) {
      taskTitle = null;
    } else if (typeof item.taskTitle === 'string' && item.taskTitle.length <= MAX_TASK_TITLE_LENGTH) {
      taskTitle = item.taskTitle;
    } else {
      return fail('Backup contains an invalid historical task title.');
    }
    if (!isNonNegativeInt(item.completedAt)) {
      return fail('Backup contains an invalid focus session timestamp.');
    }
    if (!isValidLocalDate(item.completionDay)) {
      return fail('Backup contains an invalid focus session completion day.');
    }
    if (!isValidFocusDurationMinutes(item.durationMinutes)) {
      return fail('Backup contains an invalid focus session duration.');
    }
    if (!isValidCyclePosition(item.cyclePosition)) {
      return fail('Backup contains an invalid focus session cycle position.');
    }
    runIds.add(item.runId);
    focusSessions.push({
      runId: item.runId,
      taskId,
      taskTitle,
      completedAt: item.completedAt,
      completionDay: item.completionDay,
      durationMinutes: item.durationMinutes,
      cyclePosition: item.cyclePosition,
    });
  }

  if (
    !isPlainRecord(rawCycle) ||
    !isValidCyclePosition(rawCycle.nextCyclePosition) ||
    !isNonNegativeInt(rawCycle.updatedAt)
  ) {
    return fail('Backup cycle state is invalid.');
  }

  const receiptOps = new Set<string>();
  const aiImportReceipts: BackupImportReceiptRecord[] = [];
  for (const item of rawReceipts) {
    if (!isPlainRecord(item)) return fail('Backup contains an invalid import receipt entry.');
    if (!isNonEmptyString(item.operationId, 128) || receiptOps.has(item.operationId)) {
      return fail('Backup contains a missing or duplicate import receipt ID.');
    }
    if (!isNonEmptyString(item.payloadFingerprint, 256)) {
      return fail('Backup contains an invalid import receipt fingerprint.');
    }
    if (!isValidLocalDate(item.plannedDate)) {
      return fail('Backup contains an invalid import receipt date.');
    }
    if (!Array.isArray(item.createdTaskIds) || item.createdTaskIds.length === 0) {
      return fail('Backup contains an invalid import receipt task list.');
    }
    const createdIdsSet = new Set<string>();
    const createdTaskIds: string[] = [];
    for (const tid of item.createdTaskIds) {
      if (!isNonEmptyString(tid, 128) || createdIdsSet.has(tid)) {
        return fail('Backup contains an invalid or duplicate task ID in an import receipt.');
      }
      createdIdsSet.add(tid);
      createdTaskIds.push(tid);
    }
    if (!isPlainRecord(item.rowToTaskId)) {
      return fail('Backup contains an invalid import receipt row map.');
    }
    const rowToTaskId: Record<string, string> = {};
    const mapEntries = Object.entries(item.rowToTaskId);
    if (mapEntries.length === 0) {
      return fail('Backup contains an empty import receipt row map.');
    }
    for (const [rowId, tid] of mapEntries) {
      if (!isNonEmptyString(rowId, 128) || !isNonEmptyString(tid, 128) || !createdIdsSet.has(tid)) {
        return fail('Backup contains a mismatched import receipt row map.');
      }
      rowToTaskId[rowId] = tid;
    }
    if (!isNonNegativeInt(item.createdAt)) {
      return fail('Backup contains an invalid import receipt timestamp.');
    }
    receiptOps.add(item.operationId);
    aiImportReceipts.push({
      operationId: item.operationId,
      payloadFingerprint: item.payloadFingerprint,
      plannedDate: item.plannedDate,
      createdTaskIds,
      rowToTaskId,
      createdAt: item.createdAt,
    });
  }

  return {
    ok: true,
    document: {
      format: BACKUP_FORMAT_ID,
      version: BACKUP_FORMAT_VERSION,
      exportedAt: parsed.exportedAt,
      data: {
        tasks,
        focusSessions,
        cycleState: {
          nextCyclePosition: rawCycle.nextCyclePosition,
          updatedAt: rawCycle.updatedAt,
        },
        aiImportReceipts,
      },
    },
  };
}

export interface BackupExportAdapters {
  chooseSavePath(defaultFileName: string): Promise<string | null>;
  writeTextFile?: (targetPath: string, content: string) => void;
}

export interface BackupOpenAdapters {
  chooseOpenPath(): Promise<string | null>;
  readTextFile?: (sourcePath: string) => string;
}

interface PendingRestoreEntry {
  readonly previewId: string;
  readonly document: BackupDocumentV1;
  destinationToken: string;
}

export class BackupService {
  private pending: PendingRestoreEntry | null = null;

  constructor(
    private readonly store: FocusStore,
    private readonly isTimerReady: () => boolean,
    private readonly onRestored: (nextCyclePosition: CyclePosition) => void,
    private readonly now: () => number = () => Date.now(),
    private readonly makeId: () => string = () => randomUUID(),
  ) {}

  async exportBackup(adapters: BackupExportAdapters): Promise<ExportBackupJsonResult> {
    const today = formatLocalDate(new Date(this.now()));
    const defaultFileName = `floating-pomodoro-backup-${today}.json`;

    let targetPath: string | null;
    try {
      targetPath = await adapters.chooseSavePath(defaultFileName);
    } catch {
      return { ok: false, error: 'Could not open the save dialog.' };
    }

    if (!targetPath) {
      return { ok: true, canceled: true };
    }

    try {
      const doc = buildBackupDocument(this.store, this.now);
      const serialized = `${JSON.stringify(doc, null, 2)}\n`;
      const writeFn = adapters.writeTextFile ?? writeFileAtomically;
      writeFn(targetPath, serialized);
      return {
        ok: true,
        canceled: false,
        exportedAt: doc.exportedAt,
        taskCount: doc.data.tasks.length,
        sessionCount: doc.data.focusSessions.length,
        receiptCount: doc.data.aiImportReceipts.length,
      };
    } catch {
      return { ok: false, error: 'Could not write the backup file. Check folder permissions and try again.' };
    }
  }

  async previewRestore(adapters: BackupOpenAdapters): Promise<PreviewRestoreBackupResult> {
    let sourcePath: string | null;
    try {
      sourcePath = await adapters.chooseOpenPath();
    } catch {
      return { ok: false, error: 'Could not open the file picker.' };
    }

    if (!sourcePath) {
      return { ok: true, canceled: true };
    }

    let rawText: string;
    try {
      if (adapters.readTextFile) {
        rawText = adapters.readTextFile(sourcePath);
      } else {
        const stats = statSync(sourcePath);
        if (stats.size > MAX_BACKUP_FILE_BYTES) {
          return { ok: false, error: 'This backup file is too large to restore.' };
        }
        rawText = readFileSync(sourcePath, 'utf8');
      }
    } catch {
      return { ok: false, error: 'Could not read the selected backup file.' };
    }

    const parsed = parseBackupDocument(rawText);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }

    const previewId = this.makeId();
    const destinationToken = this.store.getDestinationStateToken();
    this.pending = {
      previewId,
      document: parsed.document,
      destinationToken,
    };

    return {
      ok: true,
      canceled: false,
      preview: this.buildPreviewSummary(this.pending),
    };
  }

  cancelRestore(previewId: unknown): { readonly ok: true } {
    if (this.pending && (previewId === this.pending.previewId || previewId === undefined || previewId === null)) {
      this.pending = null;
    }
    return { ok: true };
  }

  clearPending(): void {
    this.pending = null;
  }

  confirmRestore(rawPreviewId: unknown): ConfirmRestoreBackupResult {
    if (typeof rawPreviewId !== 'string' || !this.pending || this.pending.previewId !== rawPreviewId) {
      return {
        ok: false,
        code: 'INVALID_PREVIEW',
        error: 'This backup preview is no longer active. Choose the backup file again.',
      };
    }

    if (!this.isTimerReady()) {
      return {
        ok: false,
        code: 'TIMER_ACTIVE',
        error: 'Finish or reset your active timer session to return to Ready before restoring a backup.',
        preview: this.buildPreviewSummary(this.pending),
      };
    }

    const currentToken = this.store.getDestinationStateToken();
    if (currentToken !== this.pending.destinationToken) {
      this.pending.destinationToken = currentToken;
      return {
        ok: false,
        code: 'DESTINATION_CHANGED',
        error: 'Your local planner data changed after this preview opened. Review the updated counts and confirm again.',
        preview: this.buildPreviewSummary(this.pending),
      };
    }

    const doc = this.pending.document;
    try {
      this.store.replaceAllFromBackup(doc.data);
    } catch {
      return {
        ok: false,
        code: 'RESTORE_FAILED',
        error: 'Could not restore the backup. Your existing local data was preserved.',
      };
    }

    this.pending = null;
    this.onRestored(doc.data.cycleState.nextCyclePosition);

    return {
      ok: true,
      taskCount: doc.data.tasks.length,
      sessionCount: doc.data.focusSessions.length,
      receiptCount: doc.data.aiImportReceipts.length,
      nextCyclePosition: doc.data.cycleState.nextCyclePosition,
    };
  }

  private buildPreviewSummary(entry: PendingRestoreEntry): RestoreBackupPreview {
    const counts = this.store.getDataCounts();
    return {
      previewId: entry.previewId,
      exportedAt: entry.document.exportedAt,
      incomingTaskCount: entry.document.data.tasks.length,
      incomingSessionCount: entry.document.data.focusSessions.length,
      incomingReceiptCount: entry.document.data.aiImportReceipts.length,
      incomingNextCyclePosition: entry.document.data.cycleState.nextCyclePosition,
      currentTaskCount: counts.taskCount,
      currentSessionCount: counts.completedSessionCount,
    };
  }
}
