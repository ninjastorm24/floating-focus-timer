import { deepStrictEqual, ok, strictEqual, throws } from 'node:assert';
import { test } from 'node:test';
import {
  buildGeminiEndpoint,
  GEMINI_API_ORIGIN,
  GEMINI_PLAN_RESPONSE_SCHEMA,
  GeminiPlanProvider,
  parseGeminiResponseEnvelope,
  ResponseTooLargeError,
  type AiHttpRequest,
  type AiHttpTransport,
} from '../src/main/ai-planner-provider';
import {
  AI_PLANNER_LIMITS,
  DEFAULT_GEMINI_MODEL,
  type AiProviderPlanRequest,
} from '../src/shared/ai-planner-types';

function makeGeminiSuccessBody(payload: unknown, extraParts: unknown[] = []): string {
  return JSON.stringify({
    candidates: [
      {
        finishReason: 'STOP',
        content: {
          role: 'model',
          parts: [...extraParts, { text: JSON.stringify(payload) }],
        },
      },
    ],
  });
}

const smcRequest: AiProviderPlanRequest = {
  focusDurationMinutes: 25,
  turns: [
    {
      role: 'user',
      text: 'Today I want to learn SMC order blocks and mitigation blocks.',
    },
  ],
  currentDraft: [],
};

test('builds fixed Google Gemini HTTPS endpoint and rejects malformed model identifiers', () => {
  strictEqual(
    buildGeminiEndpoint(DEFAULT_GEMINI_MODEL),
    `${GEMINI_API_ORIGIN}/v1beta/models/${DEFAULT_GEMINI_MODEL}:generateContent`,
  );
  throws(() => buildGeminiEndpoint('../evil'));
  throws(() => buildGeminiEndpoint('gemini?key=leak'));
  throws(() => buildGeminiEndpoint('https://evil.example/model'));
  throws(() => buildGeminiEndpoint(''));
});

test('sends only disclosed planning context with x-goog-api-key header, redirects disabled, and parses structured plan', async () => {
  const captured: AiHttpRequest[] = [];
  const secretKey = 'AIzaSyFakeHeaderOnlyKey000000001';

  const transport: AiHttpTransport = async (req) => {
    captured.push(req);
    return {
      status: 200,
      headers: { 'content-type': 'application/json' },
      bodyText: makeGeminiSuccessBody(
        {
          reply: 'I split this into one focused task per SMC concept, with practice included.',
          suggestions: [
            {
              title: 'Learn SMC order blocks',
              learningStep: 'Read the core definition and mark two bullish and bearish examples on a chart.',
              estimatedPomodoros: 2,
            },
            {
              title: 'Learn SMC mitigation blocks',
              learningStep: 'Compare mitigation blocks to order blocks and annotate one chart setup.',
              estimatedPomodoros: 2,
            },
          ],
        },
        [{ thought: true, text: 'Internal reasoning that must be ignored' }],
      ),
    };
  };

  const provider = new GeminiPlanProvider({ transport });
  const result = await provider.generatePlan(secretKey, smcRequest);

  strictEqual(captured.length, 1);
  const req = captured[0];
  strictEqual(req.method, 'POST');
  strictEqual(req.redirect, 'error');
  strictEqual(req.url.startsWith(`${GEMINI_API_ORIGIN}/v1beta/models/`), true);
  strictEqual(req.url.includes(secretKey), false);
  strictEqual(req.headers['x-goog-api-key'], secretKey);
  strictEqual(req.headers['Content-Type'], 'application/json');

  const body = JSON.parse(req.body ?? '{}') as Record<string, unknown>;
  strictEqual('tools' in body, false);
  strictEqual('toolConfig' in body, false);
  deepStrictEqual((body.generationConfig as Record<string, unknown>).responseMimeType, 'application/json');
  deepStrictEqual((body.generationConfig as Record<string, unknown>).responseSchema, GEMINI_PLAN_RESPONSE_SCHEMA);
  deepStrictEqual(body.contents, [
    {
      role: 'user',
      parts: [{ text: 'Today I want to learn SMC order blocks and mitigation blocks.' }],
    },
  ]);

  const systemText = (
    ((body.systemInstruction as { parts: Array<{ text: string }> }).parts)[0].text
  );
  ok(systemText.includes('25 minutes per Pomodoro'));
  strictEqual(systemText.includes(secretKey), false);

  strictEqual(result.ok, true);
  if (result.ok) {
    strictEqual(result.model, DEFAULT_GEMINI_MODEL);
    strictEqual(result.response.suggestions.length, 2);
    strictEqual(result.response.suggestions[0].title, 'Learn SMC order blocks');
    strictEqual(result.response.suggestions[0].estimatedPomodoros, 2);
    strictEqual(result.response.suggestions[1].title, 'Learn SMC mitigation blocks');
    strictEqual(result.response.suggestions[1].estimatedPomodoros, 2);
  }
});

