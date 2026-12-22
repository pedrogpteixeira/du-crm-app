import type { BrokerCalendarKind } from './repsol-broker-settings.model';
import type { BrokerJobCounts, BrokerJobState, BrokerPeriod, BrokerRunKind, BrokerRunMode, BrokerRunState } from './repsol-broker.model';

export interface BrokerHistoryFilters {
  kind?: BrokerRunKind; mode?: BrokerRunMode; status?: Exclude<BrokerRunState, 'unknown'>;
  period?: string; from?: string; until?: string; limit?: number; before?: string;
}
export interface BrokerCursorPage<T> { items: T[]; nextBefore: string | null; }
export interface BrokerHistoryRun {
  id: string; provider: 'repsol'; kind: BrokerRunKind; mode: BrokerRunMode;
  calendarKind?: BrokerCalendarKind | null; calendarOccurrenceAt?: string | null;
  manualScope?: 'regular' | 'full' | 'periods' | null; periods: BrokerPeriod[];
  requestedBy?: string; createdAt: string; updatedAt: string; finishedAt?: string | null;
}
export interface BrokerRunSummary { run: BrokerHistoryRun; counts: BrokerJobCounts; status: BrokerRunState; totalJobs: number; }
export type BrokerPublicationPolicy = 'not-published' | 'not-recorded' | 'legacy-apply' | 'recommendation-only';
export interface BrokerSimulationAvailability { availability: 'not-ready' | 'not-generated' | 'available' | 'expired'; count: number | null; expiresAt: string | null; }
export interface BrokerPeriodDetail {
  id: string; period: BrokerPeriod; status: BrokerJobState; mode: BrokerRunMode; attempts: number;
  startedAt?: string; finishedAt?: string; failureCode?: string; durationMs: number | null;
  rows: number | null; matched: number | null; recommended: number | null; simulation: BrokerSimulationAvailability;
  publicationPolicy: BrokerPublicationPolicy; latestSaved: number | null; datesProposed: number | null;
}
export interface BrokerRunMetrics {
  basis: 'completed-report-observations-not-unique-contracts';
  coverage: Record<'completed' | 'export' | 'normalization' | 'matching' | 'recommendation' | 'publication' | 'recommendationOnly' | 'legacyApply', number>;
  totals: Record<'rows' | 'bytes' | 'rowsWithWarnings' | 'matched' | 'unmatched' | 'duplicate' | 'matchedWithWarnings' | 'recommended' | 'sameState' | 'differentState' | 'reviewRequired' | 'rowsWithDateWarnings' | 'latestSaved' | 'datesProposed' | 'legacyDatesUpdated', number>;
}
export interface BrokerRunDetail extends BrokerRunSummary {
  version: 1; generatedAt: string; consistency: 'transaction-snapshot'; durationMs: number | null;
  metrics: BrokerRunMetrics; periods: BrokerPeriodDetail[];
}
export interface BrokerCountCode { code: string; count: number; }
export interface BrokerJobDetail {
  version: 1; generatedAt: string; durationMs: number | null; simulation: BrokerSimulationAvailability; publicationPolicy: BrokerPublicationPolicy;
  job: {
    id: string; runId: string; period: BrokerPeriod; status: BrokerJobState; mode: BrokerRunMode; attempts: number;
    createdAt: string; startedAt?: string; finishedAt?: string; failureCode?: string; serverValidatedAt?: string;
    localExport?: { rows: number; bytes: number; sha256: string };
    normalization?: { rows: number; rowsWithWarnings: number; products: Record<'luz' | 'gas' | 'dual' | 'unknown', number>; warnings: BrokerCountCode[] };
    matching?: { matched: number; unmatched: number; duplicate: number; matchedWithWarnings: number; warnings: BrokerCountCode[] };
    recommendation?: { matrixVersion: string; recommended: number; sameState: number; differentState: number; reviewRequired: number; rowsWithDateWarnings: number; byState: {state: string; count: number}[]; reviewReasons: BrokerCountCode[]; dateWarnings: BrokerCountCode[]; missingDates: {field: string; count: number}[] };
    application?: { latestSaved: number; datesUpdated: number; datesProposed?: number; updated: number; unchanged: number; review: number; stale: number; publicationMode?: 'recommendation-only' };
  };
}
export interface BrokerDateProposal { field: string; current: string | null; sourceDate: string | null; sourceLocalDateTime: string | null; sourceKind?: string; action: string; reason: string; }
export interface BrokerDecisionSnapshot {
  idRegisto: string; contractId: string | null; status: string; ruleId: string | null; currentState: string | null; recommendedState: string | null; matrixVersion: string;
  broker: { product: {value: string | null}; estado: {value: string | null}; electricity: {value: string | null}; gas: {value: string | null}; dataEstado: string | null };
  cancellation: { motivoAnulacao: string; motivoAnulacaoOutras: string } | null;
  dates: BrokerDateProposal[]; matchingWarnings: string[]; normalizationWarnings: {code: string; field: string}[]; reviewReasons: string[]; dateWarnings: {code: string; field?: string}[];
}
export interface BrokerSimulationPage { availability: 'available'; items: BrokerDecisionSnapshot[]; nextAfter: string | null; }
export interface BrokerAuditEvent { id: string; contractId: string; idRegisto: string; createdAt: string; requestedBy?: string; kind: string; before: BrokerDecisionSnapshot | null; after: BrokerDecisionSnapshot; }
