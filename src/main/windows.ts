import { BrowserWindow, type WebContents } from 'electron';
import { join } from 'node:path';
import type { Anchor, Bounds, Size } from '../core/placement';
import { compactBounds, reachableBounds } from './displays';
import type { PlacementResult, Presentation } from '../shared/timer-api';

export const fullUrl = 'app://timer/index.html';
export const compactUrl = 'app://timer/compact.html';

function createWindow(compact: boolean): BrowserWindow {
  const window = new BrowserWindow({
    width: compact ? 240 : 460,
    height: compact ? 64 : 300,
    title: 'Floating Pomodoro',
    frame: !compact,
    resizable: !compact,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: true,
    },
  });
  window.setMenu(null);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-frame-navigate', (event) => event.preventDefault());
  window.webContents.on('will-attach-webview', (event) => event.preventDefault());
  return window;
}

export class TimerWindows {
  readonly full = createWindow(false);
  compact?: BrowserWindow;
  presentation: Presentation = 'Full';
  selectedAnchor: Anchor = 'top-right';
  switching = false;
  private saved?: { bounds: Bounds; maximized: boolean };

  constructor() {
    this.full.on('closed', () => this.compact?.destroy());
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
        const compact = createWindow(true);
        this.compact = compact;
        compact.on('closed', () => {
          this.compact = undefined;
          if (this.presentation === 'Compact' && !this.full.isDestroyed()) this.full.close();
        });
        await compact.loadURL(compactUrl);
      }
      const compact = this.compact;
      const size: Size = await compact.webContents.executeJavaScript('timerViewReady.then(() => measureCompact())');
      const source = this.full.getBounds();
      const bounds = compactBounds(source, size, anchor);
      this.saved = { bounds: this.full.getNormalBounds(), maximized: this.full.isMaximized() };
      compact.setBounds(bounds);
      compact.setAlwaysOnTop(true);
      compact.show();
      // Anchor the actual outer frame after Windows has applied its DPI rounding.
      const actual = compact.getBounds();
      const aligned = compactBounds(source, actual, anchor);
      if (actual.x !== aligned.x || actual.y !== aligned.y) {
        compact.setBounds({ ...bounds, x: bounds.x + aligned.x - actual.x, y: bounds.y + aligned.y - actual.y });
      }
      this.full.hide();
      this.presentation = 'Compact';
      this.selectedAnchor = anchor;
      return { ok: true };
    } catch {
      this.compact?.destroy();
      if (!this.full.isDestroyed()) this.full.show();
      return { ok: false, code: 'PLACEMENT_FAILED' };
    } finally {
      this.switching = false;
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
      const bounds = reachableBounds(this.saved.bounds);
      const current = this.full.getNormalBounds();
      // Reapplying identical DIP bounds can grow a framed window at fractional DPI.
      if (!this.full.isMaximized() && (current.x !== bounds.x || current.y !== bounds.y ||
          current.width !== bounds.width || current.height !== bounds.height)) {
        this.full.setBounds(bounds);
      }
      if (this.saved.maximized) this.full.maximize();
      this.full.show();
      this.compact.setAlwaysOnTop(false);
      this.compact.hide();
      this.presentation = 'Full';
      return { ok: true };
    } catch {
      if (this.compact && !this.compact.isDestroyed()) {
        this.compact.setAlwaysOnTop(true);
        this.compact.show();
        if (!this.full.isDestroyed()) this.full.hide();
      }
      return { ok: false, code: 'PLACEMENT_FAILED' };
    } finally {
      this.switching = false;
    }
  }
}
