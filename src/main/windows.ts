import { app, BrowserWindow, screen, type Display, type WebContents } from 'electron';
import { existsSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import type { Anchor, Bounds, Size } from '../core/placement';
import { compactBounds, reachableBounds } from './displays';
import type { PlacementResult, Presentation } from '../shared/timer-api';
import {
  DEFAULT_APP_THEME,
  type AppTheme,
  type ResolvedAppearance,
} from '../shared/v2-types';

const THEME_WINDOW_COLORS_LIGHT: Record<AppTheme, { bg: string; symbol: string; compactBg: string }> = {
  violet: { bg: '#f5f3fb', symbol: '#2d2448', compactBg: '#1f1b33' },
  blue: { bg: '#f2f6fc', symbol: '#1e2c4a', compactBg: '#162033' },
  green: { bg: '#f2f9f5', symbol: '#183326', compactBg: '#152820' },
  teal: { bg: '#f1f9f9', symbol: '#16353a', compactBg: '#13292b' },
  rose: { bg: '#fcf3f5', symbol: '#3b1c28', compactBg: '#2e1720' },
};

const THEME_WINDOW_COLORS_DARK: Record<AppTheme, { bg: string; symbol: string; compactBg: string }> = {
  violet: { bg: '#11101b', symbol: '#ebe7fa', compactBg: '#181529' },
  blue: { bg: '#0f1522', symbol: '#e4eeff', compactBg: '#121b2e' },
  green: { bg: '#0f1914', symbol: '#e2f5ea', compactBg: '#11221b' },
  teal: { bg: '#0e181a', symbol: '#dff4f4', compactBg: '#102124' },
  rose: { bg: '#1a1015', symbol: '#fae6ec', compactBg: '#25131b' },
};

function getWindowColors(theme: AppTheme, appearance: ResolvedAppearance) {
  return appearance === 'dark' ? THEME_WINDOW_COLORS_DARK[theme] : THEME_WINDOW_COLORS_LIGHT[theme];
}

export const fullUrl = 'app://timer/index.html';
export const compactUrl = 'app://timer/compact.html';
type FullWindowState = { bounds: Bounds; maximized: boolean };

// Squirrel shortcuts target the stable launcher one directory above app-<version>.
function windowsTaskbarDetails() {
  const installRoot = dirname(dirname(process.execPath));
  const launcher = join(installRoot, basename(process.execPath));
  const installed = app.isPackaged && existsSync(join(installRoot, 'Update.exe')) && existsSync(launcher);
  const executable = installed ? launcher : process.execPath;
  return {
    installed,
    appId: installed ? 'com.squirrel.FloatingPomodoro.FloatingPomodoro'
      : app.isPackaged ? 'FloatingPomodoro.Portable' : 'FloatingPomodoro.Development',
    appIconPath: app.isPackaged ? process.execPath : join(app.getAppPath(), 'assets/icons/app.ico'),
    appIconIndex: 0,
    relaunchCommand: app.isPackaged ? `"${executable}"` : `"${executable}" "${app.getAppPath()}"`,
    relaunchDisplayName: 'Floating Pomodoro',
  };
}

export const taskbarDetails = process.platform === 'win32' ? windowsTaskbarDetails() : undefined;

const isMac = process.platform === 'darwin';

function applyCompactFloatLevel(compact: BrowserWindow, floating: boolean): void {
  if (floating) {
    if (isMac) {
      compact.setAlwaysOnTop(true, 'floating');
      compact.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    } else {
      compact.setAlwaysOnTop(true);
    }
    return;
  }
  if (isMac) {
    compact.setVisibleOnAllWorkspaces(false);
  }
  compact.setAlwaysOnTop(false);
}

function createWindow(
  compact: boolean,
  theme: AppTheme = DEFAULT_APP_THEME,
  appearance: ResolvedAppearance = 'light',
): BrowserWindow {
  const palette = getWindowColors(theme, appearance);
  const window = new BrowserWindow({
    width: compact ? 200 : 1160,
    height: compact ? 58 : 760,
    minWidth: compact ? undefined : 360,
    minHeight: compact ? undefined : 300,
    title: 'Floating Pomodoro',
    icon: isMac ? undefined : join(app.getAppPath(), 'assets/icons/app-256.png'),
    backgroundColor: compact ? palette.compactBg : palette.bg,
    frame: !compact,
    titleBarStyle: compact ? undefined : isMac ? 'hiddenInset' : 'hidden',
    trafficLightPosition: !compact && isMac ? { x: 14, y: 12 } : undefined,
    titleBarOverlay:
      compact || isMac
        ? undefined
        : {
            color: palette.bg,
            symbolColor: palette.symbol,
            height: 36,
          },
    resizable: !compact,
    minimizable: !compact,
    maximizable: !compact,
    fullscreenable: !compact,
    skipTaskbar: compact,
    hasShadow: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  if (taskbarDetails) window.setAppDetails(taskbarDetails);
  if (!isMac) window.setMenu(null);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-frame-navigate', (event) => event.preventDefault());
  window.webContents.on('will-attach-webview', (event) => event.preventDefault());
  return window;
}

export class TimerWindows {
  readonly full: BrowserWindow;
  compact?: BrowserWindow;
  presentation: Presentation = 'Full';
  selectedAnchor: Anchor = 'top-right';
  placementFailed = false;
  switching = false;
  private theme: AppTheme;
  private appearance: ResolvedAppearance;
  private displayId?: number;
  private layoutPending = false;
  private saved?: FullWindowState;
  private beforeClose?: (event: Electron.Event) => void;

  constructor(
    private readonly refreshTimer: () => void,
    private readonly publishRecovery: () => void,
    initialTheme: AppTheme = DEFAULT_APP_THEME,
    initialAppearance: ResolvedAppearance = 'light',
  ) {
    this.theme = initialTheme;
    this.appearance = initialAppearance;
    this.full = createWindow(false, initialTheme, initialAppearance);
    screen.on('display-metrics-changed', this.requestLayout);
    screen.on('display-added', this.requestLayout);
    screen.on('display-removed', this.requestLayout);
    this.full.on('restore', this.onRestore);
    this.full.on('close', this.onWindowClose);
    this.full.once('closed', () => {
      screen.off('display-metrics-changed', this.requestLayout);
      screen.off('display-added', this.requestLayout);
      screen.off('display-removed', this.requestLayout);
      this.full.off('restore', this.onRestore);
      this.full.off('close', this.onWindowClose);
      this.compact?.destroy();
    });
  }

  setBeforeCloseHandler(handler?: (event: Electron.Event) => void): void {
    this.beforeClose = handler;
  }

  private readonly onWindowClose = (event: Electron.Event) => {
    this.beforeClose?.(event);
  };

  readonly onRestore = () => {
    this.refreshTimer();
    this.requestLayout();
  };

  syncCompactSize(): void {
    if (this.presentation === 'Compact') {
      this.requestLayout();
    }
  }

  setTheme(theme: AppTheme): void {
    this.theme = theme;
    this.syncWindowChrome();
  }

  setAppearance(appearance: ResolvedAppearance): void {
    this.appearance = appearance;
    this.syncWindowChrome();
  }

  private syncWindowChrome(): void {
    const palette = getWindowColors(this.theme, this.appearance);
    if (!this.full.isDestroyed()) {
      this.full.setBackgroundColor(palette.bg);
      if (!isMac) {
        this.full.setTitleBarOverlay({
          color: palette.bg,
          symbolColor: palette.symbol,
          height: 36,
        });
      }
    }
    if (this.compact && !this.compact.isDestroyed()) {
      this.compact.setBackgroundColor(palette.compactBg);
    }
  }

  revealActiveWindow(): void {
    if (this.presentation === 'Compact' && this.compact && !this.compact.isDestroyed()) {
      applyCompactFloatLevel(this.compact, true);
      this.compact.show();
      return;
    }
    if (!this.full.isDestroyed()) {
      if (this.full.isMinimized()) this.full.restore();
      this.full.show();
      this.full.focus();
    }
  }

  private readonly requestLayout = () => {
    this.layoutPending = true;
    if (!this.switching && !this.full.isDestroyed()) void this.recoverLayout();
  };

  private finishSwitch(): void {
    this.switching = false;
    if (this.layoutPending && !this.full.isDestroyed()) void this.recoverLayout();
  }

  private async recoverLayout(): Promise<void> {
    this.layoutPending = false;
    // A dock transition may briefly leave Windows without an attached screen.
    if (!screen.getAllDisplays().length) return;
    const compact = this.compact;
    if (this.presentation === 'Full') {
      if (!this.full.isMinimized()) this.fitFull(this.full.getNormalBounds());
      return;
    }
    if (!compact || !this.saved || compact.isMinimized()) return;
    this.switching = true;
    try {
      const size = await this.measure(compact);
      if (compact.isDestroyed() || compact.isMinimized()) return;
      const displays = screen.getAllDisplays();
      if (!displays.length) return;
      const first = displays.find(display => display.id === this.displayId) ?? screen.getDisplayMatching(compact.getBounds());
      try {
        this.positionCompact(compact, first, size, this.selectedAnchor);
      } catch {
        const alternative = screen.getAllDisplays().find(display => display.id !== first.id &&
          display.workArea.width >= size.width && display.workArea.height >= size.height);
        this.positionCompact(compact, alternative ?? screen.getPrimaryDisplay(), size, this.selectedAnchor);
      }
    } catch {
      if (this.full.isDestroyed() || compact.isDestroyed() || compact.isMinimized() || !screen.getAllDisplays().length) return;
      this.restoreFull(compact, this.saved, false);
      this.placementFailed = true;
      this.publishRecovery();
    } finally {
      this.finishSwitch();
    }
  }

  private measure(compact: BrowserWindow): Promise<Size> {
    return compact.webContents.executeJavaScript('timerViewReady.then(() => measureCompact())');
  }

  private positionCompact(compact: BrowserWindow, display: Display, size: Size, anchor: Anchor, show = false): void {
    const bounds = compactBounds(display.workArea, size, anchor);
    compact.setBounds(bounds);
    if (show) {
      applyCompactFloatLevel(compact, true);
      compact.show();
    }
    // Windows can round the outer frame at fractional DPI.
    const actual = compact.getBounds();
    const aligned = compactBounds(display.workArea, actual, anchor);
    if (actual.x !== aligned.x || actual.y !== aligned.y) {
      compact.setBounds({ ...bounds, x: bounds.x + aligned.x - actual.x, y: bounds.y + aligned.y - actual.y });
    }
    this.displayId = display.id;
  }

  private fitFull(saved: Bounds): void {
    if (this.full.isMaximized()) return;
    const bounds = reachableBounds(saved);
    const current = this.full.getNormalBounds();
    if (current.x !== bounds.x || current.y !== bounds.y ||
        current.width !== bounds.width || current.height !== bounds.height) this.full.setBounds(bounds);
  }

  private restoreFull(compact: BrowserWindow, saved: FullWindowState, activate: boolean): void {
    this.fitFull(saved.bounds);
    if (saved.maximized && !this.full.isMaximized()) this.full.maximize();
    if (activate) this.full.show();
    else this.full.showInactive();
    applyCompactFloatLevel(compact, false);
    compact.hide();
    this.presentation = 'Full';
  }

  senderMode(sender: WebContents): Presentation | undefined {
    if (!this.full.isDestroyed() && sender === this.full.webContents) return 'Full';
    if (this.compact && sender === this.compact.webContents) return 'Compact';
  }

  async float(anchor: Anchor): Promise<PlacementResult> {
    if (this.switching || this.presentation !== 'Full') return { ok: false, code: 'UNAVAILABLE' };
    this.switching = true;
    try {
      if (!this.compact) {
        const compact = createWindow(true, this.theme, this.appearance);
        this.compact = compact;
        compact.on('restore', this.onRestore);
        compact.on('close', this.onWindowClose);
        compact.once('closed', () => {
          compact.off('restore', this.onRestore);
          compact.off('close', this.onWindowClose);
          this.compact = undefined;
          if (this.presentation === 'Compact' && !this.full.isDestroyed()) this.full.close();
        });
        await compact.loadURL(compactUrl);
      }
      const compact = this.compact;
      const size = await this.measure(compact);
      const display = screen.getDisplayMatching(this.full.getBounds());
      this.saved = { bounds: this.full.getNormalBounds(), maximized: this.full.isMaximized() };
      this.positionCompact(compact, display, size, anchor, true);
      this.full.hide();
      this.presentation = 'Compact';
      this.selectedAnchor = anchor;
      this.placementFailed = false;
      return { ok: true };
    } catch {
      this.compact?.destroy();
      if (!this.full.isDestroyed()) this.full.show();
      return { ok: false, code: 'PLACEMENT_FAILED' };
    } finally {
      this.finishSwitch();
    }
  }

  async expand(): Promise<PlacementResult> {
    if (this.switching || this.presentation !== 'Compact' || !this.compact || !this.saved) {
      return { ok: false, code: 'UNAVAILABLE' };
    }
    this.switching = true;
    try {
      const ready = await this.full.webContents.executeJavaScript(
        "timerViewReady.then(() => !document.querySelector('#session-view').hidden)",
      );
      if (!ready) throw new Error('Full timer is not ready');
      this.restoreFull(this.compact, this.saved, true);
      return { ok: true };
    } catch {
      if (this.compact && !this.compact.isDestroyed()) {
        applyCompactFloatLevel(this.compact, true);
        this.compact.show();
        if (!this.full.isDestroyed()) this.full.hide();
      }
      return { ok: false, code: 'PLACEMENT_FAILED' };
    } finally {
      this.finishSwitch();
    }
  }
}