test('supports clarifying question with empty suggestions and multi-turn draft revision context', async () => {
  const capturedBodies: Array<Record<string, unknown>> = [];
  const transport: AiHttpTransport = async (req) => {
    capturedBodies.push(JSON.parse(req.body ?? '{}') as Record<string, unknown>);
    if (capturedBodies.length === 1) {
      return {
        status: 200,
        headers: {},
        bodyText: makeGeminiSuccessBody({
          reply: 'Which topic or deliverable would you like to focus on first today?',
          suggestions: [],
        }),
      };
    }
    return {
      status: 200,
      headers: {},
      bodyText: makeGeminiSuccessBody({
        reply: 'Adjusted to 50 minutes total (1 Pomodoro per topic at 25 minutes each).',
        suggestions: [
          {
            title: 'Learn SMC order blocks',
            learningStep: 'Review core structure and label one example.',
            estimatedPomodoros: 1,
          },
          {
            title: 'Learn SMC mitigation blocks',
            learningStep: 'Review mitigation criteria and label one example.',
            estimatedPomodoros: 1,
          },
        ],
      }),
    };
  };

  const provider = new GeminiPlanProvider({ transport });

  const clarify = await provider.generatePlan('AIzaSyFakeKey000000000000000002', {
    focusDurationMinutes: 25,
    turns: [{ role: 'user', text: 'study stuff' }],
    currentDraft: [],
  });
  strictEqual(clarify.ok, true);
  if (clarify.ok) {
    deepStrictEqual(clarify.response.suggestions, []);
    ok(clarify.response.reply.includes('focus on first'));
  }

  const revise = await provider.generatePlan('AIzaSyFakeKey000000000000000002', {
    focusDurationMinutes: 25,
    turns: [
      { role: 'user', text: 'Today I want to learn SMC order blocks and mitigation blocks.' },
      { role: 'assistant', text: 'Split into two 2-Pomodoro tasks.' },
      { role: 'user', text: 'I only have 50 minutes' },
    ],
    currentDraft: [
      { title: 'Learn SMC order blocks', learningStep: 'Read and mark examples', estimatedPomodoros: 2 },
      { title: 'Learn SMC mitigation blocks', learningStep: 'Compare and annotate', estimatedPomodoros: 2 },
    ],
  });
  strictEqual(revise.ok, true);
  if (revise.ok) {
    strictEqual(revise.response.suggestions.reduce((sum, s) => sum + s.estimatedPomodoros, 0), 2);
  }
  const secondSystem = (
    (capturedBodies[1].systemInstruction as { parts: Array<{ text: string }> }).parts[0].text
  );
  ok(secondSystem.includes('Learn SMC order blocks (2 Pomodoros)'));
  const secondContents = capturedBodies[1].contents as Array<{ role: string }>;
  deepStrictEqual(
    secondContents.map((c) => c.role),
    ['user', 'model', 'user'],
  );
});

