import type { Report, ProcessInfo } from './model';
import { relevantProcesses, type ObservedProcess } from './process-tree';

export interface LiveSnapshot {
  observedAt: string;
  available: boolean;
  processes: ObservedProcess[];
}

// Parent context and descendants stay labelled; neither becomes an inferred account/session.
export function liveSnapshot(report: Report): LiveSnapshot {
  return {
    observedAt: report.collectedAt,
    available: report.processObservation === 'available',
    processes: report.processObservation === 'available' ? relevantProcesses(report.processes) : []
  };
}
