import { HttpErrorResponse } from '@angular/common/http';
import { Directive, DestroyRef, Injector, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, map, skip, Subscription, type Observable } from 'rxjs';
import { PreferencesService } from '../services/preferences';
import { ToastService } from '../services/toast';
import { DEFAULT_CONTRACT_SORT, contractSortFields, sameContractSort } from './contract-sort-preferences';
import type { ContractTableCatalogue, ContractTableField, ContractTableInvalidatedEvent, ContractTableRow, ProjectedContractTableResponse } from '../models/contract-table.model';
import { Auth } from '../services/auth';
import { SocketService, type ContractObservationMessageEvent } from '../services/socket';
import type { ClientContractProvider } from '../services/client';
import { ContractFilterStateService, isInvalidContractFilter } from '../services/contract-filter-state';
import { TeamService } from '../services/team';
import { UserService } from '../services/user';
import type { FilterEditorFocusRequest } from './contract-filter-presentation';
import type { ContractFilterOption } from './contract-list-filters';
import { ContractTableService } from '../services/contract-table';
import { ContractTableStateService, type ContractTableReadyState, type ContractTableState } from '../services/contract-table-state';
import { CONTRACT_COMPANY_IDS } from '../config/contract-company';
import { contractTableNeedsProjection } from './contract-table-preferences';
import { contractTableGrid, contractTableLoadedFields, formatContractTableCell, loadContractTableWindow, projectLegacyTableRow } from './contract-table-projection';
import { canReadContractTableRows, contractTableRowsNeedRevalidation, ContractTableSyncQueue, readContractTableRows, type ContractTableSyncBatch } from './contract-table-sync';
import { mergeContractsById, mergeContractListSocketPayload, prependContractById, type ContractApiFilters, type ContractListItemBase, type ContractListSocketPayload, type ContractKanbanColumnState, type ContractKanbanResponse } from './contract-kanban';
import { assertContractTableOrder, type ContractTableQuery, type ContractTableResponse, type ContractTableSort, type ContractTableOrder } from './contract-table';
import type { ContractExportSelection } from './contract-export';

/** Page-scoped table integration. The provider pages retain their filters, Kanban,
 * detail links, original templates and existing action permissions. */
@Directive()
export abstract class ContractTableHost<T extends ContractListItemBase> {
  protected readonly socketService = inject(SocketService);
  protected readonly auth = inject(Auth);
  protected readonly destroyRef = inject(DestroyRef);
  abstract readonly tableProvider: ClientContractProvider;
  abstract readonly tableSupplierLabel: string;
  protected abstract get tableLegacyService(): { getTableContracts(userId: string, query: ContractTableQuery): Observable<ContractTableResponse<T>> };
  protected get tableSelection(): ContractExportSelection | undefined { return undefined; }
  // Only original list fields, not an authorization catalogue. Vodafone uses dataAssinatura.
  protected get legacyTableFields(): readonly string[] {
    return ['id', 'nomeClienteEmpresa', 'nif', 'nomeRegistoCE',
      this.tableProvider === 'vodafone' ? 'dataAssinatura' : 'dataContrato', 'dataRegisto', 'dataAgendamento', 'estado'];
  }
  /** Only migrated pages provide this service. Legacy providers are unchanged. */
  readonly catalogueFilters = inject(ContractFilterStateService, { optional: true });
  private readonly filterInjector = inject(Injector);
  private waitingForKanbanCatalogue = false;
  private entityOptionsSession = 0;
  filterEntityOptions: Record<string, readonly ContractFilterOption[]> = {};
  filterFocusRequest?: FilterEditorFocusRequest;
  editAppliedFilter(key: string): void {
    const s = this.catalogueFilters?.snapshot;
    if (!s || s.status !== 'ready' || s.requiresApply || !s.appliedValidation.valid || (key && !s.applied.some(f => f.key === key))) return;
    const alreadyOpen = this.filterEditorOpen;
    const selection = s.applied.find(f => f.key === key);
    // Clicking an applied chip explicitly reopens that criterion if it was removed in the draft.
    if (alreadyOpen && selection && !s.draft.some(f => f.key === key)) this.catalogueFilters?.setSelection(structuredClone(selection));
    this.filterFocusRequest = { key };
    this.revealFilterEditor();
    if (!alreadyOpen) this.loadFilterEntityOptions();
  }
  protected revealFilterEditor(): void {}
  protected get filterEditorOpen(): boolean { return false; }
  protected closeInvalidFilterActions(): void { this.tableSelection?.closeModal(); }
  get contractFiltersUsable(): boolean {
    const s = this.catalogueFilters?.snapshot;
    return !s || (s.status === 'ready' && !s.requiresApply && s.appliedValidation.valid);
  }
  protected get catalogueApiFilters(): ContractApiFilters {
    const result = this.catalogueFilters?.appliedQuery;
    if (!result) throw new Error('Reveja os filtros antes de continuar.');
    return result.filters;
  }
  protected get catalogueStatuses(): string[] {
    const query = this.catalogueFilters?.appliedQuery?.filters;
    const value = query?.['estado__eq'] ?? query?.['estado__in'] ?? query?.['estado'];
    return Array.isArray(value) ? value.map(String) : typeof value === 'string' ? [value] : [];
  }
  protected get catalogueFilterCount(): number { return this.catalogueFilters?.snapshot.applied.length ?? 0; }
  protected prepareKanbanFilters(): boolean {
    const state = this.catalogueFilters;
    if (!state || this.contractFiltersUsable) { this.restoreSavedSort(state?.snapshot.catalogue); return true; }
    this.waitingForKanbanCatalogue = true;
    if (state.snapshot.status === 'idle') {
      state.load(this.tableProvider);
    }
    if (state.snapshot.status === 'loading') this.isLoadingKanban = true;
    else if (!this.contractFiltersUsable) this.revealFilterEditor();
    return false;
  }
  applyCatalogueFilters(): void {
    if (!this.contractFiltersUsable) return;
    this.waitingForKanbanCatalogue = false;
    this.tableSelection?.clear();
    this.closeInvalidFilterActions();
    if (this.viewMode === 'table' && this.tableStore.snapshot.status !== 'ready') this.tableStore.load(this.tableProvider);
    else this.loadContracts();
  }
  clearCatalogueFilters(): void {
    if (!this.catalogueFilters || !this.contractFiltersUsable) return;
    this.catalogueFilters.clearDraft();
    if (this.catalogueFilters.apply()) this.applyCatalogueFilters();
  }
  protected loadFilterEntityOptions(): void {
    const state = this.catalogueFilters;
    if (!state || state.snapshot.status !== 'ready') return;
    const session = this.entityOptionsSession;
    const accept = (key: string, rows: {id: string; name: string}[]) => {
      if (session !== this.entityOptionsSession) return;
      this.filterEntityOptions = { ...this.filterEntityOptions, [key]: rows.map(row => ({ value: row.id, label: row.name })) };
    };
    if (state.snapshot.definitions.some(d => d.filterKey === 'teamId')) {
      this.filterInjector.get(TeamService, null)?.getTeams().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({next: rows => accept('teamId', rows), error: () => {}});
    }
    if (state.snapshot.definitions.some(d => d.filterKey === 'userId')) {
      this.filterInjector.get(UserService, null)?.getAssignableUsers().pipe(takeUntilDestroyed(this.destroyRef)).subscribe({next: rows => accept('userId', rows), error: () => {}});
    }
  }
  onFilteredOperationError(error: unknown): void { this.handleCatalogueFilterError(error); }

