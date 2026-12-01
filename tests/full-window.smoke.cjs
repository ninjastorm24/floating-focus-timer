const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { mkdtemp, readFile, rm } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

async function waitFor(check) {
  for (let attempt = 0; attempt < 100; attempt++) {
    const result = await check();
    if (result) return result;
    await delay(100);
  }
  throw new Error('Timed out waiting for Electron');
}

async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });

  let nextId = 0;
  return {
    close: () => socket.close(),
    send(method, params = {}) {
      const id = ++nextId;
      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          socket.removeEventListener('message', receive);
          reject(new Error(`Timed out calling ${method}`));
        }, 5000);
        function receive(event) {
          const reply = JSON.parse(event.data);
          if (reply.id !== id) return;
          clearTimeout(timeout);
          socket.removeEventListener('message', receive);
          if (reply.error) reject(new Error(reply.error.message));
          else resolve(reply.result);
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
  }).catch((error) => {
    throw new Error(`Runtime evaluation failed: ${expression}`, { cause: error });
  });
  if (exceptionDetails) throw new Error(result.description);
  return result.value;
}

async function press(client, key, virtualCode) {
  const params = { key, code: key === ' ' ? 'Space' : key, windowsVirtualKeyCode: virtualCode };
  const text = key === 'Enter' ? '\r' : key === ' ' ? ' ' : '';
  await client.send('Input.dispatchKeyEvent', { ...params, type: text ? 'keyDown' : 'rawKeyDown', text });
  await client.send('Input.dispatchKeyEvent', { ...params, type: 'keyUp' });
}

