export interface Installation {
  product: 'code' | 'desktop';
  path: string;
  kind: string;
  version: string;
}
export interface ProcessInfo { pid: number; parentPid: number; name: string; started: string }
export interface PathHint { label: string; path: string; state: 'present' | 'missing' | 'unavailable' | 'link-skipped' }
export interface Risk { code: string; severity: 'info' | 'warning'; message: string }
export interface Report {
  schemaVersion: 1;
  collectedAt: string;
  platform: string;
  osVersion: string;
  authentication: 'unknown';
  installations: Installation[];
  processes: ProcessInfo[];
  processObservation: 'available' | 'unavailable';
  paths: PathHint[];
  environment: { name: string; present: boolean }[];
  dotnet: string[];
  risks: Risk[];
  limitations: string[];
}
