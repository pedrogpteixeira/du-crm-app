import { HttpClient } from '@angular/common/http';
import { Injector } from '@angular/core';
import { of, throwError } from 'rxjs';
import { Auth } from '../services/auth';
import { PreferencesService } from '../services/preferences';
import { DEFAULT_CONTRACT_SORT, normalizeContractSortPreferences } from './contract-sort-preferences';
import { buildContractKanbanParams } from './contract-kanban';
import type { ContractTableSort } from './contract-table';

describe('Personal contract sort preferences', () => {
  const sort: ContractTableSort = {orderBy:'dataContrato',order:'asc'};
  const other: ContractTableSort = {orderBy:'dataAssinatura',order:'desc'};
  it('only accepts known providers and well-formed dates and directions', () => {
    expect(normalizeContractSortPreferences({repsol:sort,vodafone:other,foo:sort,edp:{orderBy:'$where',order:'asc'},'edp-solar':{orderBy:'createdAt',order:'bad'}})).toEqual({repsol:sort,vodafone:other});
  });
  it('reserves the sort query parameters and keeps the original default query', () => {
    const params = buildContractKanbanParams({offset:5,filters:{orderBy:'unsafe',order:'asc'}});
    expect(params.has('orderBy')).toBeFalse();
    expect(params.has('order')).toBeFalse();
    const next = buildContractKanbanParams({offset:10,...sort});
    expect(next.get('orderBy')).toBe('dataContrato');
    expect(next.get('order')).toBe('asc');
  });
  it('reads the authenticated preferences, saves only one provider, and keeps other fields on failure', () => {
    localStorage.removeItem('preferences');
    const auth = {getCurrentUser:()=>({id:'usr',preferences:{contractSortPreferences:{vodafone:other}}})};
    const http = {patch:jasmine.createSpy().and.returnValue(of({userId:'usr',contractSortPreferences:{repsol:sort,vodafone:other}})),get:jasmine.createSpy()};
    const injector = Injector.create({providers:[PreferencesService,{provide:Auth,useValue:auth},{provide:HttpClient,useValue:http}]});
    try {
      const prefs = injector.get(PreferencesService);
      expect(prefs.getContractSort('vodafone')).toEqual(other);
      expect(prefs.getContractSort('repsol')).toEqual(DEFAULT_CONTRACT_SORT);
      prefs.saveContractSort('repsol',sort).subscribe();
      expect(http.patch.calls.mostRecent().args[1]).toEqual({contractSortPreferences:{repsol:sort}});
      expect(prefs.getContractSort('repsol')).toEqual(sort);
      expect(prefs.getContractSort('vodafone')).toEqual(other);
      http.patch.and.returnValue(throwError(()=>Error('failed')));
      prefs.saveContractSort('repsol',{orderBy:'createdAt',order:'desc'}).subscribe({error:()=>{}});
      expect(prefs.getContractSort('repsol')).toEqual(sort);
      expect(http.get).not.toHaveBeenCalled();
    } finally {localStorage.removeItem('preferences');injector.destroy();}
  });
});
