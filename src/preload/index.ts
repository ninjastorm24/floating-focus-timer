import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { PublishedTimerSnapshot, TimerApi } from '../shared/timer-api';

const timer: TimerApi = {
  getSnapshot: () => ipcRenderer.invoke('timer:get-snapshot'),
  start: () => ipcRenderer.invoke('timer:start'),
  pause: () => ipcRenderer.invoke('timer:pause'),
  resume: () => ipcRenderer.invoke('timer:resume'),
  reset: () => ipcRenderer.invoke('timer:reset'),
  float: (anchor) => ipcRenderer.invoke('timer:float', anchor),
  expand: () => ipcRenderer.invoke('timer:expand'),
  onSnapshot(callback) {
    const listener = (_event: IpcRendererEvent, snapshot: PublishedTimerSnapshot) => callback(snapshot);
    ipcRenderer.on('timer:snapshot', listener);
    return () => { ipcRenderer.off('timer:snapshot', listener); };
  },
};

contextBridge.exposeInMainWorld('timer', timer);
