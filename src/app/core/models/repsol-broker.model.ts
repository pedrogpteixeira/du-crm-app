import type { BrokerCalendarKind, BrokerCalendarSettings } from './repsol-broker-settings.model';

export type BrokerConnectivity = 'disabled' | 'never_seen' | 'offline' | 'online';
export type BrokerAuthentication = 'unknown' | 'authenticated' | 'required';
export type BrokerWorkerState = 'starting' | 'idle' | 'busy' | 'waiting_auth' | 'error';

/** GET /api/integrations/repsol-broker/status (administrative read). */
export interface RepsolBrokerStatus {
  workerId: string;
  provider: 'repsol';
  connectivity: BrokerConnectivity;
  online: boolean;
  state: BrokerWorkerState | null;
  authentication: BrokerAuthentication;
  lastHeartbeatAt: string | null;
  heartbeatAgeSeconds: number | null;
  lastReportedState: BrokerWorkerState | null;
  lastReportedAuthentication: BrokerAuthentication | null;
  lastReportedJobId: string | null;
  version: string | null;
  lastReportedSuccessfulExportAt: string | null;
  heartbeatIntervalSeconds: number;
  offlineAfterSeconds: number;
  serverTime: string;
}

export type BrokerJobState = 'pending' | 'running' | 'waiting_auth' | 'completed' | 'failed' | 'cancelled';
export type BrokerRunState = BrokerJobState | 'partial' | 'unknown';
export type BrokerRunKind = 'manual' | 'regular' | 'full';
export type BrokerRunMode = 'export-only' | 'preview' | 'apply';
export type BrokerJobCounts = Record<BrokerJobState, number>;
export interface BrokerPeriod { year: number; month: number; }
export interface BrokerDashboardJob {
  id: string;
  runId: string;
  period: BrokerPeriod;
  mode: BrokerRunMode;
  finishedAt: string;
  serverValidatedAt?: string | null;
  failureCode?: string | null;
}
export interface BrokerDashboardRun {
  id: string;
  kind: BrokerRunKind;
  calendarKind?: BrokerCalendarKind | null;
  calendarOccurrenceAt?: string | null;
  mode: BrokerRunMode;
  manualScope: 'regular' | 'full' | 'periods' | null;
  createdAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  counts: BrokerJobCounts;
  totalJobs: number;
  status: BrokerRunState;
}
export interface BrokerActivityDay {
  date: string;
  completed: number;
  failed: number;
  cancelled: number;
  rows: number;
  matched: number;
  recommended: number;
  differentState: number;
  datesProposed: number;
}
export interface BrokerPublishedSummary {
  basis: 'last-published-snapshot';
  total: number;
  sameState: number;
  differentState: number;
  review: number;
  withDateProposals: number;
  withDateReview: number;
  needsAttention: number;
}
export interface BrokerLiveSummary extends Omit<BrokerPublishedSummary, 'basis'> {
  basis: 'published-broker-vs-current-crm';
  supplyIdentityBasis: 'last-published-validation';
  identityReview: number;
  withDateWarnings: number;
}
export interface BrokerScheduleOccurrence {
  kind: 'regular' | 'full';
  enabled: boolean;
  mode: BrokerRunMode;
  nextCalendarAt: string | null;
  status: 'disabled' | 'scheduler-disabled' | 'publication-disabled' | 'history-unconfigured' | 'history-invalid' | 'missing-anchor' | 'calendar-forecast' | 'invalid-schedule';
}
export interface BrokerCalendarOccurrence {
  kind: BrokerCalendarKind;
  enabled: boolean;
  nextCalendarAt: string | null;
  status: BrokerScheduleOccurrence['status'];
  latest: {
    occurrenceAt: string; runId: string | null; requestedPeriods: number;
    createdJobs: number; reusedJobs: number; counts: BrokerJobCounts; missingJobs: number;
  } | null;
}
export interface BrokerQueuePacing {
  minimumExportIntervalSeconds: number;
  lastReleasedAt: string | null;
  nextClaimNotBefore: string | null;
  status: 'uninitialized' | 'cooldown' | 'eligible-by-time';
}
export interface BrokerDashboardSchedule {
  scheduleV2?: BrokerCalendarSettings;
  calendarSchedules?: BrokerCalendarOccurrence[];
  calendarExecutionReady?: boolean;
  pacing?: BrokerQueuePacing;
  schedulerEnabled: boolean;
  historyStatus: 'configured' | 'unconfigured' | 'invalid';
  timezone: string;
  revision: number;
  regularSync: { enabled: boolean; lookbackDays: number; intervalMinutes: number };
  fullSync: { enabled: boolean; frequency: 'weekly' | 'monthly'; dayOfWeek: number; dayOfMonth: number; time: string };
  schedules: BrokerScheduleOccurrence[];
  scheduledPublicationSupported: boolean;
  previewWorkerSupported: boolean;
  manualPublicationSupported: boolean;
  manualApplyMaxMatches: number;
  contractWritesSupported: boolean;
}
/** GET /dashboard, version 1. Independent reads at the time of the request. */
export interface RepsolBrokerDashboard {
  version: 1;
  generatedAt: string;
  consistency: 'independent-reads';
  worker: RepsolBrokerStatus;
  queue: {
    basis: 'all-jobs'; counts: BrokerJobCounts; oldestPendingAt: string | null;
    expiredReservations: number; previewPending: number;
    lastCompleted: BrokerDashboardJob | null; lastFailed: BrokerDashboardJob | null;
  };
  recentRuns: BrokerDashboardRun[];
  activity: { basis: 'job-finishes-not-unique-contracts'; timezone: 'UTC'; from: string; through: string; days: BrokerActivityDay[] };
  schedule: BrokerDashboardSchedule;
  recommendations: { published: BrokerPublishedSummary; live: BrokerLiveSummary };
}
