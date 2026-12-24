import { LoadingSkeleton } from '../../../shared/components/loading-skeleton/loading-skeleton';
import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import {
  AtlasSnapshot,
  BackupAtlasStatus,
  BackupCostEstimate,
  BackupHealth,
  BackupHealthAlert,
  BackupOverview,
  BackupProtectionStatus,
  BackupRunDetail,
  BackupRunSummary,
  BackupStorage,
} from '../../../core/models/admin-backup.model';
import { AdminBackupService } from '../../../core/services/admin-backup';
import {
  backupLowerBoundCost,
  backupMonthlyCost,
  backupSnapshotStatusLabel,
  backupStatusLabel,
  backupStatusTone,
  type BackupStatusTone,
} from '../../../core/utils/admin-backup';

type BackupSection = 'overview' | 'atlas' | 'storage' | 'cost' | 'history';

@Component({
  selector: 'app-backups',
  standalone: true,
  imports: [LoadingSkeleton, CommonModule],
  templateUrl: './backups.html',
  styleUrl: './backups.scss',
})
export class Backups implements OnInit {
  private readonly backupService = inject(AdminBackupService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);

  overview: BackupOverview | null = null;
  health: BackupHealth | null = null;
  atlas: BackupAtlasStatus | null = null;
  storage: BackupStorage | null = null;
  cost: BackupCostEstimate | null = null;
  history: BackupRunSummary[] = [];

  selectedRun: BackupRunDetail | null = null;
  selectedRunId: string | null = null;
  detailLoading = false;
  detailError = '';

  readonly loading: Record<BackupSection, boolean> = {
    overview: false,
    atlas: false,
    storage: false,
    cost: false,
    history: false,
  };

  readonly errors: Record<BackupSection, string> = {
    overview: '',
    atlas: '',
    storage: '',
    cost: '',
    history: '',
  };

  private backdropPointerId: number | null = null;

  ngOnInit(): void {
    this.refreshAll(false);
  }

  get isRefreshing(): boolean {
    return Object.values(this.loading).some(Boolean);
  }

  get monitoringHealth(): BackupHealth | null {
    return this.health ?? this.overview?.health ?? null;
  }

  get overallStatus(): BackupProtectionStatus {
    return this.monitoringHealth?.status ?? this.overview?.status ?? 'unknown';
  }

  get r2Status(): BackupProtectionStatus {
    return (
      this.monitoringHealth?.r2?.status ??
      this.overview?.r2?.status ??
      this.overview?.latest?.status ??
      'unknown'
    );
  }

  get atlasStatus(): BackupProtectionStatus {
    if (this.errors.atlas) return 'unavailable';
    return (
      this.atlas?.status ??
      this.monitoringHealth?.atlas?.status ??
      this.overview?.atlas?.status ??
      this.overview?.mongoAtlas?.status ??
      'unknown'
    );
  }

  get latestRun(): BackupRunSummary | null {
    return this.overview?.latest ?? this.monitoringHealth?.r2?.latest ?? this.history[0] ?? null;
  }

  get alertItems(): Array<BackupHealthAlert | string> {
    return this.monitoringHealth?.alerts ?? [];
  }

  get latestR2Date(): string | null {
    const run = this.latestRun;
    return run?.completedAt ?? run?.createdAt ?? run?.startedAt ?? null;
  }

  get atlasLatestSnapshot(): AtlasSnapshot | null {
    return this.atlas?.latest ?? this.atlas?.snapshots?.[0] ?? null;
  }

  get hasStorageData(): boolean {
    return (
      this.storage != null &&
      (this.storage.totalBytes != null ||
        this.storage.totalObjects != null ||
        !!this.storage.classes?.length)
    );
  }

  get monthlyCost(): number | null {
    return backupMonthlyCost(this.cost);
  }

  get lowerBoundCost(): number | null {
    return backupLowerBoundCost(this.cost);
  }

