import { deepStrictEqual, notStrictEqual, ok, strictEqual } from 'node:assert';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { AI_KEY_FILENAME, AiKeyStore, type SafeStorageAdapter } from '../src/main/ai-planner-keys';
import type { AiPlanProvider } from '../src/main/ai-planner-provider';
import { AiPlannerService, parseSendAiTurnInput } from '../src/main/ai-planner-session';
import {
  AI_PLANNER_LIMITS,
  DEFAULT_GEMINI_MODEL,
  type AiProviderPlanRequest,
  type AiProviderResult,
} from '../src/shared/ai-planner-types';

const memorySafeStorage: SafeStorageAdapter = {
  isEncryptionAvailable: () => true,
  encryptString: (text) => Buffer.from(`enc:${text}`, 'utf8'),
  decryptString: (buf) => buf.toString('utf8').replace(/^enc:/, ''),
};

function createKeyStoreWithDir(): { dir: string; keys: AiKeyStore } {
  const dir = mkdtempSync(join(tmpdir(), 'floating-pomodoro-ai-session-'));
  const keys = new AiKeyStore(join(dir, AI_KEY_FILENAME), memorySafeStorage);
  keys.setKey({ apiKey: 'AIzaSyFakeSessionTestKey00000001' });
  return { dir, keys };
}

