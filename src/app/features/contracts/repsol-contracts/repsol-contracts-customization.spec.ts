import { HttpErrorResponse } from '@angular/common/http';
import { Injector } from '@angular/core';
import { BehaviorSubject, of, Subject, throwError, type Observable } from 'rxjs';
import type { ContractTableCatalogue, ContractTableInvalidatedEvent, ContractTableRow, ContractTableRowsResponse, ProjectedContractTableResponse } from '../../../core/models/contract-table.model';
import { ContractFilterStateService } from '../../../core/services/contract-filter-state';
import { Auth } from '../../../core/services/auth';
import { ContractTableService, type ContractTableSession } from '../../../core/services/contract-table';
import { ContractTableStateService, type ContractTableState } from '../../../core/services/contract-table-state';
import { PreferencesService } from '../../../core/services/preferences';
import { RepsolContractService } from '../../../core/services/repsol-contract';
import { SocketService, type ContractObservationMessageEvent } from '../../../core/services/socket';
import { DEFAULT_CONTRACT_SORT } from '../../../core/utils/contract-sort-preferences';
import { buildContractTableParams, type ContractTableSort, type ContractTableQuery } from '../../../core/utils/contract-table';
import { formatContractTableCell } from '../../../core/utils/contract-table-projection';
import { REPSOL_SVA_TYPES } from '../../../core/utils/repsol-sva';
import type { ContractListSocketPayload } from '../../../core/utils/contract-kanban';
import { RepsolContracts } from './repsol-contracts';

const defaults = ['id','nomeClienteEmpresa','nif','nomeRegistoCE','dataContrato','dataRegisto','dataAgendamento','estado'];
const catalogue: ContractTableCatalogue = {
  provider: 'repsol', version: 1, filterVersion: 2, filters: [
    { key:'estado', label:'Estado', group:'Dados', filterKey:'estado', type:'enum', operators:['eq','in'], defaultOperator:'eq', options:['Ativo','Baixa'] },
    { key:'nif', label:'NIF', group:'Dados', filterKey:'nif', type:'identifier', operators:['eq','contains','in'], defaultOperator:'eq', digitsOnly:true },
    { key:'indexed', label:'Tarifa', group:'Dados', filterKey:'indexed', type:'boolean', operators:['eq'], defaultOperator:'eq' },
  ], defaultColumns: defaults,
  fields: [...defaults,'indexed','cpe','numeroDocumentos','updatedAt','temObservacoes'].map(key => ({ key, label: key, group: 'Dados', type: key.startsWith('data') ? 'date' : 'string',
    defaultVisible: defaults.includes(key), filterable: true, sortable: key.startsWith('data'), source: 'stored' })),
};
function ready(columns = defaults, customized = false): ContractTableState {
  return { status: 'ready', provider: 'repsol', catalogue, columns, preference: { provider: 'repsol', catalogueVersion: 1, customized, columns }, persistence: 'saved' };
}
function page(offset: number, contracts: ContractTableRow[], nextOffset: number | null, query: ContractTableQuery = {}): ProjectedContractTableResponse {
  return { total: 3, offset, limit: 2, hasMore: nextOffset !== null, nextOffset, orderBy: query.orderBy ?? 'updatedAt', order: query.order ?? 'desc', contracts };
}
const rows: ContractTableRow[] = [
  { id: 'rep_1', estado: 'Ativo', indexed: false, cpe: 'PT001', numeroDocumentos: 0 },
  { id: 'rep_2', estado: 'Baixa', indexed: true, cpe: 'PT002', numeroDocumentos: 1 },
  { id: 'rep_3', estado: 'Ativo', indexed: false, cpe: 'PT003', numeroDocumentos: 2 },
];
function setup(initial = ready(), initialMode: 'table' | 'kanban' = 'table', initialSort: ContractTableSort = DEFAULT_CONTRACT_SORT) {
  const state$ = new BehaviorSubject<ContractTableState>({ status: 'idle' });
  const session$ = new BehaviorSubject<ContractTableSession | null>({ userId: 'usr_test', revision: 1 });
  const created$ = new Subject<ContractListSocketPayload>();
  const updated$ = new Subject<ContractListSocketPayload>();
  const invalidated$ = new Subject<ContractTableInvalidatedEvent>();
  const visibility$ = new Subject<unknown>();
  const observations$ = new Subject<ContractObservationMessageEvent>();
  const connected$ = new Subject<void>();
  let preference = initial;
  const store = {
    state$, get snapshot() { return state$.value; },
    load: jasmine.createSpy().and.callFake(() => { state$.next({ status: 'loading', provider: 'repsol' }); state$.next(preference); }),
    clear: jasmine.createSpy().and.callFake(() => state$.next({ status: 'idle' })),
    invalidatePermissions: jasmine.createSpy().and.callFake(() => state$.next({ status: 'idle' })),
    discardPendingWrites: jasmine.createSpy(),
  };
  let projected = (_columns: readonly string[], query: ContractTableQuery): Observable<ProjectedContractTableResponse> =>
    of(query.offset === 0 ? page(0,rows.slice(0,2),2,query) : page(2,rows.slice(2),null,query));
  let selective = (ids: readonly string[]): Observable<ContractTableRowsResponse> => of({provider: 'repsol', contracts: rows.filter(row => ids.includes(row.id)), missingIds: []});
  const api = { session$, getCatalogue: jasmine.createSpy().and.callFake(() => of(preference.status === 'ready' ? preference.catalogue : catalogue)), getRows: jasmine.createSpy().and.callFake((_provider, _cat, _columns, ids: readonly string[], _query?: ContractTableQuery) => selective(ids)), getProjectedTable: jasmine.createSpy().and.callFake((_provider, _cat, columns: readonly string[], query: ContractTableQuery) => projected(columns,query)) };
  let savedSort = initialSort;
  const preferences$ = new BehaviorSubject({});
  const prefs = { getContractsDefaultView: () => initialMode, getContractSort: () => savedSort, preferences$, saveContractSort: jasmine.createSpy().and.callFake((_provider, sort: ContractTableSort) => { savedSort = sort; preferences$.next({}); return of({}); }) };
  const legacy = {
    getTableContracts: jasmine.createSpy().and.callFake((_id, query: ContractTableQuery) => of(query.offset === 0 ? page(0, rows.slice(0,2), 2, query) : page(2, rows.slice(2), null, query))),
    getRepsolContracts: jasmine.createSpy().and.callFake((_id, query) => of({ total: 0, states: [], orderBy: query.orderBy ?? 'updatedAt', order: query.order ?? 'desc' })),
  };
  const injector = Injector.create({ providers: [RepsolContracts, ContractFilterStateService,
    { provide: Auth, useValue: { getCurrentUser: () => ({ id: 'usr_test' }), roleIncludes: () => true } },
    { provide: PreferencesService, useValue: prefs },
    { provide: SocketService, useValue: { listenRepsolContractCreated: () => created$, listenRepsolContractUpdated: () => updated$, listenContractTableInvalidated: () => invalidated$, listenContractVisibilityInvalidated: () => visibility$, listenContractObservationMessage: () => observations$, listenConnected: () => connected$, isConnected: () => true } },
    { provide: RepsolContractService, useValue: legacy },
    { provide: ContractTableStateService, useValue: store },
    { provide: ContractTableService, useValue: api },
  ] });
  const component = injector.get(RepsolContracts);
  const setFilter = (key: string, value: import('../../../core/models/contract-filter.model').ContractFilterValue) => {
    component.catalogueFilters!.setSelection({key,value});
    if (!component.catalogueFilters!.apply()) throw new Error('Invalid test filter');
    component.applyCatalogueFilters();
  };
  return { component, prefs, setFilter, state$, session$, store, api, legacy, updated$, created$, invalidated$, visibility$, observations$, connected$,
    setRowsResponse: (fn: typeof selective) => { selective = fn; },
    setLayout: (next: ContractTableState) => { preference = next; state$.next(next); },
    setNextPreference: (next: ContractTableState) => { preference = next; },
    setResponse: (fn: typeof projected) => { projected = fn; },
    start: () => component.ngOnInit(), destroy: () => injector.destroy() };
}

