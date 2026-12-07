import { ContractTableHeader } from '../../../shared/components/contract-table-header/contract-table-header';
import { ContractTableSettings } from '../../../shared/components/contract-table-settings/contract-table-settings';
import { ContractTableCell } from '../../../shared/components/contract-table-cell/contract-table-cell';
import { ContractTableHost } from '../../../core/utils/contract-table-host';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, skip } from 'rxjs';
import { ContractTableService } from '../../../core/services/contract-table';
import type { ContractTableState } from '../../../core/services/contract-table-state';
import { isRepsolSvaType } from '../../../core/utils/repsol-sva';
import { ContractTableStateService } from '../../../core/services/contract-table-state';
import { ContractTableCustomizationModal } from '../../../shared/components/contract-table-customization-modal/contract-table-customization-modal';

import { PreferencesService } from '../../../core/services/preferences';
import { CONTRACT_COMPANY_IDS } from '../../../core/config/contract-company';
import {
  REPSOL_CONTRACT_STATUSES,
  RepsolContractList,
  RepsolContractService,
  RepsolContractStatus,
} from '../../../core/services/repsol-contract';
import {
  ContractFilterFieldDefinition,
  buildContractApiFiltersFromDefinitions,
  cloneContractFilters,
  countActiveContractFilters,
  getVisibleContractStatuses,
  buildEnergyContractFilterFields,
  createEnergyContractFilters,
} from '../../../core/utils/contract-list-filters';
import {
  ContractApiFilters,
  ContractListSocketPayload,
  formatContractListDate,
  mergeContractListSocketPayload,
  ContractKanbanColumnState,
  ContractKanbanResponse,
  hasAnyMoreContracts,
  mergeContractsById,
  prependContractById,
} from '../../../core/utils/contract-kanban';
import {
  buildContractExportFilters,
  ContractExportSelection,
} from '../../../core/utils/contract-export';
import { ContractListFiltersComponent } from '../../../shared/components/contract-list-filters/contract-list-filters';
import { ContractExportModalComponent } from '../../../shared/components/contract-export-modal/contract-export-modal';
import { ContractBulkUpdateModalComponent } from '../../../shared/components/contract-bulk-update-modal/contract-bulk-update-modal';

@Component({
  selector: 'app-repsol-contracts',
  imports: [
    ContractTableCell, ContractTableHeader,
    CommonModule,
    RouterLink,
    FormsModule,
    ContractListFiltersComponent,
    ContractExportModalComponent,
    ContractBulkUpdateModalComponent,
    ContractTableCustomizationModal, ContractTableSettings,
  ],
  providers: [ContractTableStateService],
  templateUrl: './repsol-contracts.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './repsol-contracts.scss',
})
export class RepsolContracts extends ContractTableHost<RepsolContractList> implements OnInit {
  readonly tableProvider = 'repsol' as const;
  readonly tableSupplierLabel = 'Repsol';
  protected override get tableLegacyService() { return this.repsolContractService; }
  protected override get tableSelection() { return this.exportSelection; }
  private readonly repsolContractService = inject(RepsolContractService);
  private readonly preferencesService = inject(PreferencesService);
  private readonly tableApiSession = inject(ContractTableService);
  readonly exportSelection = new ContractExportSelection();
  bulkUpdateModalOpen = false;
  bulkUpdateNeedsRefresh = false;


  filters = { ...createEnergyContractFilters(), tipoSVA: '' };
  appliedFilters = cloneContractFilters(this.filters);

  filterFields: ContractFilterFieldDefinition[] = [];


  showFilters = false;

  get isLoading(): boolean {
    return this.viewMode === 'table' ? this.isLoadingTable : this.isLoadingKanban;
  }

  viewMode: 'table' | 'kanban' = this.preferencesService.getContractsDefaultView();
  readonly statuses: RepsolContractStatus[] = [...REPSOL_CONTRACT_STATUSES];

  readonly formatListDate = formatContractListDate;

