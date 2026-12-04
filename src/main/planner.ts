import {
  MAX_TASK_ESTIMATE,
  MAX_TASK_NOTE_LENGTH,
  MAX_TASK_TITLE_LENGTH,
  MIN_TASK_ESTIMATE,
  isValidLocalDate,
} from '../core/focus';
import type {
  CreateTaskInput,
  DashboardMetrics,
  TaskRecord,
  UpdateTaskInput,
  WeeklyHistorySummary,
} from '../shared/v2-types';
import { AI_PLANNER_LIMITS } from '../shared/ai-planner-types';
import type { BatchImportTaskItem, BatchImportTasksInput, BatchImportTasksResult, FocusStore } from './storage';

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseAllowedKeys(
  value: unknown,
  requiredKeys: readonly string[],
  optionalKeys: readonly string[],
  label: string,
): Record<string, unknown> {
  if (!isPlainRecord(value)) {
    throw new RangeError(`Invalid ${label}`);
  }
  const allowed = new Set([...requiredKeys, ...optionalKeys]);
  const keys = Object.keys(value);
  if (!requiredKeys.every((key) => key in value) || !keys.every((key) => allowed.has(key))) {
    throw new RangeError(`Invalid ${label} fields`);
  }
  return value;
}

function parseNote(value: unknown): string {
  if (typeof value !== 'string') {
    throw new RangeError('Task note must be a string');
  }
  const normalized = value.replace(/\r\n?/g, '\n');
  if (normalized.length > MAX_TASK_NOTE_LENGTH) {
    throw new RangeError(`Task note must be ${MAX_TASK_NOTE_LENGTH} characters or fewer`);
  }
  return normalized.trim().length === 0 ? '' : normalized.trim();
}

function parseTitle(value: unknown): string {
  if (typeof value !== 'string') {
    throw new RangeError('Task title must be a string');
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_TASK_TITLE_LENGTH) {
    throw new RangeError(`Task title must be 1-${MAX_TASK_TITLE_LENGTH} non-empty characters`);
  }
  return trimmed;
}

function parseEstimate(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < MIN_TASK_ESTIMATE || value > MAX_TASK_ESTIMATE) {
    throw new RangeError(`Estimated Pomodoros must be an integer between ${MIN_TASK_ESTIMATE} and ${MAX_TASK_ESTIMATE}`);
  }
  return value;
}

function parseLocalDate(value: unknown, label: string): string {
  if (!isValidLocalDate(value)) {
    throw new RangeError(`Invalid ${label}`);
  }
  return value;
}

function parseTaskId(value: unknown): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new RangeError('Task id must be a non-empty string');
  }
  return value;
}

function parseCompleted(value: unknown): boolean {
  if (typeof value !== 'boolean') {
    throw new RangeError('Task completion status must be a boolean');
  }
  return value;
}

export function parseCreateTaskInput(raw: unknown): CreateTaskInput {
  const record = parseAllowedKeys(
    raw,
    ['title', 'plannedDate', 'estimatedPomodoros'],
    ['note'],
    'createTask payload',
  );
  const note = record.note === undefined ? undefined : parseNote(record.note);
  return {
    title: parseTitle(record.title),
    plannedDate: parseLocalDate(record.plannedDate, 'plannedDate'),
    estimatedPomodoros: parseEstimate(record.estimatedPomodoros),
    ...(note !== undefined ? { note } : {}),
  };
}

export function parseUpdateTaskInput(raw: unknown): UpdateTaskInput {
  const record = parseAllowedKeys(
    raw,
    ['id', 'title', 'estimatedPomodoros'],
    ['note'],
    'updateTask payload',
  );
  const note = record.note === undefined ? undefined : parseNote(record.note);
  return {
    id: parseTaskId(record.id),
    title: parseTitle(record.title),
    estimatedPomodoros: parseEstimate(record.estimatedPomodoros),
    ...(note !== undefined ? { note } : {}),
  };
}

export function parseBatchImportTasksInput(raw: unknown): BatchImportTasksInput {
  const record = parseAllowedKeys(
    raw,
    ['operationId', 'plannedDate', 'items'],
    [],
    'importTasksBatch payload',
  );
  if (typeof record.operationId !== 'string' || record.operationId.trim().length === 0 || record.operationId.trim().length > 128) {
    throw new RangeError('operationId must be a non-empty string (max 128 chars)');
  }
  const plannedDate = parseLocalDate(record.plannedDate, 'plannedDate');
  if (!Array.isArray(record.items) || record.items.length === 0 || record.items.length > AI_PLANNER_LIMITS.maxSuggestions) {
    throw new RangeError(`Select 1-${AI_PLANNER_LIMITS.maxSuggestions} tasks to import`);
  }
  const seenRowIds = new Set<string>();
  const items: BatchImportTaskItem[] = record.items.map((rawItem) => {
    const item = parseAllowedKeys(
      rawItem,
      ['rowId', 'title', 'estimatedPomodoros'],
      ['note'],
      'import task item',
    );
    const rowId = parseTaskId(item.rowId).trim();
    if (seenRowIds.has(rowId)) {
      throw new RangeError('Duplicate draft row selected');
    }
    seenRowIds.add(rowId);
    const note = item.note === undefined ? undefined : parseNote(item.note);
    return {
      rowId,
      title: parseTitle(item.title),
      estimatedPomodoros: parseEstimate(item.estimatedPomodoros),
      ...(note !== undefined ? { note } : {}),
    };
  });
  return {
    operationId: record.operationId.trim(),
    plannedDate,
    items,
  };
}

export class PlannerService {
  constructor(private readonly store: FocusStore) {}

  listTasksByDate(rawDate: unknown): TaskRecord[] {
    return this.store.listTasksByDate(parseLocalDate(rawDate, 'plannedDate'));
  }

  createTask(rawInput: unknown): TaskRecord {
    return this.store.createTask(parseCreateTaskInput(rawInput));
  }

  updateTask(rawInput: unknown): TaskRecord {
    return this.store.updateTask(parseUpdateTaskInput(rawInput));
  }

  moveTask(rawId: unknown, rawDate: unknown): TaskRecord {
    return this.store.moveTask(parseTaskId(rawId), parseLocalDate(rawDate, 'plannedDate'));
  }

  setTaskCompleted(rawId: unknown, rawCompleted: unknown): TaskRecord {
    return this.store.setTaskCompleted(parseTaskId(rawId), parseCompleted(rawCompleted));
  }

  deleteTask(rawId: unknown): TaskRecord {
    return this.store.deleteTask(parseTaskId(rawId));
  }

  getWeeklyHistory(rawDate: unknown): WeeklyHistorySummary {
    return this.store.getWeeklyHistory(parseLocalDate(rawDate, 'selectedDay'));
  }

  getDashboardMetrics(rawDate: unknown): DashboardMetrics {
    return this.store.getDashboardMetrics(parseLocalDate(rawDate, 'selectedDay'));
  }

  hasImportReceipt(operationId: string): boolean {
    return this.store.hasImportReceipt(operationId);
  }

  importTasksBatch(rawInput: unknown): BatchImportTasksResult {
    return this.store.importTasksBatch(parseBatchImportTasksInput(rawInput));
  }
}
