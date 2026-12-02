import { MEO_CANCELLATION_REASONS } from '../../../core/constants/contract-cancellation-reasons';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { Auth } from '../../../core/services/auth';
import { PreferencesService } from '../../../core/services/preferences';
import { MeoEnergiasContractSocketEvent, SocketService } from '../../../core/services/socket';
import {
  MEO_ENERGIAS_CONTRACT_STATUSES,
  MeoEnergiasContractList,
  MeoEnergiasContractService,
  MeoEnergiasContractStatus,
} from '../../../core/services/meo-energias-contract';
import {
  ContractFilterFieldDefinition,
  EnergyContractFilters,
  buildContractApiFiltersFromDefinitions,
  cloneContractFilters,
  countActiveContractFilters,
  getVisibleContractStatuses,
  buildEnergyContractFilterFields,
  createEnergyContractFilters,
} from '../../../core/utils/contract-list-filters';
import {
  ContractApiFilters,
  formatContractListDate,
  mergeContractListSocketPayload,
  ContractKanbanColumnState,
  ContractKanbanResponse,
  hasAnyMoreContracts,
  mergeContractsById,
  prependContractById,
} from '../../../core/utils/contract-kanban';
import { ContractTableResponse } from '../../../core/utils/contract-table';
import {
  buildContractExportFilters,
  ContractExportSelection,
} from '../../../core/utils/contract-export';
import { ContractListFiltersComponent } from '../../../shared/components/contract-list-filters/contract-list-filters';
import { ContractExportModalComponent } from '../../../shared/components/contract-export-modal/contract-export-modal';
import { ContractBulkUpdateModalComponent } from '../../../shared/components/contract-bulk-update-modal/contract-bulk-update-modal';

@Component({
  selector: 'app-meo-energias-contracts',
  imports: [
    CommonModule,
    RouterLink,
    FormsModule,
    ContractListFiltersComponent,
    ContractExportModalComponent,
    ContractBulkUpdateModalComponent,
  ],
  templateUrl: './meo-energias-contracts.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './meo-energias-contracts.scss',
})
export class MeoEnergiasContracts implements OnInit {
  private readonly meoEnergiasContractService = inject(MeoEnergiasContractService);
  private readonly socketService = inject(SocketService);
  private readonly preferencesService = inject(PreferencesService);
  private readonly auth = inject(Auth);
  private readonly destroyRef = inject(DestroyRef);
  private loadRequestId = 0;

  readonly exportSelection = new ContractExportSelection();
  bulkUpdateModalOpen = false;
  bulkUpdateNeedsRefresh = false;

  contracts: MeoEnergiasContractList[] = [];
  filteredContracts: MeoEnergiasContractList[] = [];
  contractsByStatus: Record<string, MeoEnergiasContractList[]> = {};
  paginationByStatus: Record<string, ContractKanbanColumnState> = {};

  filters: EnergyContractFilters = createEnergyContractFilters();
  appliedFilters: EnergyContractFilters = cloneContractFilters(this.filters);

  filterFields: ContractFilterFieldDefinition[] = [];

  totalContracts = 0;
  tableOffset = 0;
  tableLimit = 0;
  tableHasMore = false;
  tableNextOffset: number | null = null;

  showFilters = false;
  isLoadingTable = false;
  isLoadingKanban = false;
  isLoadingMore = false;
  errorMessage = '';

  get isLoading(): boolean {
    return this.viewMode === 'table' ? this.isLoadingTable : this.isLoadingKanban;
  }

  viewMode: 'table' | 'kanban' = this.preferencesService.getContractsDefaultView();
  readonly statuses: MeoEnergiasContractStatus[] = [
    ...MEO_ENERGIAS_CONTRACT_STATUSES.filter(
      (status) => !(['Ativo', 'Baixa', 'Anulado'] as MeoEnergiasContractStatus[]).includes(status),
    ),
    'Ativo',
    'Baixa',
    'Anulado',
  ];

  readonly formatListDate = formatContractListDate;