  readonly statusLabel = backupStatusLabel;
  readonly statusTone = backupStatusTone;
  readonly snapshotStatusLabel = backupSnapshotStatusLabel;

  refreshAll(refresh = true): void {
    this.loadOverview(refresh);
    this.loadAtlas(refresh);
    this.loadStorageAndCost(refresh);
    this.loadHistory(refresh);
  }

  loadOverview(refresh: boolean): void {
    if (this.loading.overview) return;
    this.loading.overview = true;
    this.errors.overview = '';
    let pending = 2;
    const done = () => {
      if (--pending === 0) this.loading.overview = false;
      this.cdr.markForCheck();
    };

    this.backupService
      .getOverview(refresh)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(done))
      .subscribe({
        next: (overview) => {
          this.overview = overview;
        },
        error: (error) => {
          this.overview = null;
          this.errors.overview = this.apiError(error, 'Não foi possível carregar o estado geral.');
        },
      });

    this.backupService
      .getHealth(refresh)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(done))
      .subscribe({
        next: (health) => {
          this.health = health;
        },
        error: (error) => {
          this.health = null;
          const message = this.apiError(error, 'Não foi possível carregar a monitorização de saúde.');
          this.errors.overview = this.errors.overview || message;
        },
      });
  }

  loadAtlas(refresh: boolean): void {
    if (this.loading.atlas) return;
    this.loading.atlas = true;
    this.errors.atlas = '';

    this.backupService
      .getAtlas(refresh)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.loading.atlas = false;
          this.cdr.detectChanges();
        }),
      )
      .subscribe({
        next: (atlas) => {
          this.atlas = atlas;
        },
        error: (error) => {
          this.atlas = null;
          this.errors.atlas = this.apiError(
            error,
            'Não foi possível carregar o estado do MongoDB Atlas.',
          );
        },
      });
  }

  loadStorageAndCost(refresh: boolean): void {
    if (this.loading.storage || this.loading.cost) return;
    this.loading.storage = true;
    this.loading.cost = true;
    this.errors.storage = '';
    this.errors.cost = '';

    this.backupService
      .getStorage(refresh)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.loading.storage = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (storage) => { this.storage = storage; },
        error: (error) => {
          this.storage = null;
          this.errors.storage = this.apiError(error, 'Não foi possível carregar a medição de armazenamento.');
        },
      });

    this.backupService
      .getCostEstimate(refresh)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.loading.cost = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (cost) => { this.cost = cost; },
        error: (error) => {
          this.cost = null;
          this.errors.cost = this.apiError(error, 'Não foi possível carregar a estimativa de custos.');
        },
      });
  }

  loadHistory(refresh: boolean): void {
    if (this.loading.history) return;
    this.loading.history = true;
    this.errors.history = '';

    this.backupService
      .getHistory(refresh)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.loading.history = false;
          this.cdr.detectChanges();
        }),
      )
      .subscribe({
        next: (history) => {
          this.history = history;
        },
        error: (error) => {
          this.errors.history = this.apiError(
            error,
            'Não foi possível carregar o histórico de backups.',
          );
        },
      });
  }

  openRun(run: BackupRunSummary): void {
    const runId = run.runId?.trim();
    if (!runId || this.detailLoading) return;

    this.selectedRunId = runId;
    this.selectedRun = null;
    this.detailError = '';
    this.detailLoading = true;

    this.backupService
      .getRunDetail(runId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.detailLoading = false;
          this.cdr.detectChanges();
        }),
      )
      .subscribe({
        next: (detail) => {
          this.selectedRun = detail;
        },
        error: (error) => {
          this.detailError = this.apiError(
            error,
            'Não foi possível carregar os detalhes desta execução.',
          );
        },
      });
  }

  closeRunDetail(): void {
    if (this.detailLoading) return;
    this.selectedRun = null;
    this.selectedRunId = null;
    this.detailError = '';
  }

  onBackdropPointerDown(event: PointerEvent): void {
    if (event.target === event.currentTarget) {
      this.backdropPointerId = event.pointerId;
    }
  }

  onBackdropPointerUp(event: PointerEvent): void {
    const shouldClose =
      this.backdropPointerId === event.pointerId && event.target === event.currentTarget;
    this.backdropPointerId = null;
    if (shouldClose) this.closeRunDetail();
  }

  onModalPointer(event: PointerEvent): void {
    this.backdropPointerId = null;
    event.stopPropagation();
  }

  resetBackdropPointer(): void {
    this.backdropPointerId = null;
  }

  alertMessage(alert: BackupHealthAlert | string): string {
    if (typeof alert === 'string') return alert;
    return alert.message?.trim() || alert.code?.trim() || 'Alerta de monitorização sem descrição.';
  }

  alertTone(alert: BackupHealthAlert | string): BackupStatusTone {
    if (typeof alert === 'string') return 'warning';
    return this.statusTone(alert.severity ?? 'warning');
  }

  alertSource(alert: BackupHealthAlert | string): string | null {
    return typeof alert === 'string' ? null : alert.source?.trim() || null;
  }

  formatDate(value: string | null | undefined): string {
    if (!value) return '—';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('pt-PT', {
      dateStyle: 'short',
      timeStyle: 'medium',
    }).format(date);
  }

  formatNumber(value: number | null | undefined): string {
    return value == null || !Number.isFinite(value) ? '—' : new Intl.NumberFormat('pt-PT').format(value);
  }

  formatBytes(value: number | null | undefined): string {
    if (value == null || !Number.isFinite(value) || value < 0) return '—';
    if (value === 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const index = Math.min(
      Math.floor(Math.log(value) / Math.log(1000)),
      units.length - 1,
    );
    const normalized = value / 1000 ** Math.max(index, 0);
    return `${new Intl.NumberFormat('pt-PT', { maximumFractionDigits: index > 1 ? 2 : 1 }).format(normalized)} ${units[Math.max(index, 0)]}`;
  }

  formatDuration(value: number | null | undefined): string {
    if (value == null || !Number.isFinite(value)) return '—';
    if (value < 1000) return `${Math.max(0, Math.round(value))} ms`;
    const seconds = Math.round(value / 1000);
    if (seconds < 60) return `${seconds} s`;
    const minutes = Math.floor(seconds / 60);
    const remaining = seconds % 60;
    return `${minutes} min ${remaining}s`;
  }

  formatGb(value: number | null | undefined): string {
    if (value == null || !Number.isFinite(value) || value < 0) return '—';
    return `${new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 3 }).format(value)} GB`;
  }

  formatUsd(value: number | null | undefined): string {
    if (value == null || !Number.isFinite(value)) return '—';
    return new Intl.NumberFormat('pt-PT', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    }).format(value);
  }

  describeObject(value: Record<string, unknown> | string): string {
    if (typeof value === 'string') return value;
    const message = value['message'];
    if (typeof message === 'string') return message;
    const code = value['code'];
    if (typeof code === 'string') return code;
    return 'Informação adicional disponível no registo desta execução.';
  }

  objectEntries(
    value: Record<string, unknown> | null | undefined,
  ): Array<{ key: string; value: string }> {
    if (!value) return [];
    return Object.entries(value)
      .filter(([, item]) => ['string', 'number', 'boolean'].includes(typeof item) || item === null)
      .map(([key, item]) => ({ key, value: item == null ? '—' : String(item) }));
  }

  trackRun(_index: number, run: BackupRunSummary): string {
    return run.runId ?? `${run.startedAt ?? ''}-${run.completedAt ?? ''}-${_index}`;
  }

  private apiError(error: any, fallback: string): string {
    const status = error?.status;
    if (status === 403) return 'Não tem permissões para consultar esta informação.';
    if (status === 401) return 'A sessão já não permite consultar esta informação.';
    return error?.error?.message || fallback;
  }
}
