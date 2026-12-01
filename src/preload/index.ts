import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('timer', {
  getDefaultFocusSeconds: (): Promise<number> =>
    ipcRenderer.invoke('timer:get-default-focus-seconds'),
});
