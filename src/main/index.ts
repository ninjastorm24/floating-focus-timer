import { existsSync, watch, type FSWatcher } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, dialog, Menu, nativeTheme, powerMonitor, protocol, safeStorage, session } from 'electron';
import { AI_KEY_FILENAME, AiKeyStore } from './ai-planner-keys';
import { GeminiPlanProvider } from './ai-planner-provider';
import { AiPlannerService } from './ai-planner-session';
import { AppearanceController } from './appearance';
import { CloseGuard } from './close-guard';
import { registerTimerIpc } from './ipc';
import { APP_PREFERENCES_FILENAME, AppPreferencesStore } from './preferences';
import { TimerSession } from './session';
import { DATABASE_FILENAME, FocusStore } from './storage';
import { TimerWindows, fullUrl, compactUrl, taskbarDetails } from './windows';
import {
  ensureWindowsNotificationIdentity,
  resolveDiskNotificationIconPath,
} from './windows-notifications';

const assets = new Map([
  ['app://timer/logo.svg', { path: 'assets/logo.svg', type: 'image/svg+xml' }],
  ['app://timer/mark.svg', { path: 'assets/mark.svg', type: 'image/svg+xml' }],
  ['app://timer/chime.wav', { path: 'assets/chime.wav', type: 'audio/wav' }],
  [compactUrl, { path: 'src/renderer/index.html', type: 'text/html; charset=utf-8' }],
  [fullUrl, { path: 'src/renderer/index.html', type: 'text/html; charset=utf-8' }],
  ['app://timer/index.js', { path: 'dist/src/renderer/index.js', type: 'text/javascript; charset=utf-8' }],
  ['app://timer/timer.css', { path: 'src/renderer/timer.css', type: 'text/css; charset=utf-8' }],
]);