describe('Repsol table customization integration', () => {
  it('loads the original table once without projection for an uncustomized preference', () => {
    const s = setup(); try {
      s.start(); expect(s.store.load).toHaveBeenCalledOnceWith('repsol');
      expect(s.legacy.getTableContracts).toHaveBeenCalledTimes(1); expect(s.api.getProjectedTable).not.toHaveBeenCalled();
      expect(s.component.customizedTable).toBeFalse(); expect(s.component.tableRows.length).toBe(2);
    } finally { s.destroy(); }
  });
  it('can customize the original table by removing or reordering already loaded columns without a projection request', () => {
    const s = setup(); try {
      s.start(); s.component.exportSelection.selectedIds.add('rep_1');
      s.setLayout(ready(['estado','id'], true));
      expect(s.legacy.getTableContracts).toHaveBeenCalledTimes(1);
      expect(s.api.getProjectedTable).not.toHaveBeenCalled();
      expect(s.component.customizedTable).toBeTrue();
      expect(s.component.projectedTableRows[0]).toEqual({ id: 'rep_1', estado: 'Ativo' });
      expect(s.component.exportSelection.isSelected('rep_1')).toBeTrue();
      s.component.loadMoreTable();
      expect(s.api.getProjectedTable.calls.mostRecent().args[2]).toEqual(['estado','id']);
      expect(s.component.tableRows.length).toBe(3);
    } finally { s.destroy(); }
  });
  it('can add technical id and estado to an existing projection without another request', () => {
    const s = setup(ready(['cpe'], true)); try {
      s.start(); s.setLayout(ready(['estado','cpe','id'],true));
      expect(s.api.getProjectedTable).toHaveBeenCalledTimes(1);
      expect(s.component.dynamicFields.map(f => f.key)).toEqual(['estado','cpe','id']);
    } finally { s.destroy(); }
  });
  it('uses only projected data on first load, preserving selection and filtering independently of hidden state', () => {
    const s = setup(ready(['indexed','cpe'], true)); try {
      s.start(); s.api.getProjectedTable.calls.reset(); s.setFilter('estado',['Ativo']);
      expect(s.legacy.getTableContracts).not.toHaveBeenCalled();
      expect(s.api.getProjectedTable).toHaveBeenCalledOnceWith('repsol', catalogue, ['indexed','cpe'], jasmine.objectContaining({ offset: 0, filters: {'estado__eq':'Ativo'} }));
      expect(s.component.dynamicFields.map(f => f.key)).toEqual(['indexed','cpe']);
      expect(s.component.contracts).toEqual([]); expect(s.component.tableRows[0].estado).toBe('Ativo');
      expect(s.component.canBulkUpdateContracts).toBeTrue();
    } finally { s.destroy(); }
  });
  it('does not request new contracts for reordering, removal, or persistence-only updates', () => {
    const s = setup(ready(['indexed','cpe'],true)); try {
      s.start(); s.component.exportSelection.selectedIds.add('rep_1');
      s.setLayout(ready(['cpe','indexed'],true)); s.setLayout(ready(['cpe'],true)); s.setLayout(ready(['cpe'],true));
      expect(s.api.getProjectedTable).toHaveBeenCalledTimes(1);
      expect(s.component.dynamicFields.map(f => f.key)).toEqual(['cpe']);
      expect(s.component.exportSelection.isSelected('rep_1')).toBeTrue();
      s.setLayout(ready(['cpe','indexed'],true)); expect(s.api.getProjectedTable).toHaveBeenCalledTimes(1);
    } finally { s.destroy(); }
  });
  it('loads the already visible paginated window when a new field is added, then restores the original endpoint', () => {
    const s = setup(ready(['indexed'],true)); try {
      s.start(); s.component.loadMoreTable(); expect(s.component.tableRows.length).toBe(3);
      s.setLayout(ready(['indexed','cpe'],true));
      expect(s.api.getProjectedTable.calls.allArgs().map(args => args[3].offset)).toEqual([0,2,0,2]);
      expect(s.component.tableRows.length).toBe(3); expect(s.component.tableHasMore).toBeFalse();
      s.setLayout(ready()); expect(s.legacy.getTableContracts.calls.allArgs().map(args => args[1].offset)).toEqual([0,2]);
      expect(s.component.customizedTable).toBeFalse(); expect(s.component.tableRows.length).toBe(3);
    } finally { s.destroy(); }
  });
  it('requests only selected fields on append and reloads if hidden fields were not loaded in every page', () => {
    const s = setup(ready(['indexed','cpe'],true)); try {
      s.start(); s.setLayout(ready(['indexed'],true)); s.component.loadMoreTable();
      expect(s.api.getProjectedTable.calls.mostRecent().args[2]).toEqual(['indexed']);
      s.setLayout(ready(['indexed','cpe'],true)); expect(s.api.getProjectedTable).toHaveBeenCalledTimes(4);
    } finally { s.destroy(); }
  });
  it('cancels obsolete projection requests when new columns arrive, but not on reorder', () => {
    const s = setup(ready(['indexed'],true)); const first = new Subject<ProjectedContractTableResponse>(); const second = new Subject<ProjectedContractTableResponse>();
    try {
      s.setResponse(columns => columns.length === 1 ? first : second); s.start();
      s.setLayout(ready(['indexed','cpe'],true)); expect(first.observed).toBeFalse();
      s.setLayout(ready(['cpe','indexed'],true)); expect(s.api.getProjectedTable).toHaveBeenCalledTimes(2);
      second.next(page(0,[rows[0]],null)); second.complete();
      first.next(page(0,[rows[1]],null)); first.complete();
      expect(s.component.tableRows.map(r => r.id)).toEqual(['rep_1']);
    } finally { s.destroy(); }
  });
  it('cancels projected requests on filter changes and keeps filters independent of the layout', () => {
    const s = setup(ready(['indexed'],true)); const first = new Subject<ProjectedContractTableResponse>();
    try {
      s.setResponse(() => first); s.start();
      s.setResponse(() => of(page(0,[rows[0]],null))); s.setFilter('estado',['Ativo']);
      expect(first.observed).toBeFalse(); expect(s.api.getProjectedTable.calls.mostRecent().args[3].filters).toEqual({'estado__eq':'Ativo'});
      expect(s.component.tableRows.length).toBe(1);
    } finally { s.destroy(); }
  });
  it('fetches the authorized filter catalogue but not table preferences when starting in Kanban mode', () => {
    const s = setup(ready(['indexed'],true),'kanban'); try {
      s.start(); expect(s.store.load).not.toHaveBeenCalled(); expect(s.api.getCatalogue).toHaveBeenCalledOnceWith('repsol'); expect(s.api.getProjectedTable).not.toHaveBeenCalled();
      expect(s.legacy.getRepsolContracts).toHaveBeenCalledTimes(1);
      s.component.setViewMode('table'); expect(s.store.load).toHaveBeenCalledTimes(1); expect(s.component.customizedTable).toBeTrue();
    } finally { s.destroy(); }
  });
  it('cancels projection and removes partial rows on switching to Kanban', () => {
    const s = setup(ready(['indexed'],true)); const pending = new Subject<ProjectedContractTableResponse>(); try {
      s.setResponse(() => pending); s.start(); s.component.setViewMode('kanban');
      expect(pending.observed).toBeFalse(); expect(s.component.projectedTableRows.length).toBe(0);
      expect(s.legacy.getRepsolContracts).toHaveBeenCalledTimes(1);
      expect(s.component.customizationOpen).toBeFalse();
    } finally { s.destroy(); }
  });
  it('does not merge legacy socket payloads into a customized projection', () => {
    const s = setup(ready(['cpe'],true)); jasmine.clock().install(); try {
      s.start(); s.updated$.next({ contractId: 'rep_1', estado: 'Ativo', nomeClienteEmpresa: 'Legacy' });
      jasmine.clock().tick(120);
      expect(s.api.getProjectedTable).toHaveBeenCalledTimes(2); expect(s.component.contracts.length).toBe(0);
      expect(s.component.projectedTableRows[0]['cpe']).toBe('PT001');
    } finally { s.destroy(); jasmine.clock().uninstall(); }
  });
  it('clears rows and selected IDs on permission invalidation', () => {
    const s = setup(ready(['cpe'],true)); try {
      s.start(); s.component.exportSelection.selectedIds.add('rep_1');
      s.setResponse(() => throwError(() => new HttpErrorResponse({ status: 403 })));
      s.component.loadMoreTable(); expect(s.store.invalidatePermissions).toHaveBeenCalled();
      expect(s.component.tableRows.length).toBe(0); expect(s.component.exportSelection.manualCount).toBe(0);
      expect(s.component.tableReady).toBeFalse();
    } finally { s.destroy(); }
  });
  it('refreshes catalogue and effective preference once after invalid columns and prevents infinite retries', () => {
    const s = setup(ready(['cpe'],true)); try {
      s.setResponse(() => throwError(() => new HttpErrorResponse({ status: 400, error: { code: 'INVALID_CONTRACT_TABLE_COLUMNS' } })));
      s.start(); expect(s.store.load).toHaveBeenCalledTimes(2); expect(s.api.getProjectedTable).toHaveBeenCalledTimes(2);
      expect(s.component.errorMessage).toContain('Não foi possível carregar'); expect(s.component.tableRows.length).toBe(0);
    } finally { s.destroy(); }
  });
  it('retains existing rows on a transient load-more failure and retries the same offset', () => {
    const s = setup(ready(['cpe'],true)); try {
      s.start(); s.setResponse(() => throwError(() => new HttpErrorResponse({status: 500})));
      s.component.loadMoreTable(); expect(s.component.tableRows.length).toBe(2); expect(s.component.tableNextOffset).toBe(2);
      s.setResponse(() => of(page(2,[rows[2]],null))); s.component.retryTable();
      expect(s.component.tableRows.length).toBe(3); expect(s.api.getProjectedTable.calls.mostRecent().args[3].offset).toBe(2);
    } finally { s.destroy(); }
  });
});

