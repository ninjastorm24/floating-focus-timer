import { spawn } from 'node:child_process';
import { existsSync, watch } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const rootDir = resolve('.');
const electronBinary = require('electron');
const tscCli = join(dirname(require.resolve('typescript/package.json')), 'bin', 'tsc');

function log(message) {
  process.stdout.write(`[dev] ${message}\n`);
}

function main() {
  log('Starting TypeScript compiler in watch mode...');
  const tscWatch = spawn(process.execPath, [tscCli, '--watch', '--preserveWatchOutput'], {
    cwd: rootDir,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let electronChild = null;
  let started = false;
  let restarting = false;
  let shuttingDown = false;
  let restartTimer = null;
  const watchers = [];

  function cleanupWatchers() {
    if (restartTimer) clearTimeout(restartTimer);
    for (const watcher of watchers) {
      try {
        watcher.close();
      } catch {
        // Ignore watcher teardown errors
      }
    }
    watchers.length = 0;
  }

  function shutdown(exitCode = 0) {
    if (shuttingDown) return;
    shuttingDown = true;
    cleanupWatchers();
    if (tscWatch.exitCode === null) {
      tscWatch.kill();
    }
    if (electronChild && electronChild.exitCode === null) {
      electronChild.kill();
    }
    process.exit(exitCode);
  }

  function launchElectron() {
    if (shuttingDown) return;
    const child = spawn(electronBinary, ['.'], {
      cwd: rootDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        FLOATING_POMODORO_DEV: '1',
      },
    });
    electronChild = child;

    child.once('exit', (code) => {
      if (electronChild === child) {
        electronChild = null;
      }
      if (shuttingDown) return;
      if (restarting) {
        restarting = false;
        launchElectron();
        return;
      }
      log(`App closed (code ${code ?? 0}). Stopping dev watcher.`);
      shutdown(code ?? 0);
    });
  }

  function scheduleMainRestart(changedLabel) {
    if (shuttingDown) return;
    if (restartTimer) clearTimeout(restartTimer);
    restartTimer = setTimeout(() => {
      restartTimer = null;
      if (shuttingDown) return;
      log(`Main/preload changed (${changedLabel}) - restarting Electron...`);
      if (!electronChild || electronChild.exitCode !== null) {
        launchElectron();
        return;
      }
      restarting = true;
      electronChild.kill();
    }, 250);
  }

  function attachMainWatchers() {
    const mainDirs = ['dist/src/main', 'dist/src/preload', 'dist/src/core', 'dist/src/shared'];
    for (const relDir of mainDirs) {
      const absDir = join(rootDir, relDir);
      if (!existsSync(absDir)) continue;
      const watcher = watch(absDir, (_eventType, filename) => {
        if (typeof filename === 'string' && filename.endsWith('.js')) {
          scheduleMainRestart(`${relDir}/${filename}`);
        }
      });
      watchers.push(watcher);
    }
  }

  tscWatch.stdout.on('data', (chunk) => {
    const text = chunk.toString();
    process.stdout.write(text);
    if (!started && /Watching for file changes/i.test(text)) {
      started = true;
      attachMainWatchers();
      log('Live reload active: UI edits auto-reload the window; main/preload edits auto-restart Electron.');
      launchElectron();
    }
  });

  tscWatch.stderr.on('data', (chunk) => {
    process.stderr.write(chunk);
  });

  process.on('SIGINT', () => shutdown(0));
  process.on('SIGTERM', () => shutdown(0));
  tscWatch.once('exit', (code) => {
    if (!shuttingDown) {
      log(`tsc --watch exited unexpectedly (code ${code ?? 1}).`);
      shutdown(code ?? 1);
    }
  });
}

main();