async function openShell(): Promise<void> {
  protocol.handle('app', async (request) => {
    const asset = assets.get(request.url);
    if (!asset || request.method !== 'GET') {
      return new Response(null, { status: 404 });
    }

    const data = await readFile(join(app.getAppPath(), asset.path));
    return new Response(new Uint8Array(data), {
      headers: {
        'Content-Type': asset.type,
        'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; media-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
      },
    });
  });

  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        { role: 'appMenu' },
        { role: 'editMenu' },
        { role: 'windowMenu' },
      ]),
    );
  }

  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));

  const store = new FocusStore(join(app.getPath('userData'), DATABASE_FILENAME));
  const preferences = new AppPreferencesStore(join(app.getPath('userData'), APP_PREFERENCES_FILENAME));
  const aiKeys = new AiKeyStore(join(app.getPath('userData'), AI_KEY_FILENAME), safeStorage);
  const aiPlanner = new AiPlannerService(aiKeys, new GeminiPlanProvider());
  const appearance = new AppearanceController(preferences.getAppearance(), {
    get shouldUseDarkColors() {
      return nativeTheme.shouldUseDarkColors;
    },
    setThemeSource(source) {
      nativeTheme.themeSource = source;
    },
    onUpdated(listener) {
      nativeTheme.on('updated', listener);
      return () => {
        nativeTheme.off('updated', listener);
      };
    },
  });

  try {
    const timerSession = new TimerSession(undefined, undefined, { store });
    const refreshTimer = () => { timerSession.dispatch('refresh'); };
    const windows: TimerWindows = new TimerWindows(
      refreshTimer,
      () => ipc.publishPresentation(),
      preferences.getTheme(),
      appearance.getState().resolved,
    );
    const window = windows.full;
    const closeGuard = new CloseGuard(timerSession, {
      canPromptInFullWindow: () =>
        windows.presentation === 'Full' &&
        !windows.full.isDestroyed() &&
        !windows.full.webContents.isLoading() &&
        windows.full.webContents.mainFrame.url === fullUrl,
      sendFullPrompt: (prompt) => {
        if (windows.full.isDestroyed()) return;
        if (prompt) {
          if (windows.full.isMinimized()) windows.full.restore();
          if (!windows.full.isVisible()) windows.full.show();
          windows.full.focus();
        }
        if (windows.full.webContents.mainFrame.url === fullUrl) {
          windows.full.webContents.send('timer:close-prompt', prompt);
        }
      },
      showNativeConfirm: async (prompt) => {
        const parent =
          windows.presentation === 'Compact' && windows.compact && !windows.compact.isDestroyed()
            ? windows.compact
            : !windows.full.isDestroyed()
              ? windows.full
              : undefined;
        const options = {
          type: 'warning' as const,
          title: prompt.title,
          message: prompt.title,
          detail: `${prompt.subtitle}\n\n${prompt.message}\n${prompt.detail}`,
          buttons: [prompt.cancelLabel, prompt.confirmLabel],
          defaultId: 0,
          cancelId: 0,
          noLink: true,
        };
        const result = parent
          ? await dialog.showMessageBox(parent, options)
          : await dialog.showMessageBox(options);
        return result.response === 1;
      },
      performClose: () => {
        if (!windows.full.isDestroyed()) {
          windows.full.close();
        } else if (windows.compact && !windows.compact.isDestroyed()) {
          windows.compact.close();
        }
      },
    });
    windows.setBeforeCloseHandler((event) => {
      closeGuard.handleCloseAttempt(() => event.preventDefault());
    });
    const ipc = registerTimerIpc(
      windows,
      timerSession,
      store,
      aiKeys,
      aiPlanner,
      preferences,
      appearance,
      closeGuard,
    );
    const onActivate = () => windows.revealActiveWindow();
    const onFullReload = () => closeGuard.cancelPendingFullPrompt();
    const onSystemShutdown = () => closeGuard.bypassForSystemShutdown();
    powerMonitor.on('resume', windows.onRestore);
    powerMonitor.on('shutdown', onSystemShutdown);
    window.on('session-end', onSystemShutdown);
    window.webContents.on('did-start-loading', onFullReload);
    window.webContents.on('render-process-gone', onFullReload);
    app.on('activate', onActivate);

    window.on('closed', () => {
      powerMonitor.off('resume', windows.onRestore);
      powerMonitor.off('shutdown', onSystemShutdown);
      window.off('session-end', onSystemShutdown);
      app.off('activate', onActivate);
      windows.setBeforeCloseHandler(undefined);
      closeGuard.dispose();
      aiPlanner.cancelTurn();
      ipc.dispose();
      appearance.dispose();
      timerSession.dispose();
      store.close();
    });
    window.once('ready-to-show', () => window.show());
    await window.loadURL(fullUrl);

    // Reloading before loadURL resolves cancels the first navigation with ERR_ABORTED.
    if (!app.isPackaged && process.env.FLOATING_POMODORO_DEV === '1') {
      const devWatchers: FSWatcher[] = [];
      let devReloadTimer: NodeJS.Timeout | undefined;
      window.once('closed', () => {
        if (devReloadTimer) clearTimeout(devReloadTimer);
        for (const watcher of devWatchers) watcher.close();
      });
      const triggerReload = () => {
        if (devReloadTimer) clearTimeout(devReloadTimer);
        devReloadTimer = setTimeout(() => {
          devReloadTimer = undefined;
          for (const target of [windows.full, windows.compact]) {
            if (target && !target.isDestroyed()) {
              target.webContents.reloadIgnoringCache();
            }
          }
        }, 120);
      };
      const rendererDirs = [
        join(app.getAppPath(), 'src/renderer'),
        join(app.getAppPath(), 'dist/src/renderer'),
      ];
      for (const dir of rendererDirs) {
        if (!existsSync(dir)) continue;
        devWatchers.push(
          watch(dir, (_event, filename) => {
            if (typeof filename === 'string' && /\.(?:html|css|js)$/.test(filename)) {
              triggerReload();
            }
          }),
        );
      }
    }
  } catch (error) {
    appearance.dispose();
    store.close();
    throw error;
  }
}

const handlingSquirrelEvent = process.platform === 'win32' && Boolean(require('electron-squirrel-startup'));
if (handlingSquirrelEvent) {
  app.quit();
} else {
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  if (taskbarDetails) {
    app.setAppUserModelId(taskbarDetails.appId);
    const hasInspectorFlag = process.argv.some((arg) => arg.startsWith('--inspect'));
    if (!taskbarDetails.installed && !hasInspectorFlag) {
      const iconPath = resolveDiskNotificationIconPath(
        app.getAppPath(),
        app.isPackaged,
        process.resourcesPath,
      );
      if (iconPath) {
        void ensureWindowsNotificationIdentity({
          appId: taskbarDetails.appId,
          displayName: taskbarDetails.relaunchDisplayName,
          iconPath,
        });
      }
    }
  }
  protocol.registerSchemesAsPrivileged([
    { scheme: 'app', privileges: { standard: true, secure: true } },
  ]);
  app.on('window-all-closed', () => app.quit());
  void app.whenReady().then(openShell).catch((error: unknown) => {
    console.error('Could not open Floating Pomodoro', error);
    app.exit(1);
  });
}
