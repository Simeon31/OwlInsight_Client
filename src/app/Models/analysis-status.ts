/** Lifecycle of an analysis; the English and Java services use the same statuses. */
export type AnalysisStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export function isFinished(status: AnalysisStatus): boolean {
  return status === 'COMPLETED' || status === 'FAILED';
}
