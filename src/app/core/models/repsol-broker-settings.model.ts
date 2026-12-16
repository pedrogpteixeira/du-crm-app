import type { BrokerPeriod } from './repsol-broker.model';
import type { BrokerHistoryRun } from './repsol-broker-history.model';

export interface BrokerSettingsValues {
  timezone: 'Europe/Lisbon'; mode: 'preview';
  regularSync: { enabled: boolean; lookbackDays: 90; intervalMinutes: number };
  fullSync: { enabled: boolean; frequency: 'weekly' | 'monthly'; dayOfWeek: number; dayOfMonth: number; time: string };
}
export interface BrokerSettings extends BrokerSettingsValues {
  _id: 'repsol-broker'; revision: number; updatedAt: string | null; updatedBy: string | null;
}
export interface BrokerSettingsCapabilities {
  scheduledPublicationSupported?: boolean; fullHistoryConfigured?: boolean;
  applySupported: boolean; contractWritesSupported: boolean; manualApplyPurpose: string;
  manualPublicationAllScopes?: boolean; manualApplySupported: boolean; manualApplyMaxMatches: number; minIntervalMinutes: number; maxIntervalMinutes: number;
}
export interface BrokerSettingsResponse { settings: BrokerSettings; capabilities: BrokerSettingsCapabilities; }
export interface BrokerSettingsPatch {
  revision: number;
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
