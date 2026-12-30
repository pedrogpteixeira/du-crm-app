import { LoadingSkeleton } from '../../../shared/components/loading-skeleton/loading-skeleton';
import { ContractFilterStateService } from '../../../core/services/contract-filter-state';
import { ContractTableHeader } from '../../../shared/components/contract-table-header/contract-table-header';
import { ContractTableSettings } from '../../../shared/components/contract-table-settings/contract-table-settings';
import { ContractTableCell } from '../../../shared/components/contract-table-cell/contract-table-cell';
import { ContractTableHost } from '../../../core/utils/contract-table-host';
import { ContractTableStateService } from '../../../core/services/contract-table-state';
import { ContractTableCustomizationModal } from '../../../shared/components/contract-table-customization-modal/contract-table-customization-modal';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';

import { PreferencesService } from '../../../core/services/preferences';
import {
  IBERDROLA_CONTRACT_STATUSES,
  IberdrolaContractList,
  IberdrolaContractService,
  IberdrolaContractStatus,
} from '../../../core/services/iberdrola-contract';
import { getVisibleContractStatuses } from '../../../core/utils/contract-list-filters';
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
  ContractExportSelection,
} from '../../../core/utils/contract-export';
import { ContractFilterSummaryComponent } from '../../../shared/components/contract-filter-summary/contract-filter-summary';
import { ContractListFiltersComponent } from '../../../shared/components/contract-list-filters/contract-list-filters';
import { ContractExportModalComponent } from '../../../shared/components/contract-export-modal/contract-export-modal';
import { ContractBulkUpdateModalComponent } from '../../../shared/components/contract-bulk-update-modal/contract-bulk-update-modal';

@Component({
  selector: 'app-iberdrola-contracts',
  providers: [ContractTableStateService, ContractFilterStateService],
  imports: [
    LoadingSkeleton, ContractTableCell, ContractTableHeader, ContractTableCustomizationModal, ContractTableSettings,
    CommonModule,
    RouterLink,
    FormsModule,
    ContractListFiltersComponent, ContractFilterSummaryComponent,
    ContractExportModalComponent,
    ContractBulkUpdateModalComponent,
  ],
  templateUrl: './iberdrola-contracts.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './iberdrola-contracts.scss',
})
export class IberdrolaContracts extends ContractTableHost<IberdrolaContractList> implements OnInit {
  readonly tableProvider = 'iberdrola' as const;
  readonly tableSupplierLabel = 'Iberdrola';
  protected override get tableLegacyService() { return this.iberdrolaContractService; }
  protected override get tableSelection() { return this.exportSelection; }
  private readonly iberdrolaContractService = inject(IberdrolaContractService);
  private readonly preferencesService = inject(PreferencesService);

  readonly exportSelection = new ContractExportSelection();
  bulkUpdateModalOpen = false;
  bulkUpdateNeedsRefresh = false;


  get appliedFilters(): { status: string[] } { return { status: this.catalogueStatuses }; }
  protected override revealFilterEditor(): void { this.showFilters = true; }
  protected override get filterEditorOpen(): boolean { return this.showFilters; }

  showFilters = false;

  get isLoading(): boolean {
    return this.viewMode === 'table' ? this.isLoadingTable : this.isLoadingKanban;
  }

  viewMode: 'table' | 'kanban' = this.preferencesService.getContractsDefaultView();
  readonly statuses: IberdrolaContractStatus[] = [...IBERDROLA_CONTRACT_STATUSES];

  readonly formatListDate = formatContractListDate;

  ngOnInit(): void {
    this.initializeTable();
    this.loadContracts();

    this.socketService
      .listenIberdrolaContractCreated()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.handleSocketContract(event, true));

