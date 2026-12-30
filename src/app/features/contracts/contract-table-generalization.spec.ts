import { DEFAULT_CONTRACT_SORT } from '../../core/utils/contract-sort-preferences';
import { buildContractFiltersParams } from '../../core/utils/contract-kanban';
import { buildContractTableParams } from '../../core/utils/contract-table';
import type { ContractTableQuery, ContractTableSort } from '../../core/utils/contract-table';
import { Injector, type Type } from '@angular/core';
import { BehaviorSubject, of, Subject } from 'rxjs';
import type { ContractTableCatalogue, ContractTableInvalidatedEvent, ContractTableRow } from '../../core/models/contract-table.model';
import { ContractFilterStateService } from '../../core/services/contract-filter-state';
import { Auth } from '../../core/services/auth';
import { ContractTableService, type ContractTableSession } from '../../core/services/contract-table';
import { ContractTableStateService, type ContractTableState } from '../../core/services/contract-table-state';
import { PreferencesService } from '../../core/services/preferences';
import { SocketService } from '../../core/services/socket';
import type { ClientContractProvider } from '../../core/services/client';
import type { ContractTableHost } from '../../core/utils/contract-table-host';
import type { ContractListItemBase, ContractListSocketPayload } from '../../core/utils/contract-kanban';
import type { ContractExportSelection } from '../../core/utils/contract-export';
import { ContractTableCell } from '../../shared/components/contract-table-cell/contract-table-cell';
import { AudaxB2BContracts } from './audax-b2b-contracts/audax-b2b-contracts';
import { AudaxB2BContractService } from '../../core/services/audax-b2b-contract';
import { EdpPowerGasContracts } from './edp-power-gas-contracts/edp-power-gas-contracts';
import { EdpPowerGasContractService } from '../../core/services/edp-power-gas-contract';
import { EdpSolarContracts } from './edp-solar-contracts/edp-solar-contracts';
import { EdpSolarContractService } from '../../core/services/edp-solar-contract';
import { EndesaB2BContracts } from './endesa-b2b-contracts/endesa-b2b-contracts';
import { EndesaB2BContractService } from '../../core/services/endesa-b2b-contract';
import { EzuB2BContracts } from './ezu-b2b-contracts/ezu-b2b-contracts';
import { EzuB2BContractService } from '../../core/services/ezu-b2b-contract';
import { GalpPowerGasContracts } from './galp-power-gas-contracts/galp-power-gas-contracts';
import { GalpPowerGasContractService } from '../../core/services/galp-power-gas-contract';
import { GalpSolarContracts } from './galp-solar-contracts/galp-solar-contracts';
import { GalpSolarContractService } from '../../core/services/galp-solar-contract';
import { IberdrolaContracts } from './iberdrola-contracts/iberdrola-contracts';
import { IberdrolaContractService } from '../../core/services/iberdrola-contract';
import { IberdrolaSolarContracts } from './iberdrola-solar-contracts/iberdrola-solar-contracts';
import { IberdrolaSolarContractService } from '../../core/services/iberdrola-solar-contract';
import { MeoEnergiasContracts } from './meo-energias-contracts/meo-energias-contracts';
import { MeoEnergiasContractService } from '../../core/services/meo-energias-contract';
import { NossaEnergiaB2BContracts } from './nossa-energia-b2b-contracts/nossa-energia-b2b-contracts';
import { NossaEnergiaB2BContractService } from '../../core/services/nossa-energia-b2b-contract';
import { PlenitudeB2BContracts } from './plenitude-b2b-contracts/plenitude-b2b-contracts';
import { PlenitudeB2BContractService } from '../../core/services/plenitude-b2b-contract';
import { PortulogosB2BContracts } from './portulogos-b2b-contracts/portulogos-b2b-contracts';
import { PortulogosB2BContractService } from '../../core/services/portulogos-b2b-contract';
import { PortulogosContracts } from './portulogos-contracts/portulogos-contracts';
import { PortulogosContractService } from '../../core/services/portulogos-contract';
import { RepsolContracts } from './repsol-contracts/repsol-contracts';
import { RepsolContractService } from '../../core/services/repsol-contract';
import { VodafoneContracts } from './vodafone-contracts/vodafone-contracts';
import { VodafoneContractService } from '../../core/services/vodafone-contract';
import { WallboxContracts } from './wallbox-contracts/wallbox-contracts';
import { WallboxContractService } from '../../core/services/wallbox-contract';
import { YesEnergyContracts } from './yes-energy-contracts/yes-energy-contracts';
import { YesEnergyContractService } from '../../core/services/yes-energy-contract';
interface ProviderCase {
  provider: ClientContractProvider;
  component: Type<ContractTableHost<ContractListItemBase> & { ngOnInit(): void; exportSelection?: ContractExportSelection }>;
  service: Type<unknown>;
  created: string;
  updated: string;
  kanban: string;
  selection: boolean;
}
const cases: ProviderCase[] = [
  { provider: 'audax-b2b', component: AudaxB2BContracts, service: AudaxB2BContractService, created: 'listenAudaxB2BContractCreated', updated: 'listenAudaxB2BContractUpdated', kanban: 'getAudaxB2BContracts', selection: true },
  { provider: 'edp', component: EdpPowerGasContracts, service: EdpPowerGasContractService, created: 'listenEdpPowerGasContractCreated', updated: 'listenEdpPowerGasContractUpdated', kanban: 'getEdpPowerGasContracts', selection: true },
  { provider: 'edp-solar', component: EdpSolarContracts, service: EdpSolarContractService, created: 'listenEdpSolarContractCreated', updated: 'listenEdpSolarContractUpdated', kanban: 'getByFollowerId', selection: true },
  { provider: 'endesa-b2b', component: EndesaB2BContracts, service: EndesaB2BContractService, created: 'listenEndesaB2BContractCreated', updated: 'listenEndesaB2BContractUpdated', kanban: 'getEndesaB2BContracts', selection: true },
  { provider: 'ezu-b2b', component: EzuB2BContracts, service: EzuB2BContractService, created: 'listenEzuB2BContractCreated', updated: 'listenEzuB2BContractUpdated', kanban: 'getEzuB2BContracts', selection: true },
  { provider: 'galp-power-gas', component: GalpPowerGasContracts, service: GalpPowerGasContractService, created: 'listenGalpPowerGasContractCreated', updated: 'listenGalpPowerGasContractUpdated', kanban: 'getByFollowerId', selection: true },
  { provider: 'galp-solar', component: GalpSolarContracts, service: GalpSolarContractService, created: 'listenGalpSolarContractCreated', updated: 'listenGalpSolarContractUpdated', kanban: 'getByFollowerId', selection: true },
  { provider: 'iberdrola', component: IberdrolaContracts, service: IberdrolaContractService, created: 'listenIberdrolaContractCreated', updated: 'listenIberdrolaContractUpdated', kanban: 'getIberdrolaContracts', selection: true },
  { provider: 'iberdrola-solar', component: IberdrolaSolarContracts, service: IberdrolaSolarContractService, created: 'listenIberdrolaSolarContractCreated', updated: 'listenIberdrolaSolarContractUpdated', kanban: 'getByFollowerId', selection: true },
  { provider: 'meo-energias', component: MeoEnergiasContracts, service: MeoEnergiasContractService, created: 'listenMeoEnergiasContractCreated', updated: 'listenMeoEnergiasContractUpdated', kanban: 'getMeoEnergiasContracts', selection: true },
  { provider: 'nossa-energia-b2b', component: NossaEnergiaB2BContracts, service: NossaEnergiaB2BContractService, created: 'listenNossaEnergiaB2BContractCreated', updated: 'listenNossaEnergiaB2BContractUpdated', kanban: 'getNossaEnergiaB2BContracts', selection: true },
  { provider: 'plenitude-b2b', component: PlenitudeB2BContracts, service: PlenitudeB2BContractService, created: 'listenPlenitudeB2BContractCreated', updated: 'listenPlenitudeB2BContractUpdated', kanban: 'getPlenitudeB2BContracts', selection: true },
  { provider: 'portulogos-b2b', component: PortulogosB2BContracts, service: PortulogosB2BContractService, created: 'listenPortulogosB2BContractCreated', updated: 'listenPortulogosB2BContractUpdated', kanban: 'getPortulogosB2BContracts', selection: true },
  { provider: 'portulogos', component: PortulogosContracts, service: PortulogosContractService, created: 'listenPortulogosContractCreated', updated: 'listenPortulogosContractUpdated', kanban: 'getPortulogosContracts', selection: true },
  { provider: 'repsol', component: RepsolContracts, service: RepsolContractService, created: 'listenRepsolContractCreated', updated: 'listenRepsolContractUpdated', kanban: 'getRepsolContracts', selection: true },
  { provider: 'vodafone', component: VodafoneContracts, service: VodafoneContractService, created: 'listenVodafoneContractCreated', updated: 'listenVodafoneContractUpdated', kanban: 'getVodafoneContracts', selection: true },
  { provider: 'wallbox', component: WallboxContracts, service: WallboxContractService, created: 'listenWallboxContractCreated', updated: 'listenWallboxContractUpdated', kanban: 'getWallboxContracts', selection: true },
  { provider: 'yes-energy', component: YesEnergyContracts, service: YesEnergyContractService, created: 'listenYesEnergyContractCreated', updated: 'listenYesEnergyContractUpdated', kanban: 'getYesEnergyContracts', selection: true },
];

