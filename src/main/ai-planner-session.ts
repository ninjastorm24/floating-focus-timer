import { randomUUID } from 'node:crypto';
import {
  isValidFocusDurationMinutes,
  isValidLocalDate,
  type FocusDurationMinutes,
} from '../core/focus';
import {
  AI_PLANNER_LIMITS,
  type AiConversationTurn,
  type AiDraftRevision,
  type AiDraftRow,
  type AiDraftRowEdit,
  type AiDraftTaskContext,
  type AiListModelsResult,
  type AiPendingDraftRevision,
  type AiPlannerErrorInfo,
  type AiPlannerSessionSnapshot,
  type AiProviderSuggestion,
  type AiSessionActionResult,
  type AiSessionMessage,
  type ImportAiDraftInput,
  type ImportAiDraftResult,
  type ImportDraftRowInput,
  type SendAiTurnInput,
} from '../shared/ai-planner-types';
import type { AiKeyStore } from './ai-planner-keys';
import type { AiPlanProvider } from './ai-planner-provider';
import type { PlannerService } from './planner';
import { ImportReceiptConflictError } from './storage';

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const SEND_TURN_ALLOWED_KEYS = new Set([
  'text',
  'destinationDate',
  'focusDurationMinutes',
  'draftRevision',
  'draftEdits',
  'retry',
]);

const DRAFT_EDIT_KEYS = ['rowId', 'title', 'estimatedPomodoros', 'selected'] as const;
const IMPORT_DRAFT_KEYS = ['operationId', 'draftRevision', 'plannedDate', 'rows'] as const;
const IMPORT_ROW_KEYS = ['rowId', 'title', 'estimatedPomodoros'] as const;

export function parseImportAiDraftInput(
  raw: unknown,
): { ok: true; value: ImportAiDraftInput } | { ok: false; error: AiPlannerErrorInfo } {
  const invalid = (message: string): { ok: false; error: AiPlannerErrorInfo } => ({
    ok: false,
    error: { code: 'INVALID_INPUT', message },
  });

  if (!isPlainRecord(raw)) return invalid('Invalid draft import payload.');
  const keys = Object.keys(raw);
  if (keys.length !== IMPORT_DRAFT_KEYS.length || !IMPORT_DRAFT_KEYS.every((k) => k in raw)) {
    return invalid('Draft import payload contains invalid fields.');
  }

  if (typeof raw.operationId !== 'string') return invalid('Invalid import operation ID.');
  const operationId = raw.operationId.trim();
  if (operationId.length === 0 || operationId.length > 128) {
    return invalid('Invalid import operation ID.');
  }

  if (typeof raw.draftRevision !== 'number' || !Number.isInteger(raw.draftRevision) || raw.draftRevision < 1) {
    return invalid('Invalid draft revision.');
  }

  if (!isValidLocalDate(raw.plannedDate)) {
    return invalid('Invalid destination date.');
  }

  if (!Array.isArray(raw.rows) || raw.rows.length === 0 || raw.rows.length > AI_PLANNER_LIMITS.maxSuggestions) {
    return invalid('Select at least one task to import.');
  }

  const seenRowIds = new Set<string>();
  const rows: ImportDraftRowInput[] = [];
  for (const item of raw.rows) {
    if (!isPlainRecord(item)) return invalid('Invalid task row selected for import.');
    const itemKeys = Object.keys(item);
    if (itemKeys.length !== IMPORT_ROW_KEYS.length || !IMPORT_ROW_KEYS.every((k) => k in item)) {
      return invalid('Selected task row contains invalid fields.');
    }
    if (typeof item.rowId !== 'string' || item.rowId.trim().length === 0) {
      return invalid('Invalid task row identifier.');
    }
    const rowId = item.rowId.trim();
    if (seenRowIds.has(rowId)) {
      return invalid('Duplicate task row selected.');
    }
    seenRowIds.add(rowId);

    if (typeof item.title !== 'string') return invalid('Task title must be a string.');
    const title = item.title.trim();
    if (title.length === 0 || title.length > AI_PLANNER_LIMITS.maxTaskTitleChars) {
      return invalid(`Task titles must be 1-${AI_PLANNER_LIMITS.maxTaskTitleChars} characters.`);
    }
    if (
      typeof item.estimatedPomodoros !== 'number' ||
      !Number.isInteger(item.estimatedPomodoros) ||
      item.estimatedPomodoros < AI_PLANNER_LIMITS.minEstimatedPomodoros ||
      item.estimatedPomodoros > AI_PLANNER_LIMITS.maxEstimatedPomodoros
    ) {
      return invalid(
        `Estimated Pomodoros must be an integer between ${AI_PLANNER_LIMITS.minEstimatedPomodoros} and ${AI_PLANNER_LIMITS.maxEstimatedPomodoros}.`,
      );
    }

    rows.push({
      rowId,
      title,
      estimatedPomodoros: item.estimatedPomodoros,
    });
  }

  return {
    ok: true,
    value: {
      operationId,
      draftRevision: raw.draftRevision,
      plannedDate: raw.plannedDate,
      rows,
    },
  };
}

