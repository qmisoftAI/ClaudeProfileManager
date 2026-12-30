import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('diagnostics', {
  collect: () => ipcRenderer.invoke('diagnostics:collect'),
  export: (format: 'json' | 'txt') => ipcRenderer.invoke('diagnostics:export', format)
});
