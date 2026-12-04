const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { existsSync } = require('node:fs');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { AI_KEY_FILENAME } = require('../dist/src/main/ai-planner-keys.js');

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
  const profile = await mkdtemp(join(tmpdir(), 'fp-v3-keys-'));
  const keyFilePath = join(profile, AI_KEY_FILENAME);
  let instance;

  try {
    // Launch 1: verify Windows safeStorage, zero network traffic, encrypted save, and compact-window isolation
    instance = await launchElectron(profile, exeArg);

    assert.equal(
      await evaluate(instance.renderer, 'Object.keys(window.aiPlanner).sort().join(",")'),
      'cancelTurn,forgetApiKey,getKeyStatus,getSession,importDraft,listModels,resetSession,resolvePendingRevision,sendTurn,setApiKey,setModel',
    );
    assert.equal(
      await evaluate(instance.renderer, 'Object.keys(window.planner).sort().join(",")'),
      'cancelRestoreBackup,confirmRestoreBackup,createTask,deleteTask,exportBackupJson,exportWeeklyHistoryCsv,getAppDataSummary,getDashboardMetrics,getPreferences,getTheme,getWeeklyHistory,listTasksByDate,moveTask,previewRestoreBackup,resetAppData,setAlertSettings,setAppearance,setTaskCompleted,setTheme,updateTask',
    );

    const initial = await evaluate(instance.renderer, 'window.aiPlanner.getKeyStatus()');
    assert.equal(initial.configured, false);
    assert.equal(initial.storageMode, 'none');
    assert.equal(initial.encryptionAvailable, true, 'Expected Windows DPAPI safeStorage encryption to be available');
    assert.equal(existsSync(keyFilePath), false);

    const fakeKey1 = 'AIzaSyElectronSmokeTestKey000001';
    const saved = await evaluate(
      instance.renderer,
      `window.aiPlanner.setApiKey({ apiKey: ${JSON.stringify(fakeKey1)} })`,
    );
    assert.equal(saved.ok, true);
    assert.equal(saved.status.configured, true);
    assert.equal(saved.status.storageMode, 'encrypted');
    assert.equal(JSON.stringify(saved).includes(fakeKey1), false);

    assert.equal(existsSync(keyFilePath), true);
    const diskContent = await readFile(keyFilePath, 'utf8');
    assert.equal(diskContent.includes(fakeKey1), false, 'Encrypted credential file must not contain plaintext key');

    // Verify compact floating window cannot invoke full-window-only AI key handlers
    const floated = await evaluate(instance.renderer, "window.timer.float('top-right')");
    assert.equal(floated.ok, true);
    await waitFor(
      () => evaluate(instance.mainClient, `(() => {
        const { BrowserWindow } = process.mainModule.require('electron');
        const compact = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/compact.html'));
        return Boolean(compact && compact.isVisible());
      })()`),
      'compact window visible',
    );
    const compactReject = await evaluate(instance.mainClient, `(() => {
      const { BrowserWindow } = process.mainModule.require('electron');
      const compact = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/compact.html'));
      return compact.webContents.executeJavaScript("window.aiPlanner.getKeyStatus().then(() => 'ALLOWED', e => e.message)");
    })()`);
    assert.match(compactReject, /Invalid planner sender/);

    const expanded = await evaluate(instance.mainClient, `(() => {
      const { BrowserWindow } = process.mainModule.require('electron');
      const compact = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/compact.html'));
      return compact.webContents.executeJavaScript("window.timer.expand()");
    })()`);
    assert.equal(expanded.ok, true);

    await instance.closeCleanly();
    instance = null;

    // Launch 2: verify encrypted persistence across relaunch, replace, and forget
    instance = await launchElectron(profile, exeArg);
    const afterRelaunch = await evaluate(instance.renderer, 'window.aiPlanner.getKeyStatus()');
    assert.equal(afterRelaunch.configured, true);
    assert.equal(afterRelaunch.storageMode, 'encrypted');

    const fakeKey2 = 'AIzaSyElectronSmokeTestKey000002';
    const replaced = await evaluate(
      instance.renderer,
      `window.aiPlanner.setApiKey({ apiKey: ${JSON.stringify(fakeKey2)} })`,
    );
    assert.equal(replaced.ok, true);
    assert.equal(replaced.status.storageMode, 'encrypted');
    const replacedDisk = await readFile(keyFilePath, 'utf8');
    assert.equal(replacedDisk.includes(fakeKey2), false);

    const forgotten = await evaluate(instance.renderer, 'window.aiPlanner.forgetApiKey()');
    assert.equal(forgotten.ok, true);
    assert.equal(forgotten.status.configured, false);
    assert.equal(forgotten.status.storageMode, 'none');
    assert.equal(existsSync(keyFilePath), false);

    await instance.closeCleanly();
    instance = null;

    // Launch 3: verify forgotten key stays cleared after relaunch
    instance = await launchElectron(profile, exeArg);
    const afterForget = await evaluate(instance.renderer, 'window.aiPlanner.getKeyStatus()');
    assert.equal(afterForget.configured, false);
    assert.equal(afterForget.storageMode, 'none');
    await instance.closeCleanly();
    instance = null;

    console.log('PASS: TASK-023 Windows Electron safeStorage encrypted key lifecycle, relaunch, replace, forget, compact isolation, and zero startup network traffic');
  } finally {
    if (instance) await instance.forceCleanup();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