export function parseSendAiTurnInput(
  raw: unknown,
): { ok: true; value: SendAiTurnInput } | { ok: false; error: AiPlannerErrorInfo } {
  const invalid = (message: string): { ok: false; error: AiPlannerErrorInfo } => ({
    ok: false,
    error: { code: 'INVALID_INPUT', message },
  });

  if (!isPlainRecord(raw)) return invalid('Invalid planning message payload.');
  for (const key of Object.keys(raw)) {
    if (!SEND_TURN_ALLOWED_KEYS.has(key)) {
      return invalid('Planning message payload contains invalid fields.');
    }
  }

  if (typeof raw.text !== 'string') return invalid('Enter a planning message.');
  const text = raw.text.trim();
  if (text.length === 0) return invalid('Enter a planning message.');
  if (text.length > AI_PLANNER_LIMITS.maxTurnChars) {
    return invalid(`Messages must be ${AI_PLANNER_LIMITS.maxTurnChars} characters or fewer.`);
  }

  if (!isValidLocalDate(raw.destinationDate)) {
    return invalid('Invalid destination date.');
  }

  if (!isValidFocusDurationMinutes(raw.focusDurationMinutes)) {
    return invalid('Invalid focus session duration.');
  }

  if (
    raw.draftRevision !== null &&
    (typeof raw.draftRevision !== 'number' || !Number.isInteger(raw.draftRevision) || raw.draftRevision < 1)
  ) {
    return invalid('Invalid draft revision.');
  }

  if (raw.retry !== undefined && typeof raw.retry !== 'boolean') {
    return invalid('Invalid retry flag.');
  }

  let draftEdits: AiDraftRowEdit[] | undefined;
  if (raw.draftEdits !== undefined) {
    if (!Array.isArray(raw.draftEdits) || raw.draftEdits.length > AI_PLANNER_LIMITS.maxCurrentDraftItems) {
      return invalid('Invalid draft edits.');
    }
    draftEdits = [];
    const seenIds = new Set<string>();
    for (const item of raw.draftEdits) {
      if (!isPlainRecord(item)) return invalid('Invalid draft edit entry.');
      const keys = Object.keys(item);
      if (keys.length !== DRAFT_EDIT_KEYS.length || !DRAFT_EDIT_KEYS.every((k) => k in item)) {
        return invalid('Draft edit entry contains invalid fields.');
      }
      if (typeof item.rowId !== 'string' || item.rowId.trim().length === 0 || seenIds.has(item.rowId)) {
        return invalid('Invalid draft row identifier.');
      }
      if (typeof item.title !== 'string') return invalid('Task title must be a string.');
      const trimmedTitle = item.title.trim();
      if (trimmedTitle.length === 0 || trimmedTitle.length > AI_PLANNER_LIMITS.maxTaskTitleChars) {
        return invalid(`Task titles must be 1-${AI_PLANNER_LIMITS.maxTaskTitleChars} characters.`);
      }
      if (
        typeof item.estimatedPomodoros !== 'number' ||
        !Number.isInteger(item.estimatedPomodoros) ||
        item.estimatedPomodoros < AI_PLANNER_LIMITS.minEstimatedPomodoros ||
        item.estimatedPomodoros > AI_PLANNER_LIMITS.maxEstimatedPomodoros
      ) {
        return invalid(
          `Estimated Pomodoros must be an integer between ${AI_PLANNER_LIMITS.minEstimatedPomodoros} and ${AI_PLANNER_LIMITS.maxEstimatedPomodoros}.`,
        );
      }
      if (typeof item.selected !== 'boolean') return invalid('Invalid task selection value.');
      seenIds.add(item.rowId);
      draftEdits.push({
        rowId: item.rowId,
        title: trimmedTitle,
        estimatedPomodoros: item.estimatedPomodoros,
        selected: item.selected,
      });
    }
  }

  return {
    ok: true,
    value: {
      text,
      destinationDate: raw.destinationDate,
      focusDurationMinutes: raw.focusDurationMinutes,
      draftRevision: raw.draftRevision,
      ...(draftEdits ? { draftEdits } : {}),
      ...(raw.retry !== undefined ? { retry: raw.retry } : {}),
    },
  };
}