test('missing key and invalid request bounds fail locally with zero transport calls', async () => {
  let calls = 0;
  const transport: AiHttpTransport = async () => {
    calls++;
    throw new Error('Transport should not have been called');
  };
  const provider = new GeminiPlanProvider({ transport });

  const missing = await provider.generatePlan(null, smcRequest);
  strictEqual(missing.ok, false);
  if (!missing.ok) strictEqual(missing.error.code, 'MISSING_KEY');

  const emptyTurns = await provider.generatePlan('AIzaSyKey00000000000000000000001', {
    focusDurationMinutes: 25,
    turns: [],
    currentDraft: [],
  });
  strictEqual(emptyTurns.ok, false);
  if (!emptyTurns.ok) strictEqual(emptyTurns.error.code, 'INVALID_INPUT');

  const tooLongTurn = await provider.generatePlan('AIzaSyKey00000000000000000000001', {
    focusDurationMinutes: 25,
    turns: [{ role: 'user', text: 'a'.repeat(AI_PLANNER_LIMITS.maxTurnChars + 1) }],
    currentDraft: [],
  });
  strictEqual(tooLongTurn.ok, false);
  if (!tooLongTurn.ok) strictEqual(tooLongTurn.error.code, 'INVALID_INPUT');

  const tooManyTurns = await provider.generatePlan('AIzaSyKey00000000000000000000001', {
    focusDurationMinutes: 25,
    turns: Array.from({ length: AI_PLANNER_LIMITS.maxTurns + 1 }, (_, i) => ({
      role: i % 2 === 0 ? 'user' : 'assistant',
      text: 'ok',
    })),
    currentDraft: [],
  });
  strictEqual(tooManyTurns.ok, false);
  if (!tooManyTurns.ok) strictEqual(tooManyTurns.error.code, 'INVALID_INPUT');

  strictEqual(calls, 0);
});

test('maps HTTP statuses, rate limits, blocked replies, invalid outputs, oversized bodies, timeout, cancel and leaks no secret', async () => {
  const secretKey = 'AIzaSyNeverLeakThisSecretKey0001';

  // 401 -> INVALID_KEY (no raw provider message leaked)
  const provider401 = new GeminiPlanProvider({
    transport: async () => ({
      status: 401,
      headers: {},
      bodyText: JSON.stringify({ error: { message: `Bad key ${secretKey}` } }),
    }),
  });
  const res401 = await provider401.generatePlan(secretKey, smcRequest);
  strictEqual(res401.ok, false);
  if (!res401.ok) {
    strictEqual(res401.error.code, 'INVALID_KEY');
    strictEqual(res401.error.message.includes(secretKey), false);
  }

  // 400 with API_KEY_INVALID -> INVALID_KEY
  const provider400Key = new GeminiPlanProvider({
    transport: async () => ({
      status: 400,
      headers: {},
      bodyText: JSON.stringify({
        error: {
          code: 400,
          message: 'API key not valid. Please pass a valid API key.',
          details: [{ reason: 'API_KEY_INVALID' }],
        },
      }),
    }),
  });
  const res400Key = await provider400Key.generatePlan(secretKey, smcRequest);
  strictEqual(res400Key.ok, false);
  if (!res400Key.ok) strictEqual(res400Key.error.code, 'INVALID_KEY');

  // 429 with Retry-After -> RATE_LIMITED + retryAfterSeconds
  const provider429 = new GeminiPlanProvider({
    transport: async () => ({
      status: 429,
      headers: { 'retry-after': '45' },
      bodyText: '{"error":{"message":"Quota exceeded"}}',
    }),
  });
  const res429 = await provider429.generatePlan(secretKey, smcRequest);
  strictEqual(res429.ok, false);
  if (!res429.ok) {
    strictEqual(res429.error.code, 'RATE_LIMITED');
    strictEqual(res429.error.retryAfterSeconds, 45);
  }

  // 302 redirect & 503 unavailable -> PROVIDER_UNAVAILABLE
  for (const status of [302, 503]) {
    const providerErr = new GeminiPlanProvider({
      transport: async () => ({ status, headers: {}, bodyText: '' }),
    });
    const res = await providerErr.generatePlan(secretKey, smcRequest);
    strictEqual(res.ok, false);
    if (!res.ok) strictEqual(res.error.code, 'PROVIDER_UNAVAILABLE');
  }

  // Oversized response -> INVALID_RESPONSE
  const providerOversized = new GeminiPlanProvider({
    transport: async () => ({
      status: 200,
      headers: {},
      bodyText: 'x'.repeat(AI_PLANNER_LIMITS.maxResponseBytes + 1),
    }),
  });
  const resOversized = await providerOversized.generatePlan(secretKey, smcRequest);
  strictEqual(resOversized.ok, false);
  if (!resOversized.ok) strictEqual(resOversized.error.code, 'INVALID_RESPONSE');

  const providerStreamTooLarge = new GeminiPlanProvider({
    transport: async () => {
      throw new ResponseTooLargeError();
    },
  });
  const resStreamLarge = await providerStreamTooLarge.generatePlan(secretKey, smcRequest);
  strictEqual(resStreamLarge.ok, false);
  if (!resStreamLarge.ok) strictEqual(resStreamLarge.error.code, 'INVALID_RESPONSE');

  // Transport exception containing secret -> sanitized PROVIDER_UNAVAILABLE with zero secret leakage
  const providerNetworkFail = new GeminiPlanProvider({
    transport: async () => {
      throw new Error(`connect ECONNREFUSED using ${secretKey}`);
    },
  });
  const resNet = await providerNetworkFail.generatePlan(secretKey, smcRequest);
  strictEqual(resNet.ok, false);
  if (!resNet.ok) {
    strictEqual(resNet.error.code, 'PROVIDER_UNAVAILABLE');
    strictEqual(resNet.error.message.includes(secretKey), false);
    strictEqual(resNet.error.message.includes('ECONNREFUSED'), false);
  }

  // Timeout -> TIMEOUT
  const providerTimeout = new GeminiPlanProvider({
    timeoutMs: 20,
    transport: async (req) =>
      new Promise((_resolve, reject) => {
        req.signal.addEventListener('abort', () => reject(new Error('Aborted')));
      }),
  });
  const resTimeout = await providerTimeout.generatePlan(secretKey, smcRequest);
  strictEqual(resTimeout.ok, false);
  if (!resTimeout.ok) strictEqual(resTimeout.error.code, 'TIMEOUT');

  // Caller cancellation -> CANCELLED (in-flight and pre-aborted)
  const callerAbort = new AbortController();
  const providerCancel = new GeminiPlanProvider({
    timeoutMs: 5_000,
    transport: async (req) =>
      new Promise((_resolve, reject) => {
        req.signal.addEventListener('abort', () => reject(new Error('Aborted')));
        setTimeout(() => callerAbort.abort(), 15);
      }),
  });
  const resCancel = await providerCancel.generatePlan(secretKey, smcRequest, callerAbort.signal);
  strictEqual(resCancel.ok, false);
  if (!resCancel.ok) strictEqual(resCancel.error.code, 'CANCELLED');

  let preAbortCalls = 0;
  const providerPreAbort = new GeminiPlanProvider({
    transport: async () => {
      preAbortCalls++;
      return { status: 200, headers: {}, bodyText: '' };
    },
  });
  const resPreAbort = await providerPreAbort.generatePlan(secretKey, smcRequest, callerAbort.signal);
  strictEqual(resPreAbort.ok, false);
  if (!resPreAbort.ok) strictEqual(resPreAbort.error.code, 'CANCELLED');
  strictEqual(preAbortCalls, 0);
});

