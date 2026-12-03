import { isValidFocusDurationMinutes } from '../core/focus';
import {
  AI_PLANNER_LIMITS,
  DEFAULT_GEMINI_MODEL,
  type AiDraftTaskContext,
  type AiListModelsResult,
  type AiModelOption,
  type AiPlannerErrorInfo,
  type AiProviderPlanRequest,
  type AiProviderPlanResponse,
  type AiProviderResult,
  type AiProviderSuggestion,
} from '../shared/ai-planner-types';

export const GEMINI_API_ORIGIN = 'https://generativelanguage.googleapis.com';
export const GEMINI_MODELS_ENDPOINT = `${GEMINI_API_ORIGIN}/v1beta/models?pageSize=100`;
const MAX_MODELS_RESPONSE_BYTES = 524_288;
const MAX_MODELS_TO_PROBE = 12;
const MODEL_PROBE_CONCURRENCY = 4;
const MODEL_PROBE_TIMEOUT_MS = 8_000;
const VALID_MODEL_NAME = /^[a-z0-9][a-z0-9.-]{1,63}$/;
const NON_CHAT_MODEL_PATTERN =
  /(?:embedding|imagen|image|veo|lyria|aqa|tts|audio|live|robotics|computer-use|deep-research|vision|learnlm|nano|exp)/i;
const DATED_SNAPSHOT_SUFFIX = /-(?:\d{3}|\d{2}-\d{2}|\d{2}-\d{4}|\d{4})$/;
const BLOCKED_FINISH_REASONS = new Set([
  'SAFETY',
  'RECITATION',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
  'IMAGE_SAFETY',
]);

const MODEL_PROBE_BODY = JSON.stringify({
  contents: [{ role: 'user', parts: [{ text: 'Return ok true.' }] }],
  generationConfig: {
    temperature: 0,
    maxOutputTokens: 64,
    responseMimeType: 'application/json',
    responseSchema: {
      type: 'OBJECT',
      properties: {
        ok: { type: 'BOOLEAN' },
      },
      required: ['ok'],
    },
  },
});

export const GEMINI_PLAN_RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    reply: {
      type: 'STRING',
      description:
        'A concise plain-text explanation, revision note, time-budget note, or clarifying question for the user.',
    },
    suggestions: {
      type: 'ARRAY',
      description:
        'Ordered list of independently actionable Daily Tasks for the current plan. Return an empty array if asking a clarifying question without changing the draft.',
      items: {
        type: 'OBJECT',
        properties: {
          title: {
            type: 'STRING',
            description: 'Concise, independently actionable task title in plain text (1 to 100 characters).',
          },
          learningStep: {
            type: 'STRING',
            description: 'One short plain-text sentence describing the concrete learning or work step.',
          },
          estimatedPomodoros: {
            type: 'INTEGER',
            description: 'Positive whole number of Pomodoro focus sessions estimated for this task (at least 1).',
          },
        },
        required: ['title', 'learningStep', 'estimatedPomodoros'],
      },
    },
  },
  required: ['reply', 'suggestions'],
} as const;

export interface AiHttpRequest {
  readonly url: string;
  readonly method: 'GET' | 'POST';
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
  readonly redirect: 'error';
  readonly maxResponseBytes: number;
  readonly signal: AbortSignal;
}

export interface AiHttpResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly bodyText: string;
}

export type AiHttpTransport = (request: AiHttpRequest) => Promise<AiHttpResponse>;

export class ResponseTooLargeError extends Error {
  constructor() {
    super('Provider response exceeded the allowed size limit.');
    this.name = 'ResponseTooLargeError';
  }
}