interface MutableDraftRow {
  rowId: string;
  title: string;
  learningStep: string;
  estimatedPomodoros: number;
  selected: boolean;
  imported: boolean;
  importedTaskId: string | null;
  editedLocally: boolean;
}

interface MutableDraftRevision {
  revision: number;
  destinationDate: string;
  focusDurationMinutes: FocusDurationMinutes;
  rows: MutableDraftRow[];
}

interface MutablePendingDraftRevision {
  basedOnRevision: number;
  destinationDate: string;
  focusDurationMinutes: FocusDurationMinutes;
  rows: MutableDraftRow[];
}

export class AiPlannerService {
  private sessionId: string;
  private messages: AiSessionMessage[] = [];
  private pendingMessage: string | null = null;
  private draft: MutableDraftRevision | null = null;
  private pendingDraft: MutablePendingDraftRevision | null = null;
  private lastError: AiPlannerErrorInfo | null = null;
  private nextDraftRevision = 1;
  private epoch = 0;
  private activeRequest: { readonly epoch: number; readonly controller: AbortController } | null = null;
  private importQueue: Promise<void> = Promise.resolve();

  constructor(
    private readonly keys: AiKeyStore,
    private readonly provider: AiPlanProvider,
    private readonly now: () => number = () => Date.now(),
    private readonly makeId: () => string = () => randomUUID(),
  ) {
    this.sessionId = this.makeId();
    this.keys.setOnForget(() => {
      this.cancelActiveRequest();
    });
  }

  private committedChars(): number {
    return this.messages.reduce((sum, msg) => sum + msg.text.length, 0);
  }

  private cloneRows(rows: readonly MutableDraftRow[]): AiDraftRow[] {
    return rows.map((row) => ({ ...row }));
  }

  getSession(): AiPlannerSessionSnapshot {
    const usedChars = this.committedChars();
    const remainingTurns = Math.max(0, Math.floor((AI_PLANNER_LIMITS.maxTurns - this.messages.length) / 2));
    const remainingChars = Math.max(0, AI_PLANNER_LIMITS.maxTotalTurnChars - usedChars);
    return {
      sessionId: this.sessionId,
      messages: this.messages.map((m) => ({ ...m })),
      pendingMessage: this.pendingMessage,
      draft: this.draft
        ? {
            revision: this.draft.revision,
            destinationDate: this.draft.destinationDate,
            focusDurationMinutes: this.draft.focusDurationMinutes,
            rows: this.cloneRows(this.draft.rows),
          }
        : null,
      pendingDraft: this.pendingDraft
        ? {
            basedOnRevision: this.pendingDraft.basedOnRevision,
            destinationDate: this.pendingDraft.destinationDate,
            focusDurationMinutes: this.pendingDraft.focusDurationMinutes,
            rows: this.cloneRows(this.pendingDraft.rows),
          }
        : null,
      busy: this.activeRequest !== null,
      atTurnLimit: remainingTurns === 0 || remainingChars === 0,
      remainingTurns,
      remainingChars,
      lastError: this.lastError ? { ...this.lastError } : null,
      keyStatus: this.keys.getStatus(),
    };
  }

  private cancelActiveRequest(): boolean {
    if (!this.activeRequest) return false;
    this.epoch++;
    const controller = this.activeRequest.controller;
    this.activeRequest = null;
    controller.abort();
    return true;
  }

  cancelTurn(): AiPlannerSessionSnapshot {
    if (this.cancelActiveRequest()) {
      this.lastError = {
        code: 'CANCELLED',
        message: 'Request cancelled. Your previous draft and message are preserved.',
      };
    }
    return this.getSession();
  }

