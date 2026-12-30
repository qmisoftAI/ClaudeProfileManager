import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('diagnostics', {
  collect: () => ipcRenderer.invoke('diagnostics:collect'),
  export: (format: 'json' | 'txt') => ipcRenderer.invoke('diagnostics:export', format)
});
contextBridge.exposeInMainWorld('sessions', {
  observe: () => ipcRenderer.invoke('sessions:observe')
});
contextBridge.exposeInMainWorld('settings', {
  choose: () => ipcRenderer.invoke('settings:choose')
});
contextBridge.exposeInMainWorld('systemChecks', {
  check: () => ipcRenderer.invoke('system:check'),
  override: () => ipcRenderer.invoke('system:override', true)
});
