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
  let uptime = 100;
  await evaluate(
    mainClient,
    `process.mainModule.require('node:os').uptime = () => globalThis.smokeUptime; globalThis.smokeUptime = ${uptime};`,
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
    const e = process.mainModule.require('electron');
    globalThis.e = e;
    globalThis.fullWindow = e.BrowserWindow.getAllWindows()[0];
    globalThis.compactWindow = () => e.BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/compact.html'));
    globalThis.smokeNetworkRequests = [];
    e.session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, ({ url }, respond) => {
      smokeNetworkRequests.push(url);
      respond({ cancel: true });
    });
    return true;
  })()`);

  const compactEval = (script) =>
    evaluate(mainClient, `compactWindow().webContents.executeJavaScript(${JSON.stringify(script)})`);

  async function advanceSeconds(deltaSeconds) {
    uptime += deltaSeconds;
    await evaluate(mainClient, `globalThis.smokeUptime = ${uptime}`);
  }

  async function checkCompactFit(expectSkipVisible) {
    await waitFor(async () => {
      const layout = await compactEval(`(() => {
        const root = document.documentElement;
        const ids = ${JSON.stringify(expectSkipVisible ? ['phase', 'remaining', 'primary', 'skip-break', 'expand'] : ['phase', 'remaining', 'primary', 'expand'])};
        const controlsFit = ids.every(id => {
          const el = document.getElementById(id);
          if (!el || el.hidden) return false;
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 &&
            r.right <= root.clientWidth + 1 && r.bottom <= root.clientHeight + 1;
        });
        return {
          controlsFit,
          width: root.clientWidth,
          height: root.clientHeight,
          scrollWidth: root.scrollWidth,
          scrollHeight: root.scrollHeight,
          viewportWidth: innerWidth,
          viewportHeight: innerHeight,
        };
      })()`);
      return (
        layout.controlsFit &&
        layout.width <= 260 &&
        layout.height <= 68 &&
        layout.width === layout.scrollWidth &&
        layout.height === layout.scrollHeight &&
        layout.width === layout.viewportWidth &&
        layout.height === layout.viewportHeight
      );
    }, `compact fit (skip=${expectSkipVisible})`);
  }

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
    compactEval,
    advanceSeconds,
    checkCompactFit,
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

async function addTask(renderer, title, estimate) {
  await evaluate(renderer, `(() => {
    document.getElementById('add-task').click();
    document.getElementById('input-title').value = ${JSON.stringify(title)};
    document.getElementById('input-estimate').value = ${JSON.stringify(String(estimate))};
    document.getElementById('task-form').requestSubmit();
    return true;
  })()`);
  await waitFor(
    () => evaluate(renderer, `document.getElementById('detail-title').textContent === ${JSON.stringify(title)}`),
    `task "${title}"`,
  );
}

async function selectDuration(renderer, minutes) {
  await evaluate(renderer, `(() => {
    const sel = document.getElementById('focus-duration');
    sel.value = ${JSON.stringify(String(minutes))};
    sel.dispatchEvent(new Event('change'));
    return true;
  })()`);
  const expectedText = `${String(minutes).padStart(2, '0')}:00`;
  await waitFor(
    () => evaluate(renderer, `document.getElementById('remaining').textContent === ${JSON.stringify(expectedText)}`),
    `duration ${minutes}m`,
  );
}

async function verifyFour25MinAcrossTwoTasksAndCompact(exe) {
  const profile = await mkdtemp(join(tmpdir(), 'fp-v2-cycle-25-'));
  let app;
  try {
    app = await launchPackaged(exe, profile);

    // Check default 25m and all 10 presets
    assert.equal(await evaluate(app.renderer, "document.getElementById('focus-duration').value"), '25');
    for (const preset of [5, 10, 15, 20, 25, 30, 35, 40, 45, 50]) {
      await selectDuration(app.renderer, preset);
    }
    await selectDuration(app.renderer, 25);

    // Create two tasks on today
    await addTask(app.renderer, 'Task One', 3);
    await addTask(app.renderer, 'Task Two', 2);

    // Verify unfinished tasks stay put (next day is empty, returning to today restores both)
    await evaluate(app.renderer, "document.getElementById('next-day').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('task-list').textContent.includes('No tasks planned')"), 'empty next day');
    await evaluate(app.renderer, "document.getElementById('today-day').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.querySelectorAll('.task-row').length === 2"), 'today tasks restored');

    // Select Task One, start partial focus, reset -> 0 sessions, slot stays 1
    await evaluate(app.renderer, "document.querySelectorAll('.task-row')[0].click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-title').textContent === 'Task One'"), 'select Task One');
    await evaluate(app.renderer, "document.getElementById('focus-selected-task').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Running'"), 'partial run started');
    await app.advanceSeconds(120);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('remaining').textContent === '23:00'"), 'partial run tick');
    await evaluate(app.renderer, "document.getElementById('reset').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Ready'"), 'partial run reset');
    assert.equal(await evaluate(app.renderer, "document.getElementById('phase').textContent"), 'Focus · 1 of 4');
    assert.equal(await evaluate(app.renderer, "document.getElementById('detail-progress').textContent"), '0 of 3 Pomodoros completed');

    // Run 1 (Task One, 25m): Float to compact -> pause -> resume -> expire into Short break IN COMPACT -> Skip break IN COMPACT -> Expand!
    await evaluate(app.renderer, "document.getElementById('focus-selected-task').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Running'"), 'run 1 running');
    const floatRes = await evaluate(app.renderer, "window.timer.float('top-right')");
    assert.equal(floatRes.ok, true);
    await waitFor(() => evaluate(app.mainClient, 'compactWindow()?.isVisible() && compactWindow().isAlwaysOnTop()'), 'compact visible');
    await app.checkCompactFit(false);

    // Pause in compact, verify time holds across 60s, then resume
    await app.compactEval("document.getElementById('primary').click()");
    await waitFor(() => app.compactEval("document.getElementById('phase').textContent === 'Paused · 1/4'"), 'compact paused');
    const pausedDisplay = await app.compactEval("document.getElementById('remaining').textContent");
    await app.advanceSeconds(60);
    await delay(250);
    assert.equal(await app.compactEval("document.getElementById('remaining').textContent"), pausedDisplay);
    await app.compactEval("document.getElementById('primary').click()");
    await waitFor(() => app.compactEval("document.getElementById('phase').textContent === 'Focus · 1/4'"), 'compact resumed');

    // Expire Focus Run 1 while floating -> Short break (05:00) in compact with Skip break fitting cleanly!
    await app.advanceSeconds(1500);
    await waitFor(() => app.compactEval("document.getElementById('session-view').dataset.kind === 'ShortBreak'"), 'compact short break');
    assert.equal(await app.compactEval("document.getElementById('phase').textContent"), 'Break · 1/4');
    assert.equal(await app.compactEval("document.getElementById('remaining').textContent"), '05:00');
    await app.checkCompactFit(true);

    // Skip break from compact -> Ready at Focus · 2/4, then Expand
    await app.compactEval("document.getElementById('skip-break').click()");
    await waitFor(() => app.compactEval("document.getElementById('session-view').dataset.phase === 'Ready'"), 'compact break skipped');
    assert.equal(await app.compactEval("document.getElementById('phase').textContent"), 'Focus · 2/4');
    await app.checkCompactFit(false);
    await app.compactEval("document.getElementById('expand').click()");
    await waitFor(() => evaluate(app.mainClient, 'fullWindow.isVisible() && !compactWindow().isVisible()'), 'expanded to full');

    // Run 2 (Task Two, 25m): switch to History mid-run and back -> expire -> 5m short break -> skip
    await evaluate(app.renderer, "document.querySelectorAll('.task-row')[1].click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-title').textContent === 'Task Two'"), 'select Task Two');
    await evaluate(app.renderer, "document.getElementById('focus-selected-task').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Running'"), 'run 2 running');
    await evaluate(app.renderer, "document.getElementById('tab-history').click(); true");
    await waitFor(() => evaluate(app.renderer, "!document.getElementById('active-timer-pill').hidden"), 'active pill in history');
    await evaluate(app.renderer, "document.getElementById('tab-planner').click(); true");
    await app.advanceSeconds(1500);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.kind === 'ShortBreak'"), 'run 2 short break');
    assert.equal(await evaluate(app.renderer, "document.getElementById('remaining').textContent"), '05:00');
    await evaluate(app.renderer, "document.getElementById('skip-break').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('phase').textContent === 'Focus · 3 of 4'"), 'ready slot 3');

    // Run 3 (Task One, 25m) -> 5m short break -> skip
    await evaluate(app.renderer, "document.querySelectorAll('.task-row')[0].click(); true");
    await evaluate(app.renderer, "document.getElementById('focus-selected-task').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Running'"), 'run 3 running');
    await app.advanceSeconds(1500);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.kind === 'ShortBreak'"), 'run 3 short break');
    assert.equal(await evaluate(app.renderer, "document.getElementById('remaining').textContent"), '05:00');
    await evaluate(app.renderer, "document.getElementById('skip-break').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('phase').textContent === 'Focus · 4 of 4'"), 'ready slot 4');

    // Run 4 (Task Two, 25m) -> 15m LONG break -> repeat refresh -> let long break expire naturally!
    await evaluate(app.renderer, "document.querySelectorAll('.task-row')[1].click(); true");
    await evaluate(app.renderer, "document.getElementById('focus-selected-task').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Running'"), 'run 4 running');
    await app.advanceSeconds(1500);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.kind === 'LongBreak'"), 'run 4 long break');
    assert.equal(await evaluate(app.renderer, "document.getElementById('phase').textContent"), 'Long break · 4 of 4');
    assert.equal(await evaluate(app.renderer, "document.getElementById('remaining').textContent"), '15:00');
    // Repeat snapshot refresh cannot duplicate credit
    await evaluate(app.renderer, 'window.timer.getSnapshot()');
    await evaluate(app.renderer, 'window.timer.getSnapshot()');
    // Let long break expire naturally -> Ready at Focus · 1 of 4 waiting for manual start
    await app.advanceSeconds(900);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Ready'"), 'long break expired');
    assert.equal(await evaluate(app.renderer, "document.getElementById('phase').textContent"), 'Focus · 1 of 4');

    // Check task counts and History (4 sessions, 100 focus minutes)
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-progress').textContent === '2 of 2 Pomodoros completed'"), 'Task Two count 2/2');
    await evaluate(app.renderer, "document.querySelectorAll('.task-row')[0].click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-progress').textContent === '2 of 3 Pomodoros completed'"), 'Task One count 2/3');
    await evaluate(app.renderer, "document.getElementById('tab-history').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('history-day-total').dataset.minutes === '100'"), 'history 100 min');
    assert.match(await evaluate(app.renderer, "document.getElementById('history-day-total').textContent"), /^4 Pomodoros/);

    // Close and relaunch -> both unfinished tasks stay put on today, tomorrow remains empty
    await app.closeCleanly();
    app = null;

    app = await launchPackaged(exe, profile);
    assert.equal(await evaluate(app.renderer, "document.querySelectorAll('.task-row').length"), 2);
    assert.equal(await evaluate(app.renderer, "document.getElementById('phase').textContent"), 'Focus · 1 of 4');
    await evaluate(app.renderer, "document.getElementById('next-day').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('task-list').textContent.includes('No tasks planned')"), 'tomorrow still empty after restart');
    await app.closeCleanly();
    app = null;
  } finally {
    if (app) await app.forceCleanup();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

async function verifyFour5MinStandaloneAndBreakRelaunch(exe) {
  const profile = await mkdtemp(join(tmpdir(), 'fp-v2-cycle-5-'));
  let app;
  try {
    app = await launchPackaged(exe, profile);
    await selectDuration(app.renderer, 5);
    assert.equal(await evaluate(app.renderer, "document.getElementById('focus-target-label').textContent"), 'Standalone focus');

    const expectedBreaks = [
      { kind: 'ShortBreak', time: '01:00', nextSlot: 2 },
      { kind: 'ShortBreak', time: '01:00', nextSlot: 3 },
      { kind: 'ShortBreak', time: '01:00', nextSlot: 4 },
      { kind: 'LongBreak', time: '03:00', nextSlot: 1 },
    ];

    for (let i = 0; i < expectedBreaks.length; i++) {
      const step = expectedBreaks[i];
      await evaluate(app.renderer, "document.getElementById('primary').click(); true");
      await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Running'"), `5m run ${i + 1}`);
      await app.advanceSeconds(5 * 60);
      await waitFor(
        () => evaluate(app.renderer, `document.getElementById('session-view').dataset.kind === ${JSON.stringify(step.kind)}`),
        `5m break ${i + 1}`,
      );
      assert.equal(await evaluate(app.renderer, "document.getElementById('remaining').textContent"), step.time);
      if (i < 3) {
        await evaluate(app.renderer, "document.getElementById('skip-break').click(); true");
        await waitFor(
          () => evaluate(app.renderer, `document.getElementById('phase').textContent === 'Focus · ${step.nextSlot} of 4'`),
          `ready after 5m break ${i + 1}`,
        );
      }
    }

    // Close during the 4th (long) break -> must prompt first, cancel keeps running, confirm closes cleanly
    await evaluate(app.mainClient, `(() => {
      const { BrowserWindow } = process.mainModule.require('electron');
      const visible = BrowserWindow.getAllWindows().find(w => w.isVisible()) ?? BrowserWindow.getAllWindows()[0];
      visible?.close();
      return true;
    })()`);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('close-confirm-dialog').open === true"), 'long break close dialog open');
    assert.equal(await evaluate(app.renderer, "document.getElementById('close-confirm-heading').textContent"), 'Close during long break?');
    assert.match(await evaluate(app.renderer, "document.getElementById('close-confirm-note').textContent"), /already saved/i);
    await evaluate(app.renderer, "document.getElementById('close-confirm-cancel').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('close-confirm-dialog').open === false"), 'long break close canceled');
    assert.equal(await evaluate(app.renderer, "document.getElementById('session-view').dataset.kind"), 'LongBreak');

    // Trigger close again and confirm -> relaunch must open Ready at Focus · 1 of 4 with 20 focus minutes
    await evaluate(app.mainClient, `(() => {
      const { BrowserWindow } = process.mainModule.require('electron');
      const visible = BrowserWindow.getAllWindows().find(w => w.isVisible()) ?? BrowserWindow.getAllWindows()[0];
      visible?.close();
      return true;
    })()`);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('close-confirm-dialog').open === true"), 'long break close dialog reopened');
    const networkRequests = await evaluate(app.mainClient, 'smokeNetworkRequests');
    assert.deepEqual(networkRequests, [], `Unexpected network requests: ${JSON.stringify(networkRequests)}`);
    const exitPids = await evaluate(app.mainClient, "process.mainModule.require('electron').app.getAppMetrics().map(metric => metric.pid)");
    await evaluate(app.renderer, "setTimeout(() => document.getElementById('close-confirm-form').requestSubmit(), 100); true");
    await app.waitForCleanExit(exitPids);
    app = null;

    app = await launchPackaged(exe, profile);
    assert.equal(await evaluate(app.renderer, "document.getElementById('session-view').dataset.phase"), 'Ready');
    assert.equal(await evaluate(app.renderer, "document.getElementById('phase').textContent"), 'Focus · 1 of 4');
    await evaluate(app.renderer, "document.getElementById('tab-history').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('history-day-total').dataset.minutes === '20'"), 'history 20 min');
    assert.equal(await evaluate(app.renderer, "document.querySelector('.history-record-title').textContent"), 'Standalone focus');
    await app.closeCleanly();
    app = null;
  } finally {
    if (app) await app.forceCleanup();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

async function verifyMixedDurations(exe) {
  const profile = await mkdtemp(join(tmpdir(), 'fp-v2-cycle-mixed-'));
  let app;
  try {
    app = await launchPackaged(exe, profile);
    const sequence = [
      { focus: 5, breakKind: 'ShortBreak', breakText: '01:00', nextSlot: 2 },
      { focus: 10, breakKind: 'ShortBreak', breakText: '02:00', nextSlot: 3 },
      { focus: 25, breakKind: 'ShortBreak', breakText: '05:00', nextSlot: 4 },
      { focus: 50, breakKind: 'LongBreak', breakText: '30:00', nextSlot: 1 },
    ];

    for (const step of sequence) {
      await selectDuration(app.renderer, step.focus);
      await evaluate(app.renderer, "document.getElementById('primary').click(); true");
      await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Running'"), `mixed ${step.focus}m`);
      assert.equal(await evaluate(app.renderer, "document.getElementById('focus-duration').disabled"), true);
      await app.advanceSeconds(step.focus * 60);
      await waitFor(
        () => evaluate(app.renderer, `document.getElementById('session-view').dataset.kind === ${JSON.stringify(step.breakKind)}`),
        `mixed break ${step.breakText}`,
      );
      assert.equal(await evaluate(app.renderer, "document.getElementById('remaining').textContent"), step.breakText);
      await evaluate(app.renderer, "document.getElementById('skip-break').click(); true");
      await waitFor(
        () => evaluate(app.renderer, `document.getElementById('phase').textContent === 'Focus · ${step.nextSlot} of 4'`),
        `mixed ready ${step.nextSlot}`,
      );
    }

    await evaluate(app.renderer, "document.getElementById('tab-history').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('history-day-total').dataset.minutes === '90'"), 'history 90 min');
    assert.match(await evaluate(app.renderer, "document.getElementById('history-day-total').textContent"), /^4 Pomodoros/);
    await app.closeCleanly();
    app = null;
  } finally {
    if (app) await app.forceCleanup();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

async function main() {
  const exe = resolve(process.argv[2] ?? 'out/Floating Pomodoro-win32-x64/Floating Pomodoro.exe');
  await verifyFour25MinAcrossTwoTasksAndCompact(exe);
  await verifyFour5MinStandaloneAndBreakRelaunch(exe);
  await verifyMixedDurations(exe);
  console.log('PASS: TASK-018 planner persistence, compact focus/break/skip fit, 10 presets, 4x25m, 4x5m standalone, and mixed 5/10/25/50m cycle');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