  resetSession(): AiPlannerSessionSnapshot {
    this.epoch++;
    if (this.activeRequest) {
      const controller = this.activeRequest.controller;
      this.activeRequest = null;
      controller.abort();
    }
    this.sessionId = this.makeId();
    this.messages = [];
    this.pendingMessage = null;
    this.draft = null;
    this.pendingDraft = null;
    this.lastError = null;
    return this.getSession();
  }

  private applyDraftEdits(edits: readonly AiDraftRowEdit[]): { ok: true } | { ok: false; error: AiPlannerErrorInfo } {
    if (!this.draft) {
      return {
        ok: false,
        error: {
          code: 'STALE_DRAFT',
          message: 'No active task draft exists for these edits.',
        },
      };
    }
    const byId = new Map(this.draft.rows.map((row) => [row.rowId, row]));
    for (const edit of edits) {
      const row = byId.get(edit.rowId);
      if (!row) {
        return {
          ok: false,
          error: {
            code: 'STALE_DRAFT',
            message: 'The task draft changed. Review the latest draft before sending.',
          },
        };
      }
      if (row.imported) {
        continue;
      }
      if (row.title !== edit.title || row.estimatedPomodoros !== edit.estimatedPomodoros) {
        row.editedLocally = true;
      }
      row.title = edit.title;
      row.estimatedPomodoros = edit.estimatedPomodoros;
      row.selected = edit.selected;
    }
    return { ok: true };
  }

  private hasUnimportedLocalEdits(): boolean {
    if (!this.draft) return false;
    return this.draft.rows.some((row) => !row.imported && row.editedLocally);
  }

  private buildDraftRows(suggestions: readonly AiProviderSuggestion[]): MutableDraftRow[] {
    return suggestions.map((item) => ({
      rowId: this.makeId(),
      title: item.title,
      learningStep: item.learningStep,
      estimatedPomodoros: item.estimatedPomodoros,
      selected: true,
      imported: false,
      importedTaskId: null,
      editedLocally: false,
    }));
  }

  private toDraftContext(): AiDraftTaskContext[] {
    if (!this.draft) return [];
    return this.draft.rows.map((row) => ({
      title: row.title,
      learningStep: row.learningStep,
      estimatedPomodoros: row.estimatedPomodoros,
      selected: row.selected,
      imported: row.imported,
    }));
  }

  resolvePendingRevision(rawAccept: unknown): AiSessionActionResult {
    if (typeof rawAccept !== 'boolean') {
      const error: AiPlannerErrorInfo = {
        code: 'INVALID_INPUT',
        message: 'Expected a boolean decision for the pending draft revision.',
      };
      return { ok: false, error, session: this.getSession() };
    }
    if (!this.pendingDraft) {
      const error: AiPlannerErrorInfo = {
        code: 'STALE_DRAFT',
        message: 'There is no pending draft revision to resolve.',
      };
      return { ok: false, error, session: this.getSession() };
    }

    if (rawAccept) {
      this.draft = {
        revision: this.nextDraftRevision++,
        destinationDate: this.pendingDraft.destinationDate,
        focusDurationMinutes: this.pendingDraft.focusDurationMinutes,
        rows: this.pendingDraft.rows,
      };
    }
    this.pendingDraft = null;
    this.lastError = null;
    return { ok: true, session: this.getSession() };
  }

  /**
   * Used by TASK-025 atomic import to inspect and mark committed draft rows.
   */
  getActiveDraft(): AiDraftRevision | null {
    return this.getSession().draft;
  }

  markRowsImported(draftRevision: number, importedTaskIdsByRowId: ReadonlyMap<string, string>): boolean {
    if (!this.draft || this.draft.revision !== draftRevision) {
      return false;
    }
    for (const row of this.draft.rows) {
      const taskId = importedTaskIdsByRowId.get(row.rowId);
      if (taskId) {
        row.imported = true;
        row.importedTaskId = taskId;
        row.selected = false;
      }
    }
    return true;
  }

  importDraft(rawInput: unknown, planner: PlannerService): Promise<ImportAiDraftResult> {
    const run = this.importQueue.then(() => this.performImport(rawInput, planner));
    this.importQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private performImport(rawInput: unknown, planner: PlannerService): ImportAiDraftResult {
    const parsed = parseImportAiDraftInput(rawInput);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error, session: this.getSession() };
    }
    const input = parsed.value;

