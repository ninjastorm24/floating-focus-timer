import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const PLAN_RULES = [
  {
    name: 'Core timer & placement logic',
    match: (file) => file.startsWith('src/core/'),
    docs: ['plan/v2/PRD.md', 'plan/v2/ARCHITECTURE.md', 'plan/v2/DECISION_LOG.md'],
  },
  {
    name: 'Storage, schema, IPC & preload contracts',
    match: (file) =>
      file === 'src/main/storage.ts' ||
      file === 'src/main/planner.ts' ||
      file === 'src/main/ipc.ts' ||
      file.startsWith('src/preload/') ||
      file.startsWith('src/shared/'),
    docs: ['plan/v2/DATA_MODEL_AND_API.md', 'plan/v2/ARCHITECTURE.md', 'plan/v2/PRD.md', 'plan/v2/DECISION_LOG.md'],
  },
  {
    name: 'Main process lifecycle & windows',
    match: (file) =>
      file.startsWith('src/main/') &&
      file !== 'src/main/storage.ts' &&
      file !== 'src/main/planner.ts' &&
      file !== 'src/main/ipc.ts',
    docs: ['plan/v2/ARCHITECTURE.md', 'plan/v2/UI_UX_SPECIFICATION.md', 'plan/v2/DECISION_LOG.md'],
  },
  {
    name: 'Renderer UI & app branding assets',
    match: (file) => file.startsWith('src/renderer/') || file.startsWith('assets/'),
    docs: ['plan/v2/UI_UX_SPECIFICATION.md', 'plan/v2/PRD.md'],
  },
  {
    name: 'Automated unit & packaged smoke tests',
    match: (file) => file.startsWith('tests/'),
    docs: ['plan/v2/TEST_STRATEGY.md', 'plan/v2/PROGRESS.md'],
  },
  {
    name: 'Packaging, release & workflow configuration',
    match: (file) =>
      file === 'package.json' ||
      file === 'forge.config.js' ||
      file.startsWith('.github/workflows/'),
    docs: ['plan/v2/IMPLEMENTATION_PLAN.md', 'plan/v2/PROGRESS.md', 'plan/v2/HANDOFF.md'],
  },
];

const ALWAYS_CHECK_DOCS = ['plan/v2/IMPLEMENTATION_PLAN.md', 'plan/v2/PROGRESS.md', 'plan/v2/HANDOFF.md'];

function normalizePath(rawPath) {
  let cleaned = rawPath.trim().replaceAll('\\', '/');
  if (cleaned.startsWith('"') && cleaned.endsWith('"')) {
    cleaned = cleaned.slice(1, -1);
  }
  return cleaned;
}

export function analyzePlanSync(rawFiles) {
  const files = [...new Set(rawFiles.map(normalizePath).filter(Boolean))].sort();
  const planFiles = files.filter((file) => file.startsWith('plan/'));
  // The active release inherits v2 contracts and the optional v3 AI planner.
  const reviewsAiPlanner = files.some(file =>
    file.startsWith('plan/v3/') || /^(?:src|tests)\/(?:[^/]+\/)*ai-planner[./-]/.test(file)
  );
  const milestones = reviewsAiPlanner ? ['v4', 'v2', 'v3'] : ['v4', 'v2'];
  const docsForReview = docs => milestones.flatMap(milestone =>
    docs.map(doc => doc.replace('plan/v2/', `plan/${milestone}/`))
  );
  const relevantFiles = [];
  const matchedAreas = [];
  const recommendedDocs = new Set();

  for (const rule of PLAN_RULES) {
    const matched = files.filter(rule.match);
    if (matched.length > 0) {
      const docs = docsForReview(rule.docs);
      matchedAreas.push({ name: rule.name, files: matched, docs });
      for (const file of matched) {
        if (!relevantFiles.includes(file)) relevantFiles.push(file);
      }
      for (const doc of docs) {
        recommendedDocs.add(doc);
      }
    }
  }

  if (relevantFiles.length > 0) {
    for (const doc of docsForReview(ALWAYS_CHECK_DOCS)) {
      recommendedDocs.add(doc);
    }
  }

  const recommendedList = [...recommendedDocs];
  const needsPlanReview = relevantFiles.length > 0 && planFiles.length === 0;

  return {
    files,
    relevantFiles,
    planFiles,
    matchedAreas,
    recommendedDocs: recommendedList,
    needsPlanReview,
  };
}

