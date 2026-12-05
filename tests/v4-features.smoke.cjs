const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtemp, readFile, rm, writeFile } = require('node:fs/promises');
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
  await waitFor(() => evaluate(mainClient, "typeof process.mainModule?.require === 'function'"), 'Electron main module');
  await evaluate(
    mainClient,
    "process.mainModule.require('node:os').uptime = () => globalThis.smokeUptime; globalThis.smokeUptime = 100;",
  );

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

  // Enforce zero external network requests during offline 1.1.0 workflow
  await evaluate(mainClient, `(() => {
    const session = process.mainModule.require('electron').session.defaultSession;
    globalThis.smokeNetworkRequests = [];
    session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, ({ url }, respond) => {
      smokeNetworkRequests.push(url);
      respond({ cancel: true });
    });
    return true;
  })()`);

  async function closeCleanly() {
    const networkRequests = await evaluate(mainClient, 'smokeNetworkRequests');
    assert.deepEqual(networkRequests, [], `Unexpected network requests: ${JSON.stringify(networkRequests)}`);
    const pids = await evaluate(mainClient, `(() => {
      const { app, BrowserWindow } = process.mainModule.require('electron');
      const visible = BrowserWindow.getAllWindows().find(w => w.isVisible()) ?? BrowserWindow.getAllWindows()[0];
      setTimeout(() => visible?.close(), 100);
      return app.getAppMetrics().map(metric => metric.pid);
    })()`);
    renderer.close();
    mainClient.close();
    const exitCode = await Promise.race([exit, delay(5000, 'timeout', { ref: false })]);
    assert.equal(exitCode, 0, `Expected clean exit code 0, got ${String(exitCode)}`);
    await waitFor(() => pids.every((pid) => {
      try { process.kill(pid, 0); return false; }
      catch (err) { if (err.code === 'ESRCH') return true; throw err; }
    }), 'all app processes to exit');
  }

  return {
    mainClient,
    renderer,
    setUptime: (seconds) => evaluate(mainClient, `globalThis.smokeUptime = ${seconds}`),
    closeCleanly,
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
  const profileA = await mkdtemp(join(tmpdir(), 'fp-v4-accept-a-'));
  const profileB = await mkdtemp(join(tmpdir(), 'fp-v4-accept-b-'));
  const exportDir = await mkdtemp(join(tmpdir(), 'fp-v4-exports-'));
  const csvPath = join(exportDir, 'weekly-history.csv');
  const backupPath = join(exportDir, 'planner-backup.json');
  let app;

  try {
    // Profile A: verify notes, completion alerts (chime + silent notification), dark appearance across all 5 accents, CSV export, and JSON backup
    app = await launchElectron(profileA, exeArg);

    // 1. Verify packaged chime asset loads and decodes via Audio element under CSP media-src 'self'
    const chimeOk = await evaluate(
      app.renderer,
      `new Promise((resolve) => {
        const audio = new Audio('app://timer/chime.wav');
        const timer = setTimeout(() => resolve(false), 3000);
        audio.addEventListener('loadedmetadata', () => {
          clearTimeout(timer);
          resolve(Number.isFinite(audio.duration) && audio.duration > 0.5);
        }, { once: true });
        audio.addEventListener('error', () => {
          clearTimeout(timer);
          resolve(false);
        }, { once: true });
      })`,
    );
    assert.equal(chimeOk, true, 'Packaged chime.wav should load and decode via HTMLAudioElement');

    // 2. Verify all 5 accent themes work with Dark appearance without errors
    await evaluate(app.renderer, "document.getElementById('app-settings-btn').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('settings-view').checkVisibility()"), 'settings open');
    await evaluate(app.renderer, "document.querySelector('[data-appearance-option=\"dark\"]').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.documentElement.dataset.appearance === 'dark'"), 'dark mode active');
    for (const accent of ['blue', 'green', 'teal', 'rose', 'violet']) {
      await evaluate(app.renderer, `document.querySelector('[data-theme-option="${accent}"]').click(); true`);
      await waitFor(
        () => evaluate(app.renderer, `(document.documentElement.dataset.theme ?? 'violet') === '${accent}'`),
        `accent ${accent} applied`,
      );
    }

    // 3. Enable chime alert (keep native OS notification off so test runner does not spam OS toast tray,
    // and hook chime reception in renderer to prove one-shot chime delivery on focus expiry + quiet skip-break)
    await evaluate(app.renderer, "document.getElementById('settings-tab-alerts').click()");
    assert.equal(await evaluate(app.renderer, "document.getElementById('alert-chime-toggle').checkVisibility()"), true);
    await evaluate(app.renderer, "document.getElementById('alert-chime-toggle').click(); true");
    await waitFor(
      () => evaluate(app.renderer, "window.planner.getPreferences().then(p => p.chimeEnabled === true && p.notificationEnabled === false)"),
      'chime enabled',
    );
    await evaluate(app.renderer, "document.getElementById('tab-planner').click(); true");

    await evaluate(app.renderer, `(() => {
      globalThis.__smokeChimeEvents = [];
      window.timer.onPlayChime((id) => globalThis.__smokeChimeEvents.push(id));
      return true;
    })()`);

    // 4. Create a manual task with multiline note and complete one 5-min focus run + one 5-min standalone run (10 min total)
    await evaluate(app.renderer, `(() => {
      document.getElementById('add-task').click();
      document.getElementById('input-title').value = '=Budget, "Q4" review';
      document.getElementById('input-note').value = 'Line 1: check numbers\\nLine 2: send summary';
      document.getElementById('input-estimate').value = '2';
      document.getElementById('task-form').requestSubmit();
      return true;
    })()`);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-title').textContent === '=Budget, \"Q4\" review'"), 'task created');
    assert.equal(
      await evaluate(app.renderer, "document.getElementById('detail-note').textContent"),
      'Line 1: check numbers\nLine 2: send summary',
    );

    await evaluate(app.renderer, "window.timer.setDuration(5)");
    await evaluate(app.renderer, "document.getElementById('focus-selected-task').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Running'"), 'focus 1 running');

    // Expire focus run 1 -> enters ShortBreak, fires chime EXACTLY ONCE
    await app.setUptime(100 + 300);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.kind === 'ShortBreak'"), 'short break 1');
    await waitFor(() => evaluate(app.renderer, "globalThis.__smokeChimeEvents.length === 1"), 'chime fired once on focus completion');

    // Early skip-break must stay strictly quiet
    await evaluate(app.renderer, "document.getElementById('skip-break').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Ready'"), 'ready after skip break');
    assert.equal(await evaluate(app.renderer, "globalThis.__smokeChimeEvents.length"), 1, 'skip-break must not fire chime');

    // Complete a standalone 5-min focus run -> cycle moves to slot 3, total 10 focus min
    await evaluate(app.renderer, "window.timer.start(null)");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Running'"), 'standalone focus running');
    await app.setUptime(100 + 300 + 300);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.kind === 'ShortBreak'"), 'short break 2');
    await waitFor(() => evaluate(app.renderer, "globalThis.__smokeChimeEvents.length === 2"), 'chime fired once for run 2');
    await evaluate(app.renderer, "document.getElementById('skip-break').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('phase').textContent === 'Focus · 3 of 4'"), 'cycle slot 3 ready');

    // 5. Mock Electron dialog.showSaveDialog in main to test real CSV export & JSON backup through App Settings UI
    await evaluate(
      app.mainClient,
      `(() => {
        const { dialog } = process.mainModule.require('electron');
        globalThis.__nextSavePath = ${JSON.stringify(csvPath)};
        dialog.showSaveDialog = async () => ({ canceled: false, filePath: globalThis.__nextSavePath });
        return true;
      })()`,
    );

    await evaluate(app.renderer, "document.getElementById('app-settings-btn').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('settings-view').checkVisibility()"), 'settings open for export');
    await evaluate(app.renderer, "document.getElementById('settings-tab-data').click()");
    assert.equal(await evaluate(app.renderer, "document.getElementById('export-csv-btn').checkVisibility()"), true);
    await evaluate(app.renderer, "document.getElementById('export-csv-btn').click(); true");
    await waitFor(
      () => evaluate(app.renderer, "document.getElementById('app-export-feedback').textContent.includes('Exported 2 sessions (10 min)')"),
      'CSV export feedback',
    );

    const csvText = await readFile(csvPath, 'utf8');
    const csvLines = csvText.trim().split(/\r?\n/);
    assert.equal(csvLines.length, 3, `Expected header + 2 rows, got: ${csvText}`);
    assert.equal(csvLines[0], 'completion_day,completed_at,task_title,focus_minutes,cycle_position');
    assert.match(csvLines[1], /"'=Budget, ""Q4"" review",5,1$/);
    assert.match(csvLines[2], /,Standalone focus,5,2$/);

    // 6. Export JSON backup from Profile A
    await evaluate(app.mainClient, `globalThis.__nextSavePath = ${JSON.stringify(backupPath)}; true`);
    await evaluate(app.renderer, "document.getElementById('backup-json-btn').click(); true");
    await waitFor(
      () => evaluate(app.renderer, "document.getElementById('app-backup-feedback').textContent.includes('Saved backup (1 task, 2 Pomodoros)')"),
      'JSON backup feedback',
    );
    const backupDoc = JSON.parse(await readFile(backupPath, 'utf8'));
    assert.equal(backupDoc.format, 'floating-pomodoro-backup');
    assert.equal(backupDoc.version, 1);
    assert.equal(backupDoc.data.cycleState.nextCyclePosition, 3);

    await app.closeCleanly();
    app = null;

    // Profile B: independent fresh profile with its own theme (Rose/Light), restore Profile A's backup via preview dialog, relaunch offline
    app = await launchElectron(profileB, exeArg);
    await evaluate(app.renderer, "window.planner.setTheme('rose')");
    await evaluate(app.renderer, `(() => {
      document.getElementById('add-task').click();
      document.getElementById('input-title').value = 'Profile B existing task';
      document.getElementById('input-estimate').value = '1';
      document.getElementById('task-form').requestSubmit();
      return true;
    })()`);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-title').textContent === 'Profile B existing task'"), 'Profile B task created');

    await evaluate(
      app.mainClient,
      `(() => {
        const { dialog } = process.mainModule.require('electron');
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [${JSON.stringify(backupPath)}] });
        return true;
      })()`,
    );

    await evaluate(app.renderer, "document.getElementById('app-settings-btn').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('settings-view').checkVisibility()"), 'Profile B settings open');
    await evaluate(app.renderer, "document.getElementById('settings-tab-data').click()");
    assert.equal(await evaluate(app.renderer, "document.getElementById('restore-json-btn').checkVisibility()"), true);
    await evaluate(app.renderer, "document.getElementById('restore-json-btn').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('restore-backup-dialog').open === true"), 'restore preview dialog open');
    assert.equal(
      await evaluate(app.renderer, "document.activeElement?.id"),
      'restore-backup-cancel',
      'Cancel button must be focused initially in restore preview dialog',
    );
    assert.match(await evaluate(app.renderer, "document.getElementById('restore-incoming-counts').textContent"), /1 task · 2 Pomodoros/);
    assert.match(await evaluate(app.renderer, "document.getElementById('restore-current-counts').textContent"), /1 task · 0 Pomodoros/);

    await evaluate(app.renderer, "document.getElementById('restore-backup-cancel').click()");
    assert.equal(await evaluate(app.renderer, "document.activeElement.id"), 'restore-json-btn');
    assert.equal(await evaluate(app.renderer, "document.getElementById('settings-data').checkVisibility()"), true);
    await evaluate(app.renderer, "document.getElementById('restore-json-btn').click()");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('restore-backup-dialog').open"), 'reopened restore preview');
    await evaluate(app.renderer, "document.getElementById('restore-backup-form').requestSubmit(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('restore-backup-dialog').open === false"), 'restore completed');
    await waitFor(() => evaluate(app.renderer, "document.getElementById('phase').textContent === 'Focus · 3 of 4'"), 'restored cycle position 3');
    await evaluate(app.renderer, "document.getElementById('tab-planner').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-title').textContent === '=Budget, \"Q4\" review'"), 'restored task title visible');
    assert.equal(
      await evaluate(app.renderer, "document.getElementById('detail-note').textContent"),
      'Line 1: check numbers\nLine 2: send summary',
    );
    // Profile B keeps its own Rose theme + Light appearance!
    assert.equal(await evaluate(app.renderer, "window.planner.getPreferences().then(p => p.theme === 'rose' && p.appearance === 'light')"), true);

    await app.closeCleanly();
    app = null;

    // Relaunch Profile B offline -> verify restored note, history, and cycle slot 3 persist across restart
    app = await launchElectron(profileB, exeArg);
    assert.equal(await evaluate(app.renderer, "document.getElementById('phase').textContent"), 'Focus · 3 of 4');
    assert.equal(await evaluate(app.renderer, "document.getElementById('detail-title').textContent"), '=Budget, "Q4" review');
    assert.equal(
      await evaluate(app.renderer, "document.getElementById('detail-note').textContent"),
      'Line 1: check numbers\nLine 2: send summary',
    );
    await evaluate(app.renderer, "document.getElementById('tab-history').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('history-day-total').dataset.minutes === '10'"), 'restored history minutes');

    // 7. Active session close confirmation (Full themed modal + live update + break auto-dismiss + Compact native fallback)
    await evaluate(app.renderer, "document.getElementById('tab-planner').click(); true");
    await evaluate(app.renderer, "window.timer.setDuration(5)");
    await evaluate(app.renderer, "window.timer.start(null)");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Running'"), 'focus running for close guard');
    await app.setUptime(110);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('remaining').textContent === '04:50'"), '04:50');

    await evaluate(app.mainClient, `(() => {
      const { BrowserWindow } = process.mainModule.require('electron');
      BrowserWindow.getAllWindows().find(w => w.isVisible())?.close();
      return true;
    })()`);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('close-confirm-dialog').open === true"), 'focus close confirm open');
    assert.equal(await evaluate(app.renderer, "document.activeElement?.id"), 'close-confirm-cancel', 'Cancel button must be focused initially');
    assert.equal(await evaluate(app.renderer, "document.getElementById('close-confirm-heading').textContent"), 'Close during focus session?');
    assert.equal(await evaluate(app.renderer, "document.getElementById('close-confirm-subtitle').textContent"), 'Standalone focus · 04:50 left');
    await app.setUptime(115);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('close-confirm-subtitle').textContent === 'Standalone focus · 04:45 left'"), 'live countdown in close modal');
    await evaluate(app.renderer, "document.getElementById('close-confirm-cancel').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('close-confirm-dialog').open === false"), 'focus close confirm dismissed');

    // Paused focus also prompts with paused wording
    await evaluate(app.renderer, "window.timer.pause()");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Paused'"), 'focus paused');
    await evaluate(app.mainClient, `(() => {
      const { BrowserWindow } = process.mainModule.require('electron');
      BrowserWindow.getAllWindows().find(w => w.isVisible())?.close();
      return true;
    })()`);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('close-confirm-dialog').open === true"), 'paused focus close confirm open');
    assert.equal(await evaluate(app.renderer, "document.getElementById('close-confirm-heading').textContent"), 'Close paused focus session?');
    assert.match(await evaluate(app.renderer, "document.getElementById('close-confirm-subtitle').textContent"), /04:45 paused$/);
    await evaluate(app.renderer, "document.getElementById('close-confirm-cancel').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('close-confirm-dialog').open === false"), 'paused focus close confirm dismissed');

    // Resume and let focus finish into ShortBreak -> close warns with saved reassurance and auto-dismisses on natural break expiry
    await evaluate(app.renderer, "window.timer.resume()");
    await app.setUptime(115 + 285);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.kind === 'ShortBreak'"), 'entered short break');
    await evaluate(app.mainClient, `(() => {
      const { BrowserWindow } = process.mainModule.require('electron');
      BrowserWindow.getAllWindows().find(w => w.isVisible())?.close();
      return true;
    })()`);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('close-confirm-dialog').open === true"), 'short break close confirm open');
    assert.equal(await evaluate(app.renderer, "document.getElementById('close-confirm-heading').textContent"), 'Close during short break?');
    assert.match(await evaluate(app.renderer, "document.getElementById('close-confirm-note').textContent"), /already saved/i);
    await app.setUptime(115 + 285 + 60);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Ready'"), 'short break expired naturally');
    await waitFor(() => evaluate(app.renderer, "document.getElementById('close-confirm-dialog').open === false"), 'close modal auto-dismissed on Ready');

    // Compact mode uses native confirmation dialog (cancel stays open, confirm exits cleanly)
    await evaluate(app.renderer, "window.timer.start(null)");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Running'"), 'focus running before float');
    const floatRes = await evaluate(app.renderer, "window.timer.float('top-right')");
    assert.equal(floatRes.ok, true);
    await evaluate(app.mainClient, `(() => {
      const { dialog } = process.mainModule.require('electron');
      globalThis.__closeBoxCalls = [];
      globalThis.__nextCloseBoxResponse = 0;
      dialog.showMessageBox = async (_parent, opts) => {
        const options = opts ?? _parent;
        globalThis.__closeBoxCalls.push(options.title);
        return { response: globalThis.__nextCloseBoxResponse, checkboxChecked: false };
      };
      return true;
    })()`);
    await evaluate(app.mainClient, `(() => {
      const { BrowserWindow } = process.mainModule.require('electron');
      BrowserWindow.getAllWindows().find(w => w.isVisible())?.close();
      return true;
    })()`);
    await waitFor(() => evaluate(app.mainClient, "globalThis.__closeBoxCalls.length === 1"), 'compact native close box shown');
    assert.equal(await evaluate(app.mainClient, "globalThis.__closeBoxCalls[0]"), 'Close during focus session?');
    assert.equal(
      await evaluate(app.mainClient, "process.mainModule.require('electron').BrowserWindow.getAllWindows().some(w => w.isVisible())"),
      true,
      'compact window must remain open after canceling native close prompt',
    );
    await evaluate(app.mainClient, "globalThis.__nextCloseBoxResponse = 1; true");
    await app.closeCleanly();
    app = null;

    console.log('PASS: TASK-034 + close-guard packaged acceptance (notes, completion chime, Dark + 5 accents, weekly CSV export, JSON backup/restore, active-session close warnings in Full & Compact, and offline relaunch)');
  } finally {
    if (app) await app.forceCleanup();
    await rm(profileA, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    await rm(profileB, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    await rm(exportDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
