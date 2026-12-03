import {
  MAX_TASK_ESTIMATE,
  MAX_TASK_TITLE_LENGTH,
  MIN_TASK_ESTIMATE,
  type FocusDurationMinutes,
} from '../core/focus';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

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

export interface AiPlannerApi {
  getKeyStatus(): Promise<AiKeyStatus>;
  setApiKey(input: SetAiApiKeyInput): Promise<AiKeyActionResult>;
  forgetApiKey(): Promise<AiKeyActionResult>;
}
