import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, BrowserWindow, ipcMain, protocol, session } from 'electron';
import { defaultFocusSeconds } from '../core/focus';

const shellUrl = 'app://timer/index.html';
const assets = new Map([
  [shellUrl, { path: 'src/renderer/index.html', type: 'text/html; charset=utf-8' }],
  ['app://timer/index.js', { path: 'dist/src/renderer/index.js', type: 'text/javascript; charset=utf-8' }],
]);

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true } },
]);

app.on('window-all-closed', () => app.quit());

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
        'Content-Security-Policy': "default-src 'none'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
      },
    });
  });

  session.defaultSession.setPermissionCheckHandler(() => false);
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));

  const window = new BrowserWindow({
    width: 460,
    height: 300,
    title: 'Floating Pomodoro',
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-frame-navigate', (event) => event.preventDefault());
  window.webContents.on('will-attach-webview', (event) => event.preventDefault());

  ipcMain.handle('timer:get-default-focus-seconds', (event, ...args: unknown[]) => {
    if (
      args.length !== 0 ||
      event.sender !== window.webContents ||
      event.senderFrame !== window.webContents.mainFrame ||
      event.senderFrame?.url !== shellUrl
    ) {
      throw new Error('Invalid focus duration request');
    }

    return defaultFocusSeconds;
  });

  window.on('closed', () => ipcMain.removeHandler('timer:get-default-focus-seconds'));
  window.once('ready-to-show', () => window.show());
  await window.loadURL(shellUrl);
}

void app.whenReady().then(openShell).catch((error: unknown) => {
  console.error('Could not open Floating Pomodoro', error);
  app.exit(1);
});
