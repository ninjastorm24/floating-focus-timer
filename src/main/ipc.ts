import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import type { TimerCommand, TimerSnapshot } from '../core/timer';
import { isAnchor } from '../core/placement';
import { PlannerService } from './planner';
import type { TimerSession } from './session';
import type { FocusStore } from './storage';
import { compactUrl, fullUrl, TimerWindows } from './windows';
import type { Presentation } from '../shared/timer-api';

const commands: ReadonlyArray<readonly [string, TimerCommand]> = [
  ['timer:get-snapshot', 'refresh'], ['timer:start', 'start'], ['timer:pause', 'pause'],
  ['timer:resume', 'resume'], ['timer:reset', 'reset'],
];

const plannerChannels = [
  'planner:list-tasks',
  'planner:create-task',
  'planner:update-task',
  'planner:move-task',
  'planner:set-completed',
] as const;

export function registerTimerIpc(windows: TimerWindows, timer: TimerSession, store: FocusStore) {
  const planner = new PlannerService(store);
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
  function authorizeFull(event: IpcMainInvokeEvent): void {
    if (authorize(event) !== 'Full') {
      throw new Error('Invalid planner sender');
    }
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

  ipcMain.handle('planner:list-tasks', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1) throw new Error('Invalid planner request');
    return planner.listTasksByDate(args[0]);
  });
  ipcMain.handle('planner:create-task', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1) throw new Error('Invalid planner request');
    return planner.createTask(args[0]);
  });
  ipcMain.handle('planner:update-task', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1) throw new Error('Invalid planner request');
    return planner.updateTask(args[0]);
  });
  ipcMain.handle('planner:move-task', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 2) throw new Error('Invalid planner request');
    return planner.moveTask(args[0], args[1]);
  });
  ipcMain.handle('planner:set-completed', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 2) throw new Error('Invalid planner request');
    return planner.setTaskCompleted(args[0], args[1]);
  });

  function dispose() {
    unsubscribe();
    for (const [channel] of commands) ipcMain.removeHandler(channel);
    ipcMain.removeHandler('timer:float');
    ipcMain.removeHandler('timer:expand');
    for (const channel of plannerChannels) ipcMain.removeHandler(channel);
  }
  return { dispose, publishPresentation: () => broadcast(timer.dispatch('refresh')) };
}
