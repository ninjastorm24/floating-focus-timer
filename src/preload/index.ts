import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { PublishedTimerSnapshot, TimerApi } from '../shared/timer-api';
import type { PlannerApi } from '../shared/v2-types';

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

const planner: PlannerApi = {
  listTasksByDate: (plannedDate) => ipcRenderer.invoke('planner:list-tasks', plannedDate),
  createTask: (input) => ipcRenderer.invoke('planner:create-task', input),
  updateTask: (input) => ipcRenderer.invoke('planner:update-task', input),
  moveTask: (id, plannedDate) => ipcRenderer.invoke('planner:move-task', id, plannedDate),
  setTaskCompleted: (id, completed) => ipcRenderer.invoke('planner:set-completed', id, completed),
};

contextBridge.exposeInMainWorld('timer', timer);
contextBridge.exposeInMainWorld('planner', planner);
