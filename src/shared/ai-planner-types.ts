import {
  MAX_TASK_ESTIMATE,
  MAX_TASK_TITLE_LENGTH,
  MIN_TASK_ESTIMATE,
  type FocusDurationMinutes,
} from '../core/focus';
import type { TaskRecord } from './v2-types';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export const RECOMMENDED_GEMINI_MODELS: readonly AiModelOption[] = [
  { id: 'gemini-3.5-flash-lite', displayName: 'Gemini 3.5 Flash-Lite' },
  { id: 'gemini-3.8-flash', displayName: 'Gemini 3.8 Flash' },
  { id: 'gemini-2.5-flash-lite', displayName: 'Gemini 2.5 Flash-Lite' },
];

export interface AiModelOption {
  readonly id: string;
  readonly displayName: string;
}

export type AiListModelsResult =
  | { readonly ok: true; readonly models: readonly AiModelOption[]; readonly testedCount?: number }
  | { readonly ok: false; readonly error: AiPlannerErrorInfo };

export const AI_PLANNER_LIMITS = {
  maxApiKeyChars: 512,
  maxTurns: 20,
  maxTurnChars: 2_000,
  maxTotalTurnChars: 16_000,
  maxCurrentDraftItems: 12,
  maxSuggestions: 12,
  maxReplyChars: 2_000,
  maxLearningStepChars: 240,
  maxTaskTitleChars: MAX_TASK_TITLE_LENGTH,
  minEstimatedPomodoros: MIN_TASK_ESTIMATE,
  maxEstimatedPomodoros: MAX_TASK_ESTIMATE,
  maxRequestBytes: 32_768,
  maxResponseBytes: 65_536,
  timeoutMs: 30_000,
} as const;

export type AiKeyStorageMode = 'none' | 'encrypted' | 'session';

export interface AiKeyStatus {
  readonly configured: boolean;
  readonly storageMode: AiKeyStorageMode;
  readonly encryptionAvailable: boolean;
  readonly model: string;
}

export interface SetAiApiKeyInput {
  readonly apiKey: string;
  readonly sessionOnly?: boolean;
}

export type AiPlannerErrorCode =
  | 'MISSING_KEY'
  | 'INVALID_KEY'
  | 'ENCRYPTION_UNAVAILABLE'
  | 'STORAGE_FAILED'
  | 'INVALID_INPUT'
  | 'RATE_LIMITED'
  | 'PROVIDER_UNAVAILABLE'
  | 'TIMEOUT'
  | 'CANCELLED'
  | 'BLOCKED_RESPONSE'
  | 'INVALID_RESPONSE'
  | 'STALE_DRAFT';

export interface AiPlannerErrorInfo {
  readonly code: AiPlannerErrorCode;
  readonly message: string;
  readonly retryAfterSeconds?: number;
}

export type AiKeyActionResult =
  | { readonly ok: true; readonly status: AiKeyStatus }
  | { readonly ok: false; readonly error: AiPlannerErrorInfo };

export interface AiConversationTurn {
  readonly role: 'user' | 'assistant';
  readonly text: string;
}

export interface AiDraftTaskContext {
  readonly title: string;
  readonly learningStep: string;
  readonly estimatedPomodoros: number;
  readonly selected?: boolean;
  readonly imported?: boolean;
}

export interface AiProviderSuggestion {
  readonly title: string;
  readonly learningStep: string;
  readonly estimatedPomodoros: number;
}

export interface AiProviderPlanRequest {
  readonly focusDurationMinutes: FocusDurationMinutes;
  readonly turns: readonly AiConversationTurn[];
  readonly currentDraft: readonly AiDraftTaskContext[];
}

export interface AiProviderPlanResponse {
  readonly reply: string;
  readonly suggestions: readonly AiProviderSuggestion[];
}

export type AiProviderResult =
  | { readonly ok: true; readonly response: AiProviderPlanResponse; readonly model: string }
  | { readonly ok: false; readonly error: AiPlannerErrorInfo };