describe('Repsol realtime table synchronization', () => {
  const tick = () => jasmine.clock().tick(120);
  const refresh = (contractId: string): ContractTableInvalidatedEvent => ({ provider: 'repsol', contractId, operation: 'refresh' });
  const remove = (contractId: string): ContractTableInvalidatedEvent => ({ provider: 'repsol', contractId, operation: 'remove' });
  const stamp = '2026-12-04T12:00:00.000Z';
  const stamped = rows.map(row => ({ ...row, updatedAt: stamp }));
  beforeEach(() => jasmine.clock().install());
  afterEach(() => jasmine.clock().uninstall());

  it('coalesces traditional, observation and invalidation events during a bulk update into one window reload', () => {
    const s = setup(ready(['cpe'],true)); try {
      s.start();
      for (let i=0;i<200;i++) {
        const contractId = `rep_${i}`;
        s.updated$.next({contractId, estado:'Ativo'});
        s.invalidated$.next(refresh(contractId));
        s.observations$.next({provider:'repsol', contractId, type:'normal', operation:'created', messageId:'msg'});
      }
      s.component.openBulkUpdateModal(); s.component.markBulkUpdateCompleted(); s.component.closeBulkUpdateModal();
      expect(s.api.getProjectedTable).toHaveBeenCalledTimes(1); tick();
      expect(s.api.getProjectedTable).toHaveBeenCalledTimes(2);
      expect(s.api.getRows).not.toHaveBeenCalled();
    } finally { s.destroy(); }
  });

  it('deduplicates standalone refresh events and updates only the affected rows when the authorized order stamp is unchanged', () => {
    const s = setup(ready(['cpe','updatedAt'],true)); try {
      s.setResponse(() => of(page(0,stamped.slice(0,2),2)));
      s.setRowsResponse(ids => of({provider:'repsol', contracts: stamped.filter(row => ids.includes(row.id)).map(row => ({...row,cpe:'PTNEW'})), missingIds:[]}));
      s.start(); s.invalidated$.next(refresh('rep_1')); s.invalidated$.next(refresh('rep_2')); s.invalidated$.next(refresh('rep_1')); tick();
      expect(s.api.getRows).toHaveBeenCalledTimes(1);
      expect(s.api.getRows.calls.mostRecent().args[2]).toEqual(['cpe','updatedAt']);
      expect(s.api.getRows.calls.mostRecent().args[3]).toEqual(['rep_1','rep_2']);
      expect(s.api.getProjectedTable).toHaveBeenCalledTimes(1);
      expect(s.component.projectedTableRows.map(row=>row['cpe'])).toEqual(['PTNEW','PTNEW']);
      expect(s.component.tableNextOffset).toBe(2);
    } finally { s.destroy(); }
  });

  it('revalidates ordering when a selective response changes updatedAt', () => {
    const s = setup(ready(['cpe','updatedAt'],true)); try {
      s.setResponse(() => of(page(0,stamped.slice(0,2),2))); s.start();
      const newer = {...stamped[1],updatedAt:'2026-12-04T13:00:00.000Z'};
      s.setRowsResponse(() => of({provider:'repsol',contracts:[newer],missingIds:[]}));
      s.setResponse(() => of(page(0,[newer,stamped[0]],2)));
      s.invalidated$.next(refresh('rep_2')); tick();
      expect(s.api.getRows).toHaveBeenCalledTimes(1); expect(s.api.getProjectedTable).toHaveBeenCalledTimes(2);
      expect(s.component.tableRows.map(row=>row.id)).toEqual(['rep_2','rep_1']);
    } finally { s.destroy(); }
  });

  it('immediately removes and deselects a row, cancels an older append, and refills the loaded window', () => {
    const s = setup(ready(['cpe'],true)); const append = new Subject<ProjectedContractTableResponse>(); try {
      s.start(); s.component.exportSelection.selectedIds.add('rep_1');
      s.setResponse(() => append); s.component.loadMoreTable(); expect(append.observed).toBeTrue();
      s.invalidated$.next(remove('rep_1'));
      expect(append.observed).toBeFalse(); expect(s.component.tableRows.map(row=>row.id)).toEqual(['rep_2']);
      expect(s.component.exportSelection.isSelected('rep_1')).toBeFalse();
      s.updated$.next({contractId:'rep_1',estado:'Ativo'});
      append.next(page(2,[rows[0]],null)); append.complete();
      expect(s.component.tableRows.map(row=>row.id)).toEqual(['rep_2']);
      s.setResponse(() => of({...page(0,rows.slice(1),null),total:2})); tick();
      expect(s.component.tableRows.map(row=>row.id)).toEqual(['rep_2','rep_3']);
      expect(s.component.totalContracts).toBe(2);
    } finally { s.destroy(); }
  });

  it('removes missing IDs before a paginated revalidation completes', () => {
    const s = setup(ready(['cpe','updatedAt'],true)); const pending = new Subject<ProjectedContractTableResponse>(); try {
      s.setResponse(() => of(page(0,stamped.slice(0,2),2))); s.start();
      s.component.exportSelection.selectedIds.add('rep_1');
      s.setRowsResponse(() => of({provider:'repsol',contracts:[],missingIds:['rep_1']}));
      s.setResponse(() => pending); s.invalidated$.next(refresh('rep_1')); tick();
      expect(s.component.tableRows.map(row=>row.id)).toEqual(['rep_2']);
      expect(s.component.exportSelection.manualCount).toBe(0); expect(pending.observed).toBeTrue();
      pending.next({...page(0,stamped.slice(1),null),total:2}); pending.complete();
      expect(s.component.tableRows.map(row=>row.id)).toEqual(['rep_2','rep_3']);
    } finally { s.destroy(); }
  });

  it('uses the full filtered query instead of a speculative row read, and ignores irrelevant providers', () => {
    const s = setup(ready(['cpe','updatedAt'],true)); try {
      s.setResponse(() => of(page(0,stamped.slice(0,2),2))); s.start();
      s.setFilter('estado',['Ativo']);
      s.invalidated$.next({...refresh('rep_1'),provider:'edp'}); tick();
      expect(s.api.getProjectedTable).toHaveBeenCalledTimes(2);
      s.invalidated$.next(refresh('rep_1')); tick();
      expect(s.api.getRows).not.toHaveBeenCalled(); expect(s.api.getProjectedTable.calls.mostRecent().args[3].filters).toEqual({'estado__eq':'Ativo'});
      expect(s.api.getProjectedTable).toHaveBeenCalledTimes(3);
    } finally { s.destroy(); }
  });

  it('clears unauthorized data immediately, coalesces visibility events, and reloads the effective catalogue', () => {
    const s = setup(ready(['cpe'],true)); try {
      s.start(); s.component.exportSelection.selectedIds.add('rep_1');
      s.visibility$.next({provider:'edp'}); expect(s.component.tableRows.length).toBe(2);
      s.visibility$.next({provider:'repsol'}); s.visibility$.next({});
      expect(s.component.tableReady).toBeFalse(); expect(s.component.tableRows.length).toBe(0);
      expect(s.component.exportSelection.manualCount).toBe(0); expect(s.store.invalidatePermissions).toHaveBeenCalledOnceWith('repsol');
      expect(s.store.discardPendingWrites).toHaveBeenCalledOnceWith('repsol');
      expect(s.store.load).toHaveBeenCalledTimes(1); tick(); expect(s.store.load).toHaveBeenCalledTimes(2);
      expect(s.api.getProjectedTable).toHaveBeenCalledTimes(2);
    } finally { s.destroy(); }
  });

  it('reloads catalogue and preference after reconnection while preserving the paginated window', () => {
    const s = setup(ready(['cpe'],true)); try {
      s.start(); s.component.loadMoreTable(); expect(s.component.tableRows.length).toBe(3);
      s.connected$.next(); expect(s.component.tableRows.length).toBe(0); tick();
      expect(s.store.load).toHaveBeenCalledTimes(2); expect(s.api.getProjectedTable.calls.allArgs().map(args=>args[3].offset)).toEqual([0,2,0,2]);
      expect(s.component.tableRows.length).toBe(3); expect(s.store.invalidatePermissions).not.toHaveBeenCalled();
    } finally { s.destroy(); }
  });

  it('cancels a selective read when adding a column and ignores the obsolete response', () => {
    const s = setup(ready(['cpe','updatedAt'],true)); const pending = new Subject<ContractTableRowsResponse>(); try {
      s.setResponse(() => of(page(0,stamped.slice(0,2),2))); s.start();
      s.setRowsResponse(() => pending); s.invalidated$.next(refresh('rep_1')); tick(); expect(pending.observed).toBeTrue();
      s.setLayout(ready(['cpe','updatedAt','indexed'],true)); expect(pending.observed).toBeFalse();
      pending.next({provider:'repsol',contracts:[{...stamped[0],cpe:'STALE'}],missingIds:[]}); pending.complete();
      expect(s.component.projectedTableRows[0]['cpe']).toBe('PT001'); expect(s.api.getProjectedTable).toHaveBeenCalledTimes(2);
    } finally { s.destroy(); }
  });

  it('cancels a selective read on a newer event and revalidates the entire window instead of losing the old batch', () => {
    const s = setup(ready(['cpe','updatedAt'],true)); const pending = new Subject<ContractTableRowsResponse>(); try {
      s.setResponse(() => of(page(0,stamped.slice(0,2),2))); s.start();
      s.setRowsResponse(() => pending); s.invalidated$.next(refresh('rep_1')); tick();
      s.invalidated$.next(refresh('rep_2')); expect(pending.observed).toBeFalse();
      s.setResponse(() => of(page(0,stamped.slice(0,2).map(row=>({...row,cpe:'NEW'})),2))); tick();
      pending.next({provider:'repsol',contracts:[{...stamped[0],cpe:'STALE'}],missingIds:[]}); pending.complete();
      expect(s.api.getRows).toHaveBeenCalledTimes(1); expect(s.api.getProjectedTable).toHaveBeenCalledTimes(2);
      expect(s.component.projectedTableRows.map(row=>row['cpe'])).toEqual(['NEW','NEW']);
    } finally { s.destroy(); }
  });

  it('removes a newly forbidden column and its data before applying the refreshed preference', () => {
    const s = setup(ready(['cpe','updatedAt'],true)); const pending = new Subject<ContractTableRowsResponse>(); try {
      s.setResponse(() => of(page(0,stamped.slice(0,2),2))); s.start();
      s.setRowsResponse(() => pending); s.invalidated$.next(refresh('rep_1')); tick();
      const next = ready(['cpe'],true);
      if (next.status !== 'ready') throw new Error('Expected ready');
      s.setNextPreference({...next,catalogue:{...catalogue,version:2,fields:catalogue.fields.filter(f=>f.key!=='updatedAt')},preference:{...next.preference,catalogueVersion:2}});
      s.setResponse(() => of(page(0,rows.slice(0,2),2))); s.visibility$.next({provider:'repsol'});
      expect(pending.observed).toBeFalse(); expect(s.component.dynamicFields).toEqual([]); expect(s.component.tableRows.length).toBe(0);
      tick(); expect(s.component.dynamicFields.map(f=>f.key)).toEqual(['cpe']);
      expect(s.api.getProjectedTable.calls.mostRecent().args[2]).toEqual(['cpe']);
      expect(s.component.projectedTableRows[0]['updatedAt']).toBeUndefined();
    } finally { s.destroy(); }
  });

  it('invalidates visible data when a selective read receives HTTP 403', () => {
    const s = setup(ready(['cpe','updatedAt'],true)); try {
      s.setResponse(() => of(page(0,stamped.slice(0,2),2))); s.start();
      s.component.exportSelection.selectedIds.add('rep_1');
      s.setRowsResponse(() => throwError(() => new HttpErrorResponse({status:403})));
      s.invalidated$.next(refresh('rep_1')); tick();
      expect(s.store.invalidatePermissions).toHaveBeenCalled(); expect(s.component.tableRows.length).toBe(0);
      expect(s.component.dynamicFields.length).toBe(0); expect(s.component.exportSelection.manualCount).toBe(0);
    } finally { s.destroy(); }
  });

  it('does not execute pending table work after switching to Kanban and preserves its traditional handler', () => {
    const s = setup(ready(['cpe'],true)); try {
      s.start(); s.invalidated$.next(refresh('rep_1')); s.component.setViewMode('kanban'); tick();
      s.visibility$.next({}); s.connected$.next(); s.invalidated$.next(remove('rep_1')); tick();
      expect(s.api.getProjectedTable).toHaveBeenCalledTimes(1); expect(s.api.getRows).not.toHaveBeenCalled();
      expect(s.legacy.getRepsolContracts).toHaveBeenCalledTimes(2);
      expect(s.api.getCatalogue).toHaveBeenCalledOnceWith('repsol');
      s.created$.next({contractId:'rep_5',estado:'Ativo'});
      expect(s.component.getContractsByStatus('Ativo').map(row=>row.id)).toEqual(['rep_5']);
    } finally { s.destroy(); }
  });

  it('cleans up listeners and the pending debounce when destroyed', () => {
    const s = setup(ready(['cpe'],true)); s.start(); s.updated$.next({contractId:'rep_1',estado:'Ativo'});
    s.destroy(); tick(); expect(s.api.getProjectedTable).toHaveBeenCalledTimes(1);
    expect(s.updated$.observed).toBeFalse(); expect(s.invalidated$.observed).toBeFalse();
    expect(s.visibility$.observed).toBeFalse(); expect(s.observations$.observed).toBeFalse(); expect(s.connected$.observed).toBeFalse();
  });
});