test('two-topic SMC conversation, budget revision, separate chart practice and non-default focus duration', async () => {
  const { dir, keys } = createKeyStoreWithDir();
  try {
    const receivedRequests: AiProviderPlanRequest[] = [];
    const scriptedReplies: AiProviderResult[] = [
      {
        ok: true,
        model: DEFAULT_GEMINI_MODEL,
        response: {
          reply: 'I split this into one learning task per SMC concept, with chart examples included.',
          suggestions: [
            {
              title: 'Learn SMC order blocks',
              learningStep: 'Read the definition and label two examples on a chart.',
              estimatedPomodoros: 2,
            },
            {
              title: 'Learn SMC mitigation blocks',
              learningStep: 'Review a worked example and mark one independently.',
              estimatedPomodoros: 2,
            },
          ],
        },
      },
      {
        ok: true,
        model: DEFAULT_GEMINI_MODEL,
        response: {
          reply: 'Reduced each topic to 1 Pomodoro to fit your 50-minute focus budget.',
          suggestions: [
            {
              title: 'Learn SMC order blocks',
              learningStep: 'Study the core structure and label one example.',
              estimatedPomodoros: 1,
            },
            {
              title: 'Learn SMC mitigation blocks',
              learningStep: 'Compare mitigation criteria and annotate one example.',
              estimatedPomodoros: 1,
            },
          ],
        },
      },
      {
        ok: true,
        model: DEFAULT_GEMINI_MODEL,
        response: {
          reply: 'Moved chart practice into its own task (total 3 Pomodoros).',
          suggestions: [
            {
              title: 'Learn SMC order blocks',
              learningStep: 'Summarize bullish and bearish order block rules.',
              estimatedPomodoros: 1,
            },
            {
              title: 'Learn SMC mitigation blocks',
              learningStep: 'Summarize mitigation block invalidation rules.',
              estimatedPomodoros: 1,
            },
            {
              title: 'Practice SMC chart marking',
              learningStep: 'Mark one order block and one mitigation block on live charts.',
              estimatedPomodoros: 1,
            },
          ],
        },
      },
    ];

    const provider: AiPlanProvider = {
      model: DEFAULT_GEMINI_MODEL,
      async generatePlan(_apiKey, request) {
        receivedRequests.push(request);
        const next = scriptedReplies.shift();
        if (!next) throw new Error('Unexpected provider call');
        return next;
      },
    };

    let idCounter = 0;
    const service = new AiPlannerService(keys, provider, () => 1_000, () => `id-${++idCounter}`);

    // Turn 1: SMC order blocks and mitigation blocks
    const turn1 = await service.sendTurn({
      text: 'Today I want to learn SMC order blocks and mitigation blocks.',
      destinationDate: '2026-12-03',
      focusDurationMinutes: 25,
      draftRevision: null,
    });
    strictEqual(turn1.ok, true);
    strictEqual(turn1.session.messages.length, 2);
    ok(turn1.session.draft);
    strictEqual(turn1.session.draft.revision, 1);
    strictEqual(turn1.session.draft.focusDurationMinutes, 25);
    strictEqual(turn1.session.draft.destinationDate, '2026-12-03');
    strictEqual(turn1.session.draft.rows.length, 2);
    strictEqual(turn1.session.draft.rows[0].estimatedPomodoros, 2);
    strictEqual(turn1.session.draft.rows[1].estimatedPomodoros, 2);
    notStrictEqual(turn1.session.draft.rows[0].rowId, turn1.session.draft.rows[1].rowId);

    // Turn 2: 50-minute budget revision (verify prior turns and draft were passed)
    const turn2 = await service.sendTurn({
      text: 'I only have 50 minutes',
      destinationDate: '2026-12-03',
      focusDurationMinutes: 25,
      draftRevision: 1,
    });
    strictEqual(turn2.ok, true);
    ok(turn2.session.draft);
    strictEqual(turn2.session.draft.revision, 2);
    strictEqual(
      turn2.session.draft.rows.reduce((sum, r) => sum + r.estimatedPomodoros * 25, 0),
      50,
    );
    strictEqual(receivedRequests[1].turns.length, 3);
    strictEqual(receivedRequests[1].currentDraft.length, 2);

    // Turn 3: Separate chart practice with non-default focus duration (45 min)
    const turn3 = await service.sendTurn({
      text: 'Make chart practice separate',
      destinationDate: '2026-12-04',
      focusDurationMinutes: 45,
      draftRevision: 2,
    });
    strictEqual(turn3.ok, true);
    ok(turn3.session.draft);
    strictEqual(turn3.session.draft.revision, 3);
    strictEqual(turn3.session.draft.destinationDate, '2026-12-04');
    strictEqual(turn3.session.draft.focusDurationMinutes, 45);
    strictEqual(turn3.session.draft.rows.length, 3);
    strictEqual(receivedRequests[2].focusDurationMinutes, 45);
    strictEqual(receivedRequests[2].turns.length, 5);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('clarifying question with empty suggestions preserves prior usable draft', async () => {
  const { dir, keys } = createKeyStoreWithDir();
  try {
    let call = 0;
    const provider: AiPlanProvider = {
      model: DEFAULT_GEMINI_MODEL,
      async generatePlan() {
        call++;
        if (call === 1) {
          return {
            ok: true,
            model: DEFAULT_GEMINI_MODEL,
            response: {
              reply: 'Here is your initial task.',
              suggestions: [
                { title: 'Review SMC basics', learningStep: 'Read notes', estimatedPomodoros: 2 },
              ],
            },
          };
        }
        return {
          ok: true,
          model: DEFAULT_GEMINI_MODEL,
          response: {
            reply: 'Could you clarify which secondary topic you want to add?',
            suggestions: [],
          },
        };
      },
    };

    const service = new AiPlannerService(keys, provider);
    const first = await service.sendTurn({
      text: 'Review SMC basics',
      destinationDate: '2026-12-03',
      focusDurationMinutes: 25,
      draftRevision: null,
    });
    strictEqual(first.ok, true);
    const firstRowId = first.session.draft?.rows[0].rowId;

    const unclear = await service.sendTurn({
      text: 'maybe add something else',
      destinationDate: '2026-12-03',
      focusDurationMinutes: 25,
      draftRevision: 1,
    });
    strictEqual(unclear.ok, true);
    strictEqual(unclear.session.messages.length, 4);
    strictEqual(unclear.session.draft?.revision, 1);
    strictEqual(unclear.session.draft?.rows[0].rowId, firstRowId);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('preserves local draft edits behind pendingDraft until explicitly accepted or discarded', async () => {
  const { dir, keys } = createKeyStoreWithDir();
  try {
    const seenDrafts: AiProviderPlanRequest['currentDraft'][] = [];
    let call = 0;
    const provider: AiPlanProvider = {
      model: DEFAULT_GEMINI_MODEL,
      async generatePlan(_key, req) {
        seenDrafts.push(req.currentDraft);
        call++;
        if (call === 1) {
          return {
            ok: true,
            model: DEFAULT_GEMINI_MODEL,
            response: {
              reply: 'Initial plan.',
              suggestions: [
                { title: 'Draft A', learningStep: 'Step A', estimatedPomodoros: 2 },
              ],
            },
          };
        }
        return {
          ok: true,
          model: DEFAULT_GEMINI_MODEL,
          response: {
            reply: 'Updated plan incorporating your edit.',
            suggestions: [
              { title: 'Custom Title A (revised)', learningStep: 'Step A refined', estimatedPomodoros: 3 },
              { title: 'Practice B', learningStep: 'Step B', estimatedPomodoros: 1 },
            ],
          },
        };
      },
    };

    const service = new AiPlannerService(keys, provider);
    const turn1 = await service.sendTurn({
      text: 'Plan A',
      destinationDate: '2026-12-03',
      focusDurationMinutes: 25,
      draftRevision: null,
    });
    strictEqual(turn1.ok, true);
    const rowId = turn1.session.draft!.rows[0].rowId;

    // Turn 2 sends reviewed local edits -> edited draft is passed to Gemini AND preserved until accepted
    const turn2 = await service.sendTurn({
      text: 'Add practice B too',
      destinationDate: '2026-12-03',
      focusDurationMinutes: 25,
      draftRevision: 1,
      draftEdits: [
        { rowId, title: 'Custom Title A', estimatedPomodoros: 3, selected: true },
      ],
    });
    strictEqual(turn2.ok, true);
    strictEqual(seenDrafts[1][0].title, 'Custom Title A');
    strictEqual(seenDrafts[1][0].estimatedPomodoros, 3);
    // Active draft still preserves local edit
    strictEqual(turn2.session.draft?.revision, 1);
    strictEqual(turn2.session.draft?.rows[0].title, 'Custom Title A');
    strictEqual(turn2.session.draft?.rows[0].editedLocally, true);
    // Proposed replacement sits in pendingDraft
    ok(turn2.session.pendingDraft);
    strictEqual(turn2.session.pendingDraft.rows.length, 2);

    // Accepting applies pendingDraft and advances revision
    const accepted = service.resolvePendingRevision(true);
    strictEqual(accepted.ok, true);
    strictEqual(accepted.session.pendingDraft, null);
    strictEqual(accepted.session.draft?.revision, 2);
    strictEqual(accepted.session.draft?.rows.length, 2);
    strictEqual(accepted.session.draft?.rows[0].title, 'Custom Title A (revised)');

    // Rejecting a pending draft keeps local edits intact
    const turn3 = await service.sendTurn({
      text: 'Rework again',
      destinationDate: '2026-12-03',
      focusDurationMinutes: 25,
      draftRevision: 2,
      draftEdits: [
        {
          rowId: accepted.session.draft!.rows[0].rowId,
          title: 'My Kept Edit',
          estimatedPomodoros: 4,
          selected: true,
        },
      ],
    });
    strictEqual(turn3.ok, true);
    ok(turn3.session.pendingDraft);
    const kept = service.resolvePendingRevision(false);
    strictEqual(kept.ok, true);
    strictEqual(kept.session.pendingDraft, null);
    strictEqual(kept.session.draft?.revision, 2);
    strictEqual(kept.session.draft?.rows[0].title, 'My Kept Edit');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('explicit retry after provider error appends the user turn once and preserves prior draft', async () => {
  const { dir, keys } = createKeyStoreWithDir();
  try {
    const seenTurns: Array<readonly { role: string; text: string }[]> = [];
    let attempt = 0;
    const provider: AiPlanProvider = {
      model: DEFAULT_GEMINI_MODEL,
      async generatePlan(_key, req) {
        seenTurns.push(req.turns);
        attempt++;
        if (attempt === 1) {
          return {
            ok: true,
            model: DEFAULT_GEMINI_MODEL,
            response: {
              reply: 'First draft ready.',
              suggestions: [{ title: 'Topic 1', learningStep: 'Read', estimatedPomodoros: 2 }],
            },
          };
        }
        if (attempt === 2) {
          return {
            ok: false,
            error: { code: 'PROVIDER_UNAVAILABLE', message: 'Offline' },
          };
        }
        return {
          ok: true,
          model: DEFAULT_GEMINI_MODEL,
          response: {
            reply: 'Revised after retry.',
            suggestions: [{ title: 'Topic 1', learningStep: 'Read', estimatedPomodoros: 1 }],
          },
        };
      },
    };

    const service = new AiPlannerService(keys, provider);
    const first = await service.sendTurn({
      text: 'Plan topic 1',
      destinationDate: '2026-12-03',
      focusDurationMinutes: 25,
      draftRevision: null,
    });
    strictEqual(first.ok, true);

    const failed = await service.sendTurn({
      text: 'Cut it to 1 Pomodoro',
      destinationDate: '2026-12-03',
      focusDurationMinutes: 25,
      draftRevision: 1,
    });
    strictEqual(failed.ok, false);
    if (!failed.ok) strictEqual(failed.error.code, 'PROVIDER_UNAVAILABLE');
    strictEqual(failed.session.pendingMessage, 'Cut it to 1 Pomodoro');
    strictEqual(failed.session.messages.length, 2);
    strictEqual(failed.session.draft?.rows[0].estimatedPomodoros, 2);

    // Retry uses pendingMessage once (never duplicated in provider turns or committed messages)
    const retried = await service.sendTurn({
      text: failed.session.pendingMessage!,
      destinationDate: '2026-12-03',
      focusDurationMinutes: 25,
      draftRevision: 1,
      retry: true,
    });
    strictEqual(retried.ok, true);
    strictEqual(retried.session.pendingMessage, null);
    strictEqual(retried.session.messages.length, 4);
    deepStrictEqual(
      seenTurns[2].map((t) => `${t.role}:${t.text}`),
      ['user:Plan topic 1', 'assistant:First draft ready.', 'user:Cut it to 1 Pomodoro'],
    );
    strictEqual(retried.session.draft?.rows[0].estimatedPomodoros, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('cancellation, reset and forgetKey discard late completions and reject concurrent sends', async () => {
  const { dir, keys } = createKeyStoreWithDir();
  try {
    let releaseFirst!: (result: AiProviderResult) => void;
    let firstAborted = false;
    let call = 0;

    const provider: AiPlanProvider = {
      model: DEFAULT_GEMINI_MODEL,
      generatePlan(_key, _req, signal) {
        call++;
        if (call === 1) {
          return new Promise<AiProviderResult>((resolve) => {
            signal?.addEventListener('abort', () => {
              firstAborted = true;
            });
            releaseFirst = resolve;
          });
        }
        return Promise.resolve({
          ok: true,
          model: DEFAULT_GEMINI_MODEL,
          response: {
            reply: 'Fresh thread reply',
            suggestions: [{ title: 'Fresh task', learningStep: 'Start clean', estimatedPomodoros: 1 }],
          },
        });
      },
    };

    const service = new AiPlannerService(keys, provider);
    const inFlight = service.sendTurn({
      text: 'Delayed request',
      destinationDate: '2026-12-03',
      focusDurationMinutes: 25,
      draftRevision: null,
    });

    strictEqual(service.getSession().busy, true);

    // Concurrent send while busy is rejected
    const concurrent = await service.sendTurn({
      text: 'Second concurrent request',
      destinationDate: '2026-12-03',
      focusDurationMinutes: 25,
      draftRevision: null,
    });
    strictEqual(concurrent.ok, false);
    if (!concurrent.ok) strictEqual(concurrent.error.code, 'INVALID_INPUT');

    // Cancel and start a fresh thread before the delayed request settles
    const cancelled = service.cancelTurn();
    strictEqual(firstAborted, true);
    strictEqual(cancelled.busy, false);
    strictEqual(cancelled.pendingMessage, 'Delayed request');

    const reset = service.resetSession();
    strictEqual(reset.messages.length, 0);
    strictEqual(reset.pendingMessage, null);

    const fresh = await service.sendTurn({
      text: 'New clean plan',
      destinationDate: '2026-12-03',
      focusDurationMinutes: 25,
      draftRevision: null,
    });
    strictEqual(fresh.ok, true);
    strictEqual(fresh.session.draft?.rows[0].title, 'Fresh task');

    // Now the stale first provider call resolves late — it MUST be discarded
    releaseFirst({
      ok: true,
      model: DEFAULT_GEMINI_MODEL,
      response: {
        reply: 'Stale reply that must be ignored',
        suggestions: [{ title: 'STALE OVERWRITE', learningStep: 'Bad', estimatedPomodoros: 5 }],
      },
    });
    const staleResult = await inFlight;
    strictEqual(staleResult.ok, false);
    if (!staleResult.ok) strictEqual(staleResult.error.code, 'CANCELLED');

    // Session must still show only the fresh thread and draft
    const current = service.getSession();
    strictEqual(current.messages.length, 2);
    strictEqual(current.draft?.rows[0].title, 'Fresh task');

    // Verify forgetKey() cancels an active in-flight request via the registered hook
    let forgetAborted = false;
    let releaseSecond!: (result: AiProviderResult) => void;
    const provider2: AiPlanProvider = {
      model: DEFAULT_GEMINI_MODEL,
      generatePlan(_k, _r, signal) {
        return new Promise((resolve) => {
          signal?.addEventListener('abort', () => {
            forgetAborted = true;
          });
          releaseSecond = resolve;
        });
      },
    };
    const service2 = new AiPlannerService(keys, provider2);
    const pending2 = service2.sendTurn({
      text: 'Will be cancelled by forget',
      destinationDate: '2026-12-03',
      focusDurationMinutes: 25,
      draftRevision: null,
    });
    keys.forgetKey();
    strictEqual(forgetAborted, true);
    strictEqual(service2.getSession().busy, false);
    releaseSecond({
      ok: true,
      model: DEFAULT_GEMINI_MODEL,
      response: { reply: 'late', suggestions: [] },
    });
    const settled2 = await pending2;
    strictEqual(settled2.ok, false);
    strictEqual(service2.getSession().messages.length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('enforces stale draft checks, payload validation and conversation turn limits', async () => {
  strictEqual(parseSendAiTurnInput(null).ok, false);
  strictEqual(parseSendAiTurnInput({ text: '', destinationDate: '2026-12-03', focusDurationMinutes: 25, draftRevision: null }).ok, false);
  strictEqual(parseSendAiTurnInput({ text: 'ok', destinationDate: '2026-02-30', focusDurationMinutes: 25, draftRevision: null }).ok, false);
  strictEqual(parseSendAiTurnInput({ text: 'ok', destinationDate: '2026-12-03', focusDurationMinutes: 22, draftRevision: null }).ok, false);
  strictEqual(parseSendAiTurnInput({ text: 'ok', destinationDate: '2026-12-03', focusDurationMinutes: 25, draftRevision: null, extra: 1 }).ok, false);

  const { dir, keys } = createKeyStoreWithDir();
  try {
    let providerCalls = 0;
    const provider: AiPlanProvider = {
      model: DEFAULT_GEMINI_MODEL,
      async generatePlan() {
        providerCalls++;
        return {
          ok: true,
          model: DEFAULT_GEMINI_MODEL,
          response: {
            reply: `Turn ${providerCalls}`,
            suggestions: [{ title: `Task ${providerCalls}`, learningStep: 'Step', estimatedPomodoros: 1 }],
          },
        };
      },
    };

    const service = new AiPlannerService(keys, provider);
    const maxExchanges = AI_PLANNER_LIMITS.maxTurns / 2;
    let revision: number | null = null;

    for (let i = 0; i < maxExchanges; i++) {
      const res = await service.sendTurn({
        text: `Message ${i + 1}`,
        destinationDate: '2026-12-03',
        focusDurationMinutes: 25,
        draftRevision: revision,
      });
      strictEqual(res.ok, true);
      revision = res.session.draft!.revision;
    }

    // Mismatched draftRevision returns STALE_DRAFT without calling provider
    const callsBefore = providerCalls;
    const stale = await service.sendTurn({
      text: 'Stale',
      destinationDate: '2026-12-03',
      focusDurationMinutes: 25,
      draftRevision: 1,
    });
    strictEqual(stale.ok, false);
    if (!stale.ok) strictEqual(stale.error.code, 'STALE_DRAFT');

    // At turn limit, sendTurn fails locally while keeping draft available for review/import
    strictEqual(service.getSession().atTurnLimit, true);
    const overLimit = await service.sendTurn({
      text: 'One too many',
      destinationDate: '2026-12-03',
      focusDurationMinutes: 25,
      draftRevision: revision,
    });
    strictEqual(overLimit.ok, false);
    if (!overLimit.ok) strictEqual(overLimit.error.code, 'INVALID_INPUT');
    strictEqual(overLimit.session.draft?.revision, revision);
    strictEqual(providerCalls, callsBefore);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