    this.socketService
      .listenIberdrolaContractUpdated()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.handleSocketContract(event, false));
  }

  protected override loadKanbanContracts(showLoading = true): void {
    if (!this.prepareKanbanFilters()) return;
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

    this.iberdrolaContractService
      .getIberdrolaContracts(userId, {
        offset: 5,
        filters: this.buildApiFilters(),
        ...this.kanbanQuerySort,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (requestId === this.loadRequestId) {
            this.isLoadingKanban = false;
          }
        }),
      )
      .subscribe({
        next: (response) => {
          if (requestId !== this.loadRequestId) {
            return;
          }

          if (!this.acceptKanbanSort(response)) return;
          this.replaceWithResponse(response);
        },
        error: (error) => {
          if (requestId !== this.loadRequestId) {
            return;
          }

          if (this.handleKanbanSortError(error) || this.handleCatalogueFilterError(error)) return;

          this.resetLoadedContracts();
          this.errorMessage =
            error?.error?.message || 'Não foi possível carregar os contratos Iberdrola.';
        },
      });
  }

  loadMore(status: IberdrolaContractStatus): void {
    const user = this.auth.getCurrentUser() as { id?: string; _id?: string } | null;
    const userId = user?.id ?? user?._id;
    const column = this.paginationByStatus[status];
    const requestId = this.loadRequestId;

    if (this.kanbanSyncPending || !this.contractFiltersUsable || this.viewMode !== 'kanban' || !this.visibleStatuses.includes(status) || !userId || !column?.hasMore || !column.nextOffset || column.isLoading) {
      return;
    }

    this.paginationByStatus = {
      ...this.paginationByStatus,
      [status]: { ...column, isLoading: true },
    };

    this.iberdrolaContractService
      .getIberdrolaContracts(userId, {
        offset: column.nextOffset,
        estado: status,
        filters: this.buildApiFilters(),
        ...this.kanbanQuerySort,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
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

          if (!this.acceptKanbanSort(response)) return;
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

          if (this.handleKanbanSortError(error) || this.handleCatalogueFilterError(error)) return;

          this.errorMessage = error?.error?.message || 'Não foi possível carregar mais contratos.';
        },
      });
  }

  getStatusClass(status: IberdrolaContractStatus): string {
    const classes: Record<IberdrolaContractStatus, string> = {
      'Pedido de Contratação': 'status-contract-request',
      'Pedido de Simulação': 'status-simulation',
      'Pendente Validação Comercial': 'status-commercial-validation',
      'Pedido SMS (RGPD)': 'status-rgpd',
      'Pedido VTV': 'status-vtv',
      'Pendente SMS "Cond Contratuais"': 'status-contractual-sms',
      'Não Conformidade': 'status-non-compliance',
      'Pendente Docs': 'status-docs',
      'Documentos Enviados': 'status-docs-sent',
      BackOffice: 'status-backoffice',
      Controle: 'status-control',
      'Pedido de Fornecimento': 'status-supply-request',
      'Em fornecimento': 'status-supply',
      Ativo: 'status-active',
      'Parcialmente Baixa': 'status-partial-low',
      Cancelado: 'status-cancelled',
      Baixa: 'status-low',
    };

    return classes[status];
  }

  hasActiveFilters(): boolean {
    return this.activeFilterCount > 0;
  }

  get activeFilterCount(): number {
    return this.catalogueFilterCount;
  }

  get hasMoreInAnyState(): boolean {
    return this.viewMode === 'table'
      ? this.tableHasMore
      : hasAnyMoreContracts(this.paginationByStatus);
  }

  toggleFilters(): void {
    this.showFilters = !this.showFilters;
    if (this.showFilters) this.loadFilterEntityOptions();
  }

  hasMoreForStatus(status: IberdrolaContractStatus): boolean {
    return this.paginationByStatus[status]?.hasMore ?? false;
  }

  isLoadingStatus(status: IberdrolaContractStatus): boolean {
    return this.paginationByStatus[status]?.isLoading ?? false;
  }

  get visibleStatuses(): readonly IberdrolaContractStatus[] {
    return getVisibleContractStatuses(this.statuses, this.appliedFilters.status);
  }

  getContractsByStatus(status: IberdrolaContractStatus): IberdrolaContractList[] {
    return this.contractsByStatus[status] ?? [];
  }

  get canBulkUpdateContracts(): boolean {
    return this.auth.roleIncludes(['Super Admin', 'DU']);
  }

  openBulkUpdateModal(): void {
    if (!this.contractFiltersUsable || !this.canBulkUpdateContracts || this.viewMode !== 'table') {
      return;
    }

    this.bulkUpdateNeedsRefresh = false;
    this.bulkUpdateModalOpen = true;
  }

  protected override closeInvalidFilterActions(): void {
    super.closeInvalidFilterActions();
    this.bulkUpdateModalOpen = false;
    this.bulkUpdateNeedsRefresh = false;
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
    return this.catalogueApiFilters;
  }

  protected override buildApiFilters(): ContractApiFilters {
    return this.catalogueApiFilters;
  }

  private replaceWithResponse(response: ContractKanbanResponse<IberdrolaContractList>): void {
    this.totalContracts = Number.isFinite(response.total) ? Math.max(0, response.total) : 0;

    const contractsByStatus: Record<string, IberdrolaContractList[]> = {};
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

  private handleSocketContract(
    event: ContractListSocketPayload,
    isCreated: boolean,
  ): void {
    const contractId = event.contractId?.trim();

    if (!contractId) {
      return;
    }

    if (this.handleLegacyTableSocket(event)) return;
    if (!this.contractFiltersUsable) return;


    if (this.hasActiveFilters()) {
      this.scheduleKanbanSync();
      return;
    }

    let existing: IberdrolaContractList | undefined;

    Object.values(this.contractsByStatus).some((contracts) => {
      existing = contracts.find((contract) => contract.id === contractId);
      return Boolean(existing);
    });

    const nextStatus = String(event.estado ?? existing?.estado ?? '') as IberdrolaContractStatus;

    if (!nextStatus || !this.statuses.includes(nextStatus)) {
      return;
    }

    if (isCreated && !existing) {
      this.totalContracts += 1;
    }

    const updatedContract: IberdrolaContractList = mergeContractListSocketPayload(
      existing,
      event,
      nextStatus,
    );

    const nextColumns: Record<string, IberdrolaContractList[]> = {};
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