  protected handleCatalogueFilterError(error: unknown): boolean {
    const state = this.catalogueFilters;
    if (!state) return false;
    if (isInvalidContractFilter(error)) {
      this.revealFilterEditor();
      const notice = 'A API rejeitou os filtros. Reveja a configuração e volte a aplicar.';
      if (this.viewMode === 'table') {
        state.suspend(this.tableProvider, notice, true);
        this.tableStore.load(this.tableProvider);
      } else state.reject(error);
      return true;
    }
    if (error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403)) {
      state.suspend(this.tableProvider, 'Não foi possível validar as permissões dos filtros.', true, true);
      this.revealFilterEditor();
      return this.viewMode === 'kanban';
    }
    return false;
  }
  abstract viewMode: 'table' | 'kanban';
  abstract appliedFilters: { status: string[] };
  abstract readonly statuses: readonly T['estado'][];
  abstract getStatusClass(status: T['estado']): string;
  abstract hasActiveFilters(): boolean;
  protected abstract buildApiFilters(): ContractApiFilters;
  protected abstract loadKanbanContracts(showLoading?: boolean): void;
  contracts: T[] = [];
  filteredContracts: T[] = [];
  contractsByStatus: Record<string, T[]> = {};
  paginationByStatus: Record<string, ContractKanbanColumnState> = {};
  totalContracts = 0;
  tableOffset = 0;
  tableLimit = 0;
  tableHasMore = false;
  tableNextOffset: number | null = null;
  isLoadingTable = false;
  isLoadingKanban = false;
  isLoadingMore = false;
  errorMessage = '';

  protected loadRequestId = 0;
  readonly tableStore = inject(ContractTableStateService);
  private readonly tableApi = inject(ContractTableService);
  private tableRequest?: Subscription;
  private tableRequestInFlight = false;
  private readonly tableSync = new ContractTableSyncQueue(batch => this.synchronizeTable(batch));
  get tableSyncBusy(): boolean { return this.tableSync.pending || this.tableRequestInFlight; }
  private tableLayout?: ContractTableReadyState;
  private projectionFields: readonly string[] = [];
  private projectedRows: ContractTableRow[] = [];
  private tableWindowSize = 0;
  private recoveringColumns = false;
  private recoveringSort = false;
  private tableSort: ContractTableSort | null = null;
  private readonly sortPreferences = inject(PreferencesService);
  private readonly sortToast = inject(ToastService, { optional: true });
  private savedSort: ContractTableSort | null = null;
  private storedSort: ContractTableSort = { ...DEFAULT_CONTRACT_SORT };
  private temporaryTableSort = false;
  private rejectedSort: ContractTableSort | null = null;
  sortSaving = false;
  sortPreferenceError = '';

  private get authorizedSortCatalogue(): ContractTableCatalogue | undefined {
    return this.viewMode === 'table' ? this.tableLayout?.catalogue : this.catalogueFilters?.snapshot.catalogue;
  }
  get sortOptions(): ContractTableField[] {
    return contractSortFields(this.authorizedSortCatalogue?.fields ?? []);
  }
  get currentContractSort(): ContractTableSort {
    return this.viewMode === 'table' ? this.tableSort ?? DEFAULT_CONTRACT_SORT : this.savedSort ?? DEFAULT_CONTRACT_SORT;
  }
  get persistedContractSort(): ContractTableSort { return this.storedSort; }
  protected get kanbanQuerySort(): Partial<ContractTableSort> { return this.savedSort ?? {}; }

  private restoreSavedSort(catalogue = this.authorizedSortCatalogue): void {
    this.storedSort = this.sortPreferences.getContractSort(this.tableProvider);
    const available = !!catalogue && contractSortFields(catalogue.fields).some(field => field.key === this.storedSort.orderBy);
    const rejected = !!this.rejectedSort && sameContractSort(this.rejectedSort, this.storedSort);
    this.savedSort = available && !rejected && !sameContractSort(this.storedSort, DEFAULT_CONTRACT_SORT) ? this.storedSort : null;
    if (!this.temporaryTableSort) this.tableSort = this.savedSort;
  }

  saveContractSort(sort: ContractTableSort): void {
    if (this.sortSaving || !this.sortOptions.some(field => field.key === sort.orderBy) ||
        (sort.order !== 'asc' && sort.order !== 'desc')) return;
    this.sortPreferenceError = '';
    if (sameContractSort(sort, this.storedSort)) {
      if (!this.temporaryTableSort && !this.rejectedSort && sameContractSort(sort, this.currentContractSort)) return;
      this.temporaryTableSort = false;
      this.rejectedSort = null;
      this.restoreSavedSort();
      this.loadContracts();
      return;
    }
    const owner = this.auth.getCurrentUser()?.id;
    if (!owner) return;
    this.sortSaving = true;
    this.sortPreferences.saveContractSort(this.tableProvider, sort)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => { this.sortSaving = false; }))
      .subscribe({
        next: () => {
          if (this.auth.getCurrentUser()?.id !== owner) return;
          this.temporaryTableSort = false;
          this.rejectedSort = null;
          this.recoveringSort = false;
          this.restoreSavedSort();
          this.loadContracts();
        },
        error: () => {
          if (this.auth.getCurrentUser()?.id !== owner) return;
          this.sortPreferenceError = 'Não foi possível guardar a ordenação. A anterior foi mantida.';
          this.sortToast?.error(this.sortPreferenceError);
        },
      });
  }

  protected acceptKanbanSort(response: ContractKanbanResponse<T>): boolean {
    const sort = this.savedSort;
    // The historical default is already authoritative in older responses.
    if (!sort || (response.orderBy === sort.orderBy && response.order === sort.order)) return true;
    return !this.restoreDefaultKanbanSort();
  }
  protected handleKanbanSortError(error: unknown): boolean {
    return error instanceof HttpErrorResponse && error.status === 400 &&
      (error.error?.code === 'INVALID_CONTRACT_TABLE_SORT' || error.error?.error === 'INVALID_CONTRACT_TABLE_SORT') &&
      this.restoreDefaultKanbanSort();
  }
  private restoreDefaultKanbanSort(): boolean {
    if (!this.savedSort) return false;
    this.rejectedSort = this.savedSort;
    this.savedSort = this.tableSort = null;
    this.sortPreferenceError = 'A ordenação guardada não está disponível. Foi utilizada a ordenação por atualização.';
    this.sortToast?.warning(this.sortPreferenceError);
    this.loadKanbanContracts();
    return true;
  }
  private failedAppend = false;
  private tableResponseLoaded = false;
  customizationOpen = false;
  dynamicFields: ContractTableField[] = [];
  dynamicGrid = contractTableGrid([]);
  readonly formatTableCell = formatContractTableCell;

  /** Original labels remain unchanged. Sortability always comes from the API. */
  get tableHeaders(): readonly { key: string; label: string; sortable: boolean }[] {
    if (!this.tableLayout) return [];
    if (this.customizedTable) return this.dynamicFields;
    const labels = ['ID Contrato', 'Cliente / Empresa', 'NIF', 'Nome Registo C.E.',
      this.tableProvider === 'vodafone' ? 'Data Assinatura' : 'Contrato', 'Registo', 'Agendamento', 'Estado'];
    const authorized = new Map(this.tableLayout.catalogue.fields.map(field => [field.key, field]));
    return this.legacyTableFields.map((key, index) => ({ key, label: labels[index], sortable: authorized.get(key)?.sortable === true }));
  }
  getTableSortDirection(key: string): ContractTableOrder | null {
    return this.tableSort?.orderBy === key ? this.tableSort.order : null;
  }
  toggleTableSort(key: string): void {
    if (this.viewMode !== 'table' || !this.tableHeaders.some(field => field.key === key && field.sortable === true)) return;
    const direction = this.getTableSortDirection(key);
    this.temporaryTableSort = direction !== 'asc';
    this.tableSort = this.temporaryTableSort ? { orderBy: key, order: direction === 'desc' ? 'asc' : 'desc' } : this.savedSort;
    this.recoveringSort = false;
    this.loadTableContracts(true);
  }
  private tableQuery(): ContractTableQuery {
    return { ...(!this.catalogueFilters ? { estado: this.appliedFilters.status } : {}), filters: this.buildApiFilters(), ...(this.tableSort ?? {}) };
  }

  private usesProjection(layout: ContractTableReadyState): boolean {
    // The original template is safe only while its data columns remain authorized.
    const authorized = new Set(layout.catalogue.fields.map(field => field.key));
    return layout.preference.customized || this.legacyTableFields.some(key => !authorized.has(key));
  }
  get customizedTable(): boolean { return !!this.tableLayout && this.usesProjection(this.tableLayout); }
  get tableRows(): readonly (T | ContractTableRow)[] {
    return this.customizedTable ? this.projectedRows : this.filteredContracts;
  }
  get tableRowCount(): number { return this.viewMode === 'table' ? this.tableRows.length : this.contracts.length; }
  // The legacy grid must remain intact for users with the original preference.
  get tableReady(): boolean { return !!this.tableLayout; }
  get canCustomizeTable(): boolean { return this.tableStore.snapshot.status !== 'idle'; }
  get projectedTableRows(): readonly ContractTableRow[] { return this.projectedRows; }
  getProjectedStatusClass(status: string): string { return this.getStatusClass(status as T['estado']); }
  showHistoricalAssignment(field: ContractTableField, first: boolean): boolean {
    return this.tableProvider === 'meo-energias' && (field.key === 'nomeClienteEmpresa' ||
      (first && !this.dynamicFields.some(item => item.key === 'nomeClienteEmpresa')));
  }
  trackTableRow(_index: number, row: ContractTableRow): string { return row.id; }
  retryTable(): void {
    if (this.catalogueFilters && !this.contractFiltersUsable) {
      this.revealFilterEditor();
      if (this.catalogueFilters.snapshot.status === 'error') {
        if (this.viewMode === 'table') this.tableStore.load(this.tableProvider);
        else this.catalogueFilters.refresh();
      }
      return;
    }
    this.recoveringColumns = false;
    this.recoveringSort = false;
    if (this.failedAppend) this.loadMoreTable();
    else if (this.tableReady) this.loadTableContracts(true, this.tableWindowSize);
    else this.loadContracts();
  }


  protected initializeTable(): void {
    this.storedSort = this.sortPreferences.getContractSort(this.tableProvider);
    this.sortPreferences.preferences$.pipe(skip(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const current = this.sortPreferences.getContractSort(this.tableProvider);
      if (this.sortSaving || sameContractSort(current, this.storedSort)) return;
      this.temporaryTableSort = false;
      this.rejectedSort = null;
      this.restoreSavedSort();
      if (this.authorizedSortCatalogue && this.contractFiltersUsable) this.loadContracts();
    });
    let priorFilterStatus = this.catalogueFilters?.snapshot.status;
    this.catalogueFilters?.state$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(state => {
      const wasLoading = priorFilterStatus === 'loading';
      priorFilterStatus = state.status;
      if (state.status === 'loading' && !wasLoading) {
        this.entityOptionsSession++;
        this.filterEntityOptions = {};
      }
      if (state.status === 'ready' && wasLoading && this.filterEditorOpen) this.loadFilterEntityOptions();
      if (!this.contractFiltersUsable) {
        this.cancelTableRequest(false);
        this.resetLoadedContracts();
        this.tableSelection?.clear();
        this.closeInvalidFilterActions();
        this.isLoadingKanban = this.viewMode === 'kanban' && state.status === 'loading';
        this.errorMessage = state.status === 'error' || state.requiresApply ? state.notice ?? 'Reveja os filtros antes de continuar.' : '';
        if (state.status === 'error' || state.requiresApply) this.revealFilterEditor();
      } else if (this.viewMode === 'kanban' && this.waitingForKanbanCatalogue && wasLoading) {
        this.waitingForKanbanCatalogue = false;
        this.loadKanbanContracts();
      }
    });
    this.tableStore.state$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(state => this.handleTableLayout(state));
    this.tableApi.session$.pipe(skip(1), takeUntilDestroyed(this.destroyRef)).subscribe(session => {
      this.tableSort = this.savedSort = null;
      this.temporaryTableSort = false;
      this.rejectedSort = null;
      this.sortPreferenceError = '';
      this.storedSort = this.sortPreferences.getContractSort(this.tableProvider);
      this.recoveringSort = false;
      this.entityOptionsSession++;
      this.filterEntityOptions = {};
      this.filterFocusRequest = undefined;
      if (this.viewMode === 'table' && session) this.tableStore.load(this.tableProvider);
      else if (session && this.catalogueFilters) this.loadContracts();
    });
    this.destroyRef.onDestroy(() => this.cancelTableRequest());
    this.socketService.listenContractTableInvalidated()
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe(event => this.handleTableInvalidation(event));
    this.socketService.listenContractVisibilityInvalidated()
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe(event => this.handleVisibilityInvalidation(event));
    this.socketService.listenContractObservationMessage()
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe(event => this.handleTableObservation(event));
    let connectedBefore = this.socketService.isConnected();
    this.socketService.listenConnected().pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      const reconnect = connectedBefore;
      connectedBefore = true;
      if (this.viewMode !== 'table') {
        if (reconnect && this.catalogueFilters) this.refreshKanbanCatalogue();
        return;
      }
      // Initial catalogue/page requests already synchronize the first connection.
      // A reconnect may have missed contract AND field permission changes.
      if (reconnect || this.tableReady) this.reloadTableAuthorization(false);
    });
  }

  loadContracts(showLoading = true): void {
    if (this.viewMode === 'table') {
      this.isLoadingKanban = false;
      // A queued permission/reconnect reload will use the latest filters. Do not
      // race it with a second catalogue request from the filter controls.
      if (this.tableSync.authorizationPending) return;
      const state = this.tableStore.snapshot;
      if (state.status === 'ready') this.loadTableContracts(showLoading);
      else if (state.status !== 'loading') this.tableStore.load(this.tableProvider);
      return;
    }

    this.isLoadingTable = false;
    this.isLoadingMore = false;
    if (this.tableSync.authorizationPending) return;
    this.tableSync.clear();
    this.loadKanbanContracts(showLoading);
  }

  private handleTableLayout(state: ContractTableState): void {
    if (this.viewMode !== 'table') return;
    if (state.status !== 'ready') {
      this.tableWindowSize = state.status === 'idle' ? 0 : Math.max(this.tableWindowSize, this.tableRows.length);
      const hadLayout = !!this.tableLayout;
      this.cancelTableRequest();
      this.tableLayout = undefined;
      this.dynamicFields = [];
      this.projectionFields = [];
      this.resetLoadedContracts();
      if (hadLayout || state.status === 'error' || state.status === 'idle') this.tableSelection?.clear();
      this.isLoadingTable = state.status === 'loading';
      this.errorMessage = state.status === 'error' ? 'Não foi possível carregar a configuração da tabela. Tente novamente.' : '';
      if (this.catalogueFilters && state.status !== 'idle') {
        this.catalogueFilters.suspend(this.tableProvider, state.status === 'error' ? this.errorMessage : undefined, false, state.status === 'error');
        this.isLoadingTable = state.status === 'loading';
      }
      if (state.status === 'idle') { this.customizationOpen = false; this.failedAppend = false; this.recoveringColumns = false; }
      return;
    }
    const previous = this.tableLayout;
    let targetCount = Math.max(this.tableWindowSize, this.tableRows.length);
    this.tableLayout = state;
    const byKey = new Map(state.catalogue.fields.map(field => [field.key, field]));
    this.dynamicFields = this.usesProjection(state) ? state.columns.flatMap(key => {
      const field = byKey.get(key); return field ? [field] : [];
    }) : [];
    this.dynamicGrid = contractTableGrid(this.dynamicFields);
    const filterCatalogue = this.catalogueFilters?.snapshot.catalogue;
    const filterCatalogueChanged = !!this.catalogueFilters && (this.catalogueFilters.snapshot.status !== 'ready' ||
      filterCatalogue?.filterVersion !== state.catalogue.filterVersion ||
      JSON.stringify(filterCatalogue?.filters) !== JSON.stringify(state.catalogue.filters));
    if (filterCatalogueChanged) this.catalogueFilters!.load(this.tableProvider, state.catalogue);
    const previousSort = this.tableSort ?? DEFAULT_CONTRACT_SORT;
    this.restoreSavedSort(state.catalogue);
    // A personal default may use a hidden date. Only temporary header sorting
    // is reset when its column is hidden or no longer permitted.
    if (this.temporaryTableSort && this.tableSort && !this.tableHeaders.some(field =>
      field.key === this.tableSort?.orderBy && field.sortable === true)) {
      this.temporaryTableSort = false;
      this.tableSort = this.savedSort;
    }
    const sortRevoked = !sameContractSort(previousSort, this.tableSort ?? DEFAULT_CONTRACT_SORT);
    if (sortRevoked) targetCount = 0;
    if (!this.contractFiltersUsable) {
      this.isLoadingTable = false;
      this.errorMessage = this.catalogueFilters?.snapshot.notice ?? 'Reveja os filtros antes de continuar.';
      this.revealFilterEditor();
      return;
    }
    const catalogueChanged = previous && (previous.catalogue.version !== state.catalogue.version ||
      previous.catalogue.fields.some(field => !byKey.has(field.key)));
    if (previous && !filterCatalogueChanged && !sortRevoked && !catalogueChanged && !this.usesProjection(previous) && this.usesProjection(state) && this.tableResponseLoaded && !this.tableSyncBusy) {
      const available = this.legacyTableFields.filter(key => byKey.has(key));
      const loaded = contractTableLoadedFields(available);
      if (!contractTableNeedsProjection(loaded, state.columns)) {
        // First customization can be a pure visual change: don't re-fetch rows
        // that are already present in the legacy list response.
        this.cancelTableRequest();
        this.projectedRows = this.filteredContracts.map(row => projectLegacyTableRow(row, available, this.tableProvider === 'meo-energias'));
        this.contracts = [];
        this.filteredContracts = [];
        this.projectionFields = loaded;
        this.tableWindowSize = this.projectedRows.length;
        return;
      }
    }
    if (!previous || filterCatalogueChanged || sortRevoked || catalogueChanged || this.usesProjection(previous) !== this.usesProjection(state) ||
        (this.usesProjection(state) && contractTableNeedsProjection(this.projectionFields, state.columns))) {
      this.loadTableContracts(true, targetCount);
    }
  }

  private cancelTableRequest(clearQueue = true): void {
    if (clearQueue) this.tableSync.clear();
    ++this.loadRequestId;
    this.tableRequestInFlight = false;
    this.tableRequest?.unsubscribe();
    this.tableRequest = undefined;
    this.isLoadingMore = this.isLoadingTable = false;
  }

  private loadTableContracts(showLoading = true, minimumCount = 0, retainRows = false): void {
    const layout = this.tableLayout;
    const currentUser = this.auth.getCurrentUser() as { id?: string; _id?: string } | null;
    const userId = currentUser?.id ?? currentUser?._id;
    if (!userId || !layout || !this.contractFiltersUsable) return;
    this.cancelTableRequest();
    const requestId = this.loadRequestId;
    if (!retainRows) this.resetLoadedContracts();
    this.tableWindowSize = minimumCount;
    this.isLoadingTable = showLoading || (this.usesProjection(layout) && !retainRows);
    this.tableRequestInFlight = true;
    this.failedAppend = false;
    this.errorMessage = '';
    const query = this.tableQuery();
    const columns = [...layout.columns];
    // Record the in-flight projection as well: reorder/removal should not restart it.
    this.projectionFields = this.usesProjection(layout) ? contractTableLoadedFields(columns) : [];
    const valid = () => requestId === this.loadRequestId && this.viewMode === 'table';
    const finish = () => { if (valid()) { this.isLoadingTable = false; this.tableRequestInFlight = false; } };
    const fail = (error: unknown) => { if (valid()) this.handleTableError(error); };
    const request = new Subscription();
    this.tableRequest = request;
    if (this.usesProjection(layout)) {
      request.add(loadContractTableWindow(offset => this.tableApi.getProjectedTable(this.tableProvider, layout.catalogue, columns, { ...query, offset }).pipe(map(response => assertContractTableOrder(response, query))), minimumCount)
        .pipe(finalize(finish), takeUntilDestroyed(this.destroyRef)).subscribe({
          next: response => { if (valid()) { this.replaceProjectedTable(response); this.recoveringColumns = false; this.recoveringSort = false; } }, error: fail,
        }));
    } else {
      request.add(loadContractTableWindow(offset => this.tableLegacyService.getTableContracts(userId, { ...query, offset }).pipe(map(response => assertContractTableOrder(response, query))), minimumCount)
        .pipe(finalize(finish), takeUntilDestroyed(this.destroyRef)).subscribe({
          next: response => { if (valid()) { this.replaceWithTableResponse(response); this.tableWindowSize = this.filteredContracts.length; this.recoveringColumns = false; this.recoveringSort = false; } }, error: fail,
        }));
    }
  }

  private handleTableError(error: unknown, append = false): void {
    if (this.handleCatalogueFilterError(error)) return;
    if (error instanceof HttpErrorResponse && error.status === 400 &&
        (error.error?.code === 'INVALID_CONTRACT_TABLE_SORT' || error.error?.error === 'INVALID_CONTRACT_TABLE_SORT') &&
        this.tableSort && !this.recoveringSort) {
      // Reset before reloading the catalogue; do not retry an invalid field or write preferences.
      this.recoveringSort = true;
      if (!this.temporaryTableSort && this.savedSort) this.rejectedSort = this.savedSort;
      this.temporaryTableSort = false;
      this.tableSort = this.savedSort = null;
      this.tableWindowSize = 0;
      this.cancelTableRequest();
      this.resetLoadedContracts();
      this.tableStore.load(this.tableProvider, 'A ordenação anterior deixou de estar disponível. Foi reposta a ordenação original.');
      return;
    }
    if (error instanceof HttpErrorResponse && error.status === 400 &&
        (error.error?.code === 'INVALID_CONTRACT_TABLE_COLUMNS' || error.error?.error === 'INVALID_CONTRACT_TABLE_COLUMNS') && !this.recoveringColumns) {
      this.recoveringColumns = true;
      this.tableStore.discardPendingWrites(this.tableProvider);
      this.tableStore.load(this.tableProvider, 'Os campos disponíveis foram atualizados.');
      return;
    }
    if (error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403)) {
      this.tableStore.invalidatePermissions();
    } else if (append && !(error instanceof HttpErrorResponse && error.status === 400)) {
      this.failedAppend = true;
      this.errorMessage = 'Não foi possível carregar mais contratos. Tente novamente.';
      return;
    }
    this.failedAppend = false;
    this.projectionFields = [];
    this.resetLoadedContracts();
    this.errorMessage = `Não foi possível carregar os contratos ${this.tableSupplierLabel}. Tente novamente.`;
  }

  loadMoreTable(): void {
    const layout = this.tableLayout;
    const currentUser = this.auth.getCurrentUser() as { id?: string; _id?: string } | null;
    const userId = currentUser?.id ?? currentUser?._id;
    const offset = this.tableNextOffset;
    if (!this.contractFiltersUsable || !layout || !userId || !this.tableHasMore || offset === null || this.isLoadingMore || this.isLoadingTable || this.tableSyncBusy || this.viewMode !== 'table') return;
    const requestId = this.loadRequestId;
    const query = { ...this.tableQuery(), offset };
    this.isLoadingMore = true;
    this.tableRequestInFlight = true;
    this.failedAppend = false;
    this.errorMessage = '';
    const valid = () => requestId === this.loadRequestId && this.viewMode === 'table';
    const finish = () => { if (valid()) { this.isLoadingMore = false; this.tableRequestInFlight = false; } };
    const fail = (error: unknown) => { if (valid()) this.handleTableError(error, true); };
    const request = new Subscription();
    this.tableRequest = request;
    if (this.usesProjection(layout)) {
      const columns = [...layout.columns];
      // All loaded rows must contain a requested field before it can be reused.
      this.projectionFields = this.projectionFields.filter(key => contractTableLoadedFields(columns).includes(key));
      request.add(this.tableApi.getProjectedTable(this.tableProvider, layout.catalogue, columns, query)
        .pipe(map(response => assertContractTableOrder(response, query)), finalize(finish), takeUntilDestroyed(this.destroyRef)).subscribe({
          next: response => { if (valid()) { this.replaceProjectedTable(response, true); this.recoveringColumns = false; this.recoveringSort = false; } }, error: fail,
        }));
    } else {
      request.add(this.tableLegacyService.getTableContracts(userId, query)
        .pipe(map(response => assertContractTableOrder(response, query)), finalize(finish), takeUntilDestroyed(this.destroyRef)).subscribe({
          next: response => { if (valid()) { this.replaceWithTableResponse(response, true); this.tableWindowSize = this.filteredContracts.length; } }, error: fail,
        }));
    }
  }

  private replaceProjectedTable(response: ProjectedContractTableResponse, append = false): void {
    this.setTablePagination(response);
    this.projectedRows = append ? mergeContractsById(this.projectedRows, response.contracts) : [...response.contracts];
    this.tableWindowSize = this.projectedRows.length;
  }

  setViewMode(mode: 'table' | 'kanban'): void {
    if (this.viewMode === mode) {
      return;
    }

    this.cancelTableRequest();
    this.customizationOpen = false;
    this.tableLayout = undefined;
    this.dynamicFields = [];
    this.projectionFields = [];
    this.tableWindowSize = 0;
    this.recoveringColumns = false;
    this.recoveringSort = false;
    this.failedAppend = false;
    this.viewMode = mode;
    this.temporaryTableSort = false;
    this.tableSort = this.savedSort;
    this.waitingForKanbanCatalogue = false;
    this.resetLoadedContracts();
    this.tableStore.clear();
    if (mode === 'kanban' && this.catalogueFilters?.snapshot.status === 'loading') {
      this.waitingForKanbanCatalogue = true;
      this.catalogueFilters.load(this.tableProvider, undefined, true);
    } else this.loadContracts();
  }

  private replaceWithTableResponse(
    response: ContractTableResponse<T>,
    append = false,
  ): void {
    this.setTablePagination(response);
    const incomingContracts = response.contracts ?? [];
    this.contracts = append ? mergeContractsById(this.contracts, incomingContracts) : [...incomingContracts];
    this.filteredContracts = this.contracts;
  }

  private setTablePagination(response: ContractTableResponse<unknown>): void {
    this.totalContracts = Number.isFinite(response.total) ? Math.max(0, response.total) : 0;
    this.tableOffset = Number.isFinite(response.offset) ? Math.max(0, response.offset) : 0;
    this.tableLimit = Number.isFinite(response.limit) ? Math.max(0, response.limit) : 0;
    this.tableHasMore = response.hasMore === true;
    this.tableNextOffset = response.nextOffset ?? null;
    this.tableResponseLoaded = true;
  }

  protected resetLoadedContracts(): void {
    this.tableResponseLoaded = false;
    this.totalContracts = 0;
    this.contracts = [];
    this.filteredContracts = [];
    this.projectedRows = [];
    this.contractsByStatus = {};
    this.paginationByStatus = {};
    this.tableOffset = 0;
    this.tableLimit = 0;
    this.tableHasMore = false;
    this.tableNextOffset = null;
    this.isLoadingMore = false;
  }

  private handleTableInvalidation(event: ContractTableInvalidatedEvent): void {
    if (event?.provider !== this.tableProvider || !this.contractFiltersUsable ||
        typeof event.contractId !== 'string' || !event.contractId.trim()) return;
    const id = event.contractId.trim();
    if (this.viewMode === 'kanban') {
      if (!this.catalogueFilters) return;
      if (event.operation === 'remove') {
        this.removeTableRows([id]);
        this.contractsByStatus = Object.fromEntries(Object.entries(this.contractsByStatus)
          .map(([status, rows]) => [status, rows.filter(row => row.id !== id)]));
      }
      if (event.operation === 'remove' || event.operation === 'refresh') this.scheduleKanbanSync();
      return;
    }
    if (!this.tableReady) return;
    if (event.operation === 'remove') {
      // Invalidate all in-flight results BEFORE they can reintroduce a removed row.
      this.tableWindowSize = Math.max(this.tableWindowSize, this.tableRows.length);
      this.cancelTableRequest(false);
      this.removeTableRows([id]);
      this.tableSync.enqueue(id, true);
    } else if (event.operation === 'refresh') {
      this.scheduleTableSync(id, !this.customizedTable);
    }
  }

  private handleTableObservation(event: ContractObservationMessageEvent): void {
    if (event?.provider !== this.tableProvider || typeof event.contractId !== 'string' || !event.contractId.trim()) return;
    if (this.viewMode === 'kanban') {
      if (this.catalogueFilters && this.hasActiveFilters()) this.scheduleKanbanSync();
      return;
    }
    if (!this.tableReady || (!this.customizedTable && !this.hasActiveFilters())) return;
    // Observations can affect membership even when the visible layout is original.
    // Never fetch message content; use authorized summaries or revalidate the page.
    this.scheduleTableSync(event.contractId.trim(), !this.customizedTable);
  }

  private handleVisibilityInvalidation(event: unknown): void {
    // No documented visibility payload: only ignore a recognized, explicitly
    // different provider. An unscoped/unknown event must trigger reauthorization.
    const provider = event && typeof event === 'object' && 'provider' in event ? event.provider : undefined;
    if (typeof provider === 'string' && provider !== this.tableProvider && Object.hasOwn(CONTRACT_COMPANY_IDS, provider)) return;
    if (this.viewMode === 'table') this.reloadTableAuthorization(true);
    else if (this.catalogueFilters) this.refreshKanbanCatalogue();
  }

  private refreshKanbanCatalogue(): void {
    if (!this.catalogueFilters || !this.auth.getCurrentUser()) return;
    if (!this.tableSync.authorizationPending) {
      this.waitingForKanbanCatalogue = true;
      this.catalogueFilters.suspend(this.tableProvider);
    }
    this.tableSync.enqueue(undefined, true, true);
  }

  private reloadTableAuthorization(permissionChange: boolean): void {
    if (this.viewMode !== 'table' || !this.auth.getCurrentUser()) return;
    const windowSize = Math.max(this.tableWindowSize, this.tableRows.length);
    // Repeated visibility events share the same bounded debounce. If a visibility
    // change follows a reconnect, still discard any queued preference write.
    if (this.tableSync.authorizationPending && !this.tableReady) {
      if (permissionChange) this.tableStore.discardPendingWrites(this.tableProvider);
      this.tableSync.enqueue(undefined, true, true);
      return;
    }
    this.cancelTableRequest();
    // Remove potentially unauthorized data immediately, before the debounce.
    // Do not discard pending preference writes on a mere reconnect; a permission
    // invalidation, however, must discard potentially no-longer-authorized writes.
    this.catalogueFilters?.suspend(this.tableProvider);
    if (permissionChange) this.tableStore.invalidatePermissions(this.tableProvider);
    else this.tableStore.clear();
    this.tableWindowSize = windowSize;
    this.tableSelection?.clear();
    this.isLoadingTable = true;
    this.tableSync.enqueue(undefined, true, true);
  }

  protected scheduleTableSync(id: string, full = false): void {
    if (this.viewMode !== 'table' || !this.tableReady || !this.contractFiltersUsable) return;
    // A newer event can race a page/append/row read. Cancel it immediately and
    // let the next full window replace every affected ID, including old batches.
    if (this.tableRequestInFlight) {
      this.tableWindowSize = Math.max(this.tableWindowSize, this.tableRows.length);
      this.cancelTableRequest(false);
      full = true;
    }
    this.tableSync.enqueue(id, full);
  }

  protected scheduleKanbanSync(): void {
    if (this.viewMode !== 'kanban' || !this.contractFiltersUsable) return;
    // Invalidate pending page/append responses before a queued refresh can run.
    ++this.loadRequestId;
    this.paginationByStatus = Object.fromEntries(Object.entries(this.paginationByStatus)
      .map(([status, page]) => [status, { ...page, isLoading: false }]));
    this.tableSync.enqueue(undefined, true);
  }

  protected get kanbanSyncPending(): boolean { return this.viewMode === 'kanban' && this.tableSync.pending; }

  private synchronizeTable(batch: ContractTableSyncBatch): void {
    if (!this.auth.getCurrentUser()) return;
    if (this.viewMode === 'kanban') {
      if (batch.reloadCatalogue && this.catalogueFilters) this.catalogueFilters.load(this.tableProvider, undefined, true);
      else if (this.catalogueFilters && this.contractFiltersUsable) this.loadKanbanContracts(false);
      return;
    }
    if (batch.reloadCatalogue) {
      this.tableStore.load(this.tableProvider);
      return;
    }
    const layout = this.tableLayout;
    if (!layout || !this.contractFiltersUsable) return;
    const minimumCount = Math.max(this.tableWindowSize, this.tableRows.length);
    // A refresh does not specify which date changed, nor the tie-break order.
    // With an explicit sort, a selective read is safe only when there is one total row.
    if (batch.revalidate || (this.tableSort !== null && this.totalContracts !== 1) || !this.usesProjection(layout) || !this.tableResponseLoaded ||
        !canReadContractTableRows(this.projectedRows, batch.ids, this.totalContracts, this.hasActiveFilters(), layout.columns)) {
      this.loadTableContracts(false, minimumCount, true);
      return;
    }
    this.refreshTableRows(batch.ids, layout, minimumCount);
  }

  private refreshTableRows(ids: readonly string[], layout: ContractTableReadyState, minimumCount: number): void {
    this.cancelTableRequest();
    const requestId = this.loadRequestId;
    const columns = [...layout.columns];
    const query = this.tableQuery();
    const valid = () => requestId === this.loadRequestId && this.viewMode === 'table';
    // Newly replaced rows only contain the requested fields. A future selection
    // of an old hidden field must reload it rather than reuse stale values.
    this.projectionFields = this.projectionFields.filter(key => contractTableLoadedFields(columns).includes(key));
    this.tableRequestInFlight = true;
    const request = new Subscription();
    this.tableRequest = request;
    request.add(readContractTableRows(ids, batch => this.tableApi.getRows(this.tableProvider, layout.catalogue, columns, batch, query))
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => { if (valid()) this.tableRequestInFlight = false; }))
      .subscribe({
        next: result => {
          if (!valid()) return;
          const revalidate = contractTableRowsNeedRevalidation(this.projectedRows, result, this.totalContracts);
          this.removeTableRows(result.missingIds);
          if (revalidate) {
            this.loadTableContracts(false, minimumCount, true);
            return;
          }
          const byId = new Map(result.contracts.map(row => [row.id, row]));
          this.projectedRows = this.projectedRows.map(row => byId.get(row.id) ?? row);
        },
        error: error => { if (valid()) this.handleTableError(error); },
      }));
  }

  private removeTableRows(ids: readonly string[]): void {
    const removed = new Set(ids);
    const count = this.tableRows.filter(row => removed.has(row.id)).length;
    this.projectedRows = this.projectedRows.filter(row => !removed.has(row.id));
    this.contracts = this.contracts.filter(row => !removed.has(row.id));
    this.filteredContracts = this.filteredContracts.filter(row => !removed.has(row.id));
    for (const id of removed) this.tableSelection?.selectedIds.delete(id);
    this.totalContracts = Math.max(0, this.totalContracts - count);
  }

  /** Handle table events and defer Kanban merges while an authoritative refresh is queued. */
  protected handleLegacyTableSocket(event: ContractListSocketPayload): boolean {
    if (this.viewMode !== 'table') {
      if (!this.kanbanSyncPending && !this.savedSort) return false;
      // A late legacy event must not reinsert a row removed by an invalidation.
      this.scheduleKanbanSync();
      return true;
    }
    const id = event.contractId?.trim();
    if (!id || !this.tableReady) return true;
    // MEO historical assignment is authoritative in HTTP responses; do not merge an incomplete event.
    if (!this.tableSort && this.tableProvider !== 'meo-energias' && !this.customizedTable && !this.tableSyncBusy && !this.hasActiveFilters()) {
      const existing = this.contracts.find(contract => contract.id === id);
      const nextStatus = String(event.estado ?? existing?.estado ?? '') as T['estado'];
      if (existing && this.statuses.includes(nextStatus)) {
        const updated = { ...existing, ...mergeContractListSocketPayload(existing, event, nextStatus) };
        this.contracts = prependContractById(this.contracts, updated);
        this.filteredContracts = this.contracts;
      }
    }
    this.scheduleTableSync(id, true);
    return true;
  }
}
