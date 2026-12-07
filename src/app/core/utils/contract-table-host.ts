import { HttpErrorResponse } from '@angular/common/http';
import { Directive, DestroyRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, map, skip, Subscription, type Observable } from 'rxjs';
import type { ContractTableField, ContractTableInvalidatedEvent, ContractTableRow, ProjectedContractTableResponse } from '../models/contract-table.model';
import { Auth } from '../services/auth';
import { SocketService, type ContractObservationMessageEvent } from '../services/socket';
import type { ClientContractProvider } from '../services/client';
import { ContractTableService } from '../services/contract-table';
import { ContractTableStateService, type ContractTableReadyState, type ContractTableState } from '../services/contract-table-state';
import { CONTRACT_COMPANY_IDS } from '../config/contract-company';
import { contractTableNeedsProjection } from './contract-table-preferences';
import { contractTableGrid, contractTableLoadedFields, formatContractTableCell, loadContractTableWindow, projectLegacyTableRow } from './contract-table-projection';
import { canReadContractTableRows, contractTableRowsNeedRevalidation, ContractTableSyncQueue, readContractTableRows, type ContractTableSyncBatch } from './contract-table-sync';
import { mergeContractsById, mergeContractListSocketPayload, prependContractById, type ContractApiFilters, type ContractListItemBase, type ContractListSocketPayload, type ContractKanbanColumnState } from './contract-kanban';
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
    this.tableSort = direction === 'asc' ? null : { orderBy: key, order: direction === 'desc' ? 'asc' : 'desc' };
    this.recoveringSort = false;
    this.loadTableContracts(true);
  }
  private tableQuery(): ContractTableQuery {
    return { estado: this.appliedFilters.status, filters: this.buildApiFilters(), ...(this.tableSort ?? {}) };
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
    this.recoveringColumns = false;
    this.recoveringSort = false;
    if (this.failedAppend) this.loadMoreTable();
    else if (this.tableReady) this.loadTableContracts(true, this.tableWindowSize);
    else this.loadContracts();
  }


  protected initializeTable(): void {
    this.tableStore.state$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(state => this.handleTableLayout(state));
    this.tableApi.session$.pipe(skip(1), takeUntilDestroyed(this.destroyRef)).subscribe(session => {
      this.tableSort = null;
      this.recoveringSort = false;
      if (this.viewMode === 'table' && session) this.tableStore.load(this.tableProvider);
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
      if (this.viewMode !== 'table') return;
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
    // Do not keep an invisible sort that the user cannot reset from the header.
    const sortRevoked = this.tableSort !== null && !this.tableHeaders.some(field =>
      field.key === this.tableSort?.orderBy && field.sortable === true);
    if (sortRevoked) {
      this.tableSort = null;
      targetCount = 0;
    }
    const catalogueChanged = previous && (previous.catalogue.version !== state.catalogue.version ||
      previous.catalogue.fields.some(field => !byKey.has(field.key)));
    if (previous && !sortRevoked && !catalogueChanged && !this.usesProjection(previous) && this.usesProjection(state) && this.tableResponseLoaded && !this.tableSyncBusy) {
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
    if (!previous || sortRevoked || catalogueChanged || this.usesProjection(previous) !== this.usesProjection(state) ||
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
    if (!userId || !layout) return;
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
    if (error instanceof HttpErrorResponse && error.status === 400 &&
        (error.error?.code === 'INVALID_CONTRACT_TABLE_SORT' || error.error?.error === 'INVALID_CONTRACT_TABLE_SORT') &&
        this.tableSort && !this.recoveringSort) {
      // Reset before reloading the catalogue; do not retry an invalid field or write preferences.
      this.recoveringSort = true;
      this.tableSort = null;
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
    if (!layout || !userId || !this.tableHasMore || offset === null || this.isLoadingMore || this.isLoadingTable || this.tableSyncBusy || this.viewMode !== 'table') return;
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
    this.resetLoadedContracts();
    this.tableStore.clear();
    this.loadContracts();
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
    if (this.viewMode !== 'table' || event?.provider !== this.tableProvider || !this.tableReady ||
        typeof event.contractId !== 'string' || !event.contractId.trim()) return;
    const id = event.contractId.trim();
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
    if (this.viewMode !== 'table' || !this.tableReady || !this.customizedTable ||
        event?.provider !== this.tableProvider || typeof event.contractId !== 'string' || !event.contractId.trim()) return;
    // Do not fetch message content. The rows endpoint supplies authorized summaries.
    this.scheduleTableSync(event.contractId.trim());
  }

  private handleVisibilityInvalidation(event: unknown): void {
    if (this.viewMode !== 'table') return;
    // No documented visibility payload: only ignore a recognized, explicitly
    // different provider. An unscoped/unknown event must trigger reauthorization.
    const provider = event && typeof event === 'object' && 'provider' in event ? event.provider : undefined;
    if (typeof provider === 'string' && provider !== this.tableProvider && Object.hasOwn(CONTRACT_COMPANY_IDS, provider)) return;
    this.reloadTableAuthorization(true);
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
    if (permissionChange) this.tableStore.invalidatePermissions(this.tableProvider);
    else this.tableStore.clear();
    this.tableWindowSize = windowSize;
    this.tableSelection?.clear();
    this.isLoadingTable = true;
    this.tableSync.enqueue(undefined, true, true);
  }

  protected scheduleTableSync(id: string, full = false): void {
    if (this.viewMode !== 'table' || !this.tableReady) return;
    // A newer event can race a page/append/row read. Cancel it immediately and
    // let the next full window replace every affected ID, including old batches.
    if (this.tableRequestInFlight) {
      this.tableWindowSize = Math.max(this.tableWindowSize, this.tableRows.length);
      this.cancelTableRequest(false);
      full = true;
    }
    this.tableSync.enqueue(id, full);
  }

  private synchronizeTable(batch: ContractTableSyncBatch): void {
    if (this.viewMode !== 'table' || !this.auth.getCurrentUser()) return;
    if (batch.reloadCatalogue) {
      this.tableStore.load(this.tableProvider);
      return;
    }
    const layout = this.tableLayout;
    if (!layout) return;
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

  /** True when a traditional event has been handled by the table; Kanban stays with its provider. */
  protected handleLegacyTableSocket(event: ContractListSocketPayload): boolean {
    if (this.viewMode !== 'table') return false;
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
