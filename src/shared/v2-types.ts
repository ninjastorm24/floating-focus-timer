import type { CyclePosition, FocusDurationMinutes } from '../core/focus';

export interface TaskRecord {
  readonly id: string;
  readonly title: string;
  readonly note: string;
  readonly plannedDate: string;
  readonly estimatedPomodoros: number;
  readonly completed: boolean;
  readonly completedSessions: number;
  readonly createdAt: number;
  readonly updatedAt: number;
}

export interface CreateTaskInput {
  readonly title: string;
  readonly note?: string;
  readonly plannedDate: string;
  readonly estimatedPomodoros: number;
}

export interface UpdateTaskInput {
  readonly id: string;
  readonly title: string;
  readonly note?: string;
  readonly estimatedPomodoros: number;
}

export interface CompletedFocusSession {
  readonly runId: string;
  readonly taskId: string | null;
  readonly completedAt: number;
  readonly completionDay: string;
  readonly durationMinutes: FocusDurationMinutes;
  readonly cyclePosition: CyclePosition;
}

export interface RecordFocusCompletionInput {
  readonly runId: string;
  readonly taskId: string | null;
  readonly completedAt: number;
  readonly completionDay: string;
  readonly durationMinutes: FocusDurationMinutes;
}

export interface RecordFocusCompletionResult {
  readonly recorded: boolean;
  readonly session: CompletedFocusSession;
  readonly completedPosition: CyclePosition;
  readonly nextCyclePosition: CyclePosition;
}

export interface CycleState {
  readonly nextCyclePosition: CyclePosition;
  readonly updatedAt: number;
}

export interface DayTaskBreakdown {
  readonly taskId: string | null;
  readonly taskTitle: string | null;
  readonly sessionCount: number;
  readonly focusMinutes: number;
}

export interface DayHistorySummary {
  readonly date: string;
  readonly sessionCount: number;
  readonly focusMinutes: number;
  readonly tasks: readonly DayTaskBreakdown[];
}

export interface WeekDayBar {
  readonly date: string;
  readonly sessionCount: number;
  readonly focusMinutes: number;
}

export interface WeeklyHistorySummary {
  readonly weekStart: string;
  readonly weekEnd: string;
  readonly days: readonly WeekDayBar[];
  readonly selectedDay: DayHistorySummary;
}

export interface DashboardMetrics {
  readonly date: string;
  readonly focusMinutes: number;
  readonly previousDayFocusMinutes: number;
  readonly completedTasks: number;
  readonly totalTasks: number;
  readonly previousDayCompletedTasks: number;
  readonly sessionCount: number;
  readonly previousDaySessionCount: number;
  readonly currentStreakDays: number;
  readonly weekCompletedTasks: number;
  readonly weeklyHistory: WeeklyHistorySummary;
}

export const APP_THEMES = ['violet', 'blue', 'green', 'teal', 'rose'] as const;
export type AppTheme = (typeof APP_THEMES)[number];
export const DEFAULT_APP_THEME: AppTheme = 'violet';

export function isValidAppTheme(value: unknown): value is AppTheme {
  return typeof value === 'string' && (APP_THEMES as readonly string[]).includes(value);
}

export const APP_APPEARANCES = ['light', 'dark', 'system'] as const;
export type AppAppearance = (typeof APP_APPEARANCES)[number];
export type ResolvedAppearance = 'light' | 'dark';
export const DEFAULT_APP_APPEARANCE: AppAppearance = 'light';

export function isValidAppAppearance(value: unknown): value is AppAppearance {
  return typeof value === 'string' && (APP_APPEARANCES as readonly string[]).includes(value);
}

export interface AlertSettings {
  readonly chimeEnabled: boolean;
  readonly notificationEnabled: boolean;
}

export interface UpdateAlertSettingsInput {
  readonly chimeEnabled?: boolean;
  readonly notificationEnabled?: boolean;
}

export interface AppPreferences extends AlertSettings {
  readonly theme: AppTheme;
  readonly appearance: AppAppearance;
}

