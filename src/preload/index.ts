import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import type { AiPlannerApi } from '../shared/ai-planner-types';
import type {
  AppearanceState,
  ClosePromptState,
  PublishedTimerSnapshot,
  TimerApi,
} from '../shared/timer-api';
import type { PlannerApi } from '../shared/v2-types';

const timer: TimerApi = {
  getSnapshot: () => ipcRenderer.invoke('timer:get-snapshot'),
  setDuration: (minutes) => ipcRenderer.invoke('timer:set-duration', minutes),
  start: (taskId) =>
    taskId === undefined
      ? ipcRenderer.invoke('timer:start')
      : ipcRenderer.invoke('timer:start', taskId),
  pause: () => ipcRenderer.invoke('timer:pause'),
  resume: () => ipcRenderer.invoke('timer:resume'),
  reset: () => ipcRenderer.invoke('timer:reset'),
  skipBreak: () => ipcRenderer.invoke('timer:skip-break'),
  float: (anchor) => ipcRenderer.invoke('timer:float', anchor),
  expand: () => ipcRenderer.invoke('timer:expand'),
  onSnapshot(callback) {
    const listener = (_event: IpcRendererEvent, snapshot: PublishedTimerSnapshot) => callback(snapshot);
    ipcRenderer.on('timer:snapshot', listener);
    return () => { ipcRenderer.off('timer:snapshot', listener); };
  },
  onPlayChime(callback) {
    const listener = (_event: IpcRendererEvent, eventId: string) => callback(eventId);
    ipcRenderer.on('timer:play-chime', listener);
    return () => { ipcRenderer.off('timer:play-chime', listener); };
  },
  getAppearance: () => ipcRenderer.invoke('timer:get-appearance'),
  onAppearance(callback) {
    const listener = (_event: IpcRendererEvent, state: AppearanceState) => callback(state);
    ipcRenderer.on('timer:appearance', listener);
    return () => { ipcRenderer.off('timer:appearance', listener); };
  },
  onClosePrompt(callback) {
    const listener = (_event: IpcRendererEvent, prompt: ClosePromptState | null) => callback(prompt);
    ipcRenderer.on('timer:close-prompt', listener);
    return () => { ipcRenderer.off('timer:close-prompt', listener); };
  },
  respondToClosePrompt: (confirm) => ipcRenderer.invoke('timer:respond-close-prompt', confirm),
};

const planner: PlannerApi = {
  listTasksByDate: (plannedDate) => ipcRenderer.invoke('planner:list-tasks', plannedDate),
  createTask: (input) => ipcRenderer.invoke('planner:create-task', input),
  updateTask: (input) => ipcRenderer.invoke('planner:update-task', input),
  moveTask: (id, plannedDate) => ipcRenderer.invoke('planner:move-task', id, plannedDate),
  setTaskCompleted: (id, completed) => ipcRenderer.invoke('planner:set-completed', id, completed),
  deleteTask: (id) => ipcRenderer.invoke('planner:delete-task', id),
  getWeeklyHistory: (selectedDay) => ipcRenderer.invoke('history:get-week', selectedDay),
  getDashboardMetrics: (selectedDay) => ipcRenderer.invoke('planner:get-dashboard', selectedDay),
  getAppDataSummary: () => ipcRenderer.invoke('planner:get-data-summary'),
  resetAppData: (input) => ipcRenderer.invoke('planner:reset-app-data', input),
  getTheme: () => ipcRenderer.invoke('planner:get-theme'),
  setTheme: (theme) => ipcRenderer.invoke('planner:set-theme', theme),
  getPreferences: () => ipcRenderer.invoke('planner:get-preferences'),
  setAlertSettings: (input) => ipcRenderer.invoke('planner:set-alert-settings', input),
  setAppearance: (appearance) => ipcRenderer.invoke('planner:set-appearance', appearance),
  exportWeeklyHistoryCsv: (selectedDay) => ipcRenderer.invoke('planner:export-weekly-csv', selectedDay),
  exportBackupJson: () => ipcRenderer.invoke('planner:export-backup-json'),
  previewRestoreBackup: () => ipcRenderer.invoke('planner:preview-restore-backup'),
  cancelRestoreBackup: (previewId) => ipcRenderer.invoke('planner:cancel-restore-backup', previewId),
  confirmRestoreBackup: (previewId) => ipcRenderer.invoke('planner:confirm-restore-backup', previewId),
};

const aiPlanner: AiPlannerApi = {
  getKeyStatus: () => ipcRenderer.invoke('ai-planner:get-key-status'),
  setApiKey: (input) => ipcRenderer.invoke('ai-planner:set-api-key', input),
  forgetApiKey: () => ipcRenderer.invoke('ai-planner:forget-api-key'),
  setModel: (model) => ipcRenderer.invoke('ai-planner:set-model', model),
  listModels: () => ipcRenderer.invoke('ai-planner:list-models'),
  getSession: () => ipcRenderer.invoke('ai-planner:get-session'),
  resetSession: () => ipcRenderer.invoke('ai-planner:reset-session'),
  sendTurn: (input) => ipcRenderer.invoke('ai-planner:send-turn', input),
  cancelTurn: () => ipcRenderer.invoke('ai-planner:cancel-turn'),
  resolvePendingRevision: (accept) => ipcRenderer.invoke('ai-planner:resolve-pending-revision', accept),
  importDraft: (input) => ipcRenderer.invoke('ai-planner:import-draft', input),
};

contextBridge.exposeInMainWorld('timer', timer);
contextBridge.exposeInMainWorld('planner', planner);
contextBridge.exposeInMainWorld('aiPlanner', aiPlanner);
