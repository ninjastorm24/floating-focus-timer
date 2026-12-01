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

async function main() {
  const exe = resolve(process.argv[2] ?? 'out/Floating Pomodoro-win32-x64/Floating Pomodoro.exe');
  const profile = await mkdtemp(join(tmpdir(), 'floating-pomodoro-smoke-'));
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

    const value = (id) => evaluate(renderer, `document.getElementById('${id}')?.textContent`);
    const expectText = (id, expected) => waitFor(async () => (await value(id)) === expected);
    const time = (seconds) => evaluate(mainClient, `globalThis.smokeUptime = ${seconds}`);
    await renderer.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await expectText('remaining', '25:00');
    await waitFor(() => evaluate(renderer, "document.activeElement.id === 'primary'"));
    assert.equal(await evaluate(renderer, 'typeof require'), 'undefined');
    assert.equal(await evaluate(renderer, 'Object.keys(window.timer).sort().join(",")'),
      'getSnapshot,onSnapshot,pause,reset,resume,start');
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

    await renderer.send('Emulation.setEmulatedMedia', { features: [{ name: 'forced-colors', value: 'active' }] });
    assert.equal(await evaluate(renderer, 'getComputedStyle(document.activeElement).outlineStyle'), 'solid');
    await renderer.send('Emulation.setDeviceMetricsOverride', { width: 220, height: 240, deviceScaleFactor: 2, mobile: false });
    assert.equal(await evaluate(renderer, 'document.documentElement.scrollWidth <= innerWidth'), true);
    await evaluate(mainClient, "setTimeout(() => process.mainModule.require('electron').BrowserWindow.getAllWindows()[0].close(), 100); true");
    mainClient.close();
    mainClient = undefined;
    assert.equal(await Promise.race([exit, delay(5000, 'timeout', { ref: false })]), 0);
    console.log('PASS: packaged timer keyboard flow, expiry, silent hydration, reset, focus and narrow contrast layout');
  } finally {
    renderer?.close();
    mainClient?.close();
    if (child.pid && child.exitCode === null) {
      child.kill();
      await exit;
    }
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