test('strictly validates Gemini envelopes and structured suggestion fields', () => {
  // Blocked prompt & safety finishReason
  const blockedPrompt = parseGeminiResponseEnvelope(JSON.stringify({ promptFeedback: { blockReason: 'SAFETY' } }));
  strictEqual(blockedPrompt.ok, false);
  if (!blockedPrompt.ok) strictEqual(blockedPrompt.error.code, 'BLOCKED_RESPONSE');

  const blockedFinish = parseGeminiResponseEnvelope(
    JSON.stringify({ candidates: [{ finishReason: 'SAFETY', content: { parts: [] } }] }),
  );
  strictEqual(blockedFinish.ok, false);
  if (!blockedFinish.ok) strictEqual(blockedFinish.error.code, 'BLOCKED_RESPONSE');

  // Truncated MAX_TOKENS
  const truncated = parseGeminiResponseEnvelope(
    JSON.stringify({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{"reply":"hi"' }] } }] }),
  );
  strictEqual(truncated.ok, false);
  if (!truncated.ok) strictEqual(truncated.error.code, 'INVALID_RESPONSE');

  // Invalid suggestion shapes
  const badPayloads = [
    { reply: '   ', suggestions: [] },
    { reply: 'ok', suggestions: 'not-array' },
    {
      reply: 'ok',
      suggestions: [{ title: '', learningStep: 'step', estimatedPomodoros: 1 }],
    },
    {
      reply: 'ok',
      suggestions: [{ title: 'x'.repeat(101), learningStep: 'step', estimatedPomodoros: 1 }],
    },
    {
      reply: 'ok',
      suggestions: [{ title: 'Valid', learningStep: 'step', estimatedPomodoros: 0 }],
    },
    {
      reply: 'ok',
      suggestions: [{ title: 'Valid', learningStep: 'step', estimatedPomodoros: 1.5 }],
    },
    {
      reply: 'ok',
      suggestions: [{ title: 'Valid', learningStep: 'step', estimatedPomodoros: 1000 }],
    },
    {
      reply: 'ok',
      suggestions: Array.from({ length: AI_PLANNER_LIMITS.maxSuggestions + 1 }, (_, i) => ({
        title: `Task ${i}`,
        learningStep: 'Do step',
        estimatedPomodoros: 1,
      })),
    },
  ];

  for (const payload of badPayloads) {
    const parsed = parseGeminiResponseEnvelope(makeGeminiSuccessBody(payload));
    strictEqual(parsed.ok, false);
    if (!parsed.ok) strictEqual(parsed.error.code, 'INVALID_RESPONSE');
  }
});

test('probes available Gemini models and returns only models that pass structured output check', async () => {
  const seen: AiHttpRequest[] = [];
  const provider = new GeminiPlanProvider({
    transport: async (req) => {
      seen.push(req);
      if (req.method === 'GET') {
        return {
          status: 200,
          headers: {},
          bodyText: JSON.stringify({
            models: [
              {
                name: 'models/gemini-3.8-flash',
                displayName: 'Gemini 3.8 Flash',
                supportedGenerationMethods: ['generateContent', 'countTokens'],
              },
              {
                name: 'models/gemini-3.5-flash-lite',
                displayName: 'Gemini 3.5 Flash-Lite',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-2.5-pro',
                displayName: 'Gemini 2.5 Pro',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/text-embedding-004',
                displayName: 'Text Embedding',
                supportedGenerationMethods: ['embedContent'],
              },
              {
                name: 'models/gemini-2.5-flash-image',
                displayName: 'Gemini Image',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-2.5-flash-tts',
                displayName: 'Gemini TTS',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          }),
        };
      }
      // Simulate free-tier key: gemini-3.5-flash-lite and gemini-3.8-flash pass probe, gemini-2.5-pro returns 429 quota=0
      if (req.url.includes('/models/gemini-2.5-pro:')) {
        return { status: 429, headers: {}, bodyText: '{"error":{"message":"Quota exceeded"}}' };
      }
      return {
        status: 200,
        headers: {},
        bodyText: makeGeminiSuccessBody({
          reply: 'Planned with selected model.',
          suggestions: [{ title: 'Task 1', learningStep: 'Step 1', estimatedPomodoros: 1 }],
        }),
      };
    },
  });

  const missingKey = await provider.listModels(null);
  strictEqual(missingKey.ok, false);
  strictEqual(seen.length, 0);

  const listed = await provider.listModels('AIzaSyListModelsKey000000000001');
  strictEqual(listed.ok, true);
  if (listed.ok) {
    strictEqual(listed.testedCount, 3);
    deepStrictEqual(
      listed.models.map((m) => m.id),
      ['gemini-3.8-flash', 'gemini-3.5-flash-lite'],
    );
  }
  strictEqual(seen[0].method, 'GET');
  strictEqual(seen[0].redirect, 'error');
  strictEqual(seen[0].url, `${GEMINI_API_ORIGIN}/v1beta/models?pageSize=100`);
  strictEqual(seen[0].headers['x-goog-api-key'], 'AIzaSyListModelsKey000000000001');

  const planRes = await provider.generatePlan(
    'AIzaSyListModelsKey000000000001',
    smcRequest,
    undefined,
    'gemini-3.8-flash',
  );
  strictEqual(planRes.ok, true);
  if (planRes.ok) strictEqual(planRes.model, 'gemini-3.8-flash');
  strictEqual(seen[seen.length - 1].url, `${GEMINI_API_ORIGIN}/v1beta/models/gemini-3.8-flash:generateContent`);
});
