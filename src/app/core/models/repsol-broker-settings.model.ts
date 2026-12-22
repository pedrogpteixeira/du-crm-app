import type { BrokerPeriod } from './repsol-broker.model';
import type { BrokerHistoryRun } from './repsol-broker-history.model';

export type BrokerCalendarKind = 'daily' | 'weekly' | 'monthly';
export interface BrokerCalendarSettings {
  daily: { enabled: boolean; time: string };
  weekly: { enabled: boolean; dayOfWeek: number; time: string };
  monthly: { enabled: boolean; dayOfMonth: number; time: string };
  minimumExportIntervalSeconds: number;
}
export type BrokerCalendarPatch = { [K in BrokerCalendarKind]?: Partial<BrokerCalendarSettings[K]> } & { minimumExportIntervalSeconds?: number };

export interface BrokerSettingsValues {
  scheduleV2?: BrokerCalendarSettings;
  timezone: 'Europe/Lisbon'; mode: 'preview';
  regularSync: { enabled: boolean; lookbackDays: 90; intervalMinutes: number };
  fullSync: { enabled: boolean; frequency: 'weekly' | 'monthly'; dayOfWeek: number; dayOfMonth: number; time: string };
}
export interface BrokerSettings extends BrokerSettingsValues {
  _id: 'repsol-broker'; revision: number; updatedAt: string | null; updatedBy: string | null;
}
export interface BrokerSettingsCapabilities {
  calendarV2Supported?: boolean; calendarExecutionReady?: boolean;
  dailyLookbackDays?: number; weeklyLookbackDays?: number;
  minimumExportIntervalSeconds?: number; maximumExportIntervalSeconds?: number;
  scheduledPublicationSupported?: boolean; fullHistoryConfigured?: boolean;
  applySupported: boolean; contractWritesSupported: boolean; manualApplyPurpose: string;
  manualPublicationAllScopes?: boolean; manualApplySupported: boolean; manualApplyMaxMatches: number; minIntervalMinutes: number; maxIntervalMinutes: number;
}
export interface BrokerSettingsResponse { settings: BrokerSettings; capabilities: BrokerSettingsCapabilities; }
export interface BrokerSettingsPatch {
  revision: number;
  scheduleV2?: BrokerCalendarPatch;
  regularSync?: Partial<Omit<BrokerSettingsValues['regularSync'], 'lookbackDays'>>;
  fullSync?: Partial<BrokerSettingsValues['fullSync']>;
}
export interface BrokerSettingsUpdate extends BrokerSettingsResponse { changed: boolean; }
export interface BrokerManualRequest {
  requestId: string; scope: 'regular' | 'full' | 'periods'; mode: 'export-only' | 'apply'; periods?: BrokerPeriod[];
}
export interface BrokerManualResponse { created: boolean; run: BrokerHistoryRun; }
export interface BrokerSettingsAudit {
  revision: number; changedAt: string; changedBy: string; previous: BrokerSettingsValues; next: BrokerSettingsValues;
}
export interface BrokerSettingsAuditPage { items: BrokerSettingsAudit[]; nextBeforeRevision: number | null; }