function setup(entry: ProviderCase, customized = false, savedSort: ContractTableSort = DEFAULT_CONTRACT_SORT) {
  const date = entry.provider === 'vodafone' ? 'dataAssinatura' : 'dataContrato';
  const defaults = ['id','nomeClienteEmpresa','nif','nomeRegistoCE',date,'dataRegisto','dataAgendamento','estado'];
  const fields = [...defaults,'numeroDocumentos','temObservacoes'];
  const catalogue: ContractTableCatalogue = { provider: entry.provider, version: 1, filterVersion: 2, filters: [
      {key:'nif',label:'NIF',group:'Cliente',filterKey:'nif',type:'identifier',operators:['eq','contains'],defaultOperator:'eq',digitsOnly:true},
      {key:'contacto',label:'Contacto responsável',group:'Cliente',filterKey:'contactoResponsavel',type:'identifier',operators:['eq','contains'],defaultOperator:'contains',digitsOnly:true},
      {key:'estado',label:'Estado',group:'Contrato',filterKey:'estado',type:'enum',operators:['eq','in'],defaultOperator:'eq',options:['Ativo','Baixa']},
      {key:'potencia',label:'Potência',group:'Produto',filterKey:'potencia',type:'enum',operators:['eq','in'],defaultOperator:'eq',options:['6,9','3,45']},
      {key:'indexed',label:'Tarifa',group:'Produto',filterKey:'indexed',type:'boolean',operators:['eq'],defaultOperator:'eq'},
      {key:'date',label:'Agendamento',group:'Datas',filterKey:'agendamento',type:'date',operators:['gte','lt'],defaultOperator:'gte'},
      {key:'team',label:'Equipa',group:'Contrato',filterKey:'teamId',type:'identifier',operators:['eq'],defaultOperator:'eq'},
      {key:'user',label:'Utilizador',group:'Contrato',filterKey:'userId',type:'identifier',operators:['eq'],defaultOperator:'eq'},
    ], defaultColumns: defaults,
    fields: fields.map(key => ({ key, label: key, group: 'Dados', type: key === 'numeroDocumentos' ? 'number' : key === 'temObservacoes' ? 'boolean' : key.startsWith('data') ? 'date' : 'string', defaultVisible: defaults.includes(key), filterable: true, sortable: key.startsWith('data'), source: 'stored' })) };
  const ready = (columns = defaults, isCustomized = customized): ContractTableState => ({ status: 'ready', provider: entry.provider,
    catalogue, preference: { provider: entry.provider, catalogueVersion: 1, customized: isCustomized, columns }, columns, persistence: 'saved' });
  const state$ = new BehaviorSubject<ContractTableState>({status: 'idle'});
  const session$ = new BehaviorSubject<ContractTableSession | null>({ userId: 'usr_test', revision: 1 });
  const created$ = new Subject<ContractListSocketPayload>();
  const updated$ = new Subject<ContractListSocketPayload>();
  const invalidated$ = new Subject<ContractTableInvalidatedEvent>();
  const visibility$ = new Subject<unknown>();
  const observations$ = new Subject<unknown>();
  const connected$ = new Subject<void>();
  const legacyRows = [{id:'contract_1',estado:'Ativo',nomeClienteEmpresa:'Cliente', [date]:'2026-12-01',
    ...(entry.provider === 'meo-energias' ? { unassignedHistoricalUser: true, historicalAssigneeName: 'Histórico' } : {})}];
  const projectedRows: ContractTableRow[] = [{ id:'contract_1', estado:'Ativo', numeroDocumentos:0, temObservacoes:false,
    ...(entry.provider === 'meo-energias' ? { unassignedHistoricalUser: true } : {}) }];
  const page = (contracts: Array<{id:string; estado:string}>, query: ContractTableQuery = {}) => ({ total: contracts.length, offset:0, limit:55, hasMore:false, nextOffset:null, orderBy:query.orderBy ?? 'updatedAt',order:query.order ?? 'desc',contracts });
  const store = { state$, get snapshot(){return state$.value;}, load:jasmine.createSpy().and.callFake(() => { state$.next({status:'loading',provider:entry.provider}); state$.next(ready(customized ? ['numeroDocumentos','temObservacoes'] : defaults)); }),
    clear:jasmine.createSpy().and.callFake(()=>state$.next({status:'idle'})), invalidatePermissions:jasmine.createSpy().and.callFake(()=>state$.next({status:'idle'})),discardPendingWrites:jasmine.createSpy() };
  const api = { session$, getCatalogue: jasmine.createSpy().and.returnValue(of(catalogue)), getProjectedTable:jasmine.createSpy().and.callFake((_p, _c, _f, query: ContractTableQuery) => of(page(projectedRows, query))), getRows:jasmine.createSpy().and.returnValue(of({provider:entry.provider,contracts:projectedRows,missingIds:[]})) };
  const legacy = { getTableContracts:jasmine.createSpy().and.callFake((_id, query: ContractTableQuery) => of(page(legacyRows, query))), [entry.kanban]:jasmine.createSpy().and.callFake((_id, query) => of({total:0,states:[],orderBy:query.orderBy ?? 'updatedAt',order:query.order ?? 'desc'})) };
  const socket = { [entry.created]:()=>created$, [entry.updated]:()=>updated$,listenContractTableInvalidated:()=>invalidated$,listenContractVisibilityInvalidated:()=>visibility$,listenContractObservationMessage:()=>observations$,listenConnected:()=>connected$,isConnected:()=>true };
  const injector = Injector.create({providers:[entry.component,ContractFilterStateService,{provide:entry.service,useValue:legacy},{provide:Auth,useValue:{getCurrentUser:()=>({id:'usr_test'}),roleIncludes:()=>true}},{provide:PreferencesService,useValue:{getContractsDefaultView:()=> 'table',getContractSort:()=>savedSort,preferences$:new BehaviorSubject({})}},{provide:SocketService,useValue:socket},{provide:ContractTableStateService,useValue:store},{provide:ContractTableService,useValue:api}]});
  const component = injector.get(entry.component);
  return {component, store, api, legacy, catalogue, defaults, date, created$, updated$, invalidated$, visibility$, connected$, observations$,
    setLayout:(columns:string[], custom=true)=>state$.next(ready(columns,custom)), start:()=>component.ngOnInit(), destroy:()=>injector.destroy()};
}

