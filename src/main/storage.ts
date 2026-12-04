import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite';
import {
  MAX_TASK_ESTIMATE,
  MAX_TASK_NOTE_LENGTH,
  MAX_TASK_TITLE_LENGTH,
  MIN_TASK_ESTIMATE,
  getWeekDates,
  isValidCyclePosition,
  isValidFocusDurationMinutes,
  isValidLocalDate,
  nextCyclePosition,
  offsetLocalDate,
  type CyclePosition,
  type FocusDurationMinutes,
} from '../core/focus';
import { AI_PLANNER_LIMITS } from '../shared/ai-planner-types';
import type {
  CompletedFocusSession,
  CreateTaskInput,
  CycleState,
  DashboardMetrics,
  DayHistorySummary,
  DayTaskBreakdown,
  RecordFocusCompletionInput,
  RecordFocusCompletionResult,
  TaskRecord,
  UpdateTaskInput,
  WeekDayBar,
  WeeklyHistorySummary,
} from '../shared/v2-types';

export const DATABASE_FILENAME = 'floating-pomodoro.sqlite';
export const CURRENT_SCHEMA_VERSION = 4;

export interface BatchImportTaskItem {
  readonly rowId: string;
  readonly title: string;
  readonly estimatedPomodoros: number;
  readonly note?: string;
}

export interface BatchImportTasksInput {
  readonly operationId: string;
  readonly plannedDate: string;
  readonly items: readonly BatchImportTaskItem[];
}

export interface BatchImportTasksResult {
  readonly operationId: string;
  readonly plannedDate: string;
  readonly replayed: boolean;
  readonly createdTaskIds: readonly string[];
  readonly tasks: readonly TaskRecord[];
  readonly rowToTaskId: Readonly<Record<string, string>>;
}

export interface WeeklyExportSessionRow {
  readonly runId: string;
  readonly completionDay: string;
  readonly completedAt: number;
  readonly taskTitle: string | null;
  readonly durationMinutes: FocusDurationMinutes;
  readonly cyclePosition: CyclePosition;
}

export interface WeeklyExportData {
  readonly weekStart: string;
  readonly weekEnd: string;
  readonly rows: readonly WeeklyExportSessionRow[];
}

export interface BackupTaskRecord {
  readonly id: string;
  readonly title: string;
  readonly note: string;
  readonly plannedDate: string;
  readonly estimatedPomodoros: number;
  readonly completed: boolean;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface BackupFocusSessionRecord {
  readonly runId: string;
  readonly taskId: string | null;
  readonly taskTitle: string | null;
  readonly completedAt: number;
  readonly completionDay: string;
  readonly durationMinutes: FocusDurationMinutes;
  readonly cyclePosition: CyclePosition;
}

export interface BackupImportReceiptRecord {
  readonly operationId: string;
  readonly payloadFingerprint: string;
  readonly plannedDate: string;
  readonly createdTaskIds: readonly string[];
  readonly rowToTaskId: Readonly<Record<string, string>>;
  readonly createdAt: number;
}

export interface BackupDatabaseSnapshot {
  readonly tasks: readonly BackupTaskRecord[];
  readonly focusSessions: readonly BackupFocusSessionRecord[];
  readonly cycleState: CycleState;
  readonly aiImportReceipts: readonly BackupImportReceiptRecord[];
}

export class ImportReceiptConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ImportReceiptConflictError';
  }
}

type Row = Record<string, SQLOutputValue>;

function asString(value: SQLOutputValue, field: string): string {
  if (typeof value !== 'string') {
    throw new Error(`Expected string for ${field}`);
  }
  return value;
}

function asNullableString(value: SQLOutputValue, field: string): string | null {
  if (value === null) {
    return null;
  }
  return asString(value, field);
}

function asNumber(value: SQLOutputValue, field: string): number {
  if (typeof value !== 'number') {
    throw new Error(`Expected number for ${field}`);
  }
  return value;
}

function normalizeTitle(title: string): string {
  if (typeof title !== 'string') {
    throw new RangeError('Task title must be a string');
  }
  const trimmed = title.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_TASK_TITLE_LENGTH) {
    throw new RangeError(`Task title must be 1-${MAX_TASK_TITLE_LENGTH} non-empty characters`);
  }
  return trimmed;
}

function normalizeNote(note: string | undefined): string {
  if (note === undefined) {
    return '';
  }
  if (typeof note !== 'string') {
    throw new RangeError('Task note must be a string');
  }
  const normalized = note.replace(/\r\n?/g, '\n');
  if (normalized.length > MAX_TASK_NOTE_LENGTH) {
    throw new RangeError(`Task note must be ${MAX_TASK_NOTE_LENGTH} characters or fewer`);
  }
  return normalized.trim().length === 0 ? '' : normalized.trim();
}