function runGit(cwd, args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function getWorkingTreeChangedFiles(cwd) {
  const output = runGit(cwd, ['status', '--porcelain=v1', '-uall']);
  const files = [];
  for (const line of output.split(/\r?\n/)) {
    if (!line || line.length < 4) continue;
    const pathPart = line.slice(3);
    const arrowIndex = pathPart.lastIndexOf(' -> ');
    const target = arrowIndex >= 0 ? pathPart.slice(arrowIndex + 4) : pathPart;
    files.push(target);
  }
  return files;
}

function getDiffChangedFiles(cwd, base, head) {
  const range = base ? `${base}...${head}` : `${head}~1..${head}`;
  try {
    const output = runGit(cwd, ['diff', '--name-only', range]);
    return output.split(/\r?\n/).filter(Boolean);
  } catch {
    if (!base) {
      const output = runGit(cwd, ['diff-tree', '--no-commit-id', '--name-only', '-r', head]);
      return output.split(/\r?\n/).filter(Boolean);
    }
    throw new Error(`Failed to diff git range ${range}`);
  }
}

function formatMarkdownReport(analysis) {
  const lines = ['## Plan Sync Check', ''];
  if (analysis.relevantFiles.length === 0) {
    lines.push('No plan-impacting application, test, or packaging files changed.');
    return lines.join('\n');
  }

  lines.push(`- **Changed product/code files:** ${analysis.relevantFiles.length}`);
  lines.push(`- **Updated \`plan/\` files:** ${analysis.planFiles.length}`);
  lines.push('');

  if (analysis.matchedAreas.length > 0) {
    lines.push('| Changed area | Recommended `plan/` docs to review |');
    lines.push('|---|---|');
    for (const area of analysis.matchedAreas) {
      lines.push(`| ${area.name} | ${area.docs.map((doc) => `\`${doc}\``).join(', ')} |`);
    }
    lines.push('');
  }

  if (analysis.planFiles.length > 0) {
    lines.push('Updated planning documents:');
    for (const file of analysis.planFiles) {
      lines.push(`- \`${file}\``);
    }
  } else {
    lines.push(
      '> [!WARNING]',
      '> Product, test, or workflow files changed without any update under `plan/`.',
      '> Review the recommended `plan/` documents above and update them if requirements, architecture, APIs, UI, tests, decisions, progress, or handoff changed.',
    );
  }

  return lines.join('\n');
}

function handleHookMode() {
  const rawInput = readFileSync(0, 'utf8').trim();
  const payload = rawInput ? JSON.parse(rawInput) : {};

  if (
    payload.continuationActive === true ||
    (payload.terminationReason && payload.terminationReason !== 'NO_TOOL_CALL')
  ) {
    process.stdout.write('{}\n');
    return;
  }

  const cwd = typeof payload.cwd === 'string' && payload.cwd.length > 0 ? payload.cwd : process.cwd();
  let changedFiles;
  try {
    changedFiles = getWorkingTreeChangedFiles(cwd);
  } catch {
    process.stdout.write('{}\n');
    return;
  }

  const analysis = analyzePlanSync(changedFiles);
  if (!analysis.needsPlanReview) {
    process.stdout.write('{}\n');
    return;
  }

  const fileList = analysis.relevantFiles.slice(0, 8).join(', ');
  const moreCount = analysis.relevantFiles.length > 8 ? ` (+${analysis.relevantFiles.length - 8} more)` : '';
  const docsList = analysis.recommendedDocs.join(', ');

  const response = {
    decision: 'continue',
    reason:
      `Detected changes in ${fileList}${moreCount} with no updates under plan/. ` +
      `Follow .agents/skills/sync-plan/SKILL.md and update the affected plan/ documents if necessary ` +
      `(check: ${docsList}). If no plan/ updates are needed for this change, explain briefly and finish.`,
  };
  process.stdout.write(`${JSON.stringify(response)}\n`);
}

function parseCliArgs(argv) {
  const options = {
    mode: 'check',
    base: undefined,
    head: 'HEAD',
    strict: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--hook') options.mode = 'hook';
    else if (arg === '--ci') options.mode = 'ci';
    else if (arg === '--check') options.mode = 'check';
    else if (arg === '--strict') options.strict = true;
    else if (arg === '--base' && argv[i + 1]) options.base = argv[++i];
    else if (arg === '--head' && argv[i + 1]) options.head = argv[++i];
  }
  return options;
}

function main() {
  const options = parseCliArgs(process.argv.slice(2));
  if (options.mode === 'hook') {
    handleHookMode();
    return;
  }

  const cwd = process.cwd();
  const changedFiles =
    options.mode === 'ci'
      ? getDiffChangedFiles(cwd, options.base, options.head)
      : getWorkingTreeChangedFiles(cwd);

  const analysis = analyzePlanSync(changedFiles);
  const report = formatMarkdownReport(analysis);
  process.stdout.write(`${report}\n`);

  if (options.mode === 'ci' && process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${report}\n`, 'utf8');
  }

  if (analysis.needsPlanReview) {
    const summaryMsg =
      `Product/code files changed (${analysis.relevantFiles.join(', ')}) without updates in plan/. ` +
      `Review: ${analysis.recommendedDocs.join(', ')}.`;
    if (options.mode === 'ci') {
      process.stdout.write(`::warning title=Plan sync recommended::${summaryMsg}\n`);
    }
    if (options.strict) {
      process.exitCode = 1;
    }
  }
}

if (process.argv[1] && resolve(fileURLToPath(import.meta.url)).toLowerCase() === resolve(process.argv[1]).toLowerCase()) {
  main();
}