    // Durable replay succeeds even if the draft has since advanced, been reset, or tasks were deleted.
    if (planner.hasImportReceipt(input.operationId)) {
      try {
        const replayed = planner.importTasksBatch({
          operationId: input.operationId,
          plannedDate: input.plannedDate,
          items: input.rows,
        });
        if (this.draft && this.draft.revision === input.draftRevision) {
          this.applyImportedRowsToDraft(input.rows, replayed.rowToTaskId);
        }
        return {
          ok: true,
          outcome: {
            operationId: replayed.operationId,
            plannedDate: replayed.plannedDate,
            replayed: replayed.replayed,
            createdTaskIds: replayed.createdTaskIds,
            tasks: replayed.tasks,
            importedRowIds: Object.keys(replayed.rowToTaskId),
          },
          session: this.getSession(),
        };
      } catch (error) {
        if (error instanceof ImportReceiptConflictError) {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message: 'This import operation ID was already used with a different set of tasks.',
            },
            session: this.getSession(),
          };
        }
        return {
          ok: false,
          error: {
            code: 'STORAGE_FAILED',
            message: 'Could not verify the prior import receipt. No tasks were changed.',
          },
          session: this.getSession(),
        };
      }
    }

    if (!this.draft || this.draft.revision !== input.draftRevision) {
      return {
        ok: false,
        error: {
          code: 'STALE_DRAFT',
          message: 'This task draft is no longer current. Review the latest draft before importing.',
        },
        session: this.getSession(),
      };
    }

    const byRowId = new Map(this.draft.rows.map((row) => [row.rowId, row]));
    for (const submitted of input.rows) {
      const row = byRowId.get(submitted.rowId);
      if (!row) {
        return {
          ok: false,
          error: {
            code: 'STALE_DRAFT',
            message: 'One or more selected suggestions are no longer in the current draft.',
          },
          session: this.getSession(),
        };
      }
      if (row.imported) {
        return {
          ok: false,
          error: {
            code: 'STALE_DRAFT',
            message: 'One or more selected suggestions were already imported to Daily Tasks.',
          },
          session: this.getSession(),
        };
      }
    }

    try {
      const itemsWithNotes = input.rows.map((submitted) => {
        const matched = byRowId.get(submitted.rowId);
        return {
          ...submitted,
          ...(matched && matched.learningStep.trim().length > 0 ? { note: matched.learningStep } : {}),
        };
      });
      const committed = planner.importTasksBatch({
        operationId: input.operationId,
        plannedDate: input.plannedDate,
        items: itemsWithNotes,
      });
      this.applyImportedRowsToDraft(input.rows, committed.rowToTaskId);
      this.lastError = null;
      return {
        ok: true,
        outcome: {
          operationId: committed.operationId,
          plannedDate: committed.plannedDate,
          replayed: committed.replayed,
          createdTaskIds: committed.createdTaskIds,
          tasks: committed.tasks,
          importedRowIds: Object.keys(committed.rowToTaskId),
        },
        session: this.getSession(),
      };
    } catch (error) {
      if (error instanceof ImportReceiptConflictError) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'This import operation ID was already used with a different set of tasks.',
          },
          session: this.getSession(),
        };
      }
      return {
        ok: false,
        error: {
          code: 'STORAGE_FAILED',
          message: 'Could not import the selected tasks. No tasks were added.',
        },
        session: this.getSession(),
      };
    }
  }

  private applyImportedRowsToDraft(
    submittedRows: readonly ImportDraftRowInput[],
    rowToTaskId: Readonly<Record<string, string>>,
  ): void {
    if (!this.draft) return;
    const submittedById = new Map(submittedRows.map((row) => [row.rowId, row]));
    for (const row of this.draft.rows) {
      const taskId = rowToTaskId[row.rowId];
      if (!taskId) continue;
      const submitted = submittedById.get(row.rowId);
      if (submitted) {
        row.title = submitted.title;
        row.estimatedPomodoros = submitted.estimatedPomodoros;
      }
      row.imported = true;
      row.importedTaskId = taskId;
      row.selected = false;
    }
  }

  async listModels(): Promise<AiListModelsResult> {
    const apiKey = this.keys.getKey();
    if (!apiKey) {
      return {
        ok: false,
        error: {
          code: 'MISSING_KEY',
          message: 'Save your Gemini API key first to load models available for your account.',
        },
      };
    }
    if (!this.provider.listModels) {
      return {
        ok: true,
        models: [{ id: this.keys.getModel(), displayName: this.keys.getModel() }],
      };
    }
    return this.provider.listModels(apiKey);
  }

  async sendTurn(rawInput: unknown): Promise<AiSessionActionResult> {
    if (this.activeRequest !== null) {
      const error: AiPlannerErrorInfo = {
        code: 'INVALID_INPUT',
        message: 'A planning request is already running. Cancel it before sending another message.',
      };
      return { ok: false, error, session: this.getSession() };
    }

    const parsed = parseSendAiTurnInput(rawInput);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error, session: this.getSession() };
    }
    const input = parsed.value;

    const currentRevision = this.draft ? this.draft.revision : null;
    if (input.draftRevision !== currentRevision) {
      const error: AiPlannerErrorInfo = {
        code: 'STALE_DRAFT',
        message: 'The task draft updated before this message was sent. Review the current draft and try again.',
      };
      return { ok: false, error, session: this.getSession() };
    }

    if (input.draftEdits && input.draftEdits.length > 0) {
      const applied = this.applyDraftEdits(input.draftEdits);
      if (!applied.ok) {
        return { ok: false, error: applied.error, session: this.getSession() };
      }
    }

    if (this.messages.length + 2 > AI_PLANNER_LIMITS.maxTurns) {
      const error: AiPlannerErrorInfo = {
        code: 'INVALID_INPUT',
        message: 'This conversation reached its turn limit. Review or import the draft, then start a new conversation.',
      };
      this.lastError = error;
      return { ok: false, error, session: this.getSession() };
    }

    if (this.committedChars() + input.text.length > AI_PLANNER_LIMITS.maxTotalTurnChars) {
      const error: AiPlannerErrorInfo = {
        code: 'INVALID_INPUT',
        message: 'This conversation reached its length limit. Review or import the draft, then start a new conversation.',
      };
      this.lastError = error;
      return { ok: false, error, session: this.getSession() };
    }

    const apiKey = this.keys.getKey();
    if (!apiKey) {
      const error: AiPlannerErrorInfo = {
        code: 'MISSING_KEY',
        message: 'Add your Gemini API key in API Settings before sending a planning message.',
      };
      this.pendingMessage = input.text;
      this.lastError = error;
      return { ok: false, error, session: this.getSession() };
    }

    const turns: AiConversationTurn[] = [
      ...this.messages.map((m) => ({ role: m.role, text: m.text })),
      { role: 'user', text: input.text },
    ];
    const currentDraft = this.toDraftContext();

    this.pendingMessage = input.text;
    this.lastError = null;
    const requestEpoch = ++this.epoch;
    const controller = new AbortController();
    this.activeRequest = { epoch: requestEpoch, controller };

    const result = await this.provider.generatePlan(
      apiKey,
      {
        focusDurationMinutes: input.focusDurationMinutes,
        turns,
        currentDraft,
      },
      controller.signal,
      this.keys.getModel(),
    );

    // Discard stale completions after cancellation, reset, key forget, or a newer epoch
    if (this.epoch !== requestEpoch) {
      const error: AiPlannerErrorInfo = {
        code: 'CANCELLED',
        message: 'Request cancelled.',
      };
      return { ok: false, error, session: this.getSession() };
    }

    this.activeRequest = null;

    if (!result.ok) {
      this.lastError = result.error;
      return { ok: false, error: result.error, session: this.getSession() };
    }

    const timestamp = this.now();
    this.messages.push(
      {
        id: this.makeId(),
        role: 'user',
        text: input.text,
        createdAt: timestamp,
      },
      {
        id: this.makeId(),
        role: 'assistant',
        text: result.response.reply,
        createdAt: timestamp,
      },
    );
    this.pendingMessage = null;
    this.lastError = null;

    if (result.response.suggestions.length > 0) {
      const newRows = this.buildDraftRows(result.response.suggestions);
      if (this.hasUnimportedLocalEdits() && this.draft) {
        this.pendingDraft = {
          basedOnRevision: this.draft.revision,
          destinationDate: input.destinationDate,
          focusDurationMinutes: input.focusDurationMinutes,
          rows: newRows,
        };
      } else {
        this.draft = {
          revision: this.nextDraftRevision++,
          destinationDate: input.destinationDate,
          focusDurationMinutes: input.focusDurationMinutes,
          rows: newRows,
        };
        this.pendingDraft = null;
      }
    }

    return { ok: true, session: this.getSession() };
  }
}
