import type { ContractTableQuery } from '../../core/utils/contract-table';
import { Injector, type Type } from '@angular/core';
import { BehaviorSubject, of, Subject } from 'rxjs';
import type { ContractTableCatalogue, ContractTableInvalidatedEvent, ContractTableRow } from '../../core/models/contract-table.model';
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
  { provider: 'audax-b2b', component: AudaxB2BContracts, service: AudaxB2BContractService, created: 'listenAudaxB2BContractCreated', updated: 'listenAudaxB2BContractUpdated', kanban: 'getAudaxB2BContracts', selection: false },
  { provider: 'edp', component: EdpPowerGasContracts, service: EdpPowerGasContractService, created: 'listenEdpPowerGasContractCreated', updated: 'listenEdpPowerGasContractUpdated', kanban: 'getEdpPowerGasContracts', selection: false },
  { provider: 'edp-solar', component: EdpSolarContracts, service: EdpSolarContractService, created: 'listenEdpSolarContractCreated', updated: 'listenEdpSolarContractUpdated', kanban: 'getByFollowerId', selection: true },
  { provider: 'endesa-b2b', component: EndesaB2BContracts, service: EndesaB2BContractService, created: 'listenEndesaB2BContractCreated', updated: 'listenEndesaB2BContractUpdated', kanban: 'getEndesaB2BContracts', selection: false },
  { provider: 'ezu-b2b', component: EzuB2BContracts, service: EzuB2BContractService, created: 'listenEzuB2BContractCreated', updated: 'listenEzuB2BContractUpdated', kanban: 'getEzuB2BContracts', selection: false },
  { provider: 'galp-power-gas', component: GalpPowerGasContracts, service: GalpPowerGasContractService, created: 'listenGalpPowerGasContractCreated', updated: 'listenGalpPowerGasContractUpdated', kanban: 'getByFollowerId', selection: true },
  { provider: 'galp-solar', component: GalpSolarContracts, service: GalpSolarContractService, created: 'listenGalpSolarContractCreated', updated: 'listenGalpSolarContractUpdated', kanban: 'getByFollowerId', selection: true },
  { provider: 'iberdrola', component: IberdrolaContracts, service: IberdrolaContractService, created: 'listenIberdrolaContractCreated', updated: 'listenIberdrolaContractUpdated', kanban: 'getIberdrolaContracts', selection: true },
  { provider: 'iberdrola-solar', component: IberdrolaSolarContracts, service: IberdrolaSolarContractService, created: 'listenIberdrolaSolarContractCreated', updated: 'listenIberdrolaSolarContractUpdated', kanban: 'getByFollowerId', selection: true },
  { provider: 'meo-energias', component: MeoEnergiasContracts, service: MeoEnergiasContractService, created: 'listenMeoEnergiasContractCreated', updated: 'listenMeoEnergiasContractUpdated', kanban: 'getMeoEnergiasContracts', selection: true },
  { provider: 'nossa-energia-b2b', component: NossaEnergiaB2BContracts, service: NossaEnergiaB2BContractService, created: 'listenNossaEnergiaB2BContractCreated', updated: 'listenNossaEnergiaB2BContractUpdated', kanban: 'getNossaEnergiaB2BContracts', selection: false },
  { provider: 'plenitude-b2b', component: PlenitudeB2BContracts, service: PlenitudeB2BContractService, created: 'listenPlenitudeB2BContractCreated', updated: 'listenPlenitudeB2BContractUpdated', kanban: 'getPlenitudeB2BContracts', selection: false },
  { provider: 'portulogos-b2b', component: PortulogosB2BContracts, service: PortulogosB2BContractService, created: 'listenPortulogosB2BContractCreated', updated: 'listenPortulogosB2BContractUpdated', kanban: 'getPortulogosB2BContracts', selection: false },
  { provider: 'portulogos', component: PortulogosContracts, service: PortulogosContractService, created: 'listenPortulogosContractCreated', updated: 'listenPortulogosContractUpdated', kanban: 'getPortulogosContracts', selection: true },
  { provider: 'repsol', component: RepsolContracts, service: RepsolContractService, created: 'listenRepsolContractCreated', updated: 'listenRepsolContractUpdated', kanban: 'getRepsolContracts', selection: true },
  { provider: 'vodafone', component: VodafoneContracts, service: VodafoneContractService, created: 'listenVodafoneContractCreated', updated: 'listenVodafoneContractUpdated', kanban: 'getVodafoneContracts', selection: true },
  { provider: 'wallbox', component: WallboxContracts, service: WallboxContractService, created: 'listenWallboxContractCreated', updated: 'listenWallboxContractUpdated', kanban: 'getWallboxContracts', selection: true },
  { provider: 'yes-energy', component: YesEnergyContracts, service: YesEnergyContractService, created: 'listenYesEnergyContractCreated', updated: 'listenYesEnergyContractUpdated', kanban: 'getYesEnergyContracts', selection: true },
];

function setup(entry: ProviderCase, customized = false) {
  const date = entry.provider === 'vodafone' ? 'dataAssinatura' : 'dataContrato';
  const defaults = ['id','nomeClienteEmpresa','nif','nomeRegistoCE',date,'dataRegisto','dataAgendamento','estado'];
  const fields = [...defaults,'numeroDocumentos','temObservacoes'];
  const catalogue: ContractTableCatalogue = { provider: entry.provider, version: 1, defaultColumns: defaults,
    fields: fields.map(key => ({ key, label: key, group: 'Dados', type: key === 'numeroDocumentos' ? 'number' : key === 'temObservacoes' ? 'boolean' : 'string', defaultVisible: defaults.includes(key), filterable: true, sortable: key.startsWith('data'), source: 'stored' })) };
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
  const api = { session$, getProjectedTable:jasmine.createSpy().and.callFake((_p, _c, _f, query: ContractTableQuery) => of(page(projectedRows, query))), getRows:jasmine.createSpy().and.returnValue(of({provider:entry.provider,contracts:projectedRows,missingIds:[]})) };
  const legacy = { getTableContracts:jasmine.createSpy().and.callFake((_id, query: ContractTableQuery) => of(page(legacyRows, query))), [entry.kanban]:jasmine.createSpy().and.returnValue(of({total:0,states:[]})) };
  const socket = { [entry.created]:()=>created$, [entry.updated]:()=>updated$,listenContractTableInvalidated:()=>invalidated$,listenContractVisibilityInvalidated:()=>visibility$,listenContractObservationMessage:()=>observations$,listenConnected:()=>connected$,isConnected:()=>true };
  const injector = Injector.create({providers:[entry.component,{provide:entry.service,useValue:legacy},{provide:Auth,useValue:{getCurrentUser:()=>({id:'usr_test'}),roleIncludes:()=>true}},{provide:PreferencesService,useValue:{getContractsDefaultView:()=> 'table'}},{provide:SocketService,useValue:socket},{provide:ContractTableStateService,useValue:store},{provide:ContractTableService,useValue:api}]});
  const component = injector.get(entry.component);
  return {component, store, api, legacy, catalogue, defaults, date, created$, updated$, invalidated$, visibility$, connected$,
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
