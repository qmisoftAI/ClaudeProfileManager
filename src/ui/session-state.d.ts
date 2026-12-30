declare namespace SessionState {
  type AccessMode = 'read-only' | 'workspace-write' | 'isolated-debug';
  interface SecurityPreferences { toolAccess: AccessMode; network: 'off' | 'ask'; approval: 'always-ask' }
  interface Draft extends SecurityPreferences { id: string; kind: 'draft'; name: string; directory: string; color: string; createdAt: string }
  interface Observed { id: string; kind: 'observed'; name: string; executable: string; role: 'claude' | 'subprocess' | 'context'; pid: number; parentPid: number; started: string; color: string; depth: number; parentId: string | null; children: string[] }
  type Row = Draft | Observed;
}
declare const SessionState: {
  draftsFromStorage(text: string | null): SessionState.Draft[];
  aliasesFromStorage(text: string | null): Record<string, string>;
  securityPreferencesFromStorage(text: string | null): SessionState.SecurityPreferences | null;
  createDraft(name: string, directory: string, color: string, uuid: string, now: string, preferences?: { toolAccess?: SessionState.AccessMode; network?: 'off' | 'ask' }): SessionState.Draft;
  observedRows(snapshot: { available: boolean; processes: { pid: number; parentPid: number; name: string; started: string; role?: string }[] }, aliases?: Record<string, string>): SessionState.Observed[];
  retainSelection(id: string | null, rows: SessionState.Row[], freshObservation: boolean): string | null;
  visibleRows(rows: SessionState.Row[], filter: string, query: string, collapsed?: string[]): (SessionState.Row & { contextOnly: boolean; expanded: boolean })[];
};
export = SessionState;
