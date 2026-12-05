const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

async function waitFor(check, label = 'condition') {
  for (let attempt = 0; attempt < 120; attempt++) {
    const result = await check();
    if (result) return result;
    await delay(100);
  }
  throw new Error(`Timed out waiting for ${label}`);
}

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((res, rej) => {
    socket.addEventListener('open', res, { once: true });
    socket.addEventListener('error', rej, { once: true });
  });

  let nextId = 0;
  return {
    close: () => socket.close(),
    send(method, params = {}) {
      const id = ++nextId;
      return new Promise((res, rej) => {
        const timeout = setTimeout(() => {
          socket.removeEventListener('message', receive);
          rej(new Error(`Timed out calling ${method}`));
        }, 5000);
        function receive(event) {
          const reply = JSON.parse(event.data);
          if (reply.id !== id) return;
          clearTimeout(timeout);
          socket.removeEventListener('message', receive);
          if (reply.error) rej(new Error(reply.error.message));
          else res(reply.result);
        }
        socket.addEventListener('message', receive);
        socket.send(JSON.stringify({ id, method, params }));
      });
    },
  };
}

async function evaluate(client, expression) {
  const { result, exceptionDetails } = await client.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (exceptionDetails) {
    throw new Error(result?.description || JSON.stringify(exceptionDetails));
  }
  return result.value;
}