async function verifyFloating(mainClient, renderer) {
  const main = (script) => evaluate(mainClient, script);
  const full = (script) => evaluate(renderer, script);
  await main(`globalThis.e = process.mainModule.require('electron');
    globalThis.fullWindow = e.BrowserWindow.getAllWindows()[0];
    globalThis.compactWindow = () => e.BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/compact.html')); true`);
  const compact = (script) => main(`compactWindow().webContents.executeJavaScript(${JSON.stringify(script)})`);
  async function checkCompactFit() {
    const layout = await compact(`(() => {
      const root = document.documentElement;
      const controlsFit = ['phase', 'remaining', 'primary', 'expand'].every(id => {
        const r = document.getElementById(id).getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 &&
          r.right <= root.clientWidth && r.bottom <= root.clientHeight;
      });
      return { controlsFit, width: root.clientWidth, height: root.clientHeight,
        scrollWidth: root.scrollWidth, scrollHeight: root.scrollHeight,
        viewportWidth: innerWidth, viewportHeight: innerHeight };
    })()`);
    assert.ok(layout.controlsFit && layout.width === layout.scrollWidth && layout.height === layout.scrollHeight &&
      layout.width === layout.viewportWidth && layout.height === layout.viewportHeight, JSON.stringify(layout));
  }
  const original = await main('fullWindow.getNormalBounds()');
  const area = await main('e.screen.getDisplayMatching(fullWindow.getBounds()).workArea');
  console.log('Electron work area (DIP)', area);
  console.log('Display scale factor', await main('e.screen.getDisplayMatching(fullWindow.getBounds()).scaleFactor'));
  const choose = async (anchor) => {
    await full("document.querySelector('#float').click()");
    await full(`document.querySelector('[data-anchor="${anchor}"]').click()`);
  };
  const expand = async () => {
    await compact("document.querySelector('#expand').click()");
    await waitFor(() => main('fullWindow.isVisible() && !compactWindow().isVisible() && !compactWindow().isAlwaysOnTop()'));
    await waitFor(() => full("document.activeElement.id === 'float'"));
  };
  await full("document.querySelector('#float').focus()");
  await press(renderer, 'Enter', 13);
  await waitFor(() => full("document.activeElement.dataset.anchor === 'top-right'"));
  await press(renderer, 'ArrowDown', 40);
  await waitFor(() => full("document.activeElement.dataset.anchor === 'bottom-right'"));
  await press(renderer, 'Escape', 27);
  await waitFor(() => full("document.activeElement.id === 'float' && !document.querySelector('#positions').matches(':popover-open')"));
  assert.deepEqual(await full("window.timer.float('invalid-position')"), { ok: false, code: 'INVALID_INPUT' });
  assert.equal(await main('fullWindow.isVisible() && !compactWindow()'), true);

  for (const row of ['top', 'bottom']) {
    for (const col of ['left', 'middle', 'right']) {
      await choose(row + '-' + col);
      await waitFor(() => main('compactWindow()?.isVisible() && compactWindow().isAlwaysOnTop() && !fullWindow.isVisible()'));
      const bounds = await main('compactWindow().getBounds()');
      const dx = area.width - bounds.width;
      const dy = area.height - bounds.height;
      const x = area.x + ({ left: 12, middle: Math.floor(dx / 2), right: dx - 12 })[col];
      const y = area.y + (row === 'top' ? 12 : dy - 12);
      assert.ok(Math.abs(bounds.x - x) <= 1 && Math.abs(bounds.y - y) <= 1, JSON.stringify(bounds));
      assert.equal(await compact("document.querySelector('#remaining').textContent"), '25:00');
      await checkCompactFit();
      if (row === 'top' && col === 'left') {
        assert.match(await full("window.timer.start().catch(error => error.message)"), /Invalid timer request/);
        assert.match(await compact("window.timer.reset().catch(error => error.message)"), /Invalid timer request/);
        assert.equal((await compact('window.timer.getSnapshot()')).phase, 'Ready');
      }
      await expand();
      assert.deepEqual(await main('fullWindow.getNormalBounds()'), original);
    }
  }
  // Inject an undersized work area in this disposable app process.
  await main("globalThis.matchDisplay = e.screen.getDisplayMatching.bind(e.screen); e.screen.getDisplayMatching = () => ({workArea:{x:0,y:0,width:1,height:1}}); true");
  await choose('top-left');
  await waitFor(() => full("document.querySelector('#timer-error').textContent.includes('place')"));
  assert.equal(await main('fullWindow.isVisible()'), true);
  await main("e.screen.getDisplayMatching = matchDisplay; fullWindow.maximize(); true");
  await waitFor(() => main('fullWindow.isMaximized()'));
  await full("document.querySelector('#primary').click()");
  await waitFor(() => full("document.querySelector('#primary').textContent === 'Pause'"));
  await choose('top-right');
  await waitFor(() => main('compactWindow()?.isVisible()'));
  await main('globalThis.smokeUptime += 1');
  await waitFor(() => compact("document.querySelector('#remaining').textContent === '24:59'"));
  await checkCompactFit();
  await compact("document.querySelector('#primary').click()");
  await waitFor(() => compact("document.querySelector('#phase').textContent === 'Paused'"));
  await checkCompactFit();
  await expand();
  assert.equal(await main('fullWindow.isMaximized()'), true);
  assert.equal(await full("document.querySelector('#primary').textContent"), 'Resume');
  await choose('bottom-right');
  await waitFor(() => main('compactWindow()?.isVisible()'));
  await compact("document.querySelector('#primary').click()");
  await waitFor(() => compact("document.querySelector('#primary').getAttribute('aria-label') === 'Pause timer'"));

  await main(`globalThis.editor = new e.BrowserWindow({width:400,height:300});
    editor.loadURL('data:text/html,<textarea autofocus></textarea>').then(() => editor.focus())`);
  await waitFor(() => main('editor.isFocused()'));
  await main("editor.webContents.executeJavaScript(\"document.querySelector('textarea').focus()\")");
  await main("editor.webContents.insertText('typing')");
  await main('globalThis.smokeUptime += 1500');
  await waitFor(() => compact("document.querySelector('#remaining').textContent === '00:00'"));
  await checkCompactFit();
  assert.equal(await main('editor.isFocused() && compactWindow().isAlwaysOnTop()'), true);
  assert.equal(await main("editor.webContents.executeJavaScript('document.activeElement.value')"), 'typing');
  await main('editor.destroy(); true');
  await expand();
  assert.equal(await full("document.querySelector('#phase').textContent"), 'Complete');
  await choose('bottom-middle');
  await waitFor(() => main('compactWindow()?.isVisible()'));
  await expand();
  await main('fullWindow.unmaximize(); true');
  await full("document.querySelector('#reset').click()");
  await waitFor(() => full("document.querySelector('#phase').textContent === 'Focus'"));
  await full("document.querySelector('#reset').focus()");
}