export function buildGeminiEndpoint(model: string): string {
  if (!VALID_MODEL_NAME.test(model)) {
    throw new RangeError('Invalid Gemini model identifier');
  }
  return `${GEMINI_API_ORIGIN}/v1beta/models/${model}:generateContent`;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function formatDraftContext(currentDraft: readonly AiDraftTaskContext[]): string {
  if (currentDraft.length === 0) {
    return 'Current draft: none yet.';
  }
  const lines = currentDraft.map((item, index) => {
    const flags: string[] = [];
    if (item.imported) flags.push('already imported');
    else if (item.selected === false) flags.push('unchecked');
    const suffix = flags.length > 0 ? ` [${flags.join(', ')}]` : '';
    return `${index + 1}. ${item.title} (${item.estimatedPomodoros} Pomodoros) — ${item.learningStep}${suffix}`;
  });
  return `Current draft (reviewed by the user):\n${lines.join('\n')}`;
}

function buildSystemInstruction(request: AiProviderPlanRequest): string {
  return [
    'You are the optional AI Planner inside Floating Pomodoro, a desktop focus timer.',
    'Turn the user conversation into independently actionable Daily Tasks with realistic Pomodoro estimates.',
    `Selected focus session length: ${request.focusDurationMinutes} minutes per Pomodoro (estimates guide focus time and exclude breaks).`,
    formatDraftContext(request.currentDraft),
    'Rules:',
    `- Produce between 0 and ${AI_PLANNER_LIMITS.maxSuggestions} suggestions. Return an empty suggestions array only when asking a brief clarifying question because the request is too vague.`,
    `- Keep each title plain text, concise, and 1-${AI_PLANNER_LIMITS.maxTaskTitleChars} characters.`,
    `- Keep each learningStep plain text, concrete, and 1-${AI_PLANNER_LIMITS.maxLearningStepChars} characters.`,
    '- Set estimatedPomodoros to a positive whole integer (1 or more) scaled to the selected focus session length.',
    '- When the user gives a total time budget (such as 50 minutes), revise the tasks or estimates to fit that budget, or clearly explain in reply if the requested work exceeds the budget.',
    '- When the user asks to split, add, or revise tasks, build on the conversation and current draft above.',
    '- Use plain text only (no markdown formatting, HTML, calendar dates, or task IDs). Never claim tasks were already saved.',
  ].join('\n');
}

export function validatePlanRequest(
  request: AiProviderPlanRequest,
): { ok: true } | { ok: false; error: AiPlannerErrorInfo } {
  if (!isValidFocusDurationMinutes(request.focusDurationMinutes)) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', message: 'Invalid focus session duration.' },
    };
  }
  if (!Array.isArray(request.turns) || request.turns.length === 0 || request.turns.length > AI_PLANNER_LIMITS.maxTurns) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: `Conversation must contain between 1 and ${AI_PLANNER_LIMITS.maxTurns} messages.`,
      },
    };
  }
  let totalChars = 0;
  for (const turn of request.turns) {
    if ((turn.role !== 'user' && turn.role !== 'assistant') || typeof turn.text !== 'string') {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'Conversation contains an invalid message.' },
      };
    }
    const trimmed = turn.text.trim();
    if (trimmed.length === 0 || trimmed.length > AI_PLANNER_LIMITS.maxTurnChars) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: `Each message must be 1-${AI_PLANNER_LIMITS.maxTurnChars} characters.`,
        },
      };
    }
    totalChars += trimmed.length;
  }
  if (totalChars > AI_PLANNER_LIMITS.maxTotalTurnChars) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: 'Conversation reached the maximum context limit. Review or import the draft, then start a new conversation.',
      },
    };
  }
  if (!Array.isArray(request.currentDraft) || request.currentDraft.length > AI_PLANNER_LIMITS.maxCurrentDraftItems) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: `Current draft exceeds the maximum of ${AI_PLANNER_LIMITS.maxCurrentDraftItems} tasks.`,
      },
    };
  }
  for (const item of request.currentDraft) {
    if (
      typeof item.title !== 'string' ||
      item.title.trim().length === 0 ||
      item.title.trim().length > AI_PLANNER_LIMITS.maxTaskTitleChars ||
      typeof item.learningStep !== 'string' ||
      item.learningStep.trim().length === 0 ||
      item.learningStep.trim().length > AI_PLANNER_LIMITS.maxLearningStepChars ||
      typeof item.estimatedPomodoros !== 'number' ||
      !Number.isInteger(item.estimatedPomodoros) ||
      item.estimatedPomodoros < AI_PLANNER_LIMITS.minEstimatedPomodoros ||
      item.estimatedPomodoros > AI_PLANNER_LIMITS.maxEstimatedPomodoros
    ) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'Current draft contains an invalid task entry.' },
      };
    }
  }
  return { ok: true };
}