describe('Contract table final authorization and synchronization audit', () => {
  it('does not use the legacy template when an original data column is no longer authorized', () => {
    const restricted = { ...catalogue, fields: catalogue.fields.filter(f => f.key !== 'nif'), defaultColumns: defaults.filter(k => k !== 'nif') };
    const s = setup({ ...ready(restricted.defaultColumns), catalogue: restricted } as ContractTableState);
    try {
      s.start(); expect(s.legacy.getTableContracts).not.toHaveBeenCalled();
      expect(s.api.getProjectedTable).toHaveBeenCalledOnceWith('repsol', restricted, restricted.defaultColumns, jasmine.objectContaining({ offset: 0 }));
      expect(s.component.dynamicFields.some(f => f.key === 'nif')).toBeFalse();
    } finally { s.destroy(); }
  });
  it('does not start a duplicate catalogue request when filters change during queued authorization', () => {
    jasmine.clock().install(); const s = setup(ready(['cpe'], true));
    try {
      s.start(); s.setFilter('estado',['Ativo']); s.visibility$.next({provider:'repsol'});
      expect(s.component.catalogueFilters!.apply()).toBeNull(); s.component.applyCatalogueFilters();
      expect(s.store.load).toHaveBeenCalledTimes(1);
      jasmine.clock().tick(120);
      expect(s.store.load).toHaveBeenCalledTimes(2);
      expect(s.api.getProjectedTable.calls.mostRecent().args[3].filters).toEqual({'estado__eq':'Ativo'});
    } finally { s.destroy(); jasmine.clock().uninstall(); }
  });
});


