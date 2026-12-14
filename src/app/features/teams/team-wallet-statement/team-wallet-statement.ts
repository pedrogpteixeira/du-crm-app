import { LoadingSkeleton } from '../../../shared/components/loading-skeleton/loading-skeleton';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Subject, auditTime, catchError, distinctUntilChanged, filter, map, of, startWith, switchMap, tap, timer } from 'rxjs';

import type { TeamWalletMovementQuery, TeamWalletStatement, WalletMovement, WalletMovementType } from '../../../core/models/team-wallet.model';
import { SocketService } from '../../../core/services/socket';
import { AutoChargebackSummary } from '../../autos/auto-chargeback-summary/auto-chargeback-summary';
import { TeamWalletService } from '../../../core/services/team-wallet';
import { teamWalletDateRange } from '../../../core/utils/team-wallet-dates';
import { walletMovementLabel, walletProviderLabel, walletProviderOptions, walletMoney, walletDate, walletAutoRoute, walletContractRoute, walletChargebackInfo, walletDateSourceLabel, walletNeedsRefresh, WALLET_MOVEMENT_TYPES } from './team-wallet-statement.utils';

type StatementState =
  | { kind: 'loading' }
  | { kind: 'ready'; statement: TeamWalletStatement }
  | { kind: 'error'; message: string; retryable: boolean };

type WalletFilters = { fromDay: string; toDay: string; type: WalletMovementType | ''; provider: string; search: string };
const emptyFilters = (): WalletFilters => ({ fromDay: '', toDay: '', type: '', provider: '', search: '' });