describe('Contract table generalization', () => {
  for (const entry of cases) {
    it(`${entry.provider}: cycles original and custom headers using only the catalogue and server ordering`, () => {
      const s=setup(entry); try {
        s.start();
        expect(s.component.tableHeaders.find(f=>f.key===s.date)?.sortable).toBeTrue();
        expect(s.component.tableHeaders.find(f=>f.key==='estado')?.sortable).toBeFalse();
        s.component.toggleTableSort('estado');
        expect(s.legacy.getTableContracts).toHaveBeenCalledTimes(1);
        s.component.toggleTableSort(s.date);
        expect(s.component.getTableSortDirection(s.date)).toBe('desc');
        expect(s.legacy.getTableContracts.calls.mostRecent().args[1]).toEqual(jasmine.objectContaining({offset:0,orderBy:s.date,order:'desc'}));
        s.component.toggleTableSort(s.date);
        expect(s.component.getTableSortDirection(s.date)).toBe('asc');
        expect(s.legacy.getTableContracts.calls.mostRecent().args[1].order).toBe('asc');
        s.component.toggleTableSort(s.date);
        expect(s.component.getTableSortDirection(s.date)).toBeNull();
        expect(s.legacy.getTableContracts.calls.mostRecent().args[1].orderBy).toBeUndefined();
        s.setLayout([s.date,'numeroDocumentos']);
        s.component.toggleTableSort(s.date);
        expect(s.api.getProjectedTable.calls.mostRecent().args[3]).toEqual(jasmine.objectContaining({offset:0,orderBy:s.date,order:'desc'}));
        s.component.setViewMode('kanban');
        s.component.toggleTableSort(s.date);
        expect(s.legacy[entry.kanban]).toHaveBeenCalledTimes(1);
        expect(s.api.getProjectedTable).toHaveBeenCalledTimes(2);
      } finally {s.destroy();}
    });
    it(`${entry.provider}: preserves original request and selection capabilities; promotes loaded fields without HTTP`, () => {
      const s=setup(entry); try {
        s.start(); expect(s.component.tableProvider).toBe(entry.provider);
        expect(s.store.load).toHaveBeenCalledOnceWith(entry.provider);
        expect(s.legacy.getTableContracts).toHaveBeenCalledTimes(1); expect(s.api.getProjectedTable).not.toHaveBeenCalled();
        expect(s.component.customizedTable).toBeFalse(); expect(s.component.tableRowCount).toBe(1);
        expect(!!s.component.exportSelection).toBe(entry.selection);
        s.component.exportSelection?.selectedIds.add('contract_1');
        s.setLayout([s.date,'estado']); expect(s.component.customizedTable).toBeTrue();
        expect(s.api.getProjectedTable).not.toHaveBeenCalled(); expect(s.component.projectedTableRows[0][s.date]).toBe('2026-12-01');
        if(entry.selection) expect(s.component.exportSelection?.isSelected('contract_1')).toBeTrue();
        if(entry.provider==='meo-energias') {
          expect(s.component.projectedTableRows[0].unassignedHistoricalUser).toBeTrue();
          expect(s.component.projectedTableRows[0]['historicalAssigneeName']).toBeUndefined();
          expect(s.component.showHistoricalAssignment(s.component.dynamicFields[0],true)).toBeTrue();
        }
        s.setLayout(['estado']); expect(s.api.getProjectedTable).not.toHaveBeenCalled();
        s.setLayout(['numeroDocumentos']); expect(s.api.getProjectedTable).toHaveBeenCalledOnceWith(entry.provider,s.catalogue,['numeroDocumentos'],jasmine.objectContaining({offset:0}));
        s.component.setViewMode('kanban'); expect(s.legacy[entry.kanban]).toHaveBeenCalledTimes(1);
        expect(s.component.customizedTable).toBeFalse(); expect(s.component.projectedTableRows).toEqual([]);
      } finally {s.destroy();}
    });
    it(`${entry.provider}: requests only authorized projected fields and isolates socket invalidations`, () => {
      const s=setup(entry,true); try {
        s.start(); expect(s.legacy.getTableContracts).not.toHaveBeenCalled();
        expect(s.api.getProjectedTable).toHaveBeenCalledOnceWith(entry.provider,s.catalogue,['numeroDocumentos','temObservacoes'],jasmine.objectContaining({offset:0}));
        expect(s.component.contracts).toEqual([]); expect(s.component.projectedTableRows[0].numeroDocumentos).toBe(0);
        const other = entry.provider==='repsol'?'edp':'repsol';
        s.invalidated$.next({provider:other,contractId:'contract_1',operation:'remove'});
        expect(s.component.tableRows.length).toBe(1);
        s.component.exportSelection?.selectedIds.add('contract_1');
        s.invalidated$.next({provider:entry.provider,contractId:'contract_1',operation:'remove'});
        expect(s.component.tableRows.length).toBe(0);
        expect(s.component.exportSelection?.isSelected('contract_1') ?? false).toBeFalse();
      } finally {s.destroy();}
    });
  }
  it('formats the shared cell without dropping false, zero or leading zeros', () => {
    const cell = new ContractTableCell();
    const field = {key:'nif',label:'NIF',group:'Dados',type:'string' as const,source:'stored' as const,defaultVisible:true,filterable:true,sortable:false,format:'identifier' as const};
    cell.row={id:'a',estado:'Ativo',nif:'000001234',numeroDocumentos:0,temObservacoes:false};
    cell.field=field; expect(cell.value).toBe('000001234');
    cell.field={...field,key:'numeroDocumentos',type:'number',format:undefined}; expect(cell.value).toBe('0');
    cell.field={...field,key:'temObservacoes',type:'boolean',format:undefined}; expect(cell.value).toBe('Não');
    cell.field={...field,key:'estado',format:undefined};cell.statusClass='status-active'; expect(cell.cellClass).toBe('status-badge status-active');
  });
});