export interface AppDataSummary {
  readonly taskCount: number;
  readonly completedSessionCount: number;
  readonly aiKeyConfigured: boolean;
  readonly theme: AppTheme;
  readonly appearance: AppAppearance;
  readonly chimeEnabled: boolean;
  readonly notificationEnabled: boolean;
}

export interface ResetAppDataInput {
  readonly includeAiSettings: boolean;
}

export interface ResetAppDataResult {
  readonly ok: true;
}

export type ExportHistoryCsvResult =
  | { readonly ok: true; readonly canceled: true }
  | {
      readonly ok: true;
      readonly canceled: false;
      readonly weekStart: string;
      readonly weekEnd: string;
      readonly rowCount: number;
      readonly totalFocusMinutes: number;
    }
  | { readonly ok: false; readonly error: string };

export type ExportBackupJsonResult =
  | { readonly ok: true; readonly canceled: true }
  | {
      readonly ok: true;
      readonly canceled: false;
      readonly exportedAt: string;
      readonly taskCount: number;
      readonly sessionCount: number;
      readonly receiptCount: number;
    }
  | { readonly ok: false; readonly error: string };

export interface RestoreBackupPreview {
  readonly previewId: string;
  readonly exportedAt: string;
  readonly incomingTaskCount: number;
  readonly incomingSessionCount: number;
  readonly incomingReceiptCount: number;
  readonly incomingNextCyclePosition: CyclePosition;
  readonly currentTaskCount: number;
  readonly currentSessionCount: number;
}

export type PreviewRestoreBackupResult =
  | { readonly ok: true; readonly canceled: true }
  | { readonly ok: true; readonly canceled: false; readonly preview: RestoreBackupPreview }
  | { readonly ok: false; readonly error: string };

export type ConfirmRestoreBackupResult =
  | {
      readonly ok: true;
      readonly taskCount: number;
      readonly sessionCount: number;
      readonly receiptCount: number;
      readonly nextCyclePosition: CyclePosition;
    }
  | {
      readonly ok: false;
      readonly code: 'TIMER_ACTIVE' | 'DESTINATION_CHANGED' | 'INVALID_PREVIEW' | 'RESTORE_FAILED';
      readonly error: string;
      readonly preview?: RestoreBackupPreview;
    };

export interface PlannerApi {
  listTasksByDate(plannedDate: string): Promise<TaskRecord[]>;
  createTask(input: CreateTaskInput): Promise<TaskRecord>;
  updateTask(input: UpdateTaskInput): Promise<TaskRecord>;
  moveTask(id: string, plannedDate: string): Promise<TaskRecord>;
  setTaskCompleted(id: string, completed: boolean): Promise<TaskRecord>;
  deleteTask(id: string): Promise<void>;
  getWeeklyHistory(selectedDay: string): Promise<WeeklyHistorySummary>;
  getDashboardMetrics(selectedDay: string): Promise<DashboardMetrics>;
  getAppDataSummary(): Promise<AppDataSummary>;
  resetAppData(input: ResetAppDataInput): Promise<ResetAppDataResult>;
  getTheme(): Promise<AppTheme>;
  setTheme(theme: AppTheme): Promise<AppTheme>;
  getPreferences(): Promise<AppPreferences>;
  setAlertSettings(input: UpdateAlertSettingsInput): Promise<AppPreferences>;
  setAppearance(appearance: AppAppearance): Promise<{ readonly appearance: AppAppearance; readonly resolved: ResolvedAppearance }>;
  exportWeeklyHistoryCsv(selectedDay: string): Promise<ExportHistoryCsvResult>;
  exportBackupJson(): Promise<ExportBackupJsonResult>;
  previewRestoreBackup(): Promise<PreviewRestoreBackupResult>;
  cancelRestoreBackup(previewId: string): Promise<{ readonly ok: true }>;
  confirmRestoreBackup(previewId: string): Promise<ConfirmRestoreBackupResult>;
}
