import {
  MAX_TASK_ESTIMATE,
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
import type { FocusStore } from './storage';

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseExactKeys(value: unknown, expectedKeys: readonly string[], label: string): Record<string, unknown> {
  if (!isPlainRecord(value)) {
    throw new RangeError(`Invalid ${label}`);
  }
  const keys = Object.keys(value);
  if (keys.length !== expectedKeys.length || !expectedKeys.every((key) => key in value)) {
    throw new RangeError(`Invalid ${label} fields`);
  }
  return value;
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
  const record = parseExactKeys(raw, ['title', 'plannedDate', 'estimatedPomodoros'], 'createTask payload');
  return {
    title: parseTitle(record.title),
    plannedDate: parseLocalDate(record.plannedDate, 'plannedDate'),
    estimatedPomodoros: parseEstimate(record.estimatedPomodoros),
  };
}

export function parseUpdateTaskInput(raw: unknown): UpdateTaskInput {
  const record = parseExactKeys(raw, ['id', 'title', 'estimatedPomodoros'], 'updateTask payload');
  return {
    id: parseTaskId(record.id),
    title: parseTitle(record.title),
    estimatedPomodoros: parseEstimate(record.estimatedPomodoros),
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
}