// Runs in the renderer. Composite the actual CSS background colors through
// transparent ancestors and read sRGB bytes in Chromium's canvas color space.
function measureTextContrast(selectors) {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  function luminance() {
    const [r, g, b] = Array.from(ctx.getImageData(0, 0, 1, 1).data).map(byte => {
      const value = byte / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  return selectors.map(selector => {
    const element = document.querySelector(selector);
    if (!element?.checkVisibility()) throw new Error('Invisible contrast sample: ' + selector);
    const ancestors = [];
    for (let node = element; node; node = node.parentElement) ancestors.unshift(node);
    ctx.clearRect(0, 0, 1, 1);
    for (const node of ancestors) {
      ctx.fillStyle = getComputedStyle(node).backgroundColor;
      ctx.fillRect(0, 0, 1, 1);
    }
    const bg = luminance();
    ctx.fillStyle = getComputedStyle(element).color;
    ctx.fillRect(0, 0, 1, 1);
    const fg = luminance();
    return [selector, (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05)];
  });
}

async function verifyDarkContrast(renderer) {
  const click = id => evaluate(renderer, `document.getElementById('${id}').click()`);
  async function check(theme, selectors) {
    await evaluate(renderer, `(async () => {
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      await Promise.allSettled(document.getAnimations()
        .filter(animation => animation instanceof CSSTransition)
        .map(animation => animation.finished));
    })()`);
    const ratios = await evaluate(renderer, `(${measureTextContrast})(${JSON.stringify(selectors)})`);
    for (const [selector, ratio] of ratios) {
      assert.ok(ratio >= 4.5, `${theme} ${selector} text contrast: ${ratio.toFixed(2)}:1`);
    }
  }
  for (const theme of ['violet', 'teal', 'green', 'rose', 'blue']) {
    await click('settings-tab-appearance');
    await evaluate(renderer, `document.querySelector('[data-theme-option="${theme}"]').click()`);
    await waitFor(() => evaluate(renderer, `(document.documentElement.dataset.theme ?? 'violet') === '${theme}'`), theme);
    await check(theme, ['#app-settings-btn', '#settings-tab-appearance', '.appearance-segment-btn[aria-checked="true"]', '.theme-swatch-btn[aria-checked="true"]']);
    await click('settings-tab-data');
    await click('open-reset-app');
    await check(theme, ['.app-settings-danger-head', '.app-reset-confirm-field label']);
    await click('reset-app-cancel');
    await click('active-timer-pill');
    await check(theme, ['.kpi-value', '.kpi-label', '#focus-target-label', '.cycle-step:not(.is-current) strong', '#primary']);
    await click('app-settings-btn');
  }
}

async function launchElectron(profile, exeArg) {
  await rm(join(profile, 'DevToolsActivePort'), { force: true });
  const isDevElectron = !exeArg;
  const command = isDevElectron ? require('electron') : resolve(exeArg);
  const args = [
    ...(isDevElectron ? [resolve('.')] : []),
    '--inspect=127.0.0.1:0',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
  ];
  const child = spawn(command, args, { stdio: ['ignore', 'ignore', 'pipe'] });

  let stderr = '';
  child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
  const exit = new Promise((res) => child.once('exit', res));
  let spawnError;
  child.on('error', (err) => { spawnError = err; });

  const inspectorUrl = await waitFor(() => {
    if (spawnError) throw spawnError;
    return /Debugger listening on (ws:\/\/\S+)/.exec(stderr)?.[1];
  }, 'main inspector');
  const mainClient = await connect(inspectorUrl);

  const port = await waitFor(async () => {
    try {
      return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
    } catch (err) {
      if (err.code !== 'ENOENT' && err.code !== 'EBUSY') throw err;
    }
  }, 'DevToolsActivePort');

  const page = await waitFor(async () => {
    const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    return pages.find(({ url }) => url === 'app://timer/index.html');
  }, 'full renderer page');

  const renderer = await connect(page.webSocketDebuggerUrl);
  await waitFor(() => evaluate(renderer, "typeof timerViewReady !== 'undefined'"), 'renderer script');
  await waitFor(() => evaluate(renderer, "document.querySelector('#session-view')?.hidden === false"), 'hydrated timer');

  // Block browser-level external traffic and intercept Node fetch for Gemini in main
  await evaluate(mainClient, `(() => {
    const session = process.mainModule.require('electron').session.defaultSession;
    globalThis.smokeNetworkRequests = [];
    session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, ({ url }, respond) => {
      smokeNetworkRequests.push(url);
      respond({ cancel: true });
    });
    globalThis.mockGeminiCalls = [];
    globalThis.fetch = async (url, init) => {
      const target = String(url);
      if (target === 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100') {
        globalThis.mockGeminiCalls.push({ url: target, method: init?.method ?? 'GET' });
        return new Response(JSON.stringify({
          models: [
            { name: 'models/gemini-3.8-flash', displayName: 'Gemini 3.8 Flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-3.5-flash-lite', displayName: 'Gemini 3.5 Flash-Lite', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/gemini-2.5-pro', displayName: 'Gemini 2.5 Pro', supportedGenerationMethods: ['generateContent'] },
          ],
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (!target.startsWith('https://generativelanguage.googleapis.com/v1beta/models/')) {
        throw new Error('Unexpected fetch URL: ' + target);
      }
      const parsedBody = JSON.parse(String(init?.body ?? '{}'));
      const isProbe = parsedBody?.generationConfig?.maxOutputTokens === 64;
      if (isProbe) {
        if (target.includes('/models/gemini-2.5-pro:')) {
          return new Response('{"error":{"message":"Quota exceeded"}}', { status: 429 });
        }
        return new Response(JSON.stringify({
          candidates: [{ finishReason: 'STOP', content: { role: 'model', parts: [{ text: '{"ok":true}' }] } }],
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      globalThis.mockGeminiCalls.push({
        url: target,
        hasKeyHeader: Boolean(init?.headers && init.headers['x-goog-api-key']),
        redirect: init?.redirect,
        body: parsedBody,
      });
      const payload = {
        reply: 'I split this into one focused task per SMC concept.',
        suggestions: [
          {
            title: 'Learn SMC order blocks',
            learningStep: 'Read an introduction and label two chart examples.',
            estimatedPomodoros: 2,
          },
          {
            title: 'Learn SMC mitigation blocks',
            learningStep: 'Review a worked example and mark one independently.',
            estimatedPomodoros: 2,
          },
        ],
      };
      return new Response(JSON.stringify({
        candidates: [{
          finishReason: 'STOP',
          content: { role: 'model', parts: [{ text: JSON.stringify(payload) }] },
        }],
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    };
    return true;
  })()`);

  async function waitForCleanExit(pids) {
    renderer.close();
    mainClient.close();
    const exitCode = await Promise.race([exit, delay(5000, 'timeout', { ref: false })]);
    assert.equal(exitCode, 0, `Expected clean exit code 0, got ${String(exitCode)}`);
    await waitFor(() => pids.every((pid) => {
      try { process.kill(pid, 0); return false; }
      catch (err) { if (err.code === 'ESRCH') return true; throw err; }
    }), 'all app processes to exit');
  }

  async function closeCleanly() {
    const networkRequests = await evaluate(mainClient, 'smokeNetworkRequests');
    assert.deepEqual(networkRequests, [], `Unexpected renderer network requests: ${JSON.stringify(networkRequests)}`);
    const pids = await evaluate(mainClient, `(() => {
      const { app, BrowserWindow } = process.mainModule.require('electron');
      const visible = BrowserWindow.getAllWindows().find(w => w.isVisible()) ?? BrowserWindow.getAllWindows()[0];
      setTimeout(() => visible?.close(), 100);
      return app.getAppMetrics().map(metric => metric.pid);
    })()`);
    await waitForCleanExit(pids);
  }

  return {
    mainClient,
    renderer,
    closeCleanly,
    waitForCleanExit,
    forceCleanup: async () => {
      renderer.close();
      mainClient.close();
      if (child.exitCode === null) {
        child.kill();
        await exit;
      }
    },
  };
}

async function main() {
  const exeArg = process.argv[2];
  const profile = await mkdtemp(join(tmpdir(), 'fp-v3-ui-'));
  let instance;

  try {
    // Launch 1: verify sidebar order, zero calls on navigation, Settings icon key modal,
    // running timer continuity, SMC conversation, subset edit + import, imported-row state, narrow layout, compact pill
    instance = await launchElectron(profile, exeArg);

    // Verify sidebar tab order: Dashboard -> AI Planner -> History
    const navOrder = await evaluate(
      instance.renderer,
      "Array.from(document.querySelectorAll('.sidebar-nav .nav-btn')).map(b => b.id).join(',')",
    );
    assert.equal(navOrder, 'tab-planner,tab-ai-planner,tab-history');

    // Verify narrow Dashboard puts Start/Resume and Add Task visible without scrolling at 360x560 and 720x560 (empty day)
    for (const [w, h] of [[360, 560], [720, 560]]) {
      await instance.renderer.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      const metrics = await evaluate(instance.renderer, `(() => {
        const primary = document.getElementById('primary').getBoundingClientRect();
        const addTask = document.getElementById('add-task').getBoundingClientRect();
        const emptyAdd = document.getElementById('empty-add-task')?.getBoundingClientRect() ?? null;
        return {
          overflowX: document.documentElement.scrollWidth > window.innerWidth,
          detailHidden: document.getElementById('task-detail-card').hidden,
          primaryBottom: Math.round(primary.bottom),
          addTaskBottom: Math.round(addTask.bottom),
          emptyAddVisible: Boolean(emptyAdd && emptyAdd.bottom <= window.innerHeight),
        };
      })()`);
      assert.equal(metrics.overflowX, false, `Horizontal overflow at ${w}x${h}`);
      assert.equal(metrics.detailHidden, true, `Vacant detail card should be hidden on empty day at ${w}x${h}`);
      assert.ok(metrics.primaryBottom <= h, `Start button below fold at ${w}x${h}: ${JSON.stringify(metrics)}`);
      assert.ok(metrics.addTaskBottom <= h, `Add Task button below fold at ${w}x${h}: ${JSON.stringify(metrics)}`);
      await evaluate(instance.renderer, "document.getElementById('app-settings-btn').click()");
      for (const category of ['appearance', 'alerts', 'data']) {
        await evaluate(instance.renderer, `document.getElementById('settings-tab-${category}').click()`);
        const fits = await evaluate(instance.renderer, `(() => {
          const page = document.getElementById('settings-view');
          const panel = document.getElementById('settings-${category}');
          const tabs = page.querySelector('[role=tablist]').getBoundingClientRect();
          return document.getElementById('hero-title').getBoundingClientRect().bottom <= tabs.top
            && tabs.bottom <= innerHeight && panel.checkVisibility()
            && panel.scrollWidth <= panel.clientWidth && panel.getBoundingClientRect().right <= innerWidth;
        })()`);
        assert.ok(fits, `Settings heading, tabs and ${category} panel should fit at ${w}x${h}`);
      }
      await evaluate(instance.renderer, "document.getElementById('settings-tab-appearance').click(); document.getElementById('tab-planner').click()");
    }
    await instance.renderer.send('Emulation.clearDeviceMetricsOverride');

    // Create existing Task A on Dashboard and start focusing on Task A so we prove
    // importing Task B into a nonempty day focuses B while A retains In focus + running countdown
    await evaluate(instance.renderer, `(() => {
      document.getElementById('add-task').click();
      document.getElementById('input-title').value = 'Existing Task A';
      document.getElementById('input-estimate').value = '2';
      document.getElementById('task-form').requestSubmit();
      return true;
    })()`);
    await waitFor(() => evaluate(instance.renderer, "document.querySelectorAll('.task-row').length === 1"), 'Task A created');
    assert.equal(await evaluate(instance.renderer, "document.querySelector('.task-row .task-row-badge').textContent"), 'Planned');
    await evaluate(instance.renderer, "document.getElementById('focus-selected-task').click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('session-view').dataset.phase === 'Running'"), 'timer running on Task A');
    await waitFor(() => evaluate(instance.renderer, "document.querySelector('.task-row.is-running .task-row-badge')?.textContent === 'In focus'"), 'Task A shows In focus badge');

    // Navigate to AI Planner -> zero provider calls, active timer pill visible, quiet Settings entry, empty draft footer hidden
    await evaluate(instance.renderer, "document.getElementById('tab-ai-planner').click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('ai-planner-view').hidden === false"), 'AI Planner visible');
    assert.equal(await evaluate(instance.mainClient, 'globalThis.mockGeminiCalls.length'), 0);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('active-timer-pill').hidden"), false);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-settings-btn').hidden"), false);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-setup-banner').hidden"), false);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-draft-footer').hidden"), true);

    // Open Settings modal via quiet header API Key button, verify Google model-discovery disclosure, add key
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-settings-label').textContent"), 'API Key');
    await evaluate(instance.renderer, "document.getElementById('ai-settings-btn').click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('ai-settings-dialog').open === true"), 'settings dialog open');
    assert.match(await evaluate(instance.renderer, "document.getElementById('ai-models-disclosure').textContent"), /Checks available models with Google/);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-stored-key-row').hidden"), true);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-key-editor').hidden"), false);
    await evaluate(instance.renderer, `(() => {
      document.getElementById('ai-key-input').value = 'AIzaSyMockedUiTestKey00000000001';
      document.getElementById('ai-settings-form').requestSubmit();
      return true;
    })()`);
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('ai-settings-dialog').open === false"), 'settings dialog closed');
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-key-input').value"), '');
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-setup-banner').hidden"), true);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-settings-label').textContent"), 'API Key Saved');

    // Reopen Settings modal -> load available models for account, switch to gemini-3.8-flash, and update key cleanly
    await evaluate(instance.renderer, "document.getElementById('ai-settings-btn').click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('ai-settings-dialog').open === true"), 'settings dialog reopen');
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-stored-key-row').hidden"), false);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-key-editor').hidden"), true);
    await evaluate(instance.renderer, "document.getElementById('ai-models-refresh').click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('ai-models-hint').textContent.includes('2 working models verified')"), 'verified working models');
    await evaluate(instance.renderer, "document.getElementById('ai-model-trigger').click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('ai-model-menu').hidden === false"), 'custom model menu open');
    assert.equal(await evaluate(instance.renderer, "document.querySelectorAll('.ai-model-option').length"), 2);
    await evaluate(instance.renderer, "document.querySelector('.ai-model-option[data-model-id=\"gemini-3.8-flash\"]').click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('ai-model-trigger-id').textContent === 'gemini-3.8-flash'"), 'selected gemini-3.8-flash');
    await evaluate(instance.renderer, "document.getElementById('ai-key-edit-btn').click(); true");
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-key-editor').hidden"), false);
    await evaluate(instance.renderer, `(() => {
      document.getElementById('ai-key-input').value = 'AIzaSyMockedUiTestKey00000000002';
      document.getElementById('ai-settings-form').requestSubmit();
      return true;
    })()`);
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('ai-settings-dialog').open === false"), 'settings dialog closed after update');
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-key-input').value"), '');

    // Send SMC prompt via multiline composer -> verify selected model gemini-3.8-flash was used
    await evaluate(instance.renderer, `(() => {
      document.getElementById('ai-composer').value = 'Today I want to learn SMC order blocks and mitigation blocks.';
      document.getElementById('ai-composer-form').requestSubmit();
      return true;
    })()`);
    await waitFor(() => evaluate(instance.renderer, "document.querySelectorAll('.ai-draft-row').length === 2"), '2 draft rows rendered');
    assert.equal(await evaluate(instance.mainClient, 'globalThis.mockGeminiCalls.length'), 2);
    assert.match(await evaluate(instance.mainClient, 'globalThis.mockGeminiCalls[1].url'), /\/models\/gemini-3\.8-flash:generateContent$/);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-draft-footer').hidden"), false);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-draft-feedback').textContent"), '2 tasks ready');
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-draft-summary').textContent"), '2 selected · 100 min of focus');
    assert.match(await evaluate(instance.renderer, "document.getElementById('ai-draft-dest').textContent"), /^Adding to /);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('planner-status').classList.contains('is-visible')"), false);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-composer').value"), '');

    // Edit first task title & click + stepper to increase estimate to 3 Pomodoros, uncheck second task -> live total = 75 min
    await evaluate(instance.renderer, `(() => {
      const rows = document.querySelectorAll('.ai-draft-row');
      const title1 = rows[0].querySelector('.ai-draft-title-input');
      title1.value = 'Learn SMC order blocks (focused)';
      title1.dispatchEvent(new Event('input', { bubbles: true }));
      const stepBtns = rows[0].querySelectorAll('.ai-draft-step-btn');
      stepBtns[1].click(); // +1 -> 3 Pomodoros
      const check2 = rows[1].querySelector('.ai-draft-check');
      check2.checked = false;
      check2.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-draft-summary').textContent"), '1 selected · 75 min of focus');

    // Import selected task B into nonempty day -> switches to Dashboard, keyboard focus lands on B,
    // B details are visible, while Task A retains In focus badge and running countdown
    await evaluate(instance.renderer, "document.getElementById('ai-import-btn').click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('planner-workspace').hidden === false"), 'switched back to Dashboard');
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('detail-title').textContent === 'Learn SMC order blocks (focused)'"), 'imported task B shown');
    assert.equal(await evaluate(instance.renderer, "document.getElementById('detail-note-wrap').hidden"), false);
    assert.equal(
      await evaluate(instance.renderer, "document.getElementById('detail-note').textContent"),
      'Read an introduction and label two chart examples.',
    );
    assert.equal(await evaluate(instance.renderer, "document.getElementById('detail-progress').textContent"), '0 of 3 Pomodoros completed');
    assert.equal(await evaluate(instance.renderer, "document.getElementById('session-view').dataset.phase"), 'Running');
    const importFocusState = await evaluate(instance.renderer, `(() => {
      const rows = Array.from(document.querySelectorAll('.task-row'));
      const focusedRow = document.activeElement?.closest('.task-row');
      return {
        rowCount: rows.length,
        focusedTitle: focusedRow?.querySelector('.task-row-title')?.textContent ?? null,
        focusedTag: document.activeElement?.className ?? null,
        taskABadge: rows[0]?.querySelector('.task-row-badge')?.textContent ?? null,
        taskARunning: rows[0]?.classList.contains('is-running') ?? false,
        taskBBadge: rows[1]?.querySelector('.task-row-badge')?.textContent ?? null,
        taskBSelected: rows[1]?.classList.contains('is-selected') ?? false,
        taskBRunning: rows[1]?.classList.contains('is-running') ?? false,
      };
    })()`);
    assert.deepEqual(importFocusState, {
      rowCount: 2,
      focusedTitle: 'Learn SMC order blocks (focused)',
      focusedTag: 'task-select-btn',
      taskABadge: 'In focus',
      taskARunning: true,
      taskBBadge: 'Planned',
      taskBSelected: true,
      taskBRunning: false,
    });

    // Edit imported task note via shared Edit dialog before relaunch
    await evaluate(instance.renderer, `(() => {
      document.getElementById('edit-task').click();
      document.getElementById('input-note').value = 'Label two 15m chart examples\\nReview liquidity sweep';
      document.getElementById('task-form').requestSubmit();
      return true;
    })()`);
    await waitFor(
      () => evaluate(instance.renderer, "document.getElementById('detail-note').textContent === 'Label two 15m chart examples\\nReview liquidity sweep'"),
      'edited imported task note saved',
    );

    // Check History view: demo preview removed, empty week hides zero KPIs & donut, day selection works cleanly
    await evaluate(instance.renderer, "document.getElementById('tab-history').click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('history-view').hidden === false"), 'History visible');
    await waitFor(() => evaluate(instance.renderer, "document.querySelectorAll('.history-bar-btn').length === 7"), '7 history bars');
    assert.equal(await evaluate(instance.renderer, "document.getElementById('history-demo-btn')"), null);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('history-kpi-grid').hidden"), true);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('history-donut-card').hidden"), true);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('history-unit-toggle').hidden"), true);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('history-records').textContent"), 'No completed sessions on this day.');
    await evaluate(instance.renderer, "document.querySelectorAll('.history-bar-btn')[0].click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.querySelectorAll('.history-bar-btn')[0].getAttribute('aria-pressed') === 'true'"), 'Monday selected');
    const monDate = await evaluate(instance.renderer, "document.querySelectorAll('.history-bar-btn')[0].dataset.date");
    assert.equal(await evaluate(instance.renderer, "document.getElementById('history-bars').dataset.unit"), 'minutes');
    await evaluate(instance.renderer, "document.getElementById('history-unit-sessions').click(); true");
    assert.equal(await evaluate(instance.renderer, "document.getElementById('history-bars').dataset.unit"), 'sessions');
    assert.equal(await evaluate(instance.renderer, "document.querySelector('.history-bar-btn[aria-pressed=\"true\"]').dataset.date"), monDate);

    // Return to AI Planner -> row 1 marked imported, row 2 still available
    await evaluate(instance.renderer, "document.getElementById('tab-ai-planner').click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('ai-planner-view').hidden === false"), 'returned to AI Planner');
    const rowStates = await evaluate(instance.renderer, `(() => {
      const rows = Array.from(document.querySelectorAll('.ai-draft-row'));
      return rows.map(r => ({
        imported: r.classList.contains('is-imported'),
        disabled: r.querySelector('.ai-draft-check').disabled,
      }));
    })()`);
    assert.deepEqual(rowStates, [
      { imported: true, disabled: true },
      { imported: false, disabled: false },
    ]);

    // Check narrow-window layout has zero horizontal overflow and shows jump-to-draft control
    await instance.renderer.send('Emulation.setDeviceMetricsOverride', {
      width: 720,
      height: 560,
      deviceScaleFactor: 1,
      mobile: false,
    });
    const narrowLayout = await evaluate(instance.renderer, `(() => ({
      noHorizontalOverflow: document.documentElement.scrollWidth <= window.innerWidth,
      jumpVisible: getComputedStyle(document.getElementById('ai-jump-wrap')).display !== 'none',
    }))()`);
    assert.deepEqual(narrowLayout, { noHorizontalOverflow: true, jumpVisible: true });
    await instance.renderer.send('Emulation.clearDeviceMetricsOverride');

    // Check compact floating pill stays compact (<= 260 x 68)
    await evaluate(instance.renderer, "document.getElementById('tab-planner').click(); true");
    const floated = await evaluate(instance.renderer, "window.timer.float('top-right')");
    assert.equal(floated.ok, true);
    const compactBounds = await evaluate(instance.mainClient, `(() => {
      const { BrowserWindow } = process.mainModule.require('electron');
      const compact = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/compact.html'));
      return compact.getBounds();
    })()`);
    assert.ok(compactBounds.width <= 260 && compactBounds.height <= 68, `Compact pill bloated: ${JSON.stringify(compactBounds)}`);
    await evaluate(instance.mainClient, `(() => {
      const { BrowserWindow } = process.mainModule.require('electron');
      const compact = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/compact.html'));
      return compact.webContents.executeJavaScript("window.planner.getAppDataSummary().then(() => 'unexpected', err => err.message)");
    })()`).then((msg) => assert.match(msg, /Invalid planner sender/));
    await evaluate(instance.mainClient, `(() => {
      const { BrowserWindow } = process.mainModule.require('electron');
      const compact = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/compact.html'));
      return compact.webContents.executeJavaScript("window.timer.expand()");
    })()`);

    // Switch theme to Teal, appearance to Dark, and enable Chime alert in App Settings before relaunch
    await evaluate(instance.renderer, "document.getElementById('app-settings-btn').click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('settings-view').checkVisibility()"), 'settings page for theme');
    assert.equal(await evaluate(instance.renderer, "document.getElementById('active-timer-pill').checkVisibility()"), true);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('alert-chime-toggle').checked"), false);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('alert-notification-toggle').checked"), false);
    await evaluate(instance.renderer, "document.querySelector('[data-appearance-option=\"system\"]').click()");
    await waitFor(() => evaluate(instance.renderer, "window.timer.getAppearance().then(state => state.appearance === 'system')"), 'System preference saved');
    const systemMode = await evaluate(instance.mainClient, `process.mainModule.require('electron').nativeTheme.shouldUseDarkColors ? 'dark' : 'light'`);
    await waitFor(() => evaluate(instance.renderer, `(document.documentElement.dataset.appearance ?? 'light') === '${systemMode}'`), 'System appearance matches the OS');
    await evaluate(instance.renderer, "document.querySelector('[data-appearance-option=\"dark\"]').click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.documentElement.dataset.appearance === 'dark'"), 'dark appearance applied');
    await verifyDarkContrast(instance.renderer);
    await waitFor(() => evaluate(instance.renderer, "document.documentElement.dataset.theme === 'blue'"), 'blue theme applied');
    await evaluate(instance.renderer, "document.getElementById('settings-tab-alerts').click()");
    await evaluate(instance.renderer, "document.getElementById('alert-chime-toggle').click(); true");
    await waitFor(() => evaluate(instance.renderer, "window.planner.getPreferences().then(p => p.chimeEnabled === true && p.notificationEnabled === false && p.appearance === 'dark')"), 'chime and appearance preference saved');
    await evaluate(instance.renderer, "document.getElementById('tab-planner').click(); true");

    // Verify compact floating pill receives Dark appearance + Ocean Blue theme while timer keeps running
    const floatedDark = await evaluate(instance.renderer, "window.timer.float('top-right')");
    assert.equal(floatedDark.ok, true);
    const compactStyle = await evaluate(instance.mainClient, `(() => {
      const { BrowserWindow } = process.mainModule.require('electron');
      const compact = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/compact.html'));
      return compact.webContents.executeJavaScript("({ theme: document.documentElement.dataset.theme ?? 'violet', appearance: document.documentElement.dataset.appearance ?? 'light', phase: document.getElementById('session-view').dataset.phase })");
    })()`);
    assert.deepEqual(compactStyle, { theme: 'blue', appearance: 'dark', phase: 'Running' });
    const compactRatios = await evaluate(instance.mainClient, `(() => {
      const { BrowserWindow } = process.mainModule.require('electron');
      const compact = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/compact.html'));
      return compact.webContents.executeJavaScript(${JSON.stringify(`(${measureTextContrast})(['#primary'])`)});
    })()`);
    assert.ok(compactRatios[0][1] >= 4.5, 'dark compact timer action contrast');
    await evaluate(instance.mainClient, `(() => {
      const { BrowserWindow } = process.mainModule.require('electron');
      const compact = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/compact.html'));
      return compact.webContents.executeJavaScript("window.timer.expand()");
    })()`);

    // Closing while the focus session is still running prompts first; confirm in Dark appearance
    await evaluate(instance.mainClient, `(() => {
      const { BrowserWindow } = process.mainModule.require('electron');
      const visible = BrowserWindow.getAllWindows().find(w => w.isVisible()) ?? BrowserWindow.getAllWindows()[0];
      visible?.close();
      return true;
    })()`);
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('close-confirm-dialog').open === true"), 'close confirm dialog open during running focus');
    assert.equal(await evaluate(instance.renderer, "document.getElementById('close-confirm-heading').textContent"), 'Close during focus session?');
    const closeDialogRatios = await evaluate(
      instance.renderer,
      `(${measureTextContrast})(['#close-confirm-heading', '#close-confirm-message', '#close-confirm-note'])`,
    );
    for (const [selector, ratio] of closeDialogRatios) {
      assert.ok(ratio >= 4.5, `dark close dialog ${selector} contrast too low: ${ratio}`);
    }
    const networkRequestsBeforeClose = await evaluate(instance.mainClient, 'smokeNetworkRequests');
    assert.deepEqual(networkRequestsBeforeClose, [], `Unexpected renderer network requests: ${JSON.stringify(networkRequestsBeforeClose)}`);
    const closePids = await evaluate(instance.mainClient, "process.mainModule.require('electron').app.getAppMetrics().map(metric => metric.pid)");
    await evaluate(instance.renderer, "setTimeout(() => document.getElementById('close-confirm-form').requestSubmit(), 100); true");
    await instance.waitForCleanExit(closePids);
    instance = null;

    // Launch 2 (Relaunch): verify both existing & imported tasks persist offline on Dashboard, saved key, theme, and chosen model persist
    instance = await launchElectron(profile, exeArg);
    await waitFor(() => evaluate(instance.renderer, "document.querySelectorAll('.task-row').length === 2"), 'persisted 2 tasks');
    await waitFor(() => evaluate(instance.renderer, "document.documentElement.dataset.theme === 'blue'"), 'persisted blue theme');
    await waitFor(() => evaluate(instance.renderer, "document.documentElement.dataset.appearance === 'dark'"), 'persisted dark appearance');
    assert.match(await evaluate(instance.renderer, "document.getElementById('task-list').textContent"), /Learn SMC order blocks \(focused\)/);
    await evaluate(instance.renderer, "document.querySelectorAll('.task-row .task-select-btn')[1].click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('detail-title').textContent === 'Learn SMC order blocks (focused)'"), 'persisted imported task details');
    assert.equal(
      await evaluate(instance.renderer, "document.getElementById('detail-note').textContent"),
      'Label two 15m chart examples\nReview liquidity sweep',
    );
    assert.equal(await evaluate(instance.renderer, "document.getElementById('detail-progress').textContent"), '0 of 3 Pomodoros completed');
    await evaluate(instance.renderer, "document.getElementById('tab-ai-planner').click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('ai-planner-view').hidden === false"), 'AI Planner after relaunch');
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-setup-banner').hidden"), true);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-model-select').value"), 'gemini-3.8-flash');
    assert.equal(await evaluate(instance.mainClient, 'globalThis.mockGeminiCalls.length'), 0);

    // Exercise App Settings -> Reset app data (1st pass keeping AI key, 2nd pass also wiping AI key & model)
    await evaluate(instance.renderer, "document.getElementById('app-settings-btn').click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('settings-view').checkVisibility()"), 'app settings page open');
    assert.equal(await evaluate(instance.renderer, "document.activeElement.id"), 'settings-tab-appearance');
    assert.equal(await evaluate(instance.renderer, "document.getElementById('planner-workspace').hidden && document.getElementById('day-nav').hidden && !document.querySelector('dialog[open]')"), true);
    await instance.renderer.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'End' });
    await instance.renderer.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'End' });
    assert.equal(await evaluate(instance.renderer, "document.activeElement.id"), 'settings-tab-data');
    assert.equal(await evaluate(instance.renderer, "document.getElementById('settings-data').checkVisibility() && document.getElementById('settings-appearance').hidden"), true);
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('app-settings-task-count').textContent === '2'"), 'summary task count');
    assert.equal(await evaluate(instance.renderer, "document.getElementById('alert-chime-toggle').checked"), true);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('alert-notification-toggle').checked"), false);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('app-settings-key-status').textContent"), 'Saved');
    await evaluate(instance.renderer, "document.getElementById('open-reset-app').focus(); document.getElementById('open-reset-app').click()");
    assert.equal(await evaluate(instance.renderer, "document.activeElement.id"), 'reset-app-cancel');
    await instance.renderer.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', windowsVirtualKeyCode: 27 });
    await instance.renderer.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', windowsVirtualKeyCode: 27 });
    await waitFor(() => evaluate(instance.renderer, "document.activeElement.id === 'open-reset-app' && !document.getElementById('reset-app-dialog').open"), 'cancel reset returns to Data & storage');
    await evaluate(instance.renderer, "document.getElementById('open-reset-app').click()");
    assert.equal(await evaluate(instance.renderer, "document.getElementById('reset-app-confirm-btn').disabled"), true);
    await evaluate(instance.renderer, `(() => {
      const input = document.getElementById('reset-confirm-input');
      input.value = 'NOPE';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('reset-app-confirm-btn').disabled"), true);
    await evaluate(instance.renderer, `(() => {
      const input = document.getElementById('reset-confirm-input');
      input.value = 'RESET';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('reset-app-confirm-btn').disabled"), false);
    await evaluate(instance.renderer, "document.getElementById('reset-app-form').requestSubmit(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('settings-view').hidden && !document.getElementById('reset-app-dialog').open"), 'app settings closed after reset');
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('task-list').textContent.includes('No tasks planned')"), 'tasks wiped to clean slate');
    assert.equal(await evaluate(instance.renderer, "document.documentElement.dataset.theme ?? 'violet'"), 'teal');
    assert.equal(await evaluate(instance.renderer, "document.documentElement.dataset.appearance ?? 'light'"), 'light');
    assert.equal(await evaluate(instance.renderer, "window.planner.getPreferences().then(p => p.theme === 'teal' && p.chimeEnabled === false && p.notificationEnabled === false && p.appearance === 'light')"), true);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('session-view').dataset.phase"), 'Ready');
    assert.equal(await evaluate(instance.renderer, "document.getElementById('remaining').textContent"), '25:00');
    await evaluate(instance.renderer, "document.getElementById('tab-ai-planner').click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('ai-settings-label').textContent === 'API Key Saved'"), 'AI key preserved when checkbox unchecked');

    // Second reset with includeAiSettings checked (and lowercase 'reset') -> wipes AI key & reverts model
    await evaluate(instance.renderer, "document.getElementById('app-settings-btn').click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('settings-view').checkVisibility()"), 'app settings reopen');
    await evaluate(instance.renderer, "document.getElementById('settings-tab-data').click(); document.getElementById('open-reset-app').click()");
    await evaluate(instance.renderer, `(() => {
      document.getElementById('reset-include-ai-key').checked = true;
      const input = document.getElementById('reset-confirm-input');
      input.value = 'reset';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      document.getElementById('reset-app-form').requestSubmit();
      return true;
    })()`);
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('settings-view').hidden && !document.getElementById('reset-app-dialog').open"), 'app settings closed after full reset');
    await evaluate(instance.renderer, "document.getElementById('tab-ai-planner').click(); true");
    await waitFor(() => evaluate(instance.renderer, "document.getElementById('ai-settings-label').textContent === 'API Key'"), 'AI key removed after full reset');
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-setup-banner').hidden"), false);
    assert.equal(await evaluate(instance.renderer, "document.getElementById('ai-model-select').value"), 'gemini-3.5-flash-lite');

    await instance.closeCleanly();
    instance = null;

    console.log('PASS: TASK-026 AI Planner UI, header Settings key modal, SMC conversation, draft edits, Dashboard import, timer continuity, narrow layout, compact pill, relaunch persistence, and App Settings Reset');
  } finally {
    if (instance) await instance.forceCleanup();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