describe('Repsol SVA — catalogue, filters and projections', () => {
  const field = { key: 'tipoSVA', label: 'Tipo de SVA', group: 'Condições adicionais', type: 'enum' as const,
    defaultVisible: false, filterable: true, sortable: false, filterKey: 'tipoSVA', options: [...REPSOL_SVA_TYPES], source: 'stored' as const };
  function svaReady(columns = defaults, customized = false): ContractTableState {
    const base = ready(columns, customized);
    if (base.status !== 'ready') throw new Error('Expected ready');
    return { ...base, catalogue: { ...base.catalogue, version: 2, filters: [...(base.catalogue.filters ?? []), {key:field.key,label:field.label,group:field.group,filterKey:field.filterKey,type:'enum',operators:['eq','in'],defaultOperator:'eq',options:field.options}], fields: [...base.catalogue.fields, field] } };
  }
  it('uses the authorized enum for filtering without adding a default visible column', () => {
    const s = setup(svaReady()); try {
      s.start(); expect(s.component.customizedTable).toBeFalse();
      expect(s.component.catalogueFilters!.snapshot.definitions.find(item => item.key === 'tipoSVA')).toEqual(jasmine.objectContaining({
        label: field.label, group: field.group, filterKey: field.filterKey, type: 'enum',
        options: [...REPSOL_SVA_TYPES],
      }));
      s.setFilter('tipoSVA','Apoio Luz +');
      const query = s.legacy.getTableContracts.calls.mostRecent().args[1] as ContractTableQuery;
      expect(query.filters?.['tipoSVA__eq']).toBe('Apoio Luz +');
      expect(buildContractTableParams(query).toString()).toContain('tipoSVA__eq=Apoio%20Luz%20%2B');
      expect(s.component.getExportFilters()['tipoSVA__eq']).toBe('Apoio Luz +');
      expect(s.component.activeFilterCount).toBe(1);
    } finally { s.destroy(); }
  });
  it('loads the optional enum via projection and preserves the filter when the column is hidden', () => {
    const s = setup(svaReady(['tipoSVA'], true)); try {
      s.setResponse(() => of(page(0, [{ id: 'rep_1', estado: 'Ativo', tipoSVA: 'Apoio Total' }], null)));
      s.start();
      expect(s.api.getProjectedTable.calls.mostRecent().args[2]).toEqual(['tipoSVA']);
      expect(formatContractTableCell(field, s.component.projectedTableRows[0])).toBe('Apoio Total');
      expect(formatContractTableCell(field, { id: 'rep_2', estado: 'Ativo' })).toBe('-');
      expect(formatContractTableCell(field, { id: 'rep_3', estado: 'Ativo', tipoSVA: null })).toBe('-');
      s.setFilter('tipoSVA','Apoio Total');
      s.setLayout(svaReady(['estado'], true));
      expect(s.component.catalogueFilters!.snapshot.applied.find(item=>item.key==='tipoSVA')?.value).toBe('Apoio Total');
      expect(s.component.getExportFilters()['tipoSVA__eq']).toBe('Apoio Total');
      expect(s.component.catalogueFilters!.snapshot.definitions.some(item => item.key === 'tipoSVA')).toBeTrue();
    } finally { s.destroy(); }
  });
  it('blocks reads and writes after catalogue revocation, then preserves SVA when switching views', () => {
    const s = setup(svaReady()); try {
      s.start(); s.setFilter('tipoSVA','Apoio Dual');
      const previousReads = s.legacy.getTableContracts.calls.count();
      s.setLayout(ready());
      expect(s.component.catalogueFilters!.snapshot.definitions.some(item => item.key === 'tipoSVA')).toBeFalse();
      expect(s.component.catalogueFilters!.snapshot.applied[0].value).toBe('Apoio Dual');
      expect(s.component.contractFiltersUsable).toBeFalse();
      expect(s.component.tableRows.length).toBe(0);
      expect(s.legacy.getTableContracts.calls.count()).toBe(previousReads);
      expect(() => s.component.getExportFilters()).toThrow();
      s.setLayout(svaReady()); s.setFilter('tipoSVA','Apoio Total');
      s.component.setViewMode('kanban');
      expect(s.legacy.getRepsolContracts.calls.mostRecent().args[1].filters).toEqual({'tipoSVA__eq':'Apoio Total'});
      expect(s.component.getExportFilters()).toEqual({'tipoSVA__eq':'Apoio Total'});
    } finally { s.destroy(); }
  });
  it('updates the visible SVA type via the existing selective socket flow', () => {
    jasmine.clock().install(); const s = setup(svaReady(['tipoSVA','updatedAt'], true)); try {
      const row = { id: 'rep_1', estado: 'Ativo', tipoSVA: 'Apoio Dual', updatedAt: '2026-12-04T12:00:00Z' };
      s.setResponse(() => of({ ...page(0, [row], null), total: 1 }));
      s.setRowsResponse(() => of({ provider: 'repsol', contracts: [{ ...row, tipoSVA: 'Apoio Total' }], missingIds: [] }));
      s.start(); s.invalidated$.next({ provider: 'repsol', contractId: 'rep_1', operation: 'refresh' }); jasmine.clock().tick(120);
      expect(s.api.getRows).toHaveBeenCalledTimes(1);
      expect(s.api.getRows.calls.mostRecent().args[2]).toEqual(['tipoSVA','updatedAt']);
      expect(s.component.projectedTableRows[0]['tipoSVA']).toBe('Apoio Total');
    } finally { s.destroy(); jasmine.clock().uninstall(); }
  });
});


