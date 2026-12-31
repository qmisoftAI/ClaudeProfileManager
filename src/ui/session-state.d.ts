declare namespace SessionState {
  type AccessMode = 'read-only' | 'workspace-write' | 'isolated-debug';
  interface SecurityPreferences { toolAccess: AccessMode; network: 'off' | 'ask'; approval: 'always-ask' }
  interface ExistingLogin { id: string; kind: 'account'; builtIn: true; name: string; directory: string; color: string }
  interface Account extends SecurityPreferences { id: string; kind: 'account'; name: string; directory: string; color: string; createdAt: string }
  interface Observed { id: string; kind: 'observed'; name: string; executable: string; role: 'claude' | 'subprocess' | 'context'; pid: number; parentPid: number; started: string; color: string; depth: number; parentId: string | null; children: string[]; instance: boolean; accountId: string | null; accountSource: 'folder' | 'started' | null }
  interface Started { accountId: string; pid: number; started: string }
  type Row = Account | Observed;
}
declare const SessionState: {
  existingLogin: Readonly<SessionState.ExistingLogin>;
  accountsFromStorage(text: string | null): SessionState.Account[];
  projectsFromStorage(text: string | null): { folder: string; accountId: string }[];
  accountsFromLegacyDrafts(text: string | null): SessionState.Account[];
  activeAccountFromStorage(text: string | null, accounts: { id: string }[]): string;
  aliasesFromStorage(text: string | null): Record<string, string>;
  securityPreferencesFromStorage(text: string | null): SessionState.SecurityPreferences | null;
  createAccount(name: string, directory: string, color: string, uuid: string, now: string, preferences?: { toolAccess?: SessionState.AccessMode; network?: 'off' | 'ask' }): SessionState.Account;
  observedRows(snapshot: { available: boolean; processes: { pid: number; parentPid: number; name: string; started: string; role?: string; accountId?: string }[] }, aliases?: Record<string, string>, started?: SessionState.Started[]): SessionState.Observed[];
  startedFromStorage(text: string | null): SessionState.Started[];
  activityFromStorage(text: string | null): Record<string, { signedIn: string | null; started: string | null }>;
  stillRunning(started: SessionState.Started[], snapshot: { observedAt: string; processes: { pid: number; started: string }[] }): SessionState.Started[];
  retainSelection(id: string | null, rows: SessionState.Row[], freshObservation: boolean): string | null;
  newBranches(rows: SessionState.Observed[], seen: Set<string>): string[];
  visibleRows(rows: SessionState.Row[], filter: string, query: string, collapsed?: string[]): (SessionState.Row & { contextOnly: boolean; expanded: boolean })[];
};
export = SessionState;
