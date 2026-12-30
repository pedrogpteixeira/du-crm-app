import { ContractExportSelection } from '../../../core/utils/contract-export';
import { ContractExportModalComponent } from '../../../shared/components/contract-export-modal/contract-export-modal';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton/loading-skeleton';
import { ContractTableHeader } from '../../../shared/components/contract-table-header/contract-table-header';
import { ContractTableSettings } from '../../../shared/components/contract-table-settings/contract-table-settings';
import { ContractTableCell } from '../../../shared/components/contract-table-cell/contract-table-cell';
import { ContractTableHost } from '../../../core/utils/contract-table-host';
import { ContractFilterStateService } from '../../../core/services/contract-filter-state';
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
  PORTULOGOS_B2B_CONTRACT_STATUSES,
  PortulogosB2BContractList,
  PortulogosB2BContractService,
  PortulogosB2BContractStatus,
} from '../../../core/services/portulogos-b2b-contract';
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
import { ContractFilterSummaryComponent } from '../../../shared/components/contract-filter-summary/contract-filter-summary';
import { ContractListFiltersComponent } from '../../../shared/components/contract-list-filters/contract-list-filters';

@Component({
  selector: 'app-portulogos-b2b-contracts',
  providers: [ContractTableStateService, ContractFilterStateService],
  imports: [
    ContractExportModalComponent, LoadingSkeleton, ContractTableCell, ContractTableHeader, ContractTableCustomizationModal, ContractTableSettings, CommonModule, RouterLink, FormsModule, ContractListFiltersComponent, ContractFilterSummaryComponent],
  templateUrl: './portulogos-b2b-contracts.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './portulogos-b2b-contracts.scss',
})
export class PortulogosB2BContracts extends ContractTableHost<PortulogosB2BContractList> implements OnInit {
  readonly exportSelection = new ContractExportSelection();
  protected override get tableSelection() { return this.exportSelection; }

  getExportFilters(): ContractApiFilters { return this.catalogueApiFilters; }

  readonly tableProvider = 'portulogos-b2b' as const;
  readonly tableSupplierLabel = 'Portulogos B2B';
  protected override get tableLegacyService() { return this.portulogosB2BContractService; }
  private readonly portulogosB2BContractService = inject(PortulogosB2BContractService);
  private readonly preferencesService = inject(PreferencesService);


  get appliedFilters(): { status: string[] } { return { status: this.catalogueStatuses }; }
  protected override revealFilterEditor(): void { this.showFilters = true; }
  protected override get filterEditorOpen(): boolean { return this.showFilters; }



  showFilters = false;

  get isLoading(): boolean {
    return this.viewMode === 'table' ? this.isLoadingTable : this.isLoadingKanban;
  }

  viewMode: 'table' | 'kanban' = this.preferencesService.getContractsDefaultView();
  readonly statuses: PortulogosB2BContractStatus[] = [...PORTULOGOS_B2B_CONTRACT_STATUSES];

  readonly formatListDate = formatContractListDate;

  ngOnInit(): void {
    this.initializeTable();
    this.loadContracts();

    this.socketService
      .listenPortulogosB2BContractCreated()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.handleSocketContract(event, true));

    this.socketService
      .listenPortulogosB2BContractUpdated()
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

    this.portulogosB2BContractService
      .getPortulogosB2BContracts(userId, {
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
            error?.error?.message || 'Não foi possível carregar os contratos Portulogos B2B.';
        },
      });
  }

  loadMore(status: PortulogosB2BContractStatus): void {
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

    this.portulogosB2BContractService
      .getPortulogosB2BContracts(userId, {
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

  getStatusClass(status: PortulogosB2BContractStatus): string {
    const classes: Record<PortulogosB2BContractStatus, string> = {
      'Pedido de Contratação': 'status-call-request',
      'Pedido de Proposta': 'status-validation',
      'Pendente Docs': 'status-docs',
      'Documentos Enviados': 'status-docs-sent',
      'Não Conformidade': 'status-non-compliance',
      'Pendente Assinatura': 'status-signature',
      'Registo Plataforma Portulogos': 'status-rpe-access',
      Cancelado: 'status-cancelled',
      Ativo: 'status-active',
      'Parcialmente Baixa': 'status-partial-low',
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

  hasMoreForStatus(status: PortulogosB2BContractStatus): boolean {
    return this.paginationByStatus[status]?.hasMore ?? false;
  }

  isLoadingStatus(status: PortulogosB2BContractStatus): boolean {
    return this.paginationByStatus[status]?.isLoading ?? false;
  }

  get visibleStatuses(): readonly PortulogosB2BContractStatus[] {
    return getVisibleContractStatuses(this.statuses, this.appliedFilters.status);
  }

  getContractsByStatus(status: PortulogosB2BContractStatus): PortulogosB2BContractList[] {
    return this.contractsByStatus[status] ?? [];
  }

  protected override buildApiFilters(): ContractApiFilters {
    return this.catalogueApiFilters;
  }

  private replaceWithResponse(response: ContractKanbanResponse<PortulogosB2BContractList>): void {
    this.totalContracts = Number.isFinite(response.total) ? Math.max(0, response.total) : 0;

    const contractsByStatus: Record<string, PortulogosB2BContractList[]> = {};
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

  private handleSocketContract(event: ContractListSocketPayload, isCreated: boolean): void {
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

    let existing: PortulogosB2BContractList | undefined;

    Object.values(this.contractsByStatus).some((contracts) => {
      existing = contracts.find((contract) => contract.id === contractId);
      return Boolean(existing);
    });

    const nextStatus = String(
      event.estado ?? existing?.estado ?? '',
    ) as PortulogosB2BContractStatus;

    if (!nextStatus || !this.statuses.includes(nextStatus)) {
      return;
    }

    if (isCreated && !existing) {
      this.totalContracts += 1;
    }

    const updatedContract: PortulogosB2BContractList = mergeContractListSocketPayload(
      existing,
      event,
      nextStatus,
    );

    const nextColumns: Record<string, PortulogosB2BContractList[]> = {};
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
