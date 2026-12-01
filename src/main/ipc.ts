import { ipcMain, type WebContents } from 'electron';
import type { TimerCommand } from '../core/timer';
import type { TimerSession } from './session';

const commands: ReadonlyArray<readonly [string, TimerCommand]> = [
  ['timer:get-snapshot', 'refresh'],
  ['timer:start', 'start'],
  ['timer:pause', 'pause'],
  ['timer:resume', 'resume'],
  ['timer:reset', 'reset'],
];

export function registerTimerIpc(contents: WebContents, shellUrl: string, timer: TimerSession): () => void {
  let revision = 0;
  const unsubscribe = timer.onSnapshot((snapshot) => {
    revision++;
    if (!contents.isDestroyed() && contents.mainFrame.url === shellUrl) {
      contents.send('timer:snapshot', { ...snapshot, revision });
    }
  });

  for (const [channel, command] of commands) {
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      if (args.length !== 0 ||
          event.sender !== contents ||
          event.senderFrame !== contents.mainFrame ||
          event.senderFrame?.url !== shellUrl) {
        throw new Error('Invalid timer request');
      }

      const snapshot = timer.dispatch(command);
      return { ...snapshot, revision };
    });
  }

  return () => {
    unsubscribe();
    for (const [channel] of commands) ipcMain.removeHandler(channel);
  };
}
