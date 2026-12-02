const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtemp, readFile, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { formatLocalDate, getWeekDates } = require('../dist/src/core/focus.js');
const { DATABASE_FILENAME, FocusStore } = require('../dist/src/main/storage.js');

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

async function press(client, key, virtualCode) {
  const params = { key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: virtualCode };
  const text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : '';
  await client.send('Input.dispatchKeyEvent', { ...params, type: text ? 'keyDown' : 'rawKeyDown', text });
  await client.send('Input.dispatchKeyEvent', { ...params, type: 'keyUp' });
}

function localDayNoonMs(dateStr) {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day, 12, 0, 0).getTime();
}

async function launchPackaged(exe, profile, initialWallMs) {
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
    `process.mainModule.require('node:os').uptime = () => globalThis.smokeUptime;
     globalThis.smokeUptime = ${uptime};
     ${initialWallMs !== undefined ? `globalThis.smokeWallMs = ${initialWallMs}; Date.now = () => globalThis.smokeWallMs;` : ''}
     true;`,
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
  await waitFor(() => evaluate(renderer, `[['.titlebar-icon', 64], ['.brand-logo', 330]].every(([selector, width]) => {
    const image = document.querySelector(selector);
    return image?.complete && image.naturalWidth === width;
  })`), 'packaged title bar and sidebar logos');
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

  async function setWallMs(ms) {
    await evaluate(mainClient, `globalThis.smokeWallMs = ${ms}`);
  }

  async function closeActiveWindow(expectedPage) {
    const networkRequests = await evaluate(mainClient, 'smokeNetworkRequests');
    assert.deepEqual(networkRequests, [], `Unexpected network requests: ${JSON.stringify(networkRequests)}`);
    const pids = await evaluate(mainClient, `(() => {
      const { app, BrowserWindow } = process.mainModule.require('electron');
      const active = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/${expectedPage}.html'));
      if (!active?.isVisible()) throw new Error('Expected visible ${expectedPage} window');
      setTimeout(() => active.close(), 100);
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
    child,
    exit,
    mainClient,
    renderer,
    compactEval,
    advanceSeconds,
    setWallMs,
    closeActiveWindow,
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

async function verifyV2AcceptanceJourney(exe, seedV1Profile) {
  const profile = await mkdtemp(join(tmpdir(), seedV1Profile ? 'fp-v2-journey-v1-' : 'fp-v2-journey-fresh-'));
  let app;
  try {
    if (seedV1Profile) {
      await writeFile(join(profile, 'Preferences'), '{}', 'utf8');
      await writeFile(join(profile, 'Local State'), '{}', 'utf8');
    }

    const today = formatLocalDate(new Date());
    const week = getWeekDates(today);
    const monday = week[0];
    const tuesday = week[1];
    const wednesday = week[2];

    app = await launchPackaged(exe, profile, localDayNoonMs(monday));

    // Switch planner to Monday and create a 5-Pomodoro task
    await evaluate(app.renderer, `(() => {
      document.getElementById('date-trigger').click();
      document.querySelector('#cal-grid [data-date="${monday}"]').click();
      return true;
    })()`);
    await waitFor(() => evaluate(app.renderer, `document.getElementById('planner-day').value === ${JSON.stringify(monday)}`), 'planner Monday');

    await evaluate(app.renderer, `(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', ctrlKey: true }));
      document.getElementById('input-title').value = 'Launch v2 milestone';
      document.querySelector('#estimate-presets [data-estimate="4"]').click();
      document.getElementById('estimate-inc').click();
      document.getElementById('input-title').dispatchEvent(new KeyboardEvent('keydown', {
        key: 'Enter', ctrlKey: true, bubbles: true,
      }));
      return true;
    })()`);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-title').textContent === 'Launch v2 milestone'"), 'create 5-pom task');

    // Complete 2 x 25-min sessions on Monday (50 min)
    for (let i = 1; i <= 2; i++) {
      await evaluate(app.renderer, "document.getElementById('focus-selected-task').click(); true");
      await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Running'"), `mon run ${i}`);
      await app.advanceSeconds(1500);
      await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.kind === 'ShortBreak'"), `mon break ${i}`);
      await evaluate(app.renderer, "document.getElementById('skip-break').click(); true");
      await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Ready'"), `mon ready ${i}`);
    }
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-progress').textContent === '2 of 5 Pomodoros completed'"), '2 of 5 after Monday');

    // Partial run + Reset -> zero extra credit
    await evaluate(app.renderer, "document.getElementById('focus-selected-task').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Running'"), 'partial run');
    await app.advanceSeconds(300);
    await evaluate(app.renderer, "document.getElementById('reset').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Ready'"), 'partial reset');
    assert.equal(await evaluate(app.renderer, "document.getElementById('detail-progress').textContent"), '2 of 5 Pomodoros completed');

    // Move task to Wednesday -> Monday becomes empty, Wednesday holds task with 2 of 5
    await evaluate(app.renderer, `(() => {
      document.getElementById('move-task').click();
      document.getElementById('input-date').value = ${JSON.stringify(wednesday)};
      document.getElementById('task-form').requestSubmit();
      return true;
    })()`);
    await waitFor(() => evaluate(app.renderer, `document.getElementById('planner-day').value === ${JSON.stringify(wednesday)}`), 'moved to Wednesday');
    assert.equal(await evaluate(app.renderer, "document.getElementById('detail-progress').textContent"), '2 of 5 Pomodoros completed');

    // Advance controlled wall date to Wednesday and complete 3 x 25-min sessions (75 min)
    await app.setWallMs(localDayNoonMs(wednesday));
    const wedExpectedBreaks = ['ShortBreak', 'LongBreak', 'ShortBreak'];
    for (let i = 0; i < 3; i++) {
      await evaluate(app.renderer, "document.getElementById('focus-selected-task').click(); true");
      await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Running'"), `wed run ${i + 1}`);
      await app.advanceSeconds(1500);
      await waitFor(
        () => evaluate(app.renderer, `document.getElementById('session-view').dataset.kind === ${JSON.stringify(wedExpectedBreaks[i])}`),
        `wed break ${i + 1}`,
      );
      await evaluate(app.renderer, "document.getElementById('skip-break').click(); true");
      await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Ready'"), `wed ready ${i + 1}`);
    }
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-progress').textContent === '5 of 5 Pomodoros completed'"), '5 of 5 completed');

    // Toggle Finished -> Unfinished -> Finished
    await evaluate(app.renderer, "document.getElementById('toggle-task-status').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-status').textContent === 'Finished'"), 'marked finished');
    await evaluate(app.renderer, "document.getElementById('toggle-task-status').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-status').textContent === 'Unfinished'"), 'marked unfinished');
    await evaluate(app.renderer, "document.getElementById('toggle-task-status').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-status').textContent === 'Finished'"), 'marked finished again');

    // Verify History bars, week totals, empty day, and week boundary navigation
    await evaluate(app.renderer, "document.getElementById('tab-history').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.querySelectorAll('.history-bar-btn').length === 7"), '7 history bars');
    assert.equal(await evaluate(app.renderer, "document.getElementById('week-totals').textContent"), '5 Pomodoros · 2h 5m focus time this week');

    await evaluate(app.renderer, "document.querySelectorAll('.history-bar-btn')[0].click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('history-day-total').dataset.minutes === '50'"), 'Monday 50 min');
    assert.equal(await evaluate(app.renderer, "document.querySelector('.history-record-title').textContent"), 'Launch v2 milestone');

    await evaluate(app.renderer, "document.querySelectorAll('.history-bar-btn')[1].click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('history-day-total').dataset.minutes === '0'"), 'Tuesday 0 min');
    assert.equal(await evaluate(app.renderer, "document.getElementById('history-records').textContent"), 'No completed sessions on this day.');

    await evaluate(app.renderer, "document.querySelectorAll('.history-bar-btn')[2].click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('history-day-total').dataset.minutes === '75'"), 'Wednesday 75 min');

    // Previous week has 0 across all 7 days, returning restores 5 Pomodoros
    await evaluate(app.renderer, "document.getElementById('prev-week').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('week-totals').textContent === '0 Pomodoros · 0 min focus time this week'"), 'prev week empty');
    await evaluate(app.renderer, "document.getElementById('next-week').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('week-totals').textContent === '5 Pomodoros · 2h 5m focus time this week'"), 'back to current week');

    await app.closeActiveWindow('index');
    app = null;

    // Repeat a completion write directly against the persisted SQLite DB -> total must stay 5
    const store = new FocusStore(join(profile, DATABASE_FILENAME));
    try {
      const runs = store.listCompletedFocusRuns();
      assert.equal(runs.length, 5);
      const dup = store.recordCompletedFocusRun({
        runId: runs[4].runId,
        taskId: runs[4].taskId,
        completedAt: runs[4].completedAt + 500,
        completionDay: runs[4].completionDay,
        durationMinutes: runs[4].durationMinutes,
      });
      assert.equal(dup.recorded, false);
      assert.equal(store.listCompletedFocusRuns().length, 5);
    } finally {
      store.close();
    }

    // Restart and recheck Wednesday task (5 of 5, Finished) plus Monday (50m) & Wednesday (75m) in History
    app = await launchPackaged(exe, profile);
    await evaluate(app.renderer, `(() => {
      const input = document.getElementById('planner-day');
      input.value = ${JSON.stringify(wednesday)};
      input.dispatchEvent(new Event('change'));
      return true;
    })()`);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-progress').textContent === '5 of 5 Pomodoros completed'"), 'relaunch 5 of 5');
    assert.equal(await evaluate(app.renderer, "document.getElementById('detail-status').textContent"), 'Finished');
    assert.equal(await evaluate(app.renderer, "document.getElementById('phase').textContent"), 'Focus · 2 of 4');

    await evaluate(app.renderer, "document.getElementById('tab-history').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.querySelectorAll('.history-bar-btn').length === 7"), 'relaunch history');
    await evaluate(app.renderer, "document.querySelectorAll('.history-bar-btn')[0].click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('history-day-total').dataset.minutes === '50'"), 'relaunch Monday 50m');
    await evaluate(app.renderer, "document.querySelectorAll('.history-bar-btn')[2].click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('history-day-total').dataset.minutes === '75'"), 'relaunch Wednesday 75m');

    // Delete the completed task from Wednesday -> task disappears from planner, History retains 50m + 75m with title
    await evaluate(app.renderer, "document.getElementById('tab-planner').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-title').textContent === 'Launch v2 milestone'"), 'back to Wednesday task');
    await evaluate(app.renderer, "document.getElementById('delete-task').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('task-dialog').open && document.getElementById('delete-confirm-note').textContent.includes('5 completed Pomodoros')"), 'delete confirm dialog');
    await evaluate(app.renderer, "document.getElementById('task-form').requestSubmit(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-content').hidden === true && document.getElementById('task-list').textContent.includes('No tasks planned')"), 'task deleted');

    await evaluate(app.renderer, "document.getElementById('tab-history').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.querySelectorAll('.history-bar-btn').length === 7"), 'history after delete');
    await evaluate(app.renderer, "document.querySelectorAll('.history-bar-btn')[0].click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('history-day-total').dataset.minutes === '50'"), 'Monday 50m retained after delete');
    assert.equal(await evaluate(app.renderer, "document.querySelector('.history-record-title').textContent"), 'Launch v2 milestone');
    await evaluate(app.renderer, "document.querySelectorAll('.history-bar-btn')[2].click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('history-day-total').dataset.minutes === '75'"), 'Wednesday 75m retained after delete');
    assert.equal(await evaluate(app.renderer, "document.querySelector('.history-record-title').textContent"), 'Launch v2 milestone');

    // Deleting a task while actively focusing on it detaches to Standalone focus without stopping the countdown
    await evaluate(app.renderer, "document.getElementById('tab-planner').click(); true");
    await evaluate(app.renderer, `(() => {
      document.getElementById('add-task').click();
      document.getElementById('input-title').value = 'Active delete check';
      document.getElementById('task-form').requestSubmit();
      return true;
    })()`);
    await waitFor(() => evaluate(app.renderer, "document.getElementById('detail-title').textContent === 'Active delete check'"), 'active delete task created');
    await evaluate(app.renderer, "document.getElementById('focus-selected-task').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('focus-target-label').textContent === 'Focusing on: Active delete check'"), 'focusing on active task');
    await evaluate(app.renderer, "document.getElementById('delete-task').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('task-dialog').open && document.getElementById('delete-confirm-note').textContent.includes('standalone focus')"), 'active delete warning');
    await evaluate(app.renderer, "document.getElementById('task-form').requestSubmit(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('focus-target-label').textContent === 'Standalone focus' && document.getElementById('session-view').dataset.phase === 'Running'"), 'detached to standalone running');
    await evaluate(app.renderer, "document.getElementById('reset').click(); true");
    await waitFor(() => evaluate(app.renderer, "document.getElementById('session-view').dataset.phase === 'Ready'"), 'reset after active delete');

    await app.closeActiveWindow('index');
    app = null;
  } finally {
    if (app) await app.forceCleanup();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

async function verifyV1TimerAndWindowRegressions(exe) {
  const profile = await mkdtemp(join(tmpdir(), 'fp-v2-regressions-'));
  let app;
  try {
    app = await launchPackaged(exe, profile);
    const main = (script) => evaluate(app.mainClient, script);
    const full = (script) => evaluate(app.renderer, script);
    const compact = app.compactEval;

    await app.renderer.send('Emulation.setFocusEmulationEnabled', { enabled: true });

    // Keyboard Float menu navigation + Escape + invalid anchor rejection
    await full("document.querySelector('#float').focus()");
    await press(app.renderer, 'Enter', 13);
    await waitFor(() => full("document.activeElement.dataset.anchor === 'top-right'"), 'menu opened');
    await press(app.renderer, 'ArrowDown', 40);
    await waitFor(() => full("document.activeElement.dataset.anchor === 'bottom-right'"), 'menu arrow down');
    await press(app.renderer, 'Escape', 27);
    await waitFor(() => full("document.activeElement.id === 'float' && !document.querySelector('#positions').matches(':popover-open')"), 'menu closed');
    assert.deepEqual(await full("window.timer.float('invalid-position')"), { ok: false, code: 'INVALID_INPUT' });

    const originalBounds = await main('fullWindow.getNormalBounds()');
    const area = await main('e.screen.getDisplayMatching(fullWindow.getBounds()).workArea');
    const choose = async (anchor) => {
      await full("document.querySelector('#float').click()");
      await full(`document.querySelector('[data-anchor="${anchor}"]').click()`);
    };
    const expand = async () => {
      await compact("document.querySelector('#expand').click()");
      await waitFor(() => main('fullWindow.isVisible() && !compactWindow().isVisible() && !compactWindow().isAlwaysOnTop()'), 'expand');
      await waitFor(() => full("document.activeElement.id === 'float'"), 'float button focused');
    };

    // Six anchors within 1 DIP + sender isolation checks
    for (const row of ['top', 'bottom']) {
      for (const col of ['left', 'middle', 'right']) {
        await choose(`${row}-${col}`);
        await waitFor(() => main('compactWindow()?.isVisible() && compactWindow().isAlwaysOnTop() && !fullWindow.isVisible()'), `float ${row}-${col}`);
        const bounds = await main('compactWindow().getBounds()');
        const dx = area.width - bounds.width;
        const dy = area.height - bounds.height;
        const x = area.x + ({ left: 12, middle: Math.floor(dx / 2), right: dx - 12 })[col];
        const y = area.y + (row === 'top' ? 12 : dy - 12);
        assert.ok(Math.abs(bounds.x - x) <= 1 && Math.abs(bounds.y - y) <= 1, `${row}-${col}: ${JSON.stringify(bounds)}`);
        if (row === 'top' && col === 'left') {
          assert.match(await full("window.timer.start().catch(err => err.message)"), /Invalid timer request/);
          assert.match(await compact("window.timer.reset().catch(err => err.message)"), /Invalid timer request/);
          assert.match(await compact("window.planner.listTasksByDate('2026-12-07').catch(err => err.message)"), /Invalid planner sender/);
          assert.match(await compact("window.planner.deleteTask('any-id').catch(err => err.message)"), /Invalid planner sender/);
        }
        await expand();
        assert.deepEqual(await main('fullWindow.getNormalBounds()'), originalBounds);
      }
    }

    // Impossible-fit recovery + maximized bounds restoration + separate editor focus retention on expiry
    await main("globalThis.matchDisplay = e.screen.getDisplayMatching.bind(e.screen); e.screen.getDisplayMatching = () => ({workArea:{x:0,y:0,width:1,height:1}}); true");
    await choose('top-left');
    await waitFor(() => full("document.querySelector('#timer-error').textContent.includes('place')"), 'impossible fit message');
    assert.equal(await main('fullWindow.isVisible()'), true);
    await main('e.screen.getDisplayMatching = matchDisplay; fullWindow.maximize(); true');
    await waitFor(() => main('fullWindow.isMaximized()'), 'maximized');

    await full("document.querySelector('#primary').click()");
    await waitFor(() => full("document.querySelector('#primary').textContent === 'Pause'"), 'started');
    await choose('bottom-right');
    await waitFor(() => main('compactWindow()?.isVisible()'), 'compact bottom-right');

    // Separate editor retains focus while topmost timer expires into Short break
    await main(`globalThis.editor = new e.BrowserWindow({width:400,height:300});
      editor.loadURL('data:text/html,<textarea autofocus></textarea>').then(() => editor.focus())`);
    await waitFor(() => main('editor.isFocused()'), 'editor focused');
    await app.advanceSeconds(1500);
    await waitFor(() => compact("document.getElementById('session-view').dataset.kind === 'ShortBreak'"), 'compact break while editor focused');
    assert.equal(await main('editor.isFocused() && compactWindow().isAlwaysOnTop() && !compactWindow().isFocused()'), true);
    await main('editor.destroy(); true');

    // Double wake across paused & break states + 100 expand/float cycles with stable listeners
    await compact("document.getElementById('skip-break').click()");
    await waitFor(() => compact("document.getElementById('session-view').dataset.phase === 'Ready'"), 'ready after skip');
    await expand();
    assert.equal(await main('fullWindow.isMaximized()'), true);
    await main('fullWindow.unmaximize(); true');

    // Wake while paused preserves exact remaining time
    await full("document.querySelector('#primary').click()");
    await waitFor(() => full("document.querySelector('#primary').textContent === 'Pause'"), 'running for wake');
    await app.advanceSeconds(13);
    await waitFor(() => full("document.getElementById('remaining').textContent === '24:47'"), '24:47');
    await full("document.querySelector('#primary').click()");
    await waitFor(() => full("document.querySelector('#primary').textContent === 'Resume'"), 'paused for wake');
    await app.advanceSeconds(4000);
    await main("e.powerMonitor.emit('resume'); e.powerMonitor.emit('resume'); true");
    await delay(200);
    assert.equal(await full("document.getElementById('remaining').textContent"), '24:47');
    await full("document.querySelector('#reset').click()");
    await waitFor(() => full("document.getElementById('session-view').dataset.phase === 'Ready'"), 'reset after wake');

    // 100 expand/float cycles: stable window count and listener counts
    await choose('top-left');
    await waitFor(() => main('compactWindow()?.isVisible()'), 'compact before 100 cycles');
    const listenerExpr = `[...['display-added','display-removed','display-metrics-changed'].map(n => e.screen.listenerCount(n)),
      e.powerMonitor.listenerCount('resume'), fullWindow.listenerCount('restore'), compactWindow().listenerCount('restore')]`;
    const beforeListeners = await main(listenerExpr);
    for (let i = 0; i < 100; i++) {
      assert.ok((await compact('window.timer.expand()')).ok);
      assert.ok((await full("window.timer.float('top-left')")).ok);
    }
    assert.deepEqual(await main(listenerExpr), beforeListeners);
    assert.equal(await main('e.BrowserWindow.getAllWindows().length'), 2);

    // Accessibility check in full view, then exit cleanly from COMPACT view!
    await expand();
    await full("document.querySelector('#reset').focus()");
    await app.renderer.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
    assert.equal(await full('getComputedStyle(document.activeElement).outlineStyle'), 'solid');
    await app.renderer.send('Emulation.setDeviceMetricsOverride', { width: 320, height: 480, deviceScaleFactor: 2, mobile: false });
    assert.equal(await full('document.documentElement.scrollWidth <= innerWidth'), true);

    // Float again and exit directly from compact presentation
    assert.ok((await full("window.timer.float('top-right')")).ok);
    await waitFor(() => main('compactWindow()?.isVisible()'), 'compact for exit');
    await app.closeActiveWindow('compact');
    app = null;
  } finally {
    if (app) await app.forceCleanup();
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

async function main() {
  const exe = resolve(process.argv[2] ?? 'out/Floating Pomodoro-win32-x64/Floating Pomodoro.exe');
  await verifyV2AcceptanceJourney(exe, false);
  await verifyV2AcceptanceJourney(exe, true);
  await verifyV1TimerAndWindowRegressions(exe);
  console.log('PASS: TASK-019 v2 acceptance journey (fresh + v1 profile, Mon->Wed moved task, 50m/75m history, empty day, week boundaries) and v1 timer/window regressions');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
