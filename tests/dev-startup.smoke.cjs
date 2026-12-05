const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');

// The fixture runs the project's dev command with a fresh build and profile.
function runDevCommand() {
  const root = resolve(__dirname, '..');
  const fixture = fs.mkdtempSync(join(tmpdir(), 'pomodoro-dev-startup-'));
  try {
    for (const path of ['src', 'assets', 'scripts/dev.mjs', 'tsconfig.json']) {
      fs.cpSync(join(root, path), join(fixture, path), { recursive: true });
    }
    const manifest = { ...require('../package.json'), main: 'dev-startup.cjs' };
    fs.writeFileSync(join(fixture, 'package.json'), JSON.stringify(manifest));
    fs.copyFileSync(__filename, join(fixture, manifest.main));
    fs.mkdirSync(join(fixture, 'profile'));
    fs.symlinkSync(join(root, 'node_modules'), join(fixture, 'node_modules'), 'junction');
    const windows = process.platform === 'win32';
    const args = windows ? ['/d', '/c', 'npm.cmd run dev'] : ['run', 'dev'];
    const output = execFileSync(windows ? 'cmd.exe' : 'npm', args, {
      cwd: fixture,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
      timeout: 60000,
    });
    assert.match(output, /Dev startup and live reload passed/);
    process.stdout.write(output);
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

function exerciseStartup() {
  const { app, session } = require('electron');
  const stylesheet = join(__dirname, 'src/renderer/timer.css');
  app.setPath('userData', join(__dirname, 'profile'));
  const fail = (error) => {
    console.error(error);
    app.exit(1);
  };
  const timeout = setTimeout(() => fail(new Error('Timed out waiting for dev startup and reload')), 20000);

  app.whenReady().then(() => {
    const filter = { urls: ['app://timer/timer.css'] };
    session.defaultSession.webRequest.onBeforeRequest(filter, (_request, respond) => {
      session.defaultSession.webRequest.onBeforeRequest(filter, null);
      fs.appendFileSync(stylesheet, '\n:root { --dev-smoke-edit: startup; }\n');
      // Keep the first load pending past the 120 ms live-reload debounce.
      setTimeout(() => respond({}), 500);
    });
  }).catch(fail);

  app.once('browser-window-created', async (_event, window) => {
    try {
      const contents = window.webContents;
      const readMarker = 'getComputedStyle(document.documentElement).getPropertyValue("--dev-smoke-edit").trim()';
      await once(contents, 'did-finish-load');
      await contents.executeJavaScript('timerViewReady');
      assert.equal(await contents.executeJavaScript(readMarker), 'startup');
      const reloaded = once(contents, 'did-finish-load');
      fs.appendFileSync(stylesheet, '\n:root { --dev-smoke-edit: applied; }\n');
      await reloaded;
      assert.equal(await contents.executeJavaScript(readMarker), 'applied');
      clearTimeout(timeout);
      console.log('Dev startup and live reload passed');
      window.close();
    } catch (error) {
      fail(error);
    }
  });
  require('./dist/src/main/index.js');
}

if (process.versions.electron) exerciseStartup();
else runDevCommand();