@Component({
  selector: 'app-team-wallet-statement',
  imports: [LoadingSkeleton, RouterLink, AutoChargebackSummary],
  templateUrl: './team-wallet-statement.html',
  styleUrl: './team-wallet-statement.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TeamWalletStatementPage implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly walletService = inject(TeamWalletService);
  private readonly socket = inject(SocketService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly reload$ = new Subject<{ delay: number; preserveView?: boolean }>();
  readonly refreshing = signal(false);

  readonly expandedMovementId = signal<string | null>(null);
  readonly autoRoute = walletAutoRoute;
  readonly contractRoute = walletContractRoute;
  readonly chargebackInfo = walletChargebackInfo;
  readonly dateSourceLabel = walletDateSourceLabel;
  readonly teamId = signal('');
  readonly teamName = signal('');
  readonly registrationNumber = signal<number | undefined>(undefined);
  readonly state = signal<StatementState>({ kind: 'loading' });
  readonly historicalSummary = signal<Pick<TeamWalletStatement, 'walletBalance' | 'historyTotals'> | null>(null);
  readonly filters = signal<WalletFilters>(emptyFilters());
  readonly page = signal(1);
  readonly limit = signal(50);
  readonly filterError = signal('');
  readonly observedProviders = signal<string[]>([]);
  readonly providerOptions = computed(() => walletProviderOptions([...this.observedProviders(), this.filters().provider]));
  readonly hasFilters = computed(() => Object.values(this.filters()).some(value => value.trim() !== ''));
  readonly movementTypes = WALLET_MOVEMENT_TYPES;
  readonly movementLabel = walletMovementLabel;
  readonly providerLabel = walletProviderLabel;
  readonly money = walletMoney;
  readonly date = walletDate;

  ngOnInit(): void {
    this.route.paramMap.pipe(
      map(params => params.get('id')?.trim() ?? ''),
      distinctUntilChanged(),
      tap(id => {
        this.teamId.set(id);
        this.refreshing.set(false);
        this.expandedMovementId.set(null);
        this.teamName.set('');
        this.historicalSummary.set(null);
        this.registrationNumber.set(undefined);
        this.filters.set(emptyFilters());
        this.filterError.set('');
        this.observedProviders.set([]);
        this.page.set(1);
      }),
      switchMap(id => this.reload$.pipe(
        startWith({ delay: 0, preserveView: false }),
        switchMap(({ delay, preserveView }) => {
          const keepView = !!preserveView && this.state().kind === 'ready';
          this.refreshing.set(keepView);
          if (!keepView) this.state.set({ kind: 'loading' });
          if (!id) return of<StatementState>({ kind: 'error', message: 'Equipa não identificada.', retryable: false });
          let query: TeamWalletMovementQuery;
          try {
            query = this.buildQuery();
            this.filterError.set('');
          } catch (error) {
            const message = error instanceof Error ? error.message : 'Intervalo de datas inválido.';
            this.filterError.set(message);
            return of<StatementState>({ kind: 'error', message, retryable: false });
          }
          // Changing a filter immediately cancels obsolete requests, including pending search debounce.
          return (delay ? timer(delay) : of(0)).pipe(
            switchMap(() => this.walletService.getMovements(id, query)),
            // A payment/history correction may remove the current last page.
            // Recover once, using the API total rather than the visible items.
            switchMap(statement => {
              const last = this.pageCount(statement);
              return (query.page ?? 1) > last && statement.items.length === 0
                ? this.walletService.getMovements(id, { ...query, page: last })
                : of(statement);
            }),
            map((statement): StatementState => ({ kind: 'ready', statement })),
            catchError((error: unknown) => of(this.errorState(error))),
          );
        }),
      )),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(state => {
      this.refreshing.set(false);
      if (state.kind === 'ready') {
        const statement = state.statement;
        if (!statement.items.some(item => item.id === this.expandedMovementId())) this.expandedMovementId.set(null);
        this.teamName.set(statement.teamName);
        this.historicalSummary.set({ walletBalance: statement.walletBalance, historyTotals: statement.historyTotals });
        this.registrationNumber.set(statement.registrationNumber);
        this.page.set(statement.page);
        this.limit.set(statement.limit);
        this.observedProviders.update(previous => [...new Set([...previous, ...statement.items.flatMap(item => item.provider ? [item.provider] : [])])]);
      }
      if (state.kind === 'error' && !state.retryable && !this.filterError()) {
        this.historicalSummary.set(null);
        this.teamName.set('');
        this.registrationNumber.set(undefined);
      }
      this.state.set(state);
    });

    // Filter before coalescing so unrelated events cannot hide a wallet invalidation.
    this.socket.listenTeamsInvalidated().pipe(
      filter(walletNeedsRefresh),
      auditTime(150),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      if (this.teamId() && !this.filterError()) this.reload$.next({ delay: 0, preserveView: true });
    });
  }

  toggleMovement(item: WalletMovement): void {
    const view = this.state();
    if (view.kind !== 'ready' || !view.statement.items.some(row => row.id === item.id)) return;
    this.expandedMovementId.update(id => id === item.id ? null : item.id);
  }

  reload(): void {
    const view = this.state();
    if (view.kind !== 'loading' && !this.refreshing() && (view.kind !== 'error' || view.retryable)) {
      this.reload$.next({ delay: 0, preserveView: true });
    }
  }

  setFilter<K extends keyof WalletFilters>(key: K, value: WalletFilters[K]): void {
    if (this.filters()[key] === value) return;
    this.expandedMovementId.set(null);
    this.filters.update(filters => ({ ...filters, [key]: value }));
    this.page.set(1);
    this.reload$.next({ delay: key === 'search' ? 300 : 0 });
  }

  clearFilters(): void {
    this.expandedMovementId.set(null);
    this.filters.set(emptyFilters());
    this.page.set(1);
    this.reload$.next({ delay: 0 });
  }

  setLimit(value: number): void {
    if (this.refreshing() || ![25, 50, 100].includes(value) || this.limit() === value) return;
    this.expandedMovementId.set(null);
    this.limit.set(value);
    this.page.set(1);
    this.reload$.next({ delay: 0 });
  }

  goToPage(page: number): void {
    const view = this.state();
    if (this.refreshing() || view.kind !== 'ready' || !Number.isSafeInteger(page) || page < 1 || page > this.pageCount(view.statement) || page === view.statement.page) return;
    this.expandedMovementId.set(null);
    this.page.set(page);
    this.reload$.next({ delay: 0 });
  }

  pageCount(statement: TeamWalletStatement): number {
    return Math.max(1, Math.ceil(statement.total / statement.limit));
  }

  firstItem(statement: TeamWalletStatement): number {
    return statement.items.length ? (statement.page - 1) * statement.limit + 1 : 0;
  }

  lastItem(statement: TeamWalletStatement): number {
    return statement.items.length ? Math.min(statement.total, this.firstItem(statement) + statement.items.length - 1) : 0;
  }

  private buildQuery(): TeamWalletMovementQuery {
    const filters = this.filters();
    return {
      page: this.page(), limit: this.limit(),
      ...teamWalletDateRange(filters.fromDay, filters.toDay),
      ...(filters.type ? { type: filters.type } : {}),
      ...(filters.provider.trim() ? { provider: filters.provider.trim() } : {}),
      ...(filters.search.trim() ? { search: filters.search.trim() } : {}),
    };
  }

  private errorState(error: unknown): StatementState {
    if (error instanceof HttpErrorResponse) {
      if (error.status === 401 || error.status === 403) {
        return { kind: 'error', message: 'Não tem permissão para consultar esta conta corrente.', retryable: false };
      }
      if (error.status === 404) {
        return { kind: 'error', message: 'A equipa não foi encontrada.', retryable: false };
      }
    }
    return { kind: 'error', message: 'Não foi possível carregar a conta corrente. Tente novamente.', retryable: true };
  }
}