export function buildGeminiRequestBody(request: AiProviderPlanRequest): Record<string, unknown> {
  return {
    systemInstruction: {
      parts: [{ text: buildSystemInstruction(request) }],
    },
    contents: request.turns.map((turn) => ({
      role: turn.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: turn.text.trim() }],
    })),
    generationConfig: {
      temperature: 0.4,
      maxOutputTokens: 4096,
      responseMimeType: 'application/json',
      responseSchema: GEMINI_PLAN_RESPONSE_SCHEMA,
    },
  };
}

export function parseStructuredPlanOutput(
  parsed: unknown,
): { ok: true; response: AiProviderPlanResponse } | { ok: false; error: AiPlannerErrorInfo } {
  const invalid: { ok: false; error: AiPlannerErrorInfo } = {
    ok: false,
    error: {
      code: 'INVALID_RESPONSE',
      message: 'Gemini returned an unexpected plan format. Your current draft is unchanged.',
    },
  };

  if (!isPlainRecord(parsed)) return invalid;
  if (typeof parsed.reply !== 'string') return invalid;
  const reply = parsed.reply.trim();
  if (reply.length === 0 || reply.length > AI_PLANNER_LIMITS.maxReplyChars) return invalid;

  if (!Array.isArray(parsed.suggestions) || parsed.suggestions.length > AI_PLANNER_LIMITS.maxSuggestions) {
    return invalid;
  }

  const suggestions: AiProviderSuggestion[] = [];
  for (const item of parsed.suggestions) {
    if (!isPlainRecord(item)) return invalid;
    if (typeof item.title !== 'string' || typeof item.learningStep !== 'string') return invalid;
    const title = item.title.trim();
    const learningStep = item.learningStep.trim();
    const estimate = item.estimatedPomodoros;
    if (
      title.length === 0 ||
      title.length > AI_PLANNER_LIMITS.maxTaskTitleChars ||
      learningStep.length === 0 ||
      learningStep.length > AI_PLANNER_LIMITS.maxLearningStepChars ||
      typeof estimate !== 'number' ||
      !Number.isInteger(estimate) ||
      estimate < AI_PLANNER_LIMITS.minEstimatedPomodoros ||
      estimate > AI_PLANNER_LIMITS.maxEstimatedPomodoros
    ) {
      return invalid;
    }
    suggestions.push({
      title,
      learningStep,
      estimatedPomodoros: estimate,
    });
  }

  return { ok: true, response: { reply, suggestions } };
}

