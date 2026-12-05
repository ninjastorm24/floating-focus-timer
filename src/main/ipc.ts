import { app, dialog, ipcMain, nativeImage, Notification, type IpcMainInvokeEvent } from 'electron';
import { join } from 'node:path';
import { isValidFocusDurationMinutes } from '../core/focus';
import { isAnchor } from '../core/placement';
import type { TimerCommand, TimerSnapshot } from '../core/timer';
import { CompletionAlertDispatcher } from './alerts';
import type { AiKeyStore } from './ai-planner-keys';
import type { AiPlannerService } from './ai-planner-session';
import type { AppearanceController } from './appearance';
import { BackupService } from './backup';
import type { CloseGuard } from './close-guard';
import { exportWeeklyHistoryCsv } from './csv-export';
import { PlannerService } from './planner';
import type { AppPreferencesStore } from './preferences';
import type { TimerSession } from './session';
import type { FocusStore } from './storage';
import { compactUrl, fullUrl, TimerWindows } from './windows';
import {
  buildSilentWindowsToastXml,
  resolveDiskNotificationIconPath,
} from './windows-notifications';
import type { AppearanceState, Presentation } from '../shared/timer-api';

const simpleCommands: ReadonlyArray<readonly [string, TimerCommand]> = [
  ['timer:get-snapshot', 'refresh'],
  ['timer:pause', 'pause'],
  ['timer:resume', 'resume'],
  ['timer:reset', 'reset'],
  ['timer:skip-break', 'skip-break'],
];

const plannerChannels = [
  'planner:list-tasks',
  'planner:create-task',
  'planner:update-task',
  'planner:move-task',
  'planner:set-completed',
  'planner:delete-task',
  'history:get-week',
  'planner:get-dashboard',
  'planner:get-data-summary',
  'planner:reset-app-data',
  'planner:get-theme',
  'planner:set-theme',
  'planner:get-preferences',
  'planner:set-alert-settings',
  'planner:set-appearance',
  'planner:export-weekly-csv',
  'planner:export-backup-json',
  'planner:preview-restore-backup',
  'planner:cancel-restore-backup',
  'planner:confirm-restore-backup',
] as const;

const aiPlannerChannels = [
  'ai-planner:get-key-status',
  'ai-planner:set-api-key',
  'ai-planner:forget-api-key',
  'ai-planner:set-model',
  'ai-planner:list-models',
  'ai-planner:get-session',
  'ai-planner:reset-session',
  'ai-planner:send-turn',
  'ai-planner:cancel-turn',
  'ai-planner:resolve-pending-revision',
  'ai-planner:import-draft',
] as const;

