import type {
  BackupCostClassEstimate,
  BackupCostEstimate,
  BackupHealth,
  BackupProtectionStatus,
  BackupRunSummary,
  BackupStorage,
  BackupStorageBreakdown,
} from '../models/admin-backup.model';

export type BackupStatusTone = 'success' | 'warning' | 'danger' | 'pending' | 'neutral' | 'info';

function validNumber(value: number | null | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

function validDate(value: string | null | undefined): string | undefined {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : undefined;
}

/** Keep the public R2 API contract compatible with older frontend fields. */
export function normalizeBackupRun<T extends BackupRunSummary>(run: T): T & { completedAt: string | null; durationMs: number | null } {
  const started = validDate(run.startedAt);
  const completed = validDate(run.finishedAt) ?? validDate(run.completedAt);
  const duration = validNumber(run.durationMs);
  const elapsed = started && completed ? Date.parse(completed) - Date.parse(started) : undefined;
  return {
    ...run,
    completedAt: completed ?? null,
    durationMs: duration ?? validNumber(elapsed) ?? null,
  };
}

export function normalizeBackupHealth(health: BackupHealth): BackupHealth {
  return health.r2?.latest
    ? { ...health, r2: { ...health.r2, latest: normalizeBackupRun(health.r2.latest) } }
    : health;
}

export function normalizeBackupStorage(storage: BackupStorage): BackupStorage {
  const classes: BackupStorageBreakdown[] = [
    { storageClass: 'Standard', bytes: validNumber(storage.standardBytes) },
    { storageClass: 'Infrequent Access', bytes: validNumber(storage.infrequentAccessBytes) },
    { storageClass: 'Classe desconhecida', bytes: validNumber(storage.unknownClassBytes) },
  ].filter(item => item.bytes != null && item.bytes > 0);
  return {
    ...storage,
    totalBytes: validNumber(storage.totalBytes) ?? validNumber(storage.bytes) ?? null,
    totalObjects: validNumber(storage.totalObjects) ?? validNumber(storage.objects) ?? null,
    classes: storage.classes?.length ? storage.classes : classes,
  };
}

/** A partial measurement is never presented as a complete monthly bill. */
export function normalizeBackupCost(cost: BackupCostEstimate): BackupCostEstimate {
  const breakdown = cost.classBreakdown;
  const rates = cost.rateUsdPerGbMonth;
  const classes: BackupCostClassEstimate[] = [
    { storageClass: 'Standard', gb: validNumber(breakdown?.standardGb), pricePerGbMonth: validNumber(rates?.standard) },
    { storageClass: 'Infrequent Access', gb: validNumber(breakdown?.infrequentAccessGb), pricePerGbMonth: validNumber(rates?.infrequentAccess) },
    { storageClass: 'Classe desconhecida', gb: validNumber(breakdown?.unknownGb) },
  ].filter(item => item.gb != null && item.gb > 0);
  // A null gross estimate from the current API is authoritative: do not fall back
  // to a legacy value that might incorrectly suggest a full estimate.
  const monthly = 'estimatedMonthlyGrossUsd' in cost
    ? validNumber(cost.estimatedMonthlyGrossUsd)
    : validNumber(cost.monthlyUsd) ?? validNumber(cost.estimatedMonthlyUsd);
  return {
    ...cost,
    monthlyUsd: monthly ?? null,
    lowerBoundMonthlyGrossUsd: validNumber(cost.lowerBoundMonthlyGrossUsd) ?? null,
    classes: cost.classes?.length ? cost.classes : classes,
  };
}

export function backupMonthlyCost(cost: BackupCostEstimate | null): number | null {
  if (!cost || cost.complete === false || cost.partial === true) return null;
  return validNumber(cost.monthlyUsd) ?? null;
}

export function backupLowerBoundCost(cost: BackupCostEstimate | null): number | null {
  if (!cost || backupMonthlyCost(cost) != null) return null;
  return validNumber(cost.lowerBoundMonthlyGrossUsd) ?? null;
}

function normalizedStatus(status: BackupProtectionStatus | null | undefined): string {
  return String(status ?? 'unknown').trim().replace(/([a-z])([A-Z])/g, '$1_$2')
    .toLowerCase().replace(/[- ]+/g, '_');
}

const labels: Record<string, string> = {
  protected: 'Protegido',
  healthy: 'Protegido',
  ok: 'Protegido',
  current: 'Atual',
  attention: 'Atenção necessária',
  warning: 'Atenção necessária',
  critical: 'Falha crítica',
  degraded: 'Proteção insuficiente',
  unverified: 'Restauro por validar',
  available: 'Monitorização ativa',
  unavailable: 'Indisponível',
  overdue: 'Backup em atraso',
  failed: 'Falhado',
  failure: 'Falhado',
  error: 'Erro de monitorização',
  pending_upgrade: 'Configuração pendente',
  pending_configuration: 'Configuração pendente',
  pending: 'Configuração pendente',
  not_integrated: 'Configuração pendente',
  completed: 'Concluído',
  complete: 'Concluído',
  success: 'Concluído',
  partial: 'Parcial',
  running: 'Em execução',
  in_progress: 'Em execução',
  queued: 'Em espera',
  cancelled: 'Cancelado',
  canceled: 'Cancelado',
  unknown: 'Desconhecido',
};

export function backupStatusLabel(status: BackupProtectionStatus | null | undefined): string {
  const key = normalizedStatus(status);
  return Object.prototype.hasOwnProperty.call(labels, key) ? labels[key] : 'Desconhecido';
}

export function backupSnapshotStatusLabel(status: BackupProtectionStatus | null | undefined): string {
  return normalizedStatus(status) === 'pending' ? 'Em espera' : backupStatusLabel(status);
}

export function backupStatusTone(status: BackupProtectionStatus | null | undefined): BackupStatusTone {
  const normalized = normalizedStatus(status);
  if (['protected', 'healthy', 'ok', 'current', 'completed', 'complete', 'success'].includes(normalized))
    return 'success';
  if (['attention', 'warning', 'partial', 'unverified', 'cancelled', 'canceled'].includes(normalized))
    return 'warning';
  if (['critical', 'degraded', 'overdue', 'unavailable', 'failed', 'failure', 'error'].includes(normalized))
    return 'danger';
  if (['pending_upgrade', 'pending_configuration', 'pending', 'not_integrated'].includes(normalized))
    return 'pending';
  if (['available', 'running', 'in_progress', 'queued'].includes(normalized)) return 'info';
  return 'neutral';
}