describe('Contract table date sorting', () => {
  it('resets the offset, preserves filters/columns/selection, and sends the sort on subsequent pages', () => {
    const s = setup(ready(['dataContrato','cpe'], true)); try {
      s.start(); s.component.loadMoreTable();
      s.setFilter('estado',['Ativo']);
      s.component.exportSelection.selectedIds.add('rep_1');
      s.component.toggleTableSort('dataContrato');
      expect(s.component.tableRows.length).toBe(2);
      expect(s.api.getProjectedTable.calls.mostRecent().args[3]).toEqual(jasmine.objectContaining({offset:0,filters:{'estado__eq':'Ativo'},orderBy:'dataContrato',order:'desc'}));
      s.component.loadMoreTable();
      expect(s.api.getProjectedTable.calls.mostRecent().args[3]).toEqual(jasmine.objectContaining({offset:2,filters:{'estado__eq':'Ativo'},orderBy:'dataContrato',order:'desc'}));
      expect(s.api.getProjectedTable.calls.mostRecent().args[2]).toEqual(['dataContrato','cpe']);
      expect(s.component.exportSelection.isSelected('rep_1')).toBeTrue();
      s.setLayout(ready(['cpe','dataContrato'], true));
      expect(s.component.getTableSortDirection('dataContrato')).toBe('desc');
      s.component.toggleTableSort('dataContrato');
      expect(s.component.tableRows.length).toBe(2);
      expect(s.api.getProjectedTable.calls.mostRecent().args[3]).toEqual(jasmine.objectContaining({offset:0,order:'asc'}));
    } finally { s.destroy(); }
  });
  it('cancels stale sort requests and rejects out-of-order append metadata', () => {
    const s = setup(ready(['dataContrato'], true)); const pending = new Subject<ProjectedContractTableResponse>(); try {
      s.start(); s.setResponse((_columns,query) => query.order==='desc' ? pending : of(page(0,rows.slice(0,2),2,query)));
      s.component.toggleTableSort('dataContrato'); expect(pending.observed).toBeTrue();
      s.component.toggleTableSort('dataContrato'); expect(pending.observed).toBeFalse();
      pending.next(page(0,[rows[2]],null,{orderBy:'dataContrato',order:'desc'}));
      expect(s.component.tableRows.map(r=>r.id)).toEqual(['rep_1','rep_2']);
      s.setResponse(() => of(page(2,rows.slice(2),null))); // wrong server ordering
      s.component.loadMoreTable(); expect(s.component.errorMessage).toBeTruthy();
      expect(s.component.tableRows.map(r=>r.id)).not.toContain('rep_3');
    } finally { s.destroy(); }
  });
  it('recovers once from INVALID_CONTRACT_TABLE_SORT and does not change preferences', () => {
    const s = setup(ready(['dataContrato','cpe'],true)); try {
      s.start(); s.setResponse((_columns,query)=>query.orderBy ? throwError(()=>new HttpErrorResponse({status:400,error:{code:'INVALID_CONTRACT_TABLE_SORT'}})) : of(page(0,rows.slice(0,2),2)));
      s.component.toggleTableSort('dataContrato');
      expect(s.store.load).toHaveBeenCalledTimes(2);
      expect(s.component.getTableSortDirection('dataContrato')).toBeNull();
      expect(s.api.getProjectedTable.calls.mostRecent().args[3].orderBy).toBeUndefined();
      expect(s.api.getProjectedTable.calls.mostRecent().args[2]).toEqual(['dataContrato','cpe']);
      expect(s.component.tableRows.length).toBe(2);
      s.setResponse(()=>throwError(()=>new HttpErrorResponse({status:400,error:{code:'INVALID_CONTRACT_TABLE_SORT'}})));
      s.component.toggleTableSort('dataContrato');
      expect(s.store.load).toHaveBeenCalledTimes(3); expect(s.component.errorMessage).toBeTruthy();
    } finally {s.destroy();}
  });
  it('restores original order when the sorted column is hidden or loses sort permission', () => {
    const s=setup(ready(['dataContrato','cpe'],true)); try {
      s.start(); s.component.toggleTableSort('dataContrato');
      s.setLayout(ready(['cpe'],true));
      expect(s.component.getTableSortDirection('dataContrato')).toBeNull();
      expect(s.api.getProjectedTable.calls.mostRecent().args[3].orderBy).toBeUndefined();
      s.setLayout(ready(['dataContrato','cpe'],true)); s.component.toggleTableSort('dataContrato');
      const next=ready(['dataContrato','cpe'],true);
      if(next.status!=='ready') throw new Error('Expected ready');
      s.setLayout({...next,catalogue:{...catalogue,fields:catalogue.fields.map(f=>({...f,sortable:false}))}});
      expect(s.component.getTableSortDirection('dataContrato')).toBeNull();
      expect(s.api.getProjectedTable.calls.mostRecent().args[3].orderBy).toBeUndefined();
      expect(s.component.tableHeaders.find(f=>f.key==='dataContrato')?.sortable).toBeFalse();
    } finally {s.destroy();}
  });
  it('coalesces sorted socket updates, without prepending or selectively updating a multi-row page', () => {
    jasmine.clock().install(); const s=setup(ready(['dataContrato','updatedAt'],true)); try {
      s.start(); s.component.toggleTableSort('dataContrato');
      for(let i=0;i<200;i++) { s.invalidated$.next({provider:'repsol',contractId:'rep_1',operation:'refresh'}); s.updated$.next({contractId:'rep_2',estado:'Ativo'}); }
      jasmine.clock().tick(120);
      expect(s.api.getRows).not.toHaveBeenCalled(); expect(s.api.getProjectedTable).toHaveBeenCalledTimes(3);
      expect(s.api.getProjectedTable.calls.mostRecent().args[3]).toEqual(jasmine.objectContaining({offset:0,orderBy:'dataContrato',order:'desc'}));
    } finally {s.destroy(); jasmine.clock().uninstall();}
  });
  it('accepts a newly catalogued date without any provider-specific sort whitelist', () => {
    const state=ready(['dataAtivacaoCPE','cpe'],true);
    if(state.status!=='ready') throw new Error('Expected ready');
    const extra={key:'dataAtivacaoCPE',label:'Data de ativação CPE',group:'Datas',type:'date' as const,defaultVisible:false,filterable:false,sortable:true,source:'stored' as const};
    const s=setup({...state,catalogue:{...catalogue,fields:[...catalogue.fields,extra]}}); try {
      s.start(); expect(s.component.tableHeaders[0]).toEqual(extra);
      s.component.toggleTableSort(extra.key);
      expect(s.api.getProjectedTable.calls.mostRecent().args[3]).toEqual(jasmine.objectContaining({orderBy:extra.key,order:'desc'}));
      s.component.toggleTableSort('updatedAt'); // not authorized as sortable or visible
      expect(s.component.getTableSortDirection(extra.key)).toBe('desc');
    } finally {s.destroy();}
  });
  it('does not prepend a legacy row under an active date order and revalidates using the same parameters', () => {
    jasmine.clock().install(); const s=setup(); try {
      s.start(); s.component.toggleTableSort('dataContrato');
      s.updated$.next({contractId:'rep_2',estado:'Ativo'});
      expect(s.component.tableRows.map(r=>r.id)).toEqual(['rep_1','rep_2']);
      jasmine.clock().tick(120);
      expect(s.legacy.getTableContracts).toHaveBeenCalledTimes(3);
      expect(s.legacy.getTableContracts.calls.mostRecent().args[1]).toEqual(jasmine.objectContaining({orderBy:'dataContrato',order:'desc'}));
      s.connected$.next(); jasmine.clock().tick(120);
      expect(s.legacy.getTableContracts.calls.mostRecent().args[1]).toEqual(jasmine.objectContaining({orderBy:'dataContrato',order:'desc'}));
    } finally {s.destroy(); jasmine.clock().uninstall();}
  });
  it('omits sort parameters by default even if filter data contains reserved sort keys', () => {
    const params=buildContractTableParams({filters:{search:'X',orderBy:'untrusted',order:'asc'}});
    expect(params.has('orderBy')).toBeFalse(); expect(params.has('order')).toBeFalse();
    expect(params.get('search')).toBe('X');
  });
  it('passes active order to selective reads when there is exactly one total row', () => {
    jasmine.clock().install(); const s=setup(ready(['dataContrato'],true)); try {
      s.setResponse((_columns,query)=>of({...page(0,[rows[0]],null,query),total:1})); s.start(); s.component.toggleTableSort('dataContrato');
      s.invalidated$.next({provider:'repsol',contractId:'rep_1',operation:'refresh'}); jasmine.clock().tick(120);
      expect(s.api.getRows).toHaveBeenCalledOnceWith('repsol',catalogue,['dataContrato'],['rep_1'],jasmine.objectContaining({orderBy:'dataContrato',order:'desc'}));
    } finally {s.destroy(); jasmine.clock().uninstall();}
  });
});