export function parseGeminiResponseEnvelope(
  rawBody: string,
): { ok: true; response: AiProviderPlanResponse } | { ok: false; error: AiPlannerErrorInfo } {
  let envelope: unknown;
  try {
    envelope = JSON.parse(rawBody);
  } catch {
    return {
      ok: false,
      error: {
        code: 'INVALID_RESPONSE',
        message: 'Gemini returned unreadable data. Your current draft is unchanged.',
      },
    };
  }

  if (!isPlainRecord(envelope)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_RESPONSE',
        message: 'Gemini returned an unexpected response structure. Your current draft is unchanged.',
      },
    };
  }

  if (isPlainRecord(envelope.promptFeedback) && typeof envelope.promptFeedback.blockReason === 'string') {
    return {
      ok: false,
      error: {
        code: 'BLOCKED_RESPONSE',
        message: 'Gemini could not generate a plan for this request. Try rephrasing your goal.',
      },
    };
  }

  if (!Array.isArray(envelope.candidates) || envelope.candidates.length === 0 || !isPlainRecord(envelope.candidates[0])) {
    return {
      ok: false,
      error: {
        code: 'INVALID_RESPONSE',
        message: 'Gemini did not return a plan candidate. Your current draft is unchanged.',
      },
    };
  }

  const candidate = envelope.candidates[0];
  if (typeof candidate.finishReason === 'string') {
    if (BLOCKED_FINISH_REASONS.has(candidate.finishReason)) {
      return {
        ok: false,
        error: {
          code: 'BLOCKED_RESPONSE',
          message: 'Gemini could not complete this response due to content restrictions. Try rephrasing your goal.',
        },
      };
    }
    if (candidate.finishReason === 'MAX_TOKENS') {
      return {
        ok: false,
        error: {
          code: 'INVALID_RESPONSE',
          message: 'Gemini returned an incomplete response. Try shortening your request or starting a new conversation.',
        },
      };
    }
  }

  const content = isPlainRecord(candidate.content) ? candidate.content : null;
  const parts = content && Array.isArray(content.parts) ? content.parts : null;
  if (!parts || parts.length === 0) {
    return {
      ok: false,
      error: {
        code: 'INVALID_RESPONSE',
        message: 'Gemini returned an empty response. Your current draft is unchanged.',
      },
    };
  }

  const textParts: string[] = [];
  for (const part of parts) {
    if (isPlainRecord(part) && part.thought !== true && typeof part.text === 'string') {
      textParts.push(part.text);
    }
  }
  const combinedText = textParts.join('').trim();
  if (combinedText.length === 0) {
    return {
      ok: false,
      error: {
        code: 'INVALID_RESPONSE',
        message: 'Gemini returned an empty response. Your current draft is unchanged.',
      },
    };
  }

  let structured: unknown;
  try {
    structured = JSON.parse(combinedText);
  } catch {
    return {
      ok: false,
      error: {
        code: 'INVALID_RESPONSE',
        message: 'Gemini returned non-JSON plan output. Your current draft is unchanged.',
      },
    };
  }

  return parseStructuredPlanOutput(structured);
}

function parseRetryAfterSeconds(headers: Readonly<Record<string, string>>): number | undefined {
  let raw: string | undefined;
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === 'retry-after') {
      raw = value.trim();
      break;
    }
  }
  if (!raw) return undefined;

  if (/^\d+$/.test(raw)) {
    const seconds = Number(raw);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(seconds, 86_400);
    }
    return undefined;
  }

  const timestamp = Date.parse(raw);
  if (!Number.isNaN(timestamp)) {
    const delta = Math.ceil((timestamp - Date.now()) / 1000);
    if (delta > 0) return Math.min(delta, 86_400);
  }
  return undefined;
}

function looksLikeInvalidApiKeyBody(bodyText: string): boolean {
  try {
    const parsed: unknown = JSON.parse(bodyText);
    if (!isPlainRecord(parsed) || !isPlainRecord(parsed.error)) return false;
    const message = typeof parsed.error.message === 'string' ? parsed.error.message : '';
    if (/api key/i.test(message)) return true;
    if (Array.isArray(parsed.error.details)) {
      for (const detail of parsed.error.details) {
        if (isPlainRecord(detail) && detail.reason === 'API_KEY_INVALID') {
          return true;
        }
      }
    }
  } catch {
    // Ignore non-JSON error bodies
  }
  return false;
}