async function verifyLifecycle(mainClient, renderer) {
  const main = (script) => evaluate(mainClient, script);
  const full = (script) => evaluate(renderer, script);
  const compact = (script) => main(`compactWindow().webContents.executeJavaScript(${JSON.stringify(script)})`);
  const snapshot = 'window.timer.getSnapshot()';
  await full('window.timer.start()');
  await main('fullWindow.minimize()');
  await waitFor(() => main('fullWindow.isMinimized()'));
  await main('smokeUptime += 13; fullWindow.restore()');
  await waitFor(() => full("document.querySelector('#remaining').textContent === '24:47'"));
  await renderer.send('Page.reload');
  await waitFor(() => full("document.querySelector('#primary')?.textContent === 'Pause'"));
  assert.equal((await full(snapshot)).displayText, '24:47');
  await full('window.timer.pause()');
  await main("smokeUptime += 4000; e.powerMonitor.emit('resume')");
  assert.equal((await full(snapshot)).phase, 'Paused');
  assert.equal((await full(snapshot)).displayText, '24:47');

  assert.ok((await full("window.timer.float('bottom-right')")).ok);
  await compact("globalThis.beforeReload = true");
  await main('compactWindow().reload()');
  await waitFor(() => main(`(() => {
    const page = compactWindow().webContents;
    if (page.isLoadingMainFrame()) return false;
    return page.executeJavaScript("void 0 === globalThis.beforeReload && document.querySelector('#phase')?.textContent === 'Paused'");
  })()`));
  assert.equal((await compact(snapshot)).displayText, '24:47');
  assert.equal(await compact("document.querySelector('#status').textContent"), '');
  await main('compactWindow().minimize()');
  await waitFor(() => main('compactWindow().isMinimized()'));
  await main("e.powerMonitor.emit('resume')");
  assert.equal(await main('compactWindow().isMinimized()'), true);
  await main('compactWindow().restore()');
  await waitFor(() => main('compactWindow().isVisible() && !compactWindow().isMinimized()'));
  // Real BrowserWindows with a disposable adapter for a two-display Windows desktop.
  await main(`globalThis.nativeScreen = {
    all: e.screen.getAllDisplays.bind(e.screen), primary: e.screen.getPrimaryDisplay.bind(e.screen),
    matching: e.screen.getDisplayMatching.bind(e.screen)
  };
  globalThis.firstScreen = {...nativeScreen.primary(), workArea:{x:20,y:30,width:700,height:500}};
  globalThis.secondScreen = {...firstScreen, id:firstScreen.id + 1, workArea:{x:80,y:20,width:850,height:600}};
  globalThis.attached = [firstScreen, secondScreen];
  e.screen.getAllDisplays = () => attached;
  e.screen.getPrimaryDisplay = e.screen.getDisplayMatching = () => attached[0];
  e.screen.emit('display-metrics-changed', {}, firstScreen, ['workArea', 'scaleFactor'])`);
  const anchored = (name) => main(`(() => {
    const b = compactWindow().getBounds(), a = ${name}.workArea;
    return Math.abs(b.x+b.width-(a.x+a.width-12)) <= 1 && Math.abs(b.y+b.height-(a.y+a.height-12)) <= 1;
  })()`);
  await waitFor(() => anchored('firstScreen'));
  await main("attached = [secondScreen]; e.screen.emit('display-removed', {}, firstScreen)");
  await waitFor(() => anchored('secondScreen'));
  await main("attached = []; e.screen.emit('display-removed', {}, secondScreen)");
  assert.equal(await main('compactWindow().isVisible()'), true);
  await main("attached = [secondScreen]; e.screen.emit('display-added', {}, secondScreen)");
  await waitFor(() => anchored('secondScreen'));
  await main('compactWindow().minimize()');
  await waitFor(() => main('compactWindow().isMinimized()'));
  await main(`attached.push(firstScreen); secondScreen.workArea = {x:0,y:0,width:1,height:1};
    e.screen.emit('display-metrics-changed', {}, secondScreen, ['bounds'])`);
  assert.equal(await main('compactWindow().isMinimized() && !fullWindow.isVisible()'), true);
  await main('compactWindow().restore()');
  await waitFor(() => anchored('firstScreen'));
  assert.equal((await compact(snapshot)).displayText, '24:47');
  // Fail native compact placement twice. The full presentation should remain usable.
  await main(`globalThis.setCompactBounds = compactWindow().setBounds.bind(compactWindow());
    globalThis.attempts = 0; compactWindow().setBounds = () => { attempts++; throw Error('placement failed') };
    e.screen.getDisplayMatching = nativeScreen.matching;
    e.screen.getPrimaryDisplay = nativeScreen.primary;
    e.screen.emit('display-metrics-changed', {}, firstScreen, ['workArea'])`);
  await waitFor(() => full("document.querySelector('#timer-error').textContent.includes('Choose Float')"));
  assert.equal(await main('attempts'), 2);
  assert.equal(await main('fullWindow.isVisible() && !compactWindow().isVisible()'), true);
  assert.equal((await full(snapshot)).displayText, '24:47');
  await main('compactWindow().setBounds = setCompactBounds; e.screen.getAllDisplays = nativeScreen.all; true');
  await full("document.querySelector('#float').click(); document.querySelector('[data-anchor=top-left]').click()");
  await waitFor(() => main('compactWindow().isVisible() && !fullWindow.isVisible()'));
  await compact('window.timer.resume()');
  await compact(`globalThis.completions = 0; window.timer.onSnapshot(s => {
    if (s.phase === 'Complete') completions++;
  }); true`);
  await main("smokeUptime += 1500; e.powerMonitor.emit('resume'); e.powerMonitor.emit('resume')");
  await waitFor(() => compact("document.querySelector('#remaining').textContent === '00:00'"));
  assert.equal(await compact('completions'), 1);

  const counts = `[...['display-added','display-removed','display-metrics-changed'].map(n => e.screen.listenerCount(n)),
    e.powerMonitor.listenerCount('resume'), fullWindow.listenerCount('restore'), compactWindow().listenerCount('restore')]`;
  const before = await main(counts);
  for (let i = 0; i < 100; i++) {
    assert.ok((await compact('window.timer.expand()')).ok);
    assert.ok((await full("window.timer.float('top-left')")).ok);
  }
  assert.deepEqual(await main(counts), before);
  assert.equal(await main('e.BrowserWindow.getAllWindows().length'), 2);
  assert.ok((await compact('window.timer.expand()')).ok);
  await full("document.querySelector('#reset').focus()");
}