describe('Repsol catalogue rejection and initial loading', () => {
  it('does not retry a rejected table filter without explicit user action', () => {
    const s = setup(ready(['cpe'], true)); try {
      s.start();
      s.setResponse(() => throwError(() => new HttpErrorResponse({status:400,error:{code:'INVALID_CONTRACT_FILTER'}})));
      s.setFilter('nif','001');
      expect(s.store.load).toHaveBeenCalledTimes(2);
      expect(s.api.getProjectedTable).toHaveBeenCalledTimes(2);
      expect(s.component.tableRows.length).toBe(0);
      expect(s.component.catalogueFilters!.snapshot.draft).toEqual([{key:'nif',value:'001'}]);
      expect(s.component.catalogueFilters!.appliedQuery).toBeNull();
      expect(s.component.showFilters).toBeTrue();
      s.component.retryTable(); s.component.loadMoreTable(); s.component.openBulkUpdateModal();
      expect(s.api.getProjectedTable).toHaveBeenCalledTimes(2); expect(s.component.bulkUpdateModalOpen).toBeFalse();
      s.setResponse(() => of(page(0,rows,null)));
      s.setFilter('nif','012345678');
      expect(s.api.getProjectedTable.calls.mostRecent().args[3].filters).toEqual({nif__eq:'012345678'});
    } finally { s.destroy(); }
  });
  it('waits for the catalogue on direct Kanban entry and does not request table preferences', () => {
    const s=setup(ready(),'kanban'); const pending=new Subject<ContractTableCatalogue>();
    try {
      s.api.getCatalogue.and.returnValue(pending); s.start();
      expect(s.legacy.getRepsolContracts).not.toHaveBeenCalled(); expect(s.component.isLoadingKanban).toBeTrue();
      pending.next(catalogue); pending.complete();
      expect(s.legacy.getRepsolContracts).toHaveBeenCalledOnceWith('usr_test',{offset:5,filters:{}});
      expect(s.store.load).not.toHaveBeenCalled();
    } finally {s.destroy();}
  });
  it('blocks Kanban on invalid filters and preserves the criteria through recovery', () => {
    const s=setup(ready(),'kanban'); try {
      s.start(); s.legacy.getRepsolContracts.and.returnValue(throwError(()=>new HttpErrorResponse({status:400,error:{code:'INVALID_CONTRACT_FILTER'}})));
      s.setFilter('nif','123');
      expect(s.legacy.getRepsolContracts).toHaveBeenCalledTimes(2); expect(s.api.getCatalogue).toHaveBeenCalledTimes(2);
      expect(s.component.contractFiltersUsable).toBeFalse(); expect(s.component.catalogueFilters!.snapshot.draft[0].value).toBe('123');
      s.legacy.getRepsolContracts.and.returnValue(of({total:0,states:[]}));
      s.setFilter('nif','123123123');
      expect(s.legacy.getRepsolContracts).toHaveBeenCalledTimes(3);
      expect(s.legacy.getRepsolContracts.calls.mostRecent().args[1]).toEqual({offset:5,filters:{nif__eq:'123123123'}});
    } finally {s.destroy();}
  });
  it('preserves the applied criteria when an old Kanban result arrives after a filter change', () => {
    const s=setup(ready(),'kanban'); const pending=new Subject<any>(); try {
      s.legacy.getRepsolContracts.and.returnValue(pending); s.start();
      s.legacy.getRepsolContracts.and.returnValue(of({total:0,states:[]})); s.setFilter('nif','123');
      pending.next({total:1,states:[{estado:'Ativo',contracts:[rows[0]],hasMore:false,nextOffset:null}]}); pending.complete();
      expect(s.component.totalContracts).toBe(0); expect(s.component.contracts.length).toBe(0);
    } finally { s.destroy(); }
  });
});