function mapHttpError(response: AiHttpResponse): AiPlannerErrorInfo {
  if (response.status === 401 || response.status === 403) {
    return {
      code: 'INVALID_KEY',
      message: 'Your Gemini API key was rejected. Check or replace the key and try again.',
    };
  }
  if (response.status === 400 && looksLikeInvalidApiKeyBody(response.bodyText)) {
    return {
      code: 'INVALID_KEY',
      message: 'Your Gemini API key was rejected. Check or replace the key and try again.',
    };
  }
  if (response.status === 404) {
    return {
      code: 'INVALID_RESPONSE',
      message: 'The selected Gemini model is not available for your API key. Open API Settings and find working models.',
    };
  }
  if (response.status === 429) {
    const retryAfterSeconds = parseRetryAfterSeconds(response.headers);
    return {
      code: 'RATE_LIMITED',
      message: retryAfterSeconds
        ? `Gemini rate limit or quota reached. Try again in about ${retryAfterSeconds} seconds.`
        : 'Gemini rate limit or quota reached. Wait before trying again.',
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    };
  }
  if (response.status === 408 || response.status >= 500 || (response.status >= 300 && response.status < 400)) {
    return {
      code: 'PROVIDER_UNAVAILABLE',
      message: 'Gemini is temporarily unavailable. Your current draft is unchanged.',
    };
  }
  return {
    code: 'INVALID_RESPONSE',
    message: 'Gemini could not process this request. Your current draft is unchanged.',
  };
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  const contentLengthHeader = response.headers.get('content-length');
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new ResponseTooLargeError();
    }
  }

  if (!response.body) {
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.byteLength > maxBytes) throw new ResponseTooLargeError();
    return buffer.toString('utf8');
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new ResponseTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total).toString('utf8');
}

export const defaultFetchTransport: AiHttpTransport = async (request) => {
  const response = await fetch(request.url, {
    method: request.method,
    headers: request.headers,
    ...(request.body !== undefined ? { body: request.body } : {}),
    redirect: request.redirect,
    signal: request.signal,
  });

  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });

  const bodyText = await readBoundedText(response, request.maxResponseBytes);
  return {
    status: response.status,
    headers,
    bodyText,
  };
};

export function parseGeminiModelsList(
  rawBody: string,
): { ok: true; models: readonly AiModelOption[] } | { ok: false; error: AiPlannerErrorInfo } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return {
      ok: false,
      error: {
        code: 'INVALID_RESPONSE',
        message: 'Could not read the list of Gemini models.',
      },
    };
  }
  if (!isPlainRecord(parsed) || !Array.isArray(parsed.models)) {
    return {
      ok: false,
      error: {
        code: 'INVALID_RESPONSE',
        message: 'Gemini returned an unexpected model list.',
      },
    };
  }

  const seen = new Set<string>();
  const allChat: AiModelOption[] = [];
  for (const entry of parsed.models) {
    if (!isPlainRecord(entry) || typeof entry.name !== 'string') continue;
    if (!entry.name.startsWith('models/')) continue;
    const id = entry.name.slice('models/'.length).trim();
    if (!id.startsWith('gemini-') || !VALID_MODEL_NAME.test(id) || NON_CHAT_MODEL_PATTERN.test(id)) {
      continue;
    }
    const methods = Array.isArray(entry.supportedGenerationMethods) ? entry.supportedGenerationMethods : [];
    if (!methods.includes('generateContent')) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    const displayName =
      typeof entry.displayName === 'string' && entry.displayName.trim().length > 0
        ? entry.displayName.trim()
        : id;
    allChat.push({ id, displayName });
  }

  const canonical = allChat.filter((m) => !DATED_SNAPSHOT_SUFFIX.test(m.id));
  const selected = canonical.length > 0 ? canonical : allChat;
  selected.sort((a, b) => b.id.localeCompare(a.id, undefined, { numeric: true }));
  return { ok: true, models: selected.slice(0, MAX_MODELS_TO_PROBE) };
}

export interface GeminiPlanProviderOptions {
  readonly model?: string;
  readonly transport?: AiHttpTransport;
  readonly timeoutMs?: number;
}

export interface AiPlanProvider {
  readonly model: string;
  generatePlan(
    apiKey: string | null | undefined,
    request: AiProviderPlanRequest,
    signal?: AbortSignal,
    modelOverride?: string,
  ): Promise<AiProviderResult>;
  listModels?(apiKey: string | null | undefined, signal?: AbortSignal): Promise<AiListModelsResult>;
}

