import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import type { TimerCommand, TimerSnapshot } from '../core/timer';
import { isAnchor } from '../core/placement';
import type { TimerSession } from './session';
import { compactUrl, fullUrl, TimerWindows } from './windows';
import type { Presentation } from '../shared/timer-api';

const commands: ReadonlyArray<readonly [string, TimerCommand]> = [
  ['timer:get-snapshot', 'refresh'], ['timer:start', 'start'], ['timer:pause', 'pause'],
  ['timer:resume', 'resume'], ['timer:reset', 'reset'],
];

export function registerTimerIpc(windows: TimerWindows, timer: TimerSession) {
  let revision = 0;
  function publishState(snapshot: TimerSnapshot) {
    return { ...snapshot, revision, presentation: windows.presentation, selectedAnchor: windows.selectedAnchor,
      placementFailed: windows.placementFailed };
  }
  function broadcast(snapshot: TimerSnapshot) {
    revision++;
    for (const window of [windows.full, windows.compact]) {
      if (!window || window.isDestroyed()) continue;
      const contents = window.webContents;
      const url = window === windows.full ? fullUrl : compactUrl;
      if (contents.mainFrame.url === url) contents.send('timer:snapshot', publishState(snapshot));
    }
  }

  function authorize(event: IpcMainInvokeEvent): Presentation {
    const mode = windows.senderMode(event.sender);
    if (!mode || event.senderFrame !== event.sender.mainFrame ||
        event.senderFrame?.url !== (mode === 'Full' ? fullUrl : compactUrl)) {
      throw new Error('Invalid timer sender');
    }
    return mode;
  }
  const unsubscribe = timer.onSnapshot(broadcast);
  for (const [channel, command] of commands) {
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      const mode = authorize(event);
      if (args.length || (command !== 'refresh' && (windows.switching || mode !== windows.presentation ||
          (mode === 'Compact' && command === 'reset')))) throw new Error('Invalid timer request');
      return publishState(timer.dispatch(command));
    });
  }
  ipcMain.handle('timer:float', async (event, ...args: unknown[]) => {
    if (authorize(event) !== 'Full' || args.length !== 1 || !isAnchor(args[0])) {
      return { ok: false, code: 'INVALID_INPUT' };
    }
    const result = await windows.float(args[0]);
    if (result.ok) broadcast(timer.dispatch('refresh'));
    return result;
  });
  ipcMain.handle('timer:expand', async (event, ...args: unknown[]) => {
    if (authorize(event) !== 'Compact' || args.length) return { ok: false, code: 'INVALID_INPUT' };
    const result = await windows.expand();
    if (result.ok) broadcast(timer.dispatch('refresh'));
    return result;
  });
  function dispose() {
    unsubscribe();
    for (const [channel] of commands) ipcMain.removeHandler(channel);
    ipcMain.removeHandler('timer:float');
    ipcMain.removeHandler('timer:expand');
  }
  return { dispose, publishPresentation: () => broadcast(timer.dispatch('refresh')) };
}
