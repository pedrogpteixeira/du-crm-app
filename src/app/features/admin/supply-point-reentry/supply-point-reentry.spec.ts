import { ReentryFilterState } from './reentry-filter-state';
import { createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { Subject, of, throwError } from 'rxjs';
import { HttpClient, HttpResponse } from '@angular/common/http';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { Auth } from '../../../core/services/auth';
import { canViewSupplyPointReentry, supplyPointReentryGuard } from '../../../core/guards/supply-point-reentry.guard';
import { defaultReentryFilters, ReentryFilters, ReentryResponse, SupplyPointReentryService } from '../../../core/services/supply-point-reentry';
import { SupplyPointReentry, REENTRY_EXPORT_FIELDS } from './supply-point-reentry';

const reply = (page = 1, total = 60): ReentryResponse => ({
  evaluatedAt: '2026-12-29T12:00:00Z', companies: [
    { id: 'm', name: 'MEO Energias', provider: 'meo-energias', active: true, requiredDays: 180, types: ['CPE'], statuses: ['Ativo'] },
    { id: 'r', name: 'Repsol', provider: 'repsol', active: true, requiredDays: 180, types: ['CPE','CUI'], statuses: ['Ativo','Baixa'] }
  ],
  rows: [], total, cpe: total, cui: 0, contractCount: total, page, pageSize: 25,
});

describe('Supply point reentry report', () => {
  let injector: EnvironmentInjector;
  afterEach(() => { injector?.destroy(); injector = undefined!; });

  it('deduplicates equivalent status labels from different providers and accepts old selections', () => {
    const state = new ReentryFilterState();
    const [a,b] = reply().companies;
    state.setCompanies([
      {...a, statuses:['Pedido de chamada','Pendente de Assinatura Digital','Ativo']},
      {...b, statuses:['Pedido de Chamada','Pendente Assinatura Digital','Ativo','Baixa','Não Conformidade Broker']}
    ]);
    const choices = state.snapshot.definitions.find(f=>f.key==='statuses')?.options;
    expect(choices).toContain('Pedido de Chamada');
    expect(choices).not.toContain('Pedido de chamada');
    expect(choices).toContain('Pendente Assinatura Digital');
    expect(choices).not.toContain('Pendente de Assinatura Digital');
    expect(choices?.length).toBe(5);
    state.setSelection({key:'statuses',value:['Pedido de chamada','Pedido de Chamada']});
    expect(state.apply()?.filters['statuses']).toEqual(['Pedido de Chamada']);
  });

  it('only authorizes the Super Admin role, including direct route access', () => {
    let role = 'DU - Backoffice';
    const tree = {};
    injector = createEnvironmentInjector([
      { provide: Auth, useValue: { getCurrentUser: () => ({ role }) } },
      { provide: Router, useValue: { createUrlTree: () => tree } },
    ], null as unknown as EnvironmentInjector);
    const guard = () => runInInjectionContext(injector, () => supplyPointReentryGuard({} as ActivatedRouteSnapshot, {} as RouterStateSnapshot));
    for (const denied of ['Admin','Comercial','DU - Backoffice','Not Super Admin']) {
      role = denied;
      expect(canViewSupplyPointReentry(role)).toBeFalse();
      expect(guard()).toBe(tree as never);
    }
    role = 'Manutenção CRM - Super Admin';
    expect(canViewSupplyPointReentry(role)).toBeTrue();
    expect(guard()).toBeTrue();
  });

  it('serializes only non-empty applied filters, including recent and pagination', () => {
    const get = jasmine.createSpy('get').and.returnValue(of(reply()));
    injector = createEnvironmentInjector([{provide: HttpClient, useValue: { get }}], null as unknown as EnvironmentInjector);
    const service = runInInjectionContext(injector, () => new SupplyPointReentryService());
    service.list({...defaultReentryFilters(), companyId:'r', search:' Luís ', recent:'30'}, 2, 50).subscribe();
    const [url, options] = get.calls.mostRecent().args;
    expect(url).toContain('/api/admin/supply-point-reentry');
    expect(options.params.get('companyId')).toBe('r');
    expect(options.params.get('search')).toBe('Luís');
    expect(options.params.get('recent')).toBe('30');
    expect(options.params.get('page')).toBe('2');
    expect(options.params.get('pageSize')).toBe('50');
    expect(options.params.has('source')).toBeFalse();
  });

  it('loads once, applies filters only on submit, resets page and cancels stale requests', () => {
    const calls: {filters: ReentryFilters; page: number; size: number; result: Subject<ReentryResponse>}[] = [];
    const list = (filters: ReentryFilters, page: number, size: number) => {
      const result = new Subject<ReentryResponse>();
      calls.push({filters,page,size,result});
      return result;
    };
    injector = createEnvironmentInjector([{provide:SupplyPointReentryService,useValue:{list}}], null as unknown as EnvironmentInjector);
    const component = runInInjectionContext(injector, () => new SupplyPointReentry());
    component.ngOnInit();
    expect(calls.length).toBe(1);
    calls[0].result.next(reply());
    component.changePage(2);
    expect(calls[1].page).toBe(2);
    component.editFilter('search');
    component.filterState.setSelection({key:'search',value:' Luís '});
    component.filterState.setSelection({key:'companyIds',value:['m','r']});
    component.filterState.setSelection({key:'statuses',value:['Ativo','Baixa']});
    component.closeFilters();
    expect(component.filterState.snapshot.draft).toEqual([]);
    component.editFilter('search');
    component.filterState.setSelection({key:'search',value:' Luís '});
    component.filterState.setSelection({key:'companyIds',value:['m','r']});
    component.filterState.setSelection({key:'statuses',value:['Ativo','Baixa']});
    expect(calls.length).toBe(2);
    expect(component.filterState.snapshot.draft.length).toBe(3);
    component.applyFilters(component.filterState.apply()!.filters);
    expect(calls.length).toBe(3);
    expect(calls[2].page).toBe(1);
    expect(calls[2].filters.search).toBe('Luís');
    expect(calls[2].filters.companyIds).toEqual(['m','r']);
    expect(calls[2].filters.statuses).toEqual(['Ativo','Baixa']);
    calls[2].result.next(reply(1,1));
    calls[1].result.next(reply(2,60));
    expect(component.response()?.total).toBe(1);
    expect(component.loading()).toBeFalse();
    component.filterState.clearDraft();
    expect(calls.length).toBe(3);
    component.applyFilters(component.filterState.apply()!.filters);
    expect(calls[3].filters).toEqual(defaultReentryFilters());
  });

  it('recovers after a failed request and supports changing page size', () => {
    let fail = true;
    const list = jasmine.createSpy('list').and.callFake(() => fail ? throwError(() => new Error('test')) : of(reply()));
    injector = createEnvironmentInjector([{provide:SupplyPointReentryService,useValue:{list}}], null as unknown as EnvironmentInjector);
    const component = runInInjectionContext(injector, () => new SupplyPointReentry());
    component.ngOnInit();
    expect(component.error()).not.toBe('');
    expect(component.loading()).toBeFalse();
    fail = false;
    component.refresh();
    expect(component.error()).toBe('');
    component.changePageSize(50);
    expect(list.calls.mostRecent().args.slice(1)).toEqual([1,50]);
    expect(component.totalPages()).toBe(2);
  });

  it('exports with the same applied filters but without pagination', () => {
    const get = jasmine.createSpy('get').and.returnValue(of(new HttpResponse({body:new Blob(['ok'])})));
    injector = createEnvironmentInjector([{provide: HttpClient, useValue: { get }}], null as unknown as EnvironmentInjector);
    const service = runInInjectionContext(injector, () => new SupplyPointReentryService());
    service.exportExcel({...defaultReentryFilters(), companyId:'r', search:' Luís ', recent:'30', source:'deactivation',companyIds:['r','m'],statuses:['Ativo','Baixa'],nif:'123'}, ['nif','identifier']).subscribe();
    const [url, options] = get.calls.mostRecent().args;
    expect(url).toContain('/api/admin/supply-point-reentry/export');
    expect(options.responseType).toBe('blob');
    expect(options.params.get('companyId')).toBe('r');
    expect(options.params.get('search')).toBe('Luís');
    expect(options.params.get('recent')).toBe('30');
    expect(options.params.get('source')).toBe('deactivation');
    expect(options.params.getAll('companyIds')).toEqual(['r','m']);
    expect(options.params.getAll('statuses')).toEqual(['Ativo','Baixa']);
    expect(options.params.get('nif')).toBe('123');
    expect(options.params.get('fields')).toBe('nif,identifier');
    expect(options.params.has('page')).toBeFalse();
    expect(options.params.has('pageSize')).toBeFalse();
  });

  it('opens the shared Excel modal without issuing a request; exports only applied filters and ordered fields', () => {
    const exportExcel = jasmine.createSpy('exportExcel').and.returnValue(of(new HttpResponse({body:new Blob(['ok'])})));
    injector = createEnvironmentInjector([{provide:SupplyPointReentryService,
      useValue:{list:()=>of(reply()),exportExcel}}], null as unknown as EnvironmentInjector);
    const component = runInInjectionContext(injector, () => new SupplyPointReentry());
    component.ngOnInit();
    component.filterState.setSelection({key:'search',value:'Luís'});
    component.applyFilters(component.filterState.apply()!.filters);
    component.changeSort({orderBy:'eligibleAt',order:'asc'});
    component.filterState.setSelection({key:'search',value:'Alteração por aplicar'});
    component.openExport();
    expect(exportExcel).not.toHaveBeenCalled();
    const modal = component.exportReport()!;
    expect(modal.fields).toEqual(REENTRY_EXPORT_FIELDS);
    expect(component.canExport()).toBeFalse();
    component.openExport();
    expect(component.exportReport()).toBe(modal);
    modal.export(['nif','identifier']).subscribe();
    expect(exportExcel.calls.count()).toBe(1);
    expect(exportExcel.calls.mostRecent().args[0].search).toBe('Luís');
    expect(exportExcel.calls.mostRecent().args[0].order).toBe('oldest');
    expect(exportExcel.calls.mostRecent().args[1]).toEqual(['nif','identifier']);
    component.closeExport();
    expect(component.canExport()).toBeTrue();
  });

  it('maps independent criteria, validates NIF and exposes readable option labels', () => {
    injector = createEnvironmentInjector([{provide:SupplyPointReentryService,useValue:{list:()=>of(reply())}}], null as unknown as EnvironmentInjector);
    const component = runInInjectionContext(injector, () => new SupplyPointReentry());
    component.ngOnInit();
    const state = component.filterState;
    state.setSelection({key:'nif',value:'abc'});
    expect(state.apply()).toBeNull();
    state.setSelection({key:'nif',value:'123456789'});
    state.setSelection({key:'nomeRegistoCE',value:'Luís'});
    state.setSelection({key:'codigoRegistoCE',value:'0004'});
    state.setSelection({key:'identifier',value:'PT000'});
    expect(state.apply()?.filters).toEqual({nif:'123456789',team:'Luís',registrationCode:'0004',identifier:'PT000'});
    expect(state.entityOptions['companyIds'].find(o=>o.value==='r')?.label).toBe('Repsol');
  });
});