export interface AiSessionMessage {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly text: string;
  readonly createdAt: number;
}

export interface AiDraftRow {
  readonly rowId: string;
  readonly title: string;
  readonly learningStep: string;
  readonly estimatedPomodoros: number;
  readonly selected: boolean;
  readonly imported: boolean;
  readonly importedTaskId: string | null;
  readonly editedLocally: boolean;
}

export interface AiDraftRevision {
  readonly revision: number;
  readonly destinationDate: string;
  readonly focusDurationMinutes: FocusDurationMinutes;
  readonly rows: readonly AiDraftRow[];
}

export interface AiPendingDraftRevision {
  readonly basedOnRevision: number;
  readonly destinationDate: string;
  readonly focusDurationMinutes: FocusDurationMinutes;
  readonly rows: readonly AiDraftRow[];
}

export interface AiPlannerSessionSnapshot {
  readonly sessionId: string;
  readonly messages: readonly AiSessionMessage[];
  readonly pendingMessage: string | null;
  readonly draft: AiDraftRevision | null;
  readonly pendingDraft: AiPendingDraftRevision | null;
  readonly busy: boolean;
  readonly atTurnLimit: boolean;
  readonly remainingTurns: number;
  readonly remainingChars: number;
  readonly lastError: AiPlannerErrorInfo | null;
  readonly keyStatus: AiKeyStatus;
}

export interface AiDraftRowEdit {
  readonly rowId: string;
  readonly title: string;
  readonly estimatedPomodoros: number;
  readonly selected: boolean;
}

export interface SendAiTurnInput {
  readonly text: string;
  readonly destinationDate: string;
  readonly focusDurationMinutes: FocusDurationMinutes;
  readonly draftRevision: number | null;
  readonly draftEdits?: readonly AiDraftRowEdit[];
  readonly retry?: boolean;
}

export type AiSessionActionResult =
  | { readonly ok: true; readonly session: AiPlannerSessionSnapshot }
  | { readonly ok: false; readonly error: AiPlannerErrorInfo; readonly session: AiPlannerSessionSnapshot };

export interface ImportDraftRowInput {
  readonly rowId: string;
  readonly title: string;
  readonly estimatedPomodoros: number;
}

export interface ImportAiDraftInput {
  readonly operationId: string;
  readonly draftRevision: number;
  readonly plannedDate: string;
  readonly rows: readonly ImportDraftRowInput[];
}

export interface ImportAiDraftOutcome {
  readonly operationId: string;
  readonly plannedDate: string;
  readonly replayed: boolean;
  readonly createdTaskIds: readonly string[];
  readonly tasks: readonly TaskRecord[];
  readonly importedRowIds: readonly string[];
}

export type ImportAiDraftResult =
  | { readonly ok: true; readonly outcome: ImportAiDraftOutcome; readonly session: AiPlannerSessionSnapshot }
  | { readonly ok: false; readonly error: AiPlannerErrorInfo; readonly session: AiPlannerSessionSnapshot };

export interface AiPlannerApi {
  getKeyStatus(): Promise<AiKeyStatus>;
  setApiKey(input: SetAiApiKeyInput): Promise<AiKeyActionResult>;
  forgetApiKey(): Promise<AiKeyActionResult>;
  setModel(model: string): Promise<AiKeyActionResult>;
  listModels(): Promise<AiListModelsResult>;
  getSession(): Promise<AiPlannerSessionSnapshot>;
  resetSession(): Promise<AiPlannerSessionSnapshot>;
  sendTurn(input: SendAiTurnInput): Promise<AiSessionActionResult>;
  cancelTurn(): Promise<AiPlannerSessionSnapshot>;
  resolvePendingRevision(accept: boolean): Promise<AiSessionActionResult>;
  importDraft(input: ImportAiDraftInput): Promise<ImportAiDraftResult>;
}