describe('Catalogue filter pagination', () => {
  it('narrows a Kanban page to its column without duplicating state parameters or losing other filters', () => {
    const s=setup(ready(),'kanban'); try {
      s.legacy.getRepsolContracts.and.returnValue(of({total:3,states:[{estado:'Ativo',contracts:[rows[0]],hasMore:true,nextOffset:10},{estado:'Baixa',contracts:[rows[1]],hasMore:false,nextOffset:null}]}));
      s.start(); const filters=s.component.catalogueFilters!;
      filters.setSelection({key:'estado',value:['Ativo','Baixa']}); filters.setSelection({key:'nif',value:'123'});
      filters.apply(); s.component.applyCatalogueFilters();
      s.component.loadMore('Ativo');
      const query=s.legacy.getRepsolContracts.calls.mostRecent().args[1];
      expect(query.offset).toBe(10); expect(query.estado).toBe('Ativo');
      expect(query.filters).toEqual({estado__in:['Ativo','Baixa'],nif__contains:'123'});
      const params=buildContractTableParams(query);
      expect(params.get('estado')).toBe('Ativo'); expect(params.has('estado__in')).toBeFalse(); expect(params.get('nif__contains')).toBe('123');
      expect(s.component.getExportFilters()).toEqual({estado__in:['Ativo','Baixa'],nif__contains:'123'});
    } finally {s.destroy();}
  });
});


describe('Persisted contract ordering', () => {
  it('uses the saved date even if hidden, across table pages and both views', () => {
    const sort: ContractTableSort = { orderBy: 'dataContrato', order: 'asc' };
    const s = setup(ready(['cpe'], true), 'table', sort);
    try {
      s.start();
      expect(s.component.currentContractSort).toEqual(sort);
      expect(s.api.getProjectedTable.calls.mostRecent().args[3]).toEqual(jasmine.objectContaining(sort));
      s.component.loadMoreTable();
      expect(s.api.getProjectedTable.calls.mostRecent().args[3]).toEqual(jasmine.objectContaining({...sort,offset:2}));
      s.component.setViewMode('kanban');
      expect(s.legacy.getRepsolContracts.calls.mostRecent().args[1]).toEqual(jasmine.objectContaining(sort));
      s.component.setViewMode('table');
      expect(s.api.getProjectedTable.calls.mostRecent().args[3]).toEqual(jasmine.objectContaining(sort));
      expect(s.prefs.saveContractSort).not.toHaveBeenCalled();
    } finally { s.destroy(); }
  });
  it('saves only changed preferences, retains prior order after failure', () => {
    const sort: ContractTableSort = {orderBy:'dataContrato',order:'asc'};
    const s=setup();
    try {
      s.start(); s.component.saveContractSort(sort);
      expect(s.prefs.saveContractSort).toHaveBeenCalledOnceWith('repsol',sort);
      expect(s.component.currentContractSort).toEqual(sort);
      s.component.saveContractSort(sort);
      expect(s.prefs.saveContractSort).toHaveBeenCalledTimes(1);
      expect(s.legacy.getTableContracts).toHaveBeenCalledTimes(2);
      s.prefs.saveContractSort.and.returnValue(throwError(()=>Error('failure')));
      s.component.saveContractSort({orderBy:'dataRegisto',order:'desc'});
      expect(s.component.currentContractSort).toEqual(sort);
      expect(s.component.sortPreferenceError).toBeTruthy();
      expect(s.legacy.getTableContracts).toHaveBeenCalledTimes(2);
    } finally { s.destroy(); }
  });
  it('falls back safely when the stored field is no longer authorized', () => {
    const s=setup(ready(), 'table', {orderBy:'removedDate',order:'asc'});
    try {
      s.start(); expect(s.component.currentContractSort).toEqual(DEFAULT_CONTRACT_SORT);
      expect(s.legacy.getTableContracts.calls.mostRecent().args[1].orderBy).toBeUndefined();
      expect(s.prefs.saveContractSort).not.toHaveBeenCalled();
    } finally {s.destroy();}
  });
});
