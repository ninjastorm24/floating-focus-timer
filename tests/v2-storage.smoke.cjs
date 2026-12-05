const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtemp, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { setTimeout: delay } = require('node:timers/promises');
const { FocusStore, DATABASE_FILENAME } = require('../dist/src/main/storage.js');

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

async function launchPackaged(exe, profile) {
  await rm(join(profile, 'DevToolsActivePort'), { force: true });
  const child = spawn(exe, [
    '--inspect=127.0.0.1:0',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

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

  await evaluate(mainClient, `(() => {
    const session = process.mainModule.require('electron').session.defaultSession;
    globalThis.smokeNetworkRequests = [];
    session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, ({ url }, respond) => {
      smokeNetworkRequests.push(url);
      respond({ cancel: true });
    });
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
    assert.deepEqual(networkRequests, [], `Unexpected network requests: ${JSON.stringify(networkRequests)}`);
    const pids = await evaluate(mainClient, `(() => {
      const { app, BrowserWindow } = process.mainModule.require('electron');
      const visible = BrowserWindow.getAllWindows().find(w => w.isVisible()) ?? BrowserWindow.getAllWindows()[0];
      setTimeout(() => visible?.close(), 100);
      return app.getAppMetrics().map(metric => metric.pid);
    })()`);
    await waitForCleanExit(pids);
  }

  return {
    child,
    exit,
    mainClient,
    renderer,
    setUptime: (seconds) => evaluate(mainClient, `globalThis.smokeUptime = ${seconds}`),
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

async function verifyFreshInstall(exe) {
  const profile = await mkdtemp(join(tmpdir(), 'fp-v2-fresh-'));
  let app;
  try {
    app = await launchPackaged(exe, profile);
    assert.equal(await evaluate(app.renderer, 'typeof require'), 'undefined');
    assert.equal(await evaluate(app.renderer, "window.open('about:blank') === null"), true);
    assert.equal(
      await evaluate(app.renderer, 'Object.keys(window.planner).sort().join(",")'),
      'cancelRestoreBackup,confirmRestoreBackup,createTask,deleteTask,exportBackupJson,exportWeeklyHistoryCsv,getAppDataSummary,getDashboardMetrics,getPreferences,getTheme,getWeeklyHistory,listTasksByDate,moveTask,previewRestoreBackup,resetAppData,setAlertSettings,setAppearance,setTaskCompleted,setTheme,updateTask',
    );
    assert.equal(await evaluate(app.renderer, "document.getElementById('phase').textContent"), 'Focus · 1 of 4');
    assert.equal(await evaluate(app.renderer, "document.getElementById('remaining').textContent"), '25:00');
    assert.match(await evaluate(app.renderer, "document.getElementById('task-list').textContent"), /No tasks planned/);
    await app.closeCleanly();
    app = null;

    const dbPath = join(profile, DATABASE_FILENAME);
    const db = new DatabaseSync(dbPath);
    try {
      assert.equal(db.prepare('PRAGMA user_version').get().user_version, 4);
      const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map((r) => r.name);
      assert.deepEqual(tables, ['ai_import_receipts', 'cycle_state', 'focus_sessions', 'tasks']);
      const taskCols = db.prepare('PRAGMA table_info(tasks)').all().map((r) => r.name);
      assert.ok(taskCols.includes('note'), `Expected note column on tasks: ${JSON.stringify(taskCols)}`);
      assert.equal(db.prepare('SELECT next_cycle_position FROM cycle_state WHERE id = 1').get().next_cycle_position, 1);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM tasks').get().n, 0);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM focus_sessions').get().n, 0);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM ai_import_receipts').get().n, 0);
    } finally {
      db.close();
    }
  } finally {
    if (app) await app.forceCleanup();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

async function verifyV1UpgradeAtomicCreditAndRelaunch(exe) {
  const profile = await mkdtemp(join(tmpdir(), 'fp-v2-upgrade-'));
  let app;
  try {
    // Seed a simulated v1 profile with no SQLite database yet
    await writeFile(join(profile, 'Preferences'), '{}', 'utf8');
    await writeFile(join(profile, 'Local State'), '{}', 'utf8');

    // Launch 1: upgrade from v1, add & edit task, complete 1 focus run, exit during live break
    app = await launchPackaged(exe, profile);
    assert.equal(await evaluate(app.renderer, "document.getElementById('phase').textContent"), 'Focus · 1 of 4');
    assert.match(await evaluate(app.renderer, "document.getElementById('task-list').textContent"), /No tasks planned/);

    await evaluate(app.renderer, `(() => {
      document.getElementById('add-task').click();
      document.getElementById('input-title').value = 'Packaged persistence test';
      document.getElementById('input-note').value = 'Step 1: outline\\nStep 2: verify';
      document.getElementById('input-estimate').value = '3';
      document.getElementById('task-form').requestSubmit();
      return true;
    })()`);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-title').textContent === 'Packaged persistence test'"), 'task creation');
    assert.equal(await evaluate(app.renderer, "document.getElementById('detail-note-wrap').hidden"), false);
    assert.equal(await evaluate(app.renderer, "document.getElementById('detail-note').textContent"), 'Step 1: outline\nStep 2: verify');

    await evaluate(app.renderer, `(() => {
      document.getElementById('edit-task').click();
      document.getElementById('input-title').value = 'Packaged persistence v2';
      document.getElementById('input-note').value = 'Updated note line 1\\nUpdated note line 2';
      document.getElementById('input-estimate').value = '4';
      document.getElementById('task-form').requestSubmit();
      return true;
    })()`);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-title').textContent === 'Packaged persistence v2'"), 'task edit');
    assert.equal(await evaluate(app.renderer, "document.getElementById('detail-note').textContent"), 'Updated note line 1\nUpdated note line 2');

    // Start task-linked 25-min focus session
    await evaluate(app.renderer, "document.getElementById('focus-selected-task').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Running'"), 'focus running');

    // Advance elapsed clock past 25:00 -> enters Short break at 05:00 and commits session + cycle slot 2
    await app.setUptime(100 + 1500);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.kind === 'ShortBreak'"), 'short break transition');
    assert.equal(await evaluate(app.renderer, "document.getElementById('phase').textContent"), 'Short break · 1 of 4');
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-progress').textContent === '1 of 4 Pomodoros completed'"), 'task progress update');
    assert.equal(await evaluate(app.renderer, "document.getElementById('detail-status').textContent"), 'Unfinished');

    // Close app while live Short break is still active -> confirm close dialog
    await evaluate(app.mainClient, `(() => {
      const { BrowserWindow } = process.mainModule.require('electron');
      const visible = BrowserWindow.getAllWindows().find(w => w.isVisible()) ?? BrowserWindow.getAllWindows()[0];
      visible?.close();
      return true;
    })()`);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('close-confirm-dialog').open === true"), 'short break close confirm open');
    assert.equal(await evaluate(app.renderer, "document.getElementById('close-confirm-heading').textContent"), 'Close during short break?');
    const networkRequests = await evaluate(app.mainClient, 'smokeNetworkRequests');
    assert.deepEqual(networkRequests, [], `Unexpected network requests: ${JSON.stringify(networkRequests)}`);
    const closePids = await evaluate(app.mainClient, "process.mainModule.require('electron').app.getAppMetrics().map(metric => metric.pid)");
    await evaluate(app.renderer, "setTimeout(() => document.getElementById('close-confirm-form').requestSubmit(), 100); true");
    await app.waitForCleanExit(closePids);
    app = null;

    // Inspect SQLite file on disk and verify atomic persistence + duplicate runId idempotency
    const dbPath = join(profile, DATABASE_FILENAME);
    const store = new FocusStore(dbPath);
    try {
      const runs = store.listCompletedFocusRuns();
      assert.equal(runs.length, 1);
      assert.equal(runs[0].durationMinutes, 25);
      assert.equal(runs[0].cyclePosition, 1);
      assert.equal(store.getCycleState().nextCyclePosition, 2);

      // Replaying the exact runId cannot add duplicate credit or advance cycle position
      const replay = store.recordCompletedFocusRun({
        runId: runs[0].runId,
        taskId: runs[0].taskId,
        completedAt: runs[0].completedAt + 1000,
        completionDay: runs[0].completionDay,
        durationMinutes: runs[0].durationMinutes,
      });
      assert.equal(replay.recorded, false);
      assert.equal(replay.nextCyclePosition, 2);
      assert.equal(store.listCompletedFocusRuns().length, 1);
    } finally {
      store.close();
    }

    // Launch 2 (Relaunch): must start in Ready at persisted next cycle position (2), preserving task & history
    app = await launchPackaged(exe, profile);
    assert.equal(await evaluate(app.renderer, "document.getElementById('session-view').dataset.phase"), 'Ready');
    assert.equal(await evaluate(app.renderer, "document.getElementById('session-view').dataset.kind"), 'Focus');
    assert.equal(await evaluate(app.renderer, "document.getElementById('phase').textContent"), 'Focus · 2 of 4');
    assert.equal(await evaluate(app.renderer, "document.getElementById('remaining').textContent"), '25:00');
    assert.equal(await evaluate(app.renderer, "document.getElementById('detail-title').textContent"), 'Packaged persistence v2');
    assert.equal(await evaluate(app.renderer, "document.getElementById('detail-note').textContent"), 'Updated note line 1\nUpdated note line 2');
    assert.equal(await evaluate(app.renderer, "document.getElementById('detail-progress').textContent"), '1 of 4 Pomodoros completed');
    assert.equal(await evaluate(app.renderer, "document.getElementById('detail-status').textContent"), 'Unfinished');

    // Verify History retains the completed run after relaunch
    await evaluate(app.renderer, "document.getElementById('tab-history').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('history-day-total').dataset.minutes === '25'"), 'history reload');
    assert.equal(await evaluate(app.renderer, "document.querySelector('.history-record-title').textContent"), 'Packaged persistence v2');

    await app.closeCleanly();
    app = null;
  } finally {
    if (app) await app.forceCleanup();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

async function main() {
  const exe = resolve(process.argv[2] ?? 'out/Floating Pomodoro-win32-x64/Floating Pomodoro.exe');
  await verifyFreshInstall(exe);
  await verifyV1UpgradeAtomicCreditAndRelaunch(exe);
  console.log('PASS: TASK-017 packaged Windows SQLite fresh install, v1 upgrade, atomic completion credit, idempotency and cycle-position relaunch');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