describe('Catalogue v2 provider integration', () => {
  for (const entry of cases) {
    it(`${entry.provider}: applies the exact same validated criteria to Table and Kanban and preserves them through sorting and projection`, () => {
      const s = setup(entry); try {
        s.start(); const filters = s.component.catalogueFilters!;
        expect(s.api.getCatalogue).not.toHaveBeenCalled();
        filters.setSelection({key:'nif',value:'001'});
        filters.setSelection({key:'contacto',value:'0912'});
        filters.setSelection({key:'estado',value:['Ativo','Baixa']});
        filters.setSelection({key:'potencia',value:['6,9','3,45']});
        filters.setSelection({key:'indexed',value:false});
        filters.setSelection({key:'date',value:'2026-03-29'});
        filters.setSelection({key:'team',value:'tea_1'});
        filters.setSelection({key:'user',value:'usr_1'});
        expect(s.legacy.getTableContracts).toHaveBeenCalledTimes(1);
        const expected = {nif__contains:'001',contactoResponsavel__contains:'0912',estado__in:['Ativo','Baixa'],potencia__in:['6,9','3,45'],indexed__eq:false,agendamento__gte:'2026-03-29T00:00:00.000Z',agendamento__lt:'2026-03-29T23:00:00.000Z',teamId__eq:'tea_1',userId__eq:'usr_1'};
        expect(filters.apply()?.filters).toEqual(expected);
        s.component.applyCatalogueFilters();
        const tableQuery = s.legacy.getTableContracts.calls.mostRecent().args[1];
        expect(tableQuery).toEqual({filters:expected,offset:0});
        const params = buildContractTableParams(tableQuery);
        expect(params.getAll('potencia__in')).toEqual(['6,9','3,45']);
        expect(params.get('estado')).toBeNull();
        expect(params.get('indexed__eq')).toBe('false');
        s.component.toggleTableSort(s.date); s.setLayout(['numeroDocumentos']);
        expect(s.api.getProjectedTable.calls.mostRecent().args[3].filters).toEqual(expected);
        s.component.setViewMode('kanban');
        const kanbanQuery = s.legacy[entry.kanban].calls.mostRecent().args[1];
        expect(kanbanQuery).toEqual({offset:5,filters:expected});
        const kanbanParams = buildContractFiltersParams(kanbanQuery.filters,kanbanQuery.offset,kanbanQuery.estado);
        expect(kanbanParams.has('orderBy')).toBeFalse(); expect(kanbanParams.has('fields')).toBeFalse();
        expect(s.api.getCatalogue).not.toHaveBeenCalled();
        s.component.setViewMode('table');
        expect(s.legacy.getTableContracts.calls.mostRecent().args[1].filters).toEqual(expected);
      } finally { s.destroy(); }
    });
    it(`${entry.provider}: switches between exact and partial NIF without losing leading zeros and clears only on explicit application`, () => {
      const s=setup(entry); try {
        s.start(); const filters=s.component.catalogueFilters!;
        filters.setSelection({key:'nif',value:'012345678'}); filters.apply(); s.component.applyCatalogueFilters();
        expect(s.legacy.getTableContracts.calls.mostRecent().args[1].filters).toEqual({nif__eq:'012345678'});
        filters.setSelection({key:'nif',value:'012'});
        expect(filters.appliedQuery?.filters).toEqual({nif__eq:'012345678'});
        filters.apply(); s.component.applyCatalogueFilters();
        expect(s.legacy.getTableContracts.calls.mostRecent().args[1].filters).toEqual({nif__contains:'012'});
        s.component.clearCatalogueFilters();
        expect(s.legacy.getTableContracts.calls.mostRecent().args[1].filters).toEqual({});
      } finally { s.destroy(); }
    });
  }
});

