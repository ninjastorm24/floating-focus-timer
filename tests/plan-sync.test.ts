import { deepStrictEqual, ok, strictEqual } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';

const scriptPath = resolve(__dirname, '..', '..', 'scripts', 'check-plan-sync.mjs');

async function loadAnalyzer() {
  return import(pathToFileURL(scriptPath).href) as Promise<{
    analyzePlanSync: (files: string[]) => {
      files: string[];
      relevantFiles: string[];
      planFiles: string[];
      matchedAreas: Array<{ name: string; files: string[]; docs: string[] }>;
      recommendedDocs: string[];
      needsPlanReview: boolean;
    };
  }>;
}

test('flags product/code changes when no plan/ files were updated and maps affected docs', async () => {
  const { analyzePlanSync } = await loadAnalyzer();

  const codeOnly = analyzePlanSync(['src/main/storage.ts', 'src/renderer/index.ts']);
  strictEqual(codeOnly.needsPlanReview, true);
  deepStrictEqual(codeOnly.planFiles, []);
  ok(codeOnly.recommendedDocs.includes('plan/v2/DATA_MODEL_AND_API.md'));
  ok(codeOnly.recommendedDocs.includes('plan/v2/UI_UX_SPECIFICATION.md'));
  ok(codeOnly.recommendedDocs.includes('plan/v2/PROGRESS.md'));
  ok(codeOnly.recommendedDocs.includes('plan/v2/HANDOFF.md'));

  const synced = analyzePlanSync(['src/main/storage.ts', 'plan/v2/DATA_MODEL_AND_API.md', 'plan/v2/PROGRESS.md']);
  strictEqual(synced.needsPlanReview, false);
  deepStrictEqual(synced.planFiles, ['plan/v2/DATA_MODEL_AND_API.md', 'plan/v2/PROGRESS.md']);

  const readmeOnly = analyzePlanSync(['README.md']);
  strictEqual(readmeOnly.needsPlanReview, false);
  deepStrictEqual(readmeOnly.relevantFiles, []);
});

test('Stop hook mode exits cleanly without looping when continuationActive is true or termination is non-normal', () => {
  const contOut = execFileSync(process.execPath, [scriptPath, '--hook'], {
    input: JSON.stringify({
      terminationReason: 'NO_TOOL_CALL',
      continuationActive: true,
      cwd: resolve(__dirname, '..', '..'),
    }),
    encoding: 'utf8',
  });
  deepStrictEqual(JSON.parse(contOut), {});

  const canceledOut = execFileSync(process.execPath, [scriptPath, '--hook'], {
    input: JSON.stringify({
      terminationReason: 'USER_CANCELED',
      continuationActive: false,
      cwd: resolve(__dirname, '..', '..'),
    }),
    encoding: 'utf8',
  });
  deepStrictEqual(JSON.parse(canceledOut), {});
});