  ngOnInit(): void {
    this.refreshFilterFields();
    this.loadContracts();

    this.socketService
      .listenMeoEnergiasContractCreated()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.handleSocketContract(event, true));

    this.socketService
      .listenMeoEnergiasContractUpdated()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.handleSocketContract(event, false));
  }

  loadContracts(showLoading = true): void {
    if (this.viewMode === 'table') {
      this.isLoadingKanban = false;
      this.loadTableContracts(showLoading);
      return;
    }

    this.isLoadingTable = false;
    this.isLoadingMore = false;
    this.loadKanbanContracts(showLoading);
  }

  private loadTableContracts(showLoading = true): void {
    const currentUser = this.auth.getCurrentUser() as { id?: string; _id?: string } | null;
    const userId = currentUser?.id ?? currentUser?._id;

    if (!userId) {
      this.resetLoadedContracts();
      this.errorMessage = 'Não foi possível identificar o utilizador autenticado.';
      return;
    }

    const requestId = ++this.loadRequestId;
    this.resetLoadedContracts();

    if (showLoading) {
      this.isLoadingTable = true;
    }

    this.errorMessage = '';

    this.meoEnergiasContractService
      .getTableContracts(userId, {
        offset: 0,
        estado: this.appliedFilters.status,
        filters: this.buildApiFilters(),
      })
      .pipe(
        finalize(() => {
          if (showLoading && requestId === this.loadRequestId) {
            this.isLoadingTable = false;
          }
        }),
      )
      .subscribe({
        next: (response) => {
          if (requestId !== this.loadRequestId || this.viewMode !== 'table') {
            return;
          }

          this.replaceWithTableResponse(response);

        },
        error: (error) => {
          if (requestId !== this.loadRequestId || this.viewMode !== 'table') {
            return;
          }

          this.resetLoadedContracts();
          this.errorMessage =
            error?.error?.message || 'Não foi possível carregar os contratos MEO Energias.';
        },
      });
  }

  loadMoreTable(): void {
    const currentUser = this.auth.getCurrentUser() as { id?: string; _id?: string } | null;
    const userId = currentUser?.id ?? currentUser?._id;
    const nextOffset = this.tableNextOffset;
    const requestId = this.loadRequestId;

    if (
      !userId ||
      !this.tableHasMore ||
      nextOffset === null ||
      this.isLoadingMore ||
      this.viewMode !== 'table'
    ) {
      return;
    }

    this.isLoadingMore = true;
    this.errorMessage = '';

    this.meoEnergiasContractService
      .getTableContracts(userId, {
        offset: nextOffset,
        estado: this.appliedFilters.status,
        filters: this.buildApiFilters(),
      })
      .pipe(
        finalize(() => {
          if (requestId === this.loadRequestId) {
            this.isLoadingMore = false;
          }
        }),
      )
      .subscribe({
        next: (response) => {
          if (requestId !== this.loadRequestId || this.viewMode !== 'table') {
            return;
          }

          this.replaceWithTableResponse(response, true);
        },
        error: (error) => {
          if (requestId !== this.loadRequestId || this.viewMode !== 'table') {
            return;
          }

          this.errorMessage = error?.error?.message || 'Não foi possível carregar mais contratos.';
        },
      });
  }

  private loadKanbanContracts(showLoading = true): void {
    const currentUser = this.auth.getCurrentUser() as { id?: string; _id?: string } | null;
    const userId = currentUser?.id ?? currentUser?._id;

    if (!userId) {
      this.resetLoadedContracts();
      this.errorMessage = 'Não foi possível identificar o utilizador autenticado.';
      return;
    }

    const requestId = ++this.loadRequestId;
    this.resetLoadedContracts();

    if (showLoading) {
      this.isLoadingKanban = true;
    }

    this.errorMessage = '';

    this.meoEnergiasContractService
      .getMeoEnergiasContracts(userId, {
        offset: 5,
        estado: this.appliedFilters.status,
        filters: this.buildApiFilters(),
      })
      .pipe(
        finalize(() => {
          if (showLoading && requestId === this.loadRequestId) {
            this.isLoadingKanban = false;
          }
        }),
      )
      .subscribe({
        next: (response) => {
          if (requestId !== this.loadRequestId) {
            return;
          }

          this.replaceWithResponse(response);
        },
        error: (error) => {
          if (requestId !== this.loadRequestId) {
            return;
          }

          this.resetLoadedContracts();
          this.errorMessage =
            error?.error?.message || 'Não foi possível carregar os contratos MEO Energias.';
        },
      });
  }

  loadMore(status: MeoEnergiasContractStatus): void {
    const user = this.auth.getCurrentUser() as { id?: string; _id?: string } | null;
    const userId = user?.id ?? user?._id;
    const column = this.paginationByStatus[status];
    const requestId = this.loadRequestId;

    if (!userId || !column?.hasMore || !column.nextOffset || column.isLoading) {
      return;
    }

    this.paginationByStatus = {
      ...this.paginationByStatus,
      [status]: { ...column, isLoading: true },
    };

    this.meoEnergiasContractService
      .getMeoEnergiasContracts(userId, {
        offset: column.nextOffset,
        estado: status,
        filters: this.buildApiFilters(),
      })
      .pipe(
        finalize(() => {
          if (requestId !== this.loadRequestId) {
            return;
          }

          const latest = this.paginationByStatus[status];
          if (latest) {
            this.paginationByStatus = {
              ...this.paginationByStatus,
              [status]: { ...latest, isLoading: false },
            };
          }
        }),
      )
      .subscribe({
        next: (response) => {
          if (requestId !== this.loadRequestId) {
            return;
          }

          const state = response.states.find((item) => item.estado === status);

          if (!state) {
            this.paginationByStatus = {
              ...this.paginationByStatus,
              [status]: { hasMore: false, nextOffset: null, isLoading: false },
            };
            return;
          }

          this.contractsByStatus = {
            ...this.contractsByStatus,
            [status]: mergeContractsById(
              this.contractsByStatus[status] ?? [],
              state.contracts ?? [],
            ),
          };
          this.paginationByStatus = {
            ...this.paginationByStatus,
            [status]: {
              hasMore: state.hasMore,
              nextOffset: state.nextOffset,
              isLoading: false,
            },
          };

          this.syncFlatContracts();
        },
        error: (error) => {
          if (requestId !== this.loadRequestId) {
            return;
          }

          this.errorMessage = error?.error?.message || 'Não foi possível carregar mais contratos.';
        },
      });
  }

  getStatusClass(status: MeoEnergiasContractStatus): string {
    const classes: Record<MeoEnergiasContractStatus, string> = {
      'Pedido de Chamada': 'status-call-request',
      'Em validação': 'status-validation',
      'Não Conformidade': 'status-non-compliance',
      'Pendente Docs': 'status-docs',
      'Documentos Enviados': 'status-docs-sent',
      'Registo MEO': 'status-meo-registration',
      Anulado: 'status-cancelled',
      Ativo: 'status-active',
      Baixa: 'status-low',
    };

    return classes[status];
  }

  setViewMode(mode: 'table' | 'kanban'): void {
    if (this.viewMode === mode) {
      return;
    }

    this.viewMode = mode;
    this.loadContracts();
  }

  applyFilters(): void {
    this.appliedFilters = cloneContractFilters(this.filters);
    this.exportSelection.clear();
    this.loadContracts();
  }

  clearFilters(): void {
    this.filters = createEnergyContractFilters();
    this.appliedFilters = cloneContractFilters(this.filters);
    this.exportSelection.clear();
    this.loadContracts();
  }

  hasActiveFilters(): boolean {
    return this.activeFilterCount > 0;
  }

  get activeFilterCount(): number {
    return countActiveContractFilters(this.appliedFilters);
  }

  get hasMoreInAnyState(): boolean {
    return this.viewMode === 'table'
      ? this.tableHasMore
      : hasAnyMoreContracts(this.paginationByStatus);
  }

  toggleFilters(): void {
    this.showFilters = !this.showFilters;
  }

  hasMoreForStatus(status: MeoEnergiasContractStatus): boolean {
    return this.paginationByStatus[status]?.hasMore ?? false;
  }

  isLoadingStatus(status: MeoEnergiasContractStatus): boolean {
    return this.paginationByStatus[status]?.isLoading ?? false;
  }

  get visibleStatuses(): readonly MeoEnergiasContractStatus[] {
    return getVisibleContractStatuses(this.statuses, this.appliedFilters.status);
  }

  getContractsByStatus(status: MeoEnergiasContractStatus): MeoEnergiasContractList[] {
    return this.contractsByStatus[status] ?? [];
  }

  get canBulkUpdateContracts(): boolean {
    return this.auth.roleIncludes(['Super Admin', 'DU']);
  }

  openBulkUpdateModal(): void {
    if (!this.canBulkUpdateContracts || this.viewMode !== 'table') {
      return;
    }

    this.bulkUpdateNeedsRefresh = false;
    this.bulkUpdateModalOpen = true;
  }

  markBulkUpdateCompleted(): void {
    this.bulkUpdateNeedsRefresh = true;
  }

  closeBulkUpdateModal(): void {
    this.bulkUpdateModalOpen = false;

    if (!this.bulkUpdateNeedsRefresh) {
      return;
    }

    this.bulkUpdateNeedsRefresh = false;
    this.exportSelection.clear();
    this.loadContracts();
  }

  getExportFilters(): ContractApiFilters {
    return buildContractExportFilters(this.buildApiFilters(), this.appliedFilters.status);
  }

  private buildApiFilters(): ContractApiFilters {
    return buildContractApiFiltersFromDefinitions({
      ...this.appliedFilters,
      product: this.appliedFilters.product === 'Luz' ? 'Luz' : '',
      cancellationReasons: this.appliedFilters.cancellationReasons.filter(reason =>
        (MEO_CANCELLATION_REASONS as readonly string[]).includes(reason)),
    }, this.filterFields);
  }

  private replaceWithTableResponse(
    response: ContractTableResponse<MeoEnergiasContractList>,
    append = false,
  ): void {
    this.totalContracts = Number.isFinite(response.total) ? Math.max(0, response.total) : 0;
    this.tableOffset = Number.isFinite(response.offset) ? Math.max(0, response.offset) : 0;
    this.tableLimit = Number.isFinite(response.limit) ? Math.max(0, response.limit) : 0;
    this.tableHasMore = response.hasMore === true;
    this.tableNextOffset = response.nextOffset ?? null;

    const incomingContracts = response.contracts ?? [];
    this.contracts = append
      ? mergeContractsById(this.contracts, incomingContracts)
      : [...incomingContracts];
    this.filteredContracts = this.contracts;
  }

  private replaceWithResponse(response: ContractKanbanResponse<MeoEnergiasContractList>): void {
    this.totalContracts = Number.isFinite(response.total) ? Math.max(0, response.total) : 0;

    const contractsByStatus: Record<string, MeoEnergiasContractList[]> = {};
    const paginationByStatus: Record<string, ContractKanbanColumnState> = {};

    this.statuses.forEach((status) => {
      contractsByStatus[status] = [];
      paginationByStatus[status] = { hasMore: false, nextOffset: null, isLoading: false };
    });

    (response.states ?? []).forEach((state) => {
      contractsByStatus[state.estado] = mergeContractsById([], state.contracts ?? []);
      paginationByStatus[state.estado] = {
        hasMore: state.hasMore,
        nextOffset: state.nextOffset,
        isLoading: false,
      };
    });

    this.contractsByStatus = contractsByStatus;
    this.paginationByStatus = paginationByStatus;
    this.syncFlatContracts();
  }

  private syncFlatContracts(): void {
    const knownStatuses = new Set<string>(this.statuses);
    const ordered = this.statuses.flatMap((status) => this.contractsByStatus[status] ?? []);
    const additional = Object.entries(this.contractsByStatus)
      .filter(([status]) => !knownStatuses.has(status))
      .flatMap(([, contracts]) => contracts);

    this.contracts = mergeContractsById([], [...ordered, ...additional]);
    this.filteredContracts = this.contracts;
  }

  private resetLoadedContracts(): void {
    this.totalContracts = 0;
    this.contracts = [];
    this.filteredContracts = [];
    this.contractsByStatus = {};
    this.paginationByStatus = {};
    this.tableOffset = 0;
    this.tableLimit = 0;
    this.tableHasMore = false;
    this.tableNextOffset = null;
    this.isLoadingMore = false;
  }

  private refreshFilterFields(): void {
    const context = {
      segments: [],
      products: ['Luz'],
      users: [],
    };

    const removed = new Set(['cui', 'gasLevel', 'gasContracting', 'cuiActivationFrom', 'cuiActivationTo', 'cuiDeactivationFrom', 'cuiDeactivationTo']);
    this.filterFields = buildEnergyContractFilterFields(context, { includeSocialTariff: true })
      .filter(field => !removed.has(field.key))
      .map(field => field.key === 'cancellationReasons'
        ? { ...field, options: MEO_CANCELLATION_REASONS.map(value => ({ value, label: value })) }
        : field);
  }

  private handleSocketContract(
    event: MeoEnergiasContractSocketEvent,
    isCreated: boolean,
  ): void {
    const contractId = event.contractId?.trim();

    if (!contractId) {
      return;
    }

    const previous = this.contracts.find(contract => contract.id === contractId);
    // Older socket payloads may omit the historical flag, including when a responsible user is assigned.
    if (this.hasActiveFilters() || (event.unassignedHistoricalUser === undefined && (!previous || previous.unassignedHistoricalUser === true))) {
      if (this.viewMode === 'table') {
        this.loadTableContracts(false);
      } else {
        this.loadKanbanContracts(false);
      }

      return;
    }

    if (this.viewMode === 'table') {
      const existing = this.contracts.find((contract) => contract.id === contractId);
      const nextStatus = String(event.estado ?? existing?.estado ?? '') as MeoEnergiasContractStatus;

      if (!nextStatus || !this.statuses.includes(nextStatus)) {
        return;
      }

      const updatedContract: MeoEnergiasContractList = this.mergeHistoricalSocketPayload(
        existing,
        event,
        nextStatus,
      );

      if (isCreated && !existing) {
        this.totalContracts += 1;
      }

      this.contracts = prependContractById(this.contracts, updatedContract);
      this.filteredContracts = this.contracts;
      return;
    }

    let existing: MeoEnergiasContractList | undefined;

    Object.values(this.contractsByStatus).some((contracts) => {
      existing = contracts.find((contract) => contract.id === contractId);
      return Boolean(existing);
    });

    const nextStatus = String(event.estado ?? existing?.estado ?? '') as MeoEnergiasContractStatus;

    if (!nextStatus || !this.statuses.includes(nextStatus)) {
      return;
    }

    if (isCreated && !existing) {
      this.totalContracts += 1;
    }

    const updatedContract: MeoEnergiasContractList = this.mergeHistoricalSocketPayload(
      existing,
      event,
      nextStatus,
    );

    const nextColumns: Record<string, MeoEnergiasContractList[]> = {};
    Object.entries(this.contractsByStatus).forEach(([columnStatus, contracts]) => {
      nextColumns[columnStatus] = contracts.filter((contract) => contract.id !== contractId);
    });

    nextColumns[nextStatus] = prependContractById(nextColumns[nextStatus] ?? [], updatedContract);

    this.contractsByStatus = nextColumns;
    this.syncFlatContracts();
  }

  private mergeHistoricalSocketPayload(existing: MeoEnergiasContractList | undefined,
    event: MeoEnergiasContractSocketEvent, estado: MeoEnergiasContractStatus): MeoEnergiasContractList {
    return {
      ...mergeContractListSocketPayload(existing, event, estado),
      unassignedHistoricalUser: event.unassignedHistoricalUser ?? existing?.unassignedHistoricalUser,
      historicalAssigneeName: event.historicalAssigneeName ?? existing?.historicalAssigneeName,
    };
  }

  getValue(value: string | number | null | undefined): string | number {
    if (value === null || value === undefined || value === '') {
      return '—';
    }

    return value;
  }
}
