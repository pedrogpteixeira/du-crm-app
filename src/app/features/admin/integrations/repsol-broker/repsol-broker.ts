import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import type { BrokerConnectivity, BrokerWorkerState, RepsolBrokerDashboard, RepsolBrokerStatus } from '../../../../core/models/repsol-broker.model';
import { RepsolBrokerService } from '../../../../core/services/repsol-broker';
import { LoadingSkeleton } from '../../../../shared/components/loading-skeleton/loading-skeleton';

import { calendarKindLabels, calendarRuleLabel, pacingLabel, activityScale, activityTotals, durationLabel, fullFrequencyLabel, modeLabel, runKindLabel, runLabels, scheduleLabel } from './broker-dashboard-display';

@Component({
  selector: 'app-repsol-broker',
  standalone: true,
  imports: [RouterLink, LoadingSkeleton],
  templateUrl: './repsol-broker.html',
  styleUrl: './repsol-broker.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RepsolBroker implements OnInit {
  private readonly broker = inject(RepsolBrokerService);
  private readonly destroyRef = inject(DestroyRef);
  readonly dashboard = signal<RepsolBrokerDashboard | null>(null);
  readonly status = computed(() => this.dashboard()?.worker ?? null);
  readonly totals = computed(() => activityTotals(this.dashboard()?.activity.days ?? []));
  readonly chartScale = computed(() => activityScale(this.dashboard()?.activity.days ?? []));
  readonly runLabels = runLabels;
  readonly runKindLabel = runKindLabel;
  readonly modeLabel = modeLabel;
  readonly durationLabel = durationLabel;
  readonly scheduleLabel = scheduleLabel;
  readonly fullFrequencyLabel = fullFrequencyLabel;
  readonly calendarKindLabels = calendarKindLabels;
  readonly calendarRuleLabel = calendarRuleLabel;
  readonly pacingLabel = pacingLabel;
  private readonly numberFormat = new Intl.NumberFormat('pt-PT');
  number(value: number): string { return this.numberFormat.format(value); }
  period(year: number, month: number): string { return `${String(month).padStart(2, '0')}/${year}`; }
  activityDay(value: string): string { return `${value.slice(8, 10)}/${value.slice(5, 7)}`; }
  workerStateLabel(value: BrokerWorkerState | null): string {
    switch (value) {
      case 'starting': return 'A iniciar';
      case 'idle': return 'Em espera';
      case 'busy': return 'Em processamento';
      case 'waiting_auth': return 'Aguarda autenticação';
      case 'error': return 'Erro';
      default: return 'Desconhecida';
    }
  }
  readonly loading = signal(false);
  readonly error = signal('');

  ngOnInit(): void { this.refresh(); }

  refresh(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    // Do not display stale connectivity as a current status during a failed request.
    this.dashboard.set(null);
    this.broker.getDashboard().pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: (dashboard) => this.dashboard.set(dashboard),
      error: (error: HttpErrorResponse) => this.error.set(
        error.status === 403 ? 'Não tem permissão para consultar esta integração.' :
        error.status === 404 ? 'A integração não está disponível nesta versão da API.' :
        'Não foi possível consultar a integração. Tente novamente.',
      ),
    });
  }

  connectivityLabel(value: BrokerConnectivity): string {
    switch (value) {
      case 'online': return 'Online';
      case 'offline': return 'Offline';
      case 'disabled': return 'Desativado';
      case 'never_seen': return 'Sem heartbeat';
      default: return 'Desconhecido';
    }
  }

  authenticationLabel(status: RepsolBrokerStatus): string {
    if (!status.online) return 'Desconhecida';
    switch (status.authentication) {
      case 'authenticated': return 'Autenticado';
      case 'required': return 'Autenticação manual necessária';
      default: return 'Desconhecida';
    }
  }

  formatDate(value: string | null): string {
    if (!value) return '—';
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('pt-PT', {
      dateStyle: 'short', timeStyle: 'medium', timeZone: 'Europe/Lisbon',
    }).format(date) : '—';
  }
}