export class GeminiPlanProvider implements AiPlanProvider {
  readonly model: string;
  private readonly transport: AiHttpTransport;
  private readonly timeoutMs: number;

  constructor(options: GeminiPlanProviderOptions = {}) {
    this.model = options.model ?? DEFAULT_GEMINI_MODEL;
    buildGeminiEndpoint(this.model);
    this.transport = options.transport ?? defaultFetchTransport;
    this.timeoutMs = options.timeoutMs ?? AI_PLANNER_LIMITS.timeoutMs;
  }

  private async probeModel(apiKey: string, modelId: string, signal?: AbortSignal): Promise<boolean> {
    if (signal?.aborted) return false;
    const probeController = new AbortController();
    const onAbort = () => probeController.abort();
    signal?.addEventListener('abort', onAbort, { once: true });
    const timer = setTimeout(() => probeController.abort(), Math.min(this.timeoutMs, MODEL_PROBE_TIMEOUT_MS));
    try {
      const response = await this.transport({
        url: buildGeminiEndpoint(modelId),
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: MODEL_PROBE_BODY,
        redirect: 'error',
        maxResponseBytes: AI_PLANNER_LIMITS.maxResponseBytes,
        signal: probeController.signal,
      });
      return response.status >= 200 && response.status < 300;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }

  async listModels(apiKey: string | null | undefined, signal?: AbortSignal): Promise<AiListModelsResult> {
    const trimmedKey = typeof apiKey === 'string' ? apiKey.trim() : '';
    if (trimmedKey.length === 0) {
      return {
        ok: false,
        error: {
          code: 'MISSING_KEY',
          message: 'Add your Gemini API key before loading available models.',
        },
      };
    }

    if (signal?.aborted) {
      return {
        ok: false,
        error: {
          code: 'CANCELLED',
          message: 'Model check cancelled.',
        },
      };
    }

    const controller = new AbortController();
    let timedOut = false;
    const onCallerAbort = () => controller.abort();
    signal?.addEventListener('abort', onCallerAbort, { once: true });
    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);

    try {
      const httpResponse = await this.transport({
        url: GEMINI_MODELS_ENDPOINT,
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'x-goog-api-key': trimmedKey,
        },
        redirect: 'error',
        maxResponseBytes: MAX_MODELS_RESPONSE_BYTES,
        signal: controller.signal,
      });

      if (Buffer.byteLength(httpResponse.bodyText, 'utf8') > MAX_MODELS_RESPONSE_BYTES) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            message: 'Gemini returned an oversized model list.',
          },
        };
      }

      if (httpResponse.status < 200 || httpResponse.status >= 300) {
        return { ok: false, error: mapHttpError(httpResponse) };
      }

      const parsed = parseGeminiModelsList(httpResponse.bodyText);
      if (!parsed.ok) {
        return { ok: false, error: parsed.error };
      }

      const candidates = parsed.models;
      const workingFlags = new Array<boolean>(candidates.length).fill(false);
      let cursor = 0;
      const workers = Array.from(
        { length: Math.min(MODEL_PROBE_CONCURRENCY, candidates.length) },
        async () => {
          while (cursor < candidates.length && !signal?.aborted) {
            const index = cursor++;
            workingFlags[index] = await this.probeModel(trimmedKey, candidates[index].id, signal);
          }
        },
      );
      await Promise.all(workers);

      if (signal?.aborted) {
        return { ok: false, error: { code: 'CANCELLED', message: 'Model check cancelled.' } };
      }

      const verified = candidates.filter((_model, idx) => workingFlags[idx]);
      return { ok: true, models: verified, testedCount: candidates.length };
    } catch (error) {
      if (signal?.aborted) {
        return { ok: false, error: { code: 'CANCELLED', message: 'Model refresh cancelled.' } };
      }
      if (timedOut) {
        return { ok: false, error: { code: 'TIMEOUT', message: 'Loading Gemini models timed out.' } };
      }
      if (error instanceof ResponseTooLargeError) {
        return { ok: false, error: { code: 'INVALID_RESPONSE', message: 'Gemini returned an oversized model list.' } };
      }
      return {
        ok: false,
        error: {
          code: 'PROVIDER_UNAVAILABLE',
          message: 'Could not reach Gemini to load models. Check your connection and try again.',
        },
      };
    } finally {
      clearTimeout(timeoutHandle);
      signal?.removeEventListener('abort', onCallerAbort);
    }
  }

  async generatePlan(
    apiKey: string | null | undefined,
    request: AiProviderPlanRequest,
    signal?: AbortSignal,
    modelOverride?: string,
  ): Promise<AiProviderResult> {
    const targetModel = modelOverride ?? this.model;
    let endpointUrl: string;
    try {
      endpointUrl = buildGeminiEndpoint(targetModel);
    } catch {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Invalid Gemini model selected.',
        },
      };
    }

    const trimmedKey = typeof apiKey === 'string' ? apiKey.trim() : '';
    if (trimmedKey.length === 0) {
      return {
        ok: false,
        error: {
          code: 'MISSING_KEY',
          message: 'Add your Gemini API key before sending a planning message.',
        },
      };
    }

    const validRequest = validatePlanRequest(request);
    if (!validRequest.ok) {
      return { ok: false, error: validRequest.error };
    }

    const body = JSON.stringify(buildGeminiRequestBody(request));
    if (Buffer.byteLength(body, 'utf8') > AI_PLANNER_LIMITS.maxRequestBytes) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Request exceeds the maximum payload size. Shorten your message or start a new conversation.',
        },
      };
    }

    if (signal?.aborted) {
      return {
        ok: false,
        error: {
          code: 'CANCELLED',
          message: 'Request cancelled.',
        },
      };
    }

    const controller = new AbortController();
    let timedOut = false;
    const onCallerAbort = () => controller.abort();
    signal?.addEventListener('abort', onCallerAbort, { once: true });
    const timeoutHandle = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, this.timeoutMs);

    try {
      const httpResponse = await this.transport({
        url: endpointUrl,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-goog-api-key': trimmedKey,
        },
        body,
        redirect: 'error',
        maxResponseBytes: AI_PLANNER_LIMITS.maxResponseBytes,
        signal: controller.signal,
      });

      if (Buffer.byteLength(httpResponse.bodyText, 'utf8') > AI_PLANNER_LIMITS.maxResponseBytes) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            message: 'Gemini returned an oversized response. Your current draft is unchanged.',
          },
        };
      }

      if (httpResponse.status < 200 || httpResponse.status >= 300) {
        return { ok: false, error: mapHttpError(httpResponse) };
      }

      const parsed = parseGeminiResponseEnvelope(httpResponse.bodyText);
      if (!parsed.ok) {
        return { ok: false, error: parsed.error };
      }
      return {
        ok: true,
        response: parsed.response,
        model: targetModel,
      };
    } catch (error) {
      if (signal?.aborted) {
        return {
          ok: false,
          error: {
            code: 'CANCELLED',
            message: 'Request cancelled.',
          },
        };
      }
      if (timedOut) {
        return {
          ok: false,
          error: {
            code: 'TIMEOUT',
            message: 'Gemini took too long to respond. Your current draft is unchanged.',
          },
        };
      }
      if (error instanceof ResponseTooLargeError) {
        return {
          ok: false,
          error: {
            code: 'INVALID_RESPONSE',
            message: 'Gemini returned an oversized response. Your current draft is unchanged.',
          },
        };
      }
      return {
        ok: false,
        error: {
          code: 'PROVIDER_UNAVAILABLE',
          message: 'Could not reach Gemini. Check your connection and try again.',
        },
      };
    } finally {
      clearTimeout(timeoutHandle);
      signal?.removeEventListener('abort', onCallerAbort);
    }
  }
}