function assertEstimate(value: number): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < MIN_TASK_ESTIMATE || value > MAX_TASK_ESTIMATE) {
    throw new RangeError(`Estimated Pomodoros must be an integer between ${MIN_TASK_ESTIMATE} and ${MAX_TASK_ESTIMATE}`);
  }
  return value;
}

function assertLocalDate(value: string, label: string): string {
  if (!isValidLocalDate(value)) {
    throw new RangeError(`Invalid ${label}: ${String(value)}`);
  }
  return value;
}

function assertNonEmptyId(value: string, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new RangeError(`${label} must be a non-empty string`);
  }
  return value;
}

function assertDurationMinutes(value: number): FocusDurationMinutes {
  if (!isValidFocusDurationMinutes(value)) {
    throw new RangeError(`Invalid focus duration minutes: ${String(value)}`);
  }
  return value;
}

function assertCyclePosition(value: number): CyclePosition {
  if (!isValidCyclePosition(value)) {
    throw new RangeError(`Invalid cycle position: ${String(value)}`);
  }
  return value;
}

function assertTimestamp(value: number, label: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative integer timestamp`);
  }
  return value;
}

function mapTaskRow(row: Row): TaskRecord {
  return {
    id: asString(row.id, 'id'),
    title: asString(row.title, 'title'),
    note: asString(row.note, 'note'),
    plannedDate: asString(row.planned_date, 'planned_date'),
    estimatedPomodoros: asNumber(row.estimated_pomodoros, 'estimated_pomodoros'),
    completed: asNumber(row.completed, 'completed') === 1,
    completedSessions: asNumber(row.completed_sessions, 'completed_sessions'),
    createdAt: asNumber(row.created_at, 'created_at'),
    updatedAt: asNumber(row.updated_at, 'updated_at'),
  };
}

function mapSessionRow(row: Row): CompletedFocusSession {
  return {
    runId: asString(row.run_id, 'run_id'),
    taskId: asNullableString(row.task_id, 'task_id'),
    completedAt: asNumber(row.completed_at, 'completed_at'),
    completionDay: asString(row.completion_day, 'completion_day'),
    durationMinutes: assertDurationMinutes(asNumber(row.duration_minutes, 'duration_minutes')),
    cyclePosition: assertCyclePosition(asNumber(row.cycle_position, 'cycle_position')),
  };
}

const SELECT_TASK_WITH_COUNT = `
  SELECT
    t.id,
    t.title,
    t.note,
    t.planned_date,
    t.estimated_pomodoros,
    t.completed,
    t.created_at,
    t.updated_at,
    COUNT(fs.run_id) AS completed_sessions
  FROM tasks t
  LEFT JOIN focus_sessions fs ON fs.task_id = t.id
`;

export class FocusStore {
  private readonly db: DatabaseSync;

  constructor(
    public readonly dbPath: string,
    private readonly now: () => number = () => Date.now(),
  ) {
    if (dbPath !== ':memory:') {
      mkdirSync(dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath, {
      enableForeignKeyConstraints: true,
      timeout: 5000,
    });
    try {
      this.db.exec('PRAGMA foreign_keys = ON');
      if (dbPath !== ':memory:') {
        this.db.exec('PRAGMA journal_mode = WAL');
        this.db.exec('PRAGMA synchronous = NORMAL');
      }
      this.initializeSchema();
    } catch (error) {
      this.close();
      throw error;
    }
  }

  getSchemaVersion(): number {
    const row = this.db.prepare('PRAGMA user_version').get();
    return row ? asNumber(row.user_version, 'user_version') : 0;
  }

  getCycleState(): CycleState {
    const row = this.db
      .prepare('SELECT next_cycle_position, updated_at FROM cycle_state WHERE id = 1')
      .get();
    if (!row) {
      throw new Error('Cycle state row is missing');
    }
    return {
      nextCyclePosition: assertCyclePosition(asNumber(row.next_cycle_position, 'next_cycle_position')),
      updatedAt: asNumber(row.updated_at, 'updated_at'),
    };
  }

  listTasksByDate(plannedDate: string): TaskRecord[] {
    const validDate = assertLocalDate(plannedDate, 'plannedDate');
    const rows = this.db
      .prepare(`
        ${SELECT_TASK_WITH_COUNT}
        WHERE t.planned_date = ?
        GROUP BY t.id
        ORDER BY t.created_at ASC, t.rowid ASC
      `)
      .all(validDate);
    return rows.map(mapTaskRow);
  }

  getTask(id: string): TaskRecord | null {
    const validId = assertNonEmptyId(id, 'Task id');
    const row = this.db
      .prepare(`
        ${SELECT_TASK_WITH_COUNT}
        WHERE t.id = ?
        GROUP BY t.id
      `)
      .get(validId);
    return row ? mapTaskRow(row) : null;
  }

  createTask(input: CreateTaskInput): TaskRecord {
    const title = normalizeTitle(input.title);
    const note = normalizeNote(input.note);
    const plannedDate = assertLocalDate(input.plannedDate, 'plannedDate');
    const estimatedPomodoros = assertEstimate(input.estimatedPomodoros);
    const timestamp = assertTimestamp(this.now(), 'now');
    const id = randomUUID();

    this.db
      .prepare(`
        INSERT INTO tasks (id, title, note, planned_date, estimated_pomodoros, completed, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 0, ?, ?)
      `)
      .run(id, title, note, plannedDate, estimatedPomodoros, timestamp, timestamp);

    const created = this.getTask(id);
    if (!created) {
      throw new Error('Failed to load newly created task');
    }
    return created;
  }

  updateTask(input: UpdateTaskInput): TaskRecord {
    const id = assertNonEmptyId(input.id, 'Task id');
    const title = normalizeTitle(input.title);
    const estimatedPomodoros = assertEstimate(input.estimatedPomodoros);
    const hasNote = input.note !== undefined;
    const note = hasNote ? normalizeNote(input.note) : null;
    const timestamp = assertTimestamp(this.now(), 'now');

    const result = hasNote
      ? this.db
          .prepare(`
            UPDATE tasks
            SET title = ?, note = ?, estimated_pomodoros = ?, updated_at = ?
            WHERE id = ?
          `)
          .run(title, note!, estimatedPomodoros, timestamp, id)
      : this.db
          .prepare(`
            UPDATE tasks
            SET title = ?, estimated_pomodoros = ?, updated_at = ?
            WHERE id = ?
          `)
          .run(title, estimatedPomodoros, timestamp, id);

    if (Number(result.changes) === 0) {
      throw new Error(`Task not found: ${id}`);
    }
    const updated = this.getTask(id);
    if (!updated) {
      throw new Error(`Task not found after update: ${id}`);
    }
    return updated;
  }

  moveTask(id: string, plannedDate: string): TaskRecord {
    const validId = assertNonEmptyId(id, 'Task id');
    const validDate = assertLocalDate(plannedDate, 'plannedDate');
    const timestamp = assertTimestamp(this.now(), 'now');

    const result = this.db
      .prepare(`
        UPDATE tasks
        SET planned_date = ?, updated_at = ?
        WHERE id = ?
      `)
      .run(validDate, timestamp, validId);

    if (Number(result.changes) === 0) {
      throw new Error(`Task not found: ${validId}`);
    }
    const moved = this.getTask(validId);
    if (!moved) {
      throw new Error(`Task not found after move: ${validId}`);
    }
    return moved;
  }

  setTaskCompleted(id: string, completed: boolean): TaskRecord {
    const validId = assertNonEmptyId(id, 'Task id');
    if (typeof completed !== 'boolean') {
      throw new RangeError('completed must be a boolean');
    }
    const timestamp = assertTimestamp(this.now(), 'now');

    const result = this.db
      .prepare(`
        UPDATE tasks
        SET completed = ?, updated_at = ?
        WHERE id = ?
      `)
      .run(completed ? 1 : 0, timestamp, validId);

    if (Number(result.changes) === 0) {
      throw new Error(`Task not found: ${validId}`);
    }
    const updated = this.getTask(validId);
    if (!updated) {
      throw new Error(`Task not found after status update: ${validId}`);
    }
    return updated;
  }

  deleteTask(id: string): TaskRecord {
    const validId = assertNonEmptyId(id, 'Task id');
    return this.inTransaction(() => {
      const existing = this.getTask(validId);
      if (!existing) {
        throw new Error(`Task not found: ${validId}`);
      }
      this.db
        .prepare(`
          UPDATE focus_sessions
          SET task_id = NULL, task_title = ?
          WHERE task_id = ?
        `)
        .run(existing.title, validId);
      this.db
        .prepare('DELETE FROM tasks WHERE id = ?')
        .run(validId);
      return existing;
    });
  }

  hasImportReceipt(operationId: string): boolean {
    if (typeof operationId !== 'string' || operationId.trim().length === 0) {
      return false;
    }
    const row = this.db
      .prepare('SELECT 1 AS present FROM ai_import_receipts WHERE operation_id = ?')
      .get(operationId.trim());
    return row !== undefined;
  }

  importTasksBatch(input: BatchImportTasksInput): BatchImportTasksResult {
    const operationId = assertNonEmptyId(input.operationId, 'operationId').trim();
    if (operationId.length > 128) {
      throw new RangeError('operationId must be 128 characters or fewer');
    }
    const plannedDate = assertLocalDate(input.plannedDate, 'plannedDate');
    if (!Array.isArray(input.items) || input.items.length === 0 || input.items.length > AI_PLANNER_LIMITS.maxSuggestions) {
      throw new RangeError(`Batch import must include 1-${AI_PLANNER_LIMITS.maxSuggestions} tasks`);
    }

    const seenRowIds = new Set<string>();
    const normalizedItems = input.items.map((item) => {
      const rowId = assertNonEmptyId(item.rowId, 'rowId').trim();
      if (seenRowIds.has(rowId)) {
        throw new RangeError(`Duplicate rowId in import batch: ${rowId}`);
      }
      seenRowIds.add(rowId);
      return {
        rowId,
        title: normalizeTitle(item.title),
        estimatedPomodoros: assertEstimate(item.estimatedPomodoros),
        note: normalizeNote(item.note),
      };
    });

    const canonicalPayload = JSON.stringify({
      plannedDate,
      items: normalizedItems.map(({ rowId, title, estimatedPomodoros }) => ({
        rowId,
        title,
        estimatedPomodoros,
      })),
    });
    const payloadFingerprint = createHash('sha256').update(canonicalPayload).digest('hex');

    return this.inTransaction(() => {
      const existing = this.db
        .prepare(`
          SELECT payload_fingerprint, planned_date, created_task_ids_json, row_task_map_json
          FROM ai_import_receipts
          WHERE operation_id = ?
        `)
        .get(operationId);

      if (existing) {
        const storedFingerprint = asString(existing.payload_fingerprint, 'payload_fingerprint');
        if (storedFingerprint !== payloadFingerprint) {
          throw new ImportReceiptConflictError(
            'This import operation ID was already used with a different task payload.',
          );
        }
        const storedDate = asString(existing.planned_date, 'planned_date');
        const createdTaskIds = JSON.parse(
          asString(existing.created_task_ids_json, 'created_task_ids_json'),
        ) as string[];
        const rowToTaskId = JSON.parse(
          asString(existing.row_task_map_json, 'row_task_map_json'),
        ) as Record<string, string>;
        const tasks: TaskRecord[] = [];
        for (const taskId of createdTaskIds) {
          const loaded = this.getTask(taskId);
          if (loaded) tasks.push(loaded);
        }
        return {
          operationId,
          plannedDate: storedDate,
          replayed: true,
          createdTaskIds,
          tasks,
          rowToTaskId,
        };
      }

      const timestamp = assertTimestamp(this.now(), 'now');
      const insertTask = this.db.prepare(`
        INSERT INTO tasks (id, title, note, planned_date, estimated_pomodoros, completed, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 0, ?, ?)
      `);

      const createdTaskIds: string[] = [];
      const rowToTaskId: Record<string, string> = {};
      for (const item of normalizedItems) {
        const taskId = randomUUID();
        insertTask.run(taskId, item.title, item.note, plannedDate, item.estimatedPomodoros, timestamp, timestamp);
        createdTaskIds.push(taskId);
        rowToTaskId[item.rowId] = taskId;
      }

      this.db
        .prepare(`
          INSERT INTO ai_import_receipts (
            operation_id,
            payload_fingerprint,
            planned_date,
            created_task_ids_json,
            row_task_map_json,
            created_at
          )
          VALUES (?, ?, ?, ?, ?, ?)
        `)
        .run(
          operationId,
          payloadFingerprint,
          plannedDate,
          JSON.stringify(createdTaskIds),
          JSON.stringify(rowToTaskId),
          timestamp,
        );

      const tasks: TaskRecord[] = [];
      for (const taskId of createdTaskIds) {
        const created = this.getTask(taskId);
        if (!created) {
          throw new Error('Failed to load newly imported task');
        }
        tasks.push(created);
      }

      return {
        operationId,
        plannedDate,
        replayed: false,
        createdTaskIds,
        tasks,
        rowToTaskId,
      };
    });
  }

  recordCompletedFocusRun(input: RecordFocusCompletionInput): RecordFocusCompletionResult {
    const runId = assertNonEmptyId(input.runId, 'runId');
    const taskId = input.taskId === null ? null : assertNonEmptyId(input.taskId, 'taskId');
    const completedAt = assertTimestamp(input.completedAt, 'completedAt');
    const completionDay = assertLocalDate(input.completionDay, 'completionDay');
    const durationMinutes = assertDurationMinutes(input.durationMinutes);

    return this.inTransaction(() => {
      const existingRow = this.db
        .prepare(`
          SELECT run_id, task_id, completed_at, completion_day, duration_minutes, cycle_position
          FROM focus_sessions
          WHERE run_id = ?
        `)
        .get(runId);

      const cycleState = this.getCycleState();
      if (existingRow) {
        const existingSession = mapSessionRow(existingRow);
        return {
          recorded: false,
          session: existingSession,
          completedPosition: existingSession.cyclePosition,
          nextCyclePosition: cycleState.nextCyclePosition,
        };
      }

      const completedPosition = cycleState.nextCyclePosition;
      const nextPosition = nextCyclePosition(completedPosition);

      this.db
        .prepare(`
          INSERT INTO focus_sessions (run_id, task_id, completed_at, completion_day, duration_minutes, cycle_position)
          VALUES (?, ?, ?, ?, ?, ?)
        `)
        .run(runId, taskId, completedAt, completionDay, durationMinutes, completedPosition);

      this.db
        .prepare(`
          UPDATE cycle_state
          SET next_cycle_position = ?, updated_at = ?
          WHERE id = 1
        `)
        .run(nextPosition, completedAt);

      const session: CompletedFocusSession = {
        runId,
        taskId,
        completedAt,
        completionDay,
        durationMinutes,
        cyclePosition: completedPosition,
      };
      return {
        recorded: true,
        session,
        completedPosition,
        nextCyclePosition: nextPosition,
      };
    });
  }

  listCompletedFocusRuns(completionDay?: string): CompletedFocusSession[] {
    if (completionDay !== undefined) {
      const validDay = assertLocalDate(completionDay, 'completionDay');
      const rows = this.db
        .prepare(`
          SELECT run_id, task_id, completed_at, completion_day, duration_minutes, cycle_position
          FROM focus_sessions
          WHERE completion_day = ?
          ORDER BY completed_at ASC, rowid ASC
        `)
        .all(validDay);
      return rows.map(mapSessionRow);
    }

    const rows = this.db
      .prepare(`
        SELECT run_id, task_id, completed_at, completion_day, duration_minutes, cycle_position
        FROM focus_sessions
        ORDER BY completed_at ASC, rowid ASC
      `)
      .all();
    return rows.map(mapSessionRow);
  }

  getDayHistory(completionDay: string): DayHistorySummary {
    const validDay = assertLocalDate(completionDay, 'completionDay');
    const rows = this.db
      .prepare(`
        SELECT
          fs.task_id,
          COALESCE(t.title, fs.task_title) AS task_title,
          COUNT(fs.run_id) AS session_count,
          SUM(fs.duration_minutes) AS focus_minutes,
          MIN(fs.completed_at) AS first_completed_at
        FROM focus_sessions fs
        LEFT JOIN tasks t ON t.id = fs.task_id
        WHERE fs.completion_day = ?
        GROUP BY fs.task_id, COALESCE(t.title, fs.task_title)
        ORDER BY first_completed_at ASC
      `)
      .all(validDay);

    let sessionCount = 0;
    let focusMinutes = 0;
    const tasks: DayTaskBreakdown[] = rows.map((row) => {
      const count = asNumber(row.session_count, 'session_count');
      const minutes = asNumber(row.focus_minutes, 'focus_minutes');
      sessionCount += count;
      focusMinutes += minutes;
      return {
        taskId: asNullableString(row.task_id, 'task_id'),
        taskTitle: asNullableString(row.task_title, 'task_title'),
        sessionCount: count,
        focusMinutes: minutes,
      };
    });

    return {
      date: validDay,
      sessionCount,
      focusMinutes,
      tasks,
    };
  }

  getWeeklyHistory(selectedDay: string): WeeklyHistorySummary {
    const validDay = assertLocalDate(selectedDay, 'selectedDay');
    const weekDates = getWeekDates(validDay);
    const weekStart = weekDates[0];
    const weekEnd = weekDates[6];

    const rows = this.db
      .prepare(`
        SELECT
          completion_day,
          COUNT(run_id) AS session_count,
          SUM(duration_minutes) AS focus_minutes
        FROM focus_sessions
        WHERE completion_day BETWEEN ? AND ?
        GROUP BY completion_day
      `)
      .all(weekStart, weekEnd);

    const byDay = new Map<string, { sessionCount: number; focusMinutes: number }>();
    for (const row of rows) {
      byDay.set(asString(row.completion_day, 'completion_day'), {
        sessionCount: asNumber(row.session_count, 'session_count'),
        focusMinutes: asNumber(row.focus_minutes, 'focus_minutes'),
      });
    }

    const days: WeekDayBar[] = weekDates.map((date) => {
      const totals = byDay.get(date);
      return {
        date,
        sessionCount: totals?.sessionCount ?? 0,
        focusMinutes: totals?.focusMinutes ?? 0,
      };
    });

    return {
      weekStart,
      weekEnd,
      days,
      selectedDay: this.getDayHistory(validDay),
    };
  }

  getWeeklyExportData(selectedDay: string): WeeklyExportData {
    const validDay = assertLocalDate(selectedDay, 'selectedDay');
    const weekDates = getWeekDates(validDay);
    const weekStart = weekDates[0];
    const weekEnd = weekDates[6];

    const rows = this.db
      .prepare(`
        SELECT
          fs.run_id,
          fs.completion_day,
          fs.completed_at,
          COALESCE(t.title, fs.task_title) AS task_title,
          fs.duration_minutes,
          fs.cycle_position
        FROM focus_sessions fs
        LEFT JOIN tasks t ON t.id = fs.task_id
        WHERE fs.completion_day BETWEEN ? AND ?
        ORDER BY fs.completion_day ASC, fs.completed_at ASC, fs.rowid ASC
      `)
      .all(weekStart, weekEnd);

    return {
      weekStart,
      weekEnd,
      rows: rows.map((row) => ({
        runId: asString(row.run_id, 'run_id'),
        completionDay: asString(row.completion_day, 'completion_day'),
        completedAt: asNumber(row.completed_at, 'completed_at'),
        taskTitle: asNullableString(row.task_title, 'task_title'),
        durationMinutes: assertDurationMinutes(asNumber(row.duration_minutes, 'duration_minutes')),
        cyclePosition: assertCyclePosition(asNumber(row.cycle_position, 'cycle_position')),
      })),
    };
  }

  getDashboardMetrics(selectedDay: string): DashboardMetrics {
    const validDay = assertLocalDate(selectedDay, 'selectedDay');
    const previousDay = offsetLocalDate(validDay, -1);
    const weeklyHistory = this.getWeeklyHistory(validDay);

    const sessionRow = this.db
      .prepare(`
        SELECT
          COUNT(run_id) AS session_count,
          COALESCE(SUM(duration_minutes), 0) AS focus_minutes
        FROM focus_sessions
        WHERE completion_day = ?
      `)
      .get(validDay) as Row;

    const prevSessionRow = this.db
      .prepare(`
        SELECT
          COUNT(run_id) AS session_count,
          COALESCE(SUM(duration_minutes), 0) AS focus_minutes
        FROM focus_sessions
        WHERE completion_day = ?
      `)
      .get(previousDay) as Row;

    const taskRow = this.db
      .prepare(`
        SELECT
          COUNT(*) AS total_tasks,
          COALESCE(SUM(completed), 0) AS completed_tasks
        FROM tasks
        WHERE planned_date = ?
      `)
      .get(validDay) as Row;

    const prevTaskRow = this.db
      .prepare(`
        SELECT COALESCE(SUM(completed), 0) AS completed_tasks
        FROM tasks
        WHERE planned_date = ?
      `)
      .get(previousDay) as Row;

    const weekTaskRow = this.db
      .prepare(`
        SELECT COALESCE(SUM(completed), 0) AS completed_tasks
        FROM tasks
        WHERE planned_date BETWEEN ? AND ?
      `)
      .get(weeklyHistory.weekStart, weeklyHistory.weekEnd) as Row;

    const activeDayRows = this.db
      .prepare(`
        SELECT DISTINCT completion_day
        FROM focus_sessions
        WHERE completion_day <= ?
        ORDER BY completion_day DESC
      `)
      .all(validDay);

    const activeDays = new Set<string>(
      activeDayRows.map((row) => asString(row.completion_day, 'completion_day')),
    );

    let streakCursor = activeDays.has(validDay) ? validDay : previousDay;
    let currentStreakDays = 0;
    while (activeDays.has(streakCursor)) {
      currentStreakDays++;
      streakCursor = offsetLocalDate(streakCursor, -1);
    }

    return {
      date: validDay,
      focusMinutes: asNumber(sessionRow.focus_minutes, 'focus_minutes'),
      previousDayFocusMinutes: asNumber(prevSessionRow.focus_minutes, 'previous_day_focus_minutes'),
      completedTasks: asNumber(taskRow.completed_tasks, 'completed_tasks'),
      totalTasks: asNumber(taskRow.total_tasks, 'total_tasks'),
      previousDayCompletedTasks: asNumber(prevTaskRow.completed_tasks, 'previous_day_completed_tasks'),
      sessionCount: asNumber(sessionRow.session_count, 'session_count'),
      previousDaySessionCount: asNumber(prevSessionRow.session_count, 'previous_day_session_count'),
      currentStreakDays,
      weekCompletedTasks: asNumber(weekTaskRow.completed_tasks, 'week_completed_tasks'),
      weeklyHistory,
    };
  }

  getDataCounts(): { taskCount: number; completedSessionCount: number } {
    const taskRow = this.db.prepare('SELECT COUNT(*) AS count FROM tasks').get() as Record<string, SQLOutputValue>;
    const sessionRow = this.db
      .prepare('SELECT COUNT(*) AS count FROM focus_sessions')
      .get() as Record<string, SQLOutputValue>;
    return {
      taskCount: asNumber(taskRow.count, 'task_count'),
      completedSessionCount: asNumber(sessionRow.count, 'session_count'),
    };
  }

  getDestinationStateToken(): string {
    const snapshot = this.exportBackupSnapshot();
    return createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
  }

  exportBackupSnapshot(): BackupDatabaseSnapshot {
    return this.inTransaction(() => {
      const taskRows = this.db
        .prepare(`
          SELECT id, title, note, planned_date, estimated_pomodoros, completed, created_at, updated_at
          FROM tasks
          ORDER BY created_at ASC, rowid ASC
        `)
        .all();

      const sessionRows = this.db
        .prepare(`
          SELECT run_id, task_id, task_title, completed_at, completion_day, duration_minutes, cycle_position
          FROM focus_sessions
          ORDER BY completed_at ASC, rowid ASC
        `)
        .all();

      const receiptRows = this.db
        .prepare(`
          SELECT operation_id, payload_fingerprint, planned_date, created_task_ids_json, row_task_map_json, created_at
          FROM ai_import_receipts
          ORDER BY created_at ASC, rowid ASC
        `)
        .all();

      const cycleState = this.getCycleState();

      return {
        tasks: taskRows.map((row) => ({
          id: asString(row.id, 'id'),
          title: asString(row.title, 'title'),
          note: asString(row.note, 'note'),
          plannedDate: asString(row.planned_date, 'planned_date'),
          estimatedPomodoros: asNumber(row.estimated_pomodoros, 'estimated_pomodoros'),
          completed: asNumber(row.completed, 'completed') === 1,
          createdAt: asNumber(row.created_at, 'created_at'),
          updatedAt: asNumber(row.updated_at, 'updated_at'),
        })),
        focusSessions: sessionRows.map((row) => ({
          runId: asString(row.run_id, 'run_id'),
          taskId: asNullableString(row.task_id, 'task_id'),
          taskTitle: asNullableString(row.task_title, 'task_title'),
          completedAt: asNumber(row.completed_at, 'completed_at'),
          completionDay: asString(row.completion_day, 'completion_day'),
          durationMinutes: assertDurationMinutes(asNumber(row.duration_minutes, 'duration_minutes')),
          cyclePosition: assertCyclePosition(asNumber(row.cycle_position, 'cycle_position')),
        })),
        cycleState,
        aiImportReceipts: receiptRows.map((row) => ({
          operationId: asString(row.operation_id, 'operation_id'),
          payloadFingerprint: asString(row.payload_fingerprint, 'payload_fingerprint'),
          plannedDate: asString(row.planned_date, 'planned_date'),
          createdTaskIds: JSON.parse(
            asString(row.created_task_ids_json, 'created_task_ids_json'),
          ) as string[],
          rowToTaskId: JSON.parse(
            asString(row.row_task_map_json, 'row_task_map_json'),
          ) as Record<string, string>,
          createdAt: asNumber(row.created_at, 'created_at'),
        })),
      };
    });
  }

  replaceAllFromBackup(snapshot: BackupDatabaseSnapshot): void {
    this.inTransaction(() => {
      this.db.exec('DELETE FROM focus_sessions');
      this.db.exec('DELETE FROM ai_import_receipts');
      this.db.exec('DELETE FROM tasks');

      const insertTask = this.db.prepare(`
        INSERT INTO tasks (id, title, note, planned_date, estimated_pomodoros, completed, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const task of snapshot.tasks) {
        insertTask.run(
          task.id,
          task.title,
          task.note,
          task.plannedDate,
          task.estimatedPomodoros,
          task.completed ? 1 : 0,
          task.createdAt,
          task.updatedAt,
        );
      }

      const insertSession = this.db.prepare(`
        INSERT INTO focus_sessions (run_id, task_id, task_title, completed_at, completion_day, duration_minutes, cycle_position)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      for (const session of snapshot.focusSessions) {
        insertSession.run(
          session.runId,
          session.taskId,
          session.taskTitle,
          session.completedAt,
          session.completionDay,
          session.durationMinutes,
          session.cyclePosition,
        );
      }

      const insertReceipt = this.db.prepare(`
        INSERT INTO ai_import_receipts (operation_id, payload_fingerprint, planned_date, created_task_ids_json, row_task_map_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const receipt of snapshot.aiImportReceipts) {
        insertReceipt.run(
          receipt.operationId,
          receipt.payloadFingerprint,
          receipt.plannedDate,
          JSON.stringify(receipt.createdTaskIds),
          JSON.stringify(receipt.rowToTaskId),
          receipt.createdAt,
        );
      }

      this.db
        .prepare('UPDATE cycle_state SET next_cycle_position = ?, updated_at = ? WHERE id = 1')
        .run(snapshot.cycleState.nextCyclePosition, snapshot.cycleState.updatedAt);
    });
  }

  resetAllData(): void {
    const now = Date.now();
    this.inTransaction(() => {
      this.db.exec('DELETE FROM focus_sessions');
      this.db.exec('DELETE FROM ai_import_receipts');
      this.db.exec('DELETE FROM tasks');
      this.db
        .prepare('UPDATE cycle_state SET next_cycle_position = 1, updated_at = ? WHERE id = 1')
        .run(now);
    });
  }

  close(): void {
    if (this.db.isOpen) {
      this.db.close();
    }
  }

  private initializeSchema(): void {
    let version = this.getSchemaVersion();
    if (version > CURRENT_SCHEMA_VERSION) {
      throw new Error(
        `Unsupported database schema version ${version} (max supported: ${CURRENT_SCHEMA_VERSION})`,
      );
    }

    if (version < 1) {
      const initializedAt = assertTimestamp(this.now(), 'now');
      this.inTransaction(() => {
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS tasks (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND ${MAX_TASK_TITLE_LENGTH}),
            note TEXT NOT NULL DEFAULT '' CHECK(length(note) <= ${MAX_TASK_NOTE_LENGTH}),
            planned_date TEXT NOT NULL CHECK(length(planned_date) = 10),
            estimated_pomodoros INTEGER NOT NULL CHECK(estimated_pomodoros BETWEEN ${MIN_TASK_ESTIMATE} AND ${MAX_TASK_ESTIMATE}),
            completed INTEGER NOT NULL DEFAULT 0 CHECK(completed IN (0, 1)),
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
          ) STRICT;

          CREATE INDEX IF NOT EXISTS idx_tasks_planned_date
            ON tasks (planned_date, created_at);

          CREATE TABLE IF NOT EXISTS focus_sessions (
            run_id TEXT PRIMARY KEY,
            task_id TEXT NULL REFERENCES tasks(id),
            task_title TEXT NULL,
            completed_at INTEGER NOT NULL,
            completion_day TEXT NOT NULL CHECK(length(completion_day) = 10),
            duration_minutes INTEGER NOT NULL CHECK(duration_minutes IN (5, 10, 15, 20, 25, 30, 35, 40, 45, 50)),
            cycle_position INTEGER NOT NULL CHECK(cycle_position BETWEEN 1 AND 4)
          ) STRICT;

          CREATE INDEX IF NOT EXISTS idx_focus_sessions_day
            ON focus_sessions (completion_day, completed_at);

          CREATE INDEX IF NOT EXISTS idx_focus_sessions_task
            ON focus_sessions (task_id);

          CREATE TABLE IF NOT EXISTS cycle_state (
            id INTEGER PRIMARY KEY CHECK(id = 1),
            next_cycle_position INTEGER NOT NULL CHECK(next_cycle_position BETWEEN 1 AND 4),
            updated_at INTEGER NOT NULL
          ) STRICT;

          CREATE TABLE IF NOT EXISTS ai_import_receipts (
            operation_id TEXT PRIMARY KEY,
            payload_fingerprint TEXT NOT NULL,
            planned_date TEXT NOT NULL CHECK(length(planned_date) = 10),
            created_task_ids_json TEXT NOT NULL,
            row_task_map_json TEXT NOT NULL,
            created_at INTEGER NOT NULL
          ) STRICT;
        `);

        this.db
          .prepare(`
            INSERT OR IGNORE INTO cycle_state (id, next_cycle_position, updated_at)
            VALUES (1, 1, ?)
          `)
          .run(initializedAt);

        this.db.exec(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION}`);
      });
      version = CURRENT_SCHEMA_VERSION;
    }

    if (version < 2) {
      this.inTransaction(() => {
        this.db.exec('ALTER TABLE focus_sessions ADD COLUMN task_title TEXT NULL');
        this.db.exec('PRAGMA user_version = 2');
      });
      version = 2;
    }

    if (version < 3) {
      this.inTransaction(() => {
        this.db.exec(`
          CREATE TABLE ai_import_receipts (
            operation_id TEXT PRIMARY KEY,
            payload_fingerprint TEXT NOT NULL,
            planned_date TEXT NOT NULL CHECK(length(planned_date) = 10),
            created_task_ids_json TEXT NOT NULL,
            row_task_map_json TEXT NOT NULL,
            created_at INTEGER NOT NULL
          ) STRICT;
        `);
        this.db.exec('PRAGMA user_version = 3');
      });
      version = 3;
    }

    if (version < 4) {
      this.inTransaction(() => {
        this.db.exec(`ALTER TABLE tasks ADD COLUMN note TEXT NOT NULL DEFAULT '' CHECK(length(note) <= ${MAX_TASK_NOTE_LENGTH})`);
        this.db.exec('PRAGMA user_version = 4');
      });
      version = 4;
    }
  }

  private inTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      if (this.db.isTransaction) {
        this.db.exec('ROLLBACK');
      }
      throw error;
    }
  }
}
