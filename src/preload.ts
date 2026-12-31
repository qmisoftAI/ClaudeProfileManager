import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('diagnostics', {
  collect: () => ipcRenderer.invoke('diagnostics:collect'),
  export: (format: 'json' | 'txt') => ipcRenderer.invoke('diagnostics:export', format)
});
contextBridge.exposeInMainWorld('sessions', {
  observe: () => ipcRenderer.invoke('sessions:observe'),
  prepareEnd: (rowId: string) => ipcRenderer.invoke('process:prepare-end', rowId),
  end: (planId: string) => ipcRenderer.invoke('process:end', planId)
});
contextBridge.exposeInMainWorld('settings', {
  choose: () => ipcRenderer.invoke('settings:choose'),
  plan: () => ipcRenderer.invoke('settings:plan'),
  create: (planId: string, files: string[]) => ipcRenderer.invoke('settings:create', planId, files)
});
contextBridge.exposeInMainWorld('vscodeProject', {
  pick: () => ipcRenderer.invoke('vscode:pick'),
  view: (folder: string, setup: boolean) => ipcRenderer.invoke('vscode:view', folder, setup),
  models: (address: string) => ipcRenderer.invoke('vscode:models', address),
  plan: (model: string | null, context: number) => ipcRenderer.invoke('vscode:plan', model, context),
  apply: (planId: string, files: string[]) => ipcRenderer.invoke('vscode:apply', planId, files),
  open: (folder: string, accountId: string, accepted: boolean) => ipcRenderer.invoke('vscode:open', folder, accountId, accepted)
});
contextBridge.exposeInMainWorld('systemChecks', {
  check: () => ipcRenderer.invoke('system:check'),
  override: () => ipcRenderer.invoke('system:override', true)
});
contextBridge.exposeInMainWorld('accountActions', {
  start: (accountId: string, folder: string) => ipcRenderer.invoke('accounts:start', accountId, folder),
  login: (accountId: string) => ipcRenderer.invoke('accounts:login', accountId),
  check: (accountId: string) => ipcRenderer.invoke('accounts:check', accountId)
});
contextBridge.exposeInMainWorld('emailStore', {
  all: () => ipcRenderer.invoke('accounts:emails'),
  set: (accountId: string, email: string) => ipcRenderer.invoke('accounts:set-email', [accountId, email])
});
contextBridge.exposeInMainWorld('loginLocations', {
  list: () => ipcRenderer.invoke('locations:list'),
  open: (id: string) => ipcRenderer.invoke('locations:open', id),
  copy: (id: string) => ipcRenderer.invoke('locations:copy', id)
});
contextBridge.exposeInMainWorld('desktopAccount', {
  view: (accountIds: string[]) => ipcRenderer.invoke('desktop:view', accountIds),
  restore: () => ipcRenderer.invoke('desktop:restore'),
  apply: (planId: string) => ipcRenderer.invoke('desktop:apply', planId),
  open: () => ipcRenderer.invoke('desktop:open'),
  openFolder: (email: string, last: string) => ipcRenderer.invoke('desktop:open-folder', [email, last]),
  copyFolder: (folder: string) => ipcRenderer.invoke('desktop:copy-folder', folder),
  running: (emails: string[]) => ipcRenderer.invoke('desktop:running', emails),
  folder: (email: string, action: 'show' | 'choose' | 'default') => ipcRenderer.invoke('desktop:folder', email, action),
  openAs: (email: string) => ipcRenderer.invoke('desktop:open-as', email)
});
contextBridge.exposeInMainWorld('rulesSync', {
  preview: (sourceId: string, targetId: string, kinds: string[]) => ipcRenderer.invoke('rules:preview', sourceId, targetId, kinds),
  apply: (previewId: string, itemIds: string[]) => ipcRenderer.invoke('rules:apply', previewId, itemIds),
  last: (targetId: string) => ipcRenderer.invoke('rules:last', targetId),
  undo: (targetId: string) => ipcRenderer.invoke('rules:undo', targetId)
});
contextBridge.exposeInMainWorld('ruleCompare', {
  project: () => ipcRenderer.invoke('compare:project'),
  open: (left: string, right: string) => ipcRenderer.invoke('compare:open', left, right),
  result: (id: string, choices: Record<string, string>) => ipcRenderer.invoke('compare:result', id, choices),
  save: (resultId: string, sides: string[], consent: boolean) => ipcRenderer.invoke('compare:save', resultId, sides, consent),
  last: () => ipcRenderer.invoke('compare:last'),
  undo: () => ipcRenderer.invoke('compare:undo')
});