describe('Filtered Kanban synchronization',()=>{
  for(const entry of cases) {
    it(`${entry.provider}: coalesces 600 filtered Kanban events into one refresh`,()=>{
      jasmine.clock().install(); const s=setup(entry);try{
        s.start();s.component.catalogueFilters!.setSelection({key:'nif',value:'001'});s.component.catalogueFilters!.apply();s.component.applyCatalogueFilters();s.component.setViewMode('kanban');
        const spy=s.legacy[entry.kanban];spy.calls.reset();
        for(let i=0;i<200;i++){const contractId=`contract_${i}`;s.updated$.next({contractId,estado:'Ativo'});s.invalidated$.next({provider:entry.provider,contractId,operation:'refresh'});s.updated$.next({contractId,estado:'Ativo'});}
        expect(spy).not.toHaveBeenCalled();jasmine.clock().tick(120);expect(spy).toHaveBeenCalledOnceWith('usr_test',{offset:5,filters:{nif__contains:'001'}});
      }finally{s.destroy();jasmine.clock().uninstall();}
    });
  }
});


describe('Final filter audit: synchronization races', () => {
  for (const entry of cases) {
    it(`${entry.provider}: revalidates an original filtered table after an observation event`, () => {
      jasmine.clock().install(); const s=setup(entry); try {
        s.start(); const filters=s.component.catalogueFilters!;
        filters.setSelection({key:'nif',value:'001'}); filters.apply(); s.component.applyCatalogueFilters();
        s.legacy.getTableContracts.calls.reset();
        s.observations$.next({provider:entry.provider,contractId:'contract_1'});
        s.observations$.next({provider:entry.provider,contractId:'contract_1'});
        expect(s.legacy.getTableContracts).not.toHaveBeenCalled();
        jasmine.clock().tick(120);
        expect(s.legacy.getTableContracts).toHaveBeenCalledOnceWith('usr_test',jasmine.objectContaining({filters:{nif__contains:'001'},offset:0}));
      } finally {s.destroy();jasmine.clock().uninstall();}
    });
    it(`${entry.provider}: does not merge a legacy update after a removal while Kanban refresh is queued`, () => {
      jasmine.clock().install(); const s=setup(entry); try {
        s.start(); s.component.setViewMode('kanban');
        const spy=s.legacy[entry.kanban]; spy.calls.reset();
        s.invalidated$.next({provider:entry.provider,contractId:'contract_1',operation:'remove'});
        s.updated$.next({contractId:'contract_1',estado:'Ativo'});
        expect(s.component.contracts.some(row=>row.id==='contract_1')).toBeFalse();
        expect(spy).not.toHaveBeenCalled(); jasmine.clock().tick(120);
        expect(spy).toHaveBeenCalledOnceWith('usr_test',{offset:5,filters:{}});
      } finally {s.destroy();jasmine.clock().uninstall();}
    });
  }
});