  ngOnInit(): void {
    this.refreshFilterFields();
    // Register before the host, so the first table query uses the fresh authorized filter definition.
    this.tableStore.state$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(state => this.refreshSvaFilter(state));
    this.tableApiSession.session$.pipe(skip(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.clearSvaFilter());
    this.initializeTable();
    this.loadContracts();

    this.socketService
      .listenRepsolContractCreated()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.handleSocketContract(event, true));

    this.socketService
      .listenRepsolContractUpdated()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.handleSocketContract(event, false));


  }

  protected override loadKanbanContracts(showLoading = true): void {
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

    this.repsolContractService
      .getRepsolContracts(userId, {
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
            error?.error?.message || 'Não foi possível carregar os contratos Repsol.';
        },
      });
  }

  loadMore(status: RepsolContractStatus): void {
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

    this.repsolContractService
      .getRepsolContracts(userId, {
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

  getStatusClass(status: RepsolContractStatus): string {
    const classes: Record<RepsolContractStatus, string> = {
      'Pedido de Chamada': 'status-call-request',
      'Em validação': 'status-validation',
      'Chamada Efetuada': 'status-call-done',
      'Pendente Assinatura Digital': 'status-signature',
      'Não Conformidade': 'status-non-compliance',
      'Pendente Docs': 'status-docs',
      'Documentos Enviados': 'status-docs-sent',
      'Processos sem DDc - A validar': 'status-validation',
      Atribuído: 'status-assigned',
      'Acesso RPE': 'status-rpe-access',
      Eswich: 'status-eswich',
      'Em curso': 'status-in-progress',
      Ativo: 'status-active',
      'Parcialmente Baixa': 'status-partial-low',
      Cancelado: 'status-cancelled',
      Baixa: 'status-low',
    };

    return classes[status];
  }

  applyFilters(): void {
    this.appliedFilters = cloneContractFilters(this.filters);
    this.exportSelection.clear();
    this.loadContracts();
  }

  clearFilters(): void {
    this.filters = { ...createEnergyContractFilters(), tipoSVA: '' };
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

  hasMoreForStatus(status: RepsolContractStatus): boolean {
    return this.paginationByStatus[status]?.hasMore ?? false;
  }

  isLoadingStatus(status: RepsolContractStatus): boolean {
    return this.paginationByStatus[status]?.isLoading ?? false;
  }

  get visibleStatuses(): readonly RepsolContractStatus[] {
    return getVisibleContractStatuses(this.statuses, this.appliedFilters.status);
  }

  getContractsByStatus(status: RepsolContractStatus): RepsolContractList[] {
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
    if (this.viewMode === 'table' && this.tableReady) this.scheduleTableSync('', true);
    else this.loadContracts();
  }

  getExportFilters(): ContractApiFilters {
    return buildContractExportFilters(this.buildApiFilters(), this.appliedFilters.status);
  }

  protected override buildApiFilters(): ContractApiFilters {
    return buildContractApiFiltersFromDefinitions(this.appliedFilters, this.filterFields);
  }

  private replaceWithResponse(response: ContractKanbanResponse<RepsolContractList>): void {
    this.totalContracts = Number.isFinite(response.total) ? Math.max(0, response.total) : 0;

    const contractsByStatus: Record<string, RepsolContractList[]> = {};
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

  override setViewMode(mode: 'table' | 'kanban'): void {
    if (mode === 'kanban' && this.viewMode !== mode) this.clearSvaFilter();
    super.setViewMode(mode);
  }

  private clearSvaFilter(): void {
    // Dropping an applied filter changes the scope of any filtered selection.
    if (this.appliedFilters.tipoSVA) this.exportSelection.clear();
    this.filters = { ...this.filters, tipoSVA: '' };
    this.appliedFilters = { ...this.appliedFilters, tipoSVA: '' };
  }

  private refreshSvaFilter(state: ContractTableState): void {
    this.refreshFilterFields();
    if (this.viewMode !== 'table' || state.status !== 'ready' || state.provider !== 'repsol') return;
    const field = state.catalogue.fields.find(item => item.key === 'tipoSVA' && item.filterable && item.type === 'enum');
    const options = (field?.options ?? []).filter(isRepsolSvaType);
    if (!field || !options.length) {
      this.clearSvaFilter();
      return;
    }
    this.filterFields = [...this.filterFields, {
      key: field.key, label: field.label, group: field.group, type: 'select',
      apiKey: field.filterKey || field.key, options: options.map(value => ({ value, label: value })),
    }];
    if (!options.some(value => value === this.filters.tipoSVA)) this.filters = { ...this.filters, tipoSVA: '' };
    if (this.appliedFilters.tipoSVA && !options.some(value => value === this.appliedFilters.tipoSVA)) {
      this.exportSelection.clear();
      this.appliedFilters = { ...this.appliedFilters, tipoSVA: '' };
    }
  }

  private refreshFilterFields(): void {
    const context = {
      segments: [],
      products: [],
      users: [],
    };

    this.filterFields = buildEnergyContractFilterFields(context, { includeSva: true });
  }

  private handleSocketContract(
    event: ContractListSocketPayload,
    isCreated: boolean,
  ): void {
    const contractId = event.contractId?.trim();

    if (!contractId) {
      return;
    }

    if (this.handleLegacyTableSocket(event)) return;
    if (this.hasActiveFilters()) {
      this.loadKanbanContracts(false);
      return;
    }

    let existing: RepsolContractList | undefined;

    Object.values(this.contractsByStatus).some((contracts) => {
      existing = contracts.find((contract) => contract.id === contractId);
      return Boolean(existing);
    });

    const nextStatus = String(event.estado ?? existing?.estado ?? '') as RepsolContractStatus;

    if (!nextStatus || !this.statuses.includes(nextStatus)) {
      return;
    }

    if (isCreated && !existing) {
      this.totalContracts += 1;
    }

    const updatedContract: RepsolContractList = mergeContractListSocketPayload(
      existing,
      event,
      nextStatus,
    );

    const nextColumns: Record<string, RepsolContractList[]> = {};
    Object.entries(this.contractsByStatus).forEach(([columnStatus, contracts]) => {
      nextColumns[columnStatus] = contracts.filter((contract) => contract.id !== contractId);
    });

    nextColumns[nextStatus] = prependContractById(nextColumns[nextStatus] ?? [], updatedContract);

    this.contractsByStatus = nextColumns;
    this.syncFlatContracts();
  }

  getValue(value: string | number | null | undefined): string | number {
    if (value === null || value === undefined || value === '') {
      return '—';
    }

    return value;
  }
}
