import {
  backupLowerBoundCost,
  backupMonthlyCost,
  backupSnapshotStatusLabel,
  backupStatusLabel,
  backupStatusTone,
  normalizeBackupCost,
  normalizeBackupRun,
  normalizeBackupStorage,
} from './admin-backup';

describe('Backup monitoring presentation', () => {
  it('keeps absent or invalid completion data unknown; supports zero durations', () => {
    expect(normalizeBackupRun({ startedAt: '2026-12-24T20:00:00Z' }).durationMs).toBeNull();
    expect(normalizeBackupRun({ startedAt: '2026-12-24T20:00:00Z', finishedAt: 'bad' }).completedAt).toBeNull();
    expect(normalizeBackupRun({ startedAt: '2026-12-24T20:01:00Z', finishedAt: '2026-12-24T20:00:00Z' }).durationMs).toBeNull();
    expect(normalizeBackupRun({ startedAt: '2026-12-24T20:00:00Z', completedAt: '2026-12-24T20:00:00Z' }).durationMs).toBe(0);
    expect(normalizeBackupRun({ durationMs: 125 }).durationMs).toBe(125);
  });
  it('recognizes empty storage as a measured bucket and leaves unknown measurements null', () => {
    const empty = normalizeBackupStorage({ bytes: 0, objects: 0, complete: true });
    expect(empty.totalBytes).toBe(0);
    expect(empty.totalObjects).toBe(0);
    expect(normalizeBackupStorage({}).totalObjects).toBeNull();
    expect(normalizeBackupStorage({ totalBytes: 25, totalObjects: 1 }).totalBytes).toBe(25);
    expect(normalizeBackupStorage({ bytes: 128, unknownClassBytes: 128, complete: false }).classes?.[0].storageClass).toBe('Classe desconhecida');
  });
  it('distinguishes a partial price bound from an actual gross estimate, including zero', () => {
    const partial = normalizeBackupCost({
      complete: false, estimatedMonthlyGrossUsd: null, monthlyUsd: 99,
      lowerBoundMonthlyGrossUsd: 0.04, classBreakdown: { unknownGb: 4 },
    });
    expect(backupMonthlyCost(partial)).toBeNull();
    expect(backupLowerBoundCost(partial)).toBe(0.04);
    expect(partial.classes?.[0].pricePerGbMonth).toBeUndefined();
    const empty = normalizeBackupCost({ complete: true, estimatedMonthlyGrossUsd: 0, lowerBoundMonthlyGrossUsd: 0 });
    expect(backupMonthlyCost(empty)).toBe(0);
    expect(backupLowerBoundCost(empty)).toBeNull();
    expect(backupMonthlyCost(normalizeBackupCost({ estimatedMonthlyUsd: 0.024 }))).toBe(0.024);
    expect(backupMonthlyCost(normalizeBackupCost({ partial: true, monthlyUsd: 0.024 }))).toBeNull();
  });
  it('translates operational states and never labels monitor availability as protection', () => {
    expect(backupStatusLabel('available')).toBe('Monitorização ativa');
    expect(backupStatusTone('available')).toBe('info');
    expect(backupStatusLabel('degraded')).toBe('Proteção insuficiente');
    expect(backupStatusTone('degraded')).toBe('danger');
    expect(backupStatusLabel('unverified')).toBe('Restauro por validar');
    expect(backupStatusTone('unverified')).toBe('warning');
    expect(backupSnapshotStatusLabel('inProgress')).toBe('Em execução');
    expect(backupSnapshotStatusLabel('pending')).toBe('Em espera');
    expect(backupStatusLabel('completed')).toBe('Concluído');
    expect(backupStatusTone('overdue')).toBe('danger');
    expect(backupStatusLabel('unavailable')).toBe('Indisponível');
  });
});