describe('Applied-filter chip integration', () => {
  for (const entry of cases) {
    it(`${entry.provider}: opens the existing editor without reloading contracts or applying drafts`, () => {
      const s=setup(entry); try {
        s.start(); const filters=s.component.catalogueFilters!;
        filters.setSelection({key:'nif',value:'001'}); filters.apply(); s.component.applyCatalogueFilters();
        s.legacy.getTableContracts.calls.reset(); s.api.getProjectedTable.calls.reset();
        s.component.editAppliedFilter('nif');
        expect((s.component as unknown as {showFilters:boolean}).showFilters).toBeTrue();
        expect(s.component.filterFocusRequest?.key).toBe('nif');
        filters.remove('nif'); s.component.editAppliedFilter('nif');
        expect(filters.snapshot.draft).toEqual(filters.snapshot.applied);
        expect(filters.appliedQuery?.filters).toEqual({nif__contains:'001'});
        expect(s.legacy.getTableContracts).not.toHaveBeenCalled(); expect(s.api.getProjectedTable).not.toHaveBeenCalled();
        const last=s.component.filterFocusRequest; s.component.editAppliedFilter('not-authorized'); expect(s.component.filterFocusRequest).toBe(last);
      } finally {s.destroy();}
    });
  }
});


describe('Personal order across providers', () => {
  for (const entry of cases) {
    it(entry.provider + ': uses the same saved date in both views without requiring that column', () => {
      const sort: ContractTableSort = {orderBy: 'dataRegisto', order: 'asc'};
      const s=setup(entry,true,sort);
      try {
        s.start();
        expect(s.api.getProjectedTable.calls.mostRecent().args[3]).toEqual(jasmine.objectContaining(sort));
        s.component.setViewMode('kanban');
        expect(s.legacy[entry.kanban].calls.mostRecent().args[1]).toEqual(jasmine.objectContaining(sort));
      } finally {s.destroy();}
    });
  }
});