export function registerTimerIpc(
  windows: TimerWindows,
  timer: TimerSession,
  store: FocusStore,
  aiKeys: AiKeyStore,
  aiPlanner: AiPlannerService,
  preferences: AppPreferencesStore,
  appearance: AppearanceController,
  closeGuard: CloseGuard,
) {
  const planner = new PlannerService(store);
  const backup = new BackupService(
    store,
    () => timer.isReady(),
    (nextCyclePosition) => {
      aiPlanner.resetSession();
      timer.syncRestoredCyclePosition(nextCyclePosition);
    },
  );
  let revision = 0;
  let lastCompactKind: TimerSnapshot['kind'] | undefined;
  let lastCompactPhase: TimerSnapshot['phase'] | undefined;

  function publishState(snapshot: TimerSnapshot) {
    return {
      ...snapshot,
      revision,
      presentation: windows.presentation,
      selectedAnchor: windows.selectedAnchor,
      placementFailed: windows.placementFailed,
    };
  }

  function broadcast(snapshot: TimerSnapshot) {
    revision++;
    for (const window of [windows.full, windows.compact]) {
      if (!window || window.isDestroyed()) continue;
      const contents = window.webContents;
      const url = window === windows.full ? fullUrl : compactUrl;
      if (contents.mainFrame.url === url) contents.send('timer:snapshot', publishState(snapshot));
    }
    if (
      windows.presentation === 'Compact' &&
      (snapshot.kind !== lastCompactKind || snapshot.phase !== lastCompactPhase)
    ) {
      lastCompactKind = snapshot.kind;
      lastCompactPhase = snapshot.phase;
      setTimeout(() => windows.syncCompactSize(), 20);
    } else if (windows.presentation === 'Compact') {
      lastCompactKind = snapshot.kind;
      lastCompactPhase = snapshot.phase;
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

  function broadcastAppearance(state: AppearanceState) {
    windows.setAppearance(state.resolved);
    for (const window of [windows.full, windows.compact]) {
      if (!window || window.isDestroyed()) continue;
      const contents = window.webContents;
      const url = window === windows.full ? fullUrl : compactUrl;
      if (contents.mainFrame.url === url) {
        contents.send('timer:appearance', state);
      }
    }
  }

  const unsubscribe = timer.onSnapshot(broadcast);
  const unsubscribeAppearance = appearance.onChange(broadcastAppearance);
  const alerts = new CompletionAlertDispatcher(
    timer,
    () => preferences.getPreferences(),
    {
      playChime: ({ id }) => {
        const primary =
          windows.presentation === 'Compact' && windows.compact && !windows.compact.isDestroyed()
            ? windows.compact
            : windows.full;
        const target = primary && !primary.isDestroyed() ? primary : null;
        if (!target) return;
        const expectedUrl = target === windows.full ? fullUrl : compactUrl;
        if (target.webContents.mainFrame.url === expectedUrl) {
          target.webContents.send('timer:play-chime', id);
        }
      },
      showNotification: ({ title, body, silent }) => {
        if (!Notification.isSupported()) return;
        if (process.platform === 'win32' && silent) {
          const diskIconPath = resolveDiskNotificationIconPath(
            app.getAppPath(),
            app.isPackaged,
            process.resourcesPath,
          );
          const notification = new Notification({
            toastXml: buildSilentWindowsToastXml(title, body, diskIconPath),
          });
          notification.show();
          return;
        }
        const iconPath = join(app.getAppPath(), 'assets/icons/app-256.png');
        const icon = nativeImage.createFromPath(iconPath);
        const notification = new Notification({
          title,
          body,
          silent,
          icon: icon.isEmpty() ? undefined : icon,
        });
        notification.show();
      },
    },
  );
  for (const [channel, command] of simpleCommands) {
    ipcMain.handle(channel, (event, ...args: unknown[]) => {
      const mode = authorize(event);
      if (
        args.length ||
        (command !== 'refresh' &&
          (windows.switching ||
            mode !== windows.presentation ||
            (mode === 'Compact' && command === 'reset')))
      ) {
        throw new Error('Invalid timer request');
      }
      return publishState(timer.dispatch(command));
    });
  }

  ipcMain.handle('timer:start', (event, ...args: unknown[]) => {
    const mode = authorize(event);
    if (windows.switching || mode !== windows.presentation || args.length > 1) {
      throw new Error('Invalid timer request');
    }
    if (args.length === 0 || args[0] === null || args[0] === undefined) {
      return publishState(timer.dispatch('start', { task: null }));
    }
    if (mode !== 'Full' || typeof args[0] !== 'string' || args[0].trim().length === 0) {
      throw new Error('Invalid timer task');
    }
    const task = store.getTask(args[0]);
    if (!task) {
      throw new Error('Task not found');
    }
    return publishState(timer.dispatch('start', { task: { id: task.id, title: task.title } }));
  });

  ipcMain.handle('timer:set-duration', (event, ...args: unknown[]) => {
    const mode = authorize(event);
    if (
      mode !== 'Full' ||
      windows.switching ||
      windows.presentation !== 'Full' ||
      args.length !== 1 ||
      !isValidFocusDurationMinutes(args[0])
    ) {
      throw new Error('Invalid focus duration');
    }
    return publishState(timer.setDuration(args[0]));
  });

  ipcMain.handle('timer:float', async (event, ...args: unknown[]) => {
    if (authorize(event) !== 'Full' || args.length !== 1 || !isAnchor(args[0])) {
      return { ok: false, code: 'INVALID_INPUT' };
    }
    const result = await windows.float(args[0]);
    if (result.ok) {
      closeGuard.cancelPendingFullPrompt();
      broadcast(timer.dispatch('refresh'));
    }
    return result;
  });

  ipcMain.handle('timer:expand', async (event, ...args: unknown[]) => {
    if (authorize(event) !== 'Compact' || args.length) return { ok: false, code: 'INVALID_INPUT' };
    const result = await windows.expand();
    if (result.ok) broadcast(timer.dispatch('refresh'));
    return result;
  });

  ipcMain.handle('timer:get-appearance', (event, ...args: unknown[]) => {
    authorize(event);
    if (args.length !== 0) throw new Error('Invalid appearance request');
    return appearance.getState();
  });

  ipcMain.handle('timer:respond-close-prompt', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1 || typeof args[0] !== 'boolean') {
      throw new Error('Invalid close confirmation response');
    }
    closeGuard.respondFromFullWindow(args[0]);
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
    const updated = planner.updateTask(args[0]);
    timer.syncTaskTitle(updated.id, updated.title);
    return updated;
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

  ipcMain.handle('planner:delete-task', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1) throw new Error('Invalid planner request');
    const deleted = planner.deleteTask(args[0]);
    timer.detachTask(deleted.id);
  });

  ipcMain.handle('history:get-week', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1) throw new Error('Invalid history request');
    return planner.getWeeklyHistory(args[0]);
  });

  ipcMain.handle('planner:get-dashboard', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1) throw new Error('Invalid dashboard request');
    return planner.getDashboardMetrics(args[0]);
  });

  ipcMain.handle('planner:get-data-summary', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 0) throw new Error('Invalid app settings request');
    const counts = store.getDataCounts();
    const prefs = preferences.getPreferences();
    return {
      taskCount: counts.taskCount,
      completedSessionCount: counts.completedSessionCount,
      aiKeyConfigured: aiKeys.getStatus().configured,
      theme: prefs.theme,
      appearance: prefs.appearance,
      chimeEnabled: prefs.chimeEnabled,
      notificationEnabled: prefs.notificationEnabled,
    };
  });

  ipcMain.handle('planner:get-theme', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 0) throw new Error('Invalid theme request');
    return preferences.getTheme();
  });

  ipcMain.handle('planner:set-theme', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1) throw new Error('Invalid theme request');
    const saved = preferences.setTheme(args[0]);
    windows.setTheme(saved);
    return saved;
  });

  ipcMain.handle('planner:get-preferences', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 0) throw new Error('Invalid preferences request');
    return preferences.getPreferences();
  });

  ipcMain.handle('planner:set-alert-settings', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1) throw new Error('Invalid alert settings request');
    return preferences.setAlertSettings(args[0]);
  });

  ipcMain.handle('planner:set-appearance', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1) throw new Error('Invalid appearance request');
    const saved = preferences.setAppearance(args[0]);
    const state = appearance.setPreference(saved);
    windows.setAppearance(state.resolved);
    return state;
  });

  ipcMain.handle('planner:export-weekly-csv', async (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1) throw new Error('Invalid CSV export request');
    return exportWeeklyHistoryCsv(store, args[0], {
      chooseSavePath: async (defaultFileName) => {
        const result = await dialog.showSaveDialog(windows.full, {
          title: 'Export Focus History CSV',
          defaultPath: join(app.getPath('documents'), defaultFileName),
          filters: [{ name: 'CSV files', extensions: ['csv'] }],
        });
        return result.canceled || !result.filePath ? null : result.filePath;
      },
    });
  });

  ipcMain.handle('planner:export-backup-json', async (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 0) throw new Error('Invalid backup export request');
    return backup.exportBackup({
      chooseSavePath: async (defaultFileName) => {
        const result = await dialog.showSaveDialog(windows.full, {
          title: 'Back Up Planner Data',
          defaultPath: join(app.getPath('documents'), defaultFileName),
          filters: [{ name: 'JSON backup files', extensions: ['json'] }],
        });
        return result.canceled || !result.filePath ? null : result.filePath;
      },
    });
  });

  ipcMain.handle('planner:preview-restore-backup', async (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 0) throw new Error('Invalid backup preview request');
    return backup.previewRestore({
      chooseOpenPath: async () => {
        const result = await dialog.showOpenDialog(windows.full, {
          title: 'Restore Planner Backup',
          defaultPath: app.getPath('documents'),
          properties: ['openFile'],
          filters: [{ name: 'JSON backup files', extensions: ['json'] }],
        });
        return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0]!;
      },
    });
  });

  ipcMain.handle('planner:cancel-restore-backup', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1) throw new Error('Invalid backup cancel request');
    return backup.cancelRestore(args[0]);
  });

  ipcMain.handle('planner:confirm-restore-backup', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1) throw new Error('Invalid backup confirm request');
    return backup.confirmRestore(args[0]);
  });

  ipcMain.handle('planner:reset-app-data', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (
      args.length !== 1 ||
      typeof args[0] !== 'object' ||
      args[0] === null ||
      Array.isArray(args[0]) ||
      typeof (args[0] as { includeAiSettings?: unknown }).includeAiSettings !== 'boolean'
    ) {
      throw new Error('Invalid reset app data request');
    }
    const { includeAiSettings } = args[0] as { includeAiSettings: boolean };
    aiPlanner.resetSession();
    backup.clearPending();
    if (includeAiSettings) {
      const forgot = aiKeys.forgetKey();
      if (!forgot.ok) {
        throw new Error(forgot.error.message);
      }
      aiKeys.resetModel();
    }
    const defaultTheme = preferences.reset();
    windows.setTheme(defaultTheme);
    const resetAppearance = appearance.setPreference(preferences.getAppearance());
    broadcastAppearance(resetAppearance);
    store.resetAllData();
    timer.resetToCleanSlate();
    return { ok: true as const };
  });

  ipcMain.handle('ai-planner:get-key-status', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 0) throw new Error('Invalid AI planner request');
    return aiKeys.getStatus();
  });

  ipcMain.handle('ai-planner:set-api-key', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1) throw new Error('Invalid AI planner request');
    return aiKeys.setKey(args[0]);
  });

  ipcMain.handle('ai-planner:forget-api-key', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 0) throw new Error('Invalid AI planner request');
    return aiKeys.forgetKey();
  });

  ipcMain.handle('ai-planner:set-model', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1) throw new Error('Invalid AI planner request');
    return aiKeys.setModel(args[0]);
  });

  ipcMain.handle('ai-planner:list-models', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 0) throw new Error('Invalid AI planner request');
    return aiPlanner.listModels();
  });

  ipcMain.handle('ai-planner:get-session', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 0) throw new Error('Invalid AI planner request');
    return aiPlanner.getSession();
  });

  ipcMain.handle('ai-planner:reset-session', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 0) throw new Error('Invalid AI planner request');
    return aiPlanner.resetSession();
  });

  ipcMain.handle('ai-planner:send-turn', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1) throw new Error('Invalid AI planner request');
    return aiPlanner.sendTurn(args[0]);
  });

  ipcMain.handle('ai-planner:cancel-turn', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 0) throw new Error('Invalid AI planner request');
    return aiPlanner.cancelTurn();
  });

  ipcMain.handle('ai-planner:resolve-pending-revision', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1) throw new Error('Invalid AI planner request');
    return aiPlanner.resolvePendingRevision(args[0]);
  });

  ipcMain.handle('ai-planner:import-draft', (event, ...args: unknown[]) => {
    authorizeFull(event);
    if (args.length !== 1) throw new Error('Invalid AI planner request');
    return aiPlanner.importDraft(args[0], planner);
  });

  function dispose() {
    backup.clearPending();
    alerts.dispose();
    unsubscribeAppearance();
    unsubscribe();
    for (const [channel] of simpleCommands) ipcMain.removeHandler(channel);
    ipcMain.removeHandler('timer:start');
    ipcMain.removeHandler('timer:set-duration');
    ipcMain.removeHandler('timer:float');
    ipcMain.removeHandler('timer:expand');
    ipcMain.removeHandler('timer:get-appearance');
    ipcMain.removeHandler('timer:respond-close-prompt');
    for (const channel of plannerChannels) ipcMain.removeHandler(channel);
    for (const channel of aiPlannerChannels) ipcMain.removeHandler(channel);
  }
  return { dispose, publishPresentation: () => broadcast(timer.dispatch('refresh')) };
}
