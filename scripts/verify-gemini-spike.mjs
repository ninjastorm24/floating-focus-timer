import { GeminiPlanProvider } from '../dist/src/main/ai-planner-provider.js';
import { DEFAULT_GEMINI_MODEL } from '../dist/src/shared/ai-planner-types.js';

function parseModelArg(argv) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--model' && argv[i + 1]) {
      return argv[i + 1].trim();
    }
  }
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}

async function runStep(provider, apiKey, label, request) {
  const started = Date.now();
  const result = await provider.generatePlan(apiKey, request);
  const latencyMs = Date.now() - started;

  if (!result.ok) {
    console.error(`[FAIL] ${label} (${latencyMs} ms): ${result.error.code} — ${result.error.message}`);
    return null;
  }

  const totalPomodoros = result.response.suggestions.reduce((sum, item) => sum + item.estimatedPomodoros, 0);
  const totalMinutes = totalPomodoros * request.focusDurationMinutes;
  console.log(`[PASS] ${label} (${latencyMs} ms)`);
  console.log(`  model: ${result.model}`);
  console.log(`  suggestions: ${result.response.suggestions.length}, total: ${totalPomodoros} Pomodoros (${totalMinutes} min)`);
  console.log(`  reply: ${result.response.reply}`);
  for (const [index, task] of result.response.suggestions.entries()) {
    console.log(`  ${index + 1}. ${task.title} (${task.estimatedPomodoros}p) — ${task.learningStep}`);
  }
  return result.response;
}

async function main() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    console.error('Set GEMINI_API_KEY in your shell environment before running this opt-in live spike.');
    console.error('Example (PowerShell): $env:GEMINI_API_KEY="..."; node scripts/verify-gemini-spike.mjs');
    process.exitCode = 1;
    return;
  }

  const model = parseModelArg(process.argv.slice(2));
  const provider = new GeminiPlanProvider({ model });
  console.log(`Running opt-in live Gemini structured-output spike against model: ${model}`);

  const turn1Prompt = 'Today I want to learn SMC order blocks and mitigation blocks.';
  const turn1 = await runStep(provider, apiKey, 'Turn 1 (SMC two-topic plan, 25 min/Pomodoro)', {
    focusDurationMinutes: 25,
    turns: [{ role: 'user', text: turn1Prompt }],
    currentDraft: [],
  });
  if (!turn1 || turn1.suggestions.length === 0) {
    process.exitCode = 1;
    return;
  }

  const turn2Prompt = 'I only have 50 minutes';
  const turn2 = await runStep(provider, apiKey, 'Turn 2 (50-minute budget revision)', {
    focusDurationMinutes: 25,
    turns: [
      { role: 'user', text: turn1Prompt },
      { role: 'assistant', text: turn1.reply },
      { role: 'user', text: turn2Prompt },
    ],
    currentDraft: turn1.suggestions,
  });
  if (!turn2 || turn2.suggestions.length === 0) {
    process.exitCode = 1;
    return;
  }

  console.log('PASS: Live Gemini structured-output spike completed (no credentials printed).');
}

main().catch((error) => {
  console.error('Unexpected spike error (redacted):', error instanceof Error ? error.name : 'UnknownError');
  process.exitCode = 1;
});