async function closeActiveWindow(client, exit, page) {
  const pids = await evaluate(client, `(() => {
    const {app, BrowserWindow} = process.mainModule.require('electron');
    const active = BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith('/${page}.html'));
    if (!active?.isVisible()) throw Error('Expected a visible timer');
    setTimeout(() => active.close(), 100);
    return app.getAppMetrics().map(metric => metric.pid);
  })()`);
  client.close();
  assert.equal(await Promise.race([exit, delay(5000, 'timeout', { ref: false })]), 0);
  await waitFor(() => pids.every(pid => {
    try { process.kill(pid, 0); return false; }
    catch (error) { if (error.code === 'ESRCH') return true; throw error; }
  }));
}

async function runPackaged(exe, profile, relaunch) {
  const child = spawn(exe, [
    '--inspect=127.0.0.1:0',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (data) => { stderr += data; });
  const exit = new Promise((resolve) => child.once('exit', resolve));
  let spawnError;
  child.on('error', (error) => { spawnError = error; });
  let mainClient;
  let renderer;
  try {
    const inspector = await waitFor(() => {
      if (spawnError) throw spawnError;
      return /Debugger listening on (ws:\/\/\S+)/.exec(stderr)?.[1];
    });
    mainClient = await connect(inspector);
    await evaluate(mainClient, "process.mainModule.require('node:os').uptime = () => globalThis.smokeUptime; globalThis.smokeUptime = 100");
    const port = await waitFor(async () => {
      try {
        return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
      } catch (error) {
        if (error.code !== 'ENOENT' && error.code !== 'EBUSY') throw error;
      }
    });
    const page = await waitFor(async () => {
      const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      return pages.find(({ url }) => url === 'app://timer/index.html');
    });
    renderer = await connect(page.webSocketDebuggerUrl);
    await waitFor(() => evaluate(renderer, "document.querySelector('#session-view')?.hidden === false"));

    const probeRequests = await evaluate(mainClient, `(async () => {
      const session = process.mainModule.require('electron').session.defaultSession;
      globalThis.smokeNetworkRequests = [];
      session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] },
        ({ url }, respond) => {
          smokeNetworkRequests.push(url);
          respond({ cancel: true });
        });
      await session.fetch('http://127.0.0.1:9/smoke-probe').catch(() => {});
      return smokeNetworkRequests.splice(0);
    })()`);
    assert.deepEqual(probeRequests, ['http://127.0.0.1:9/smoke-probe']);
    // Exercise hydration from packaged assets with external requests blocked.
    await renderer.send('Page.reload');
    await waitFor(() => evaluate(renderer, "document.querySelector('#session-view')?.hidden === false"));

    const value = (id) => evaluate(renderer, `document.getElementById('${id}')?.textContent`);
    const expectText = (id, expected) => waitFor(async () => (await value(id)) === expected);
    const time = (seconds) => evaluate(mainClient, `globalThis.smokeUptime = ${seconds}`);
    await renderer.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await expectText('remaining', '25:00');
    assert.ok(await evaluate(renderer, `document.documentElement.scrollWidth === innerWidth &&
      document.documentElement.scrollHeight === innerHeight && document.documentElement.clientWidth === innerWidth`),
      'the initial full window fits its controls without a scrollbar');
    await waitFor(() => evaluate(renderer, "document.activeElement.id === 'primary'"));
    assert.equal(await evaluate(renderer, 'typeof require'), 'undefined');
    assert.equal(await evaluate(renderer, "window.open('about:blank') === null"), true);
    assert.equal(await evaluate(renderer, 'Object.keys(window.timer).sort().join(",")'),
      'expand,float,getSnapshot,onSnapshot,pause,reset,resume,start');
    if (relaunch) {
      const fresh = await evaluate(renderer, 'window.timer.getSnapshot()');
      assert.equal(fresh.phase, 'Ready');
      assert.equal(fresh.presentation, 'Full');
      await evaluate(renderer, 'window.timer.start()');
      assert.ok((await evaluate(renderer, "window.timer.float('top-right')")).ok);
      assert.deepEqual(await evaluate(mainClient, 'smokeNetworkRequests'), []);
      await closeActiveWindow(mainClient, exit, 'compact');
      mainClient = undefined;
      return;
    }
    await evaluate(renderer, `globalThis.announcements = [];
      new MutationObserver(() => announcements.push(document.getElementById('status').textContent))
        .observe(document.getElementById('status'), { childList: true }); true`);

    await press(renderer, 'Enter', 13);
    await expectText('primary', 'Pause');
    await time(110);
    await expectText('remaining', '24:50');
    assert.equal(await value('status'), 'Timer running.');
    await press(renderer, ' ', 32);
    await expectText('primary', 'Resume');
    await time(170);
    assert.equal(await value('remaining'), '24:50');
    await press(renderer, 'Enter', 13);
    await expectText('primary', 'Pause');
    await time(171);
    await expectText('remaining', '24:49');
    await time(1700);
    await expectText('phase', 'Complete');
    await expectText('remaining', '00:00');
    await expectText('status', 'Focus session complete.');
    await evaluate(renderer, 'window.timer.getSnapshot()');
    assert.equal(await evaluate(renderer, "announcements.filter(x => x === 'Focus session complete.').length"), 1);

    await renderer.send('Page.reload');
    await expectText('phase', 'Complete');
    await waitFor(() => evaluate(renderer, "document.activeElement.id === 'primary'"));
    assert.equal(await value('status'), '');
    await press(renderer, 'Enter', 13);
    await expectText('primary', 'Pause');
    await expectText('remaining', '25:00');
    await time(1701);
    await expectText('remaining', '24:59');
    await press(renderer, 'Tab', 9);
    await waitFor(() => evaluate(renderer, "document.activeElement.id === 'reset' && document.activeElement.matches(':focus-visible')"));
    assert.equal(await evaluate(renderer, 'getComputedStyle(document.activeElement).outlineStyle'), 'solid');
    await press(renderer, 'Enter', 13);
    await expectText('remaining', '25:00');
    await expectText('phase', 'Focus');
    await time(1800);
    await delay(300);
    assert.equal(await value('remaining'), '25:00');
    await press(renderer, 'Enter', 13);
    assert.equal(await value('remaining'), '25:00');

    await verifyFloating(mainClient, renderer);
    await verifyLifecycle(mainClient, renderer);
    assert.deepEqual(await evaluate(mainClient, 'smokeNetworkRequests'), []);
    await renderer.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
    assert.equal(await evaluate(renderer, 'getComputedStyle(document.activeElement).outlineStyle'), 'solid');
    await renderer.send('Emulation.setDeviceMetricsOverride', { width: 220, height: 240, deviceScaleFactor: 2, mobile: false });
    assert.equal(await evaluate(renderer, 'document.documentElement.scrollWidth <= innerWidth'), true);
    await closeActiveWindow(mainClient, exit, 'index');
    mainClient = undefined;
  } finally {
    renderer?.close();
    mainClient?.close();
    if (child.pid && child.exitCode === null) {
      child.kill();
      await exit;
    }
  }
}

async function main() {
  const exe = resolve(process.argv[2] ?? 'out/Floating Pomodoro-win32-x64/Floating Pomodoro.exe');
  const profile = await mkdtemp(join(tmpdir(), 'floating-pomodoro-smoke-'));
  try {
    await runPackaged(exe, profile, false);
    await rm(join(profile, 'DevToolsActivePort'), { force: true });
    await runPackaged(exe, profile, true);
    console.log('PASS: packaged timer with network requests blocked, six anchors, lifecycle fixtures, 100 switches, both exit paths and fresh relaunch');
  } finally {
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
