import { HttpClient, HttpParams, HttpErrorResponse } from '@angular/common/http';
import { Injector } from '@angular/core';
import { BehaviorSubject, Observable, of, Subject, throwError } from 'rxjs';
import { environment } from '../../../environments/environment';
import type { AuthUser } from '../models/auth-user';
import type { ContractTableCatalogue, ContractTablePreference } from '../models/contract-table.model';
import { authorizedContractTableColumns, contractTableNeedsProjection, effectiveContractTableColumns, sameContractTableColumns } from '../utils/contract-table-preferences';
import { Auth } from './auth';
import { ContractTableService } from './contract-table';
import { ContractTableStateService } from './contract-table-state';
import { ContractTablePreferenceWriter } from './contract-table-preference-writer';

const catalogue: ContractTableCatalogue = {
  provider: 'repsol', version: 3, defaultColumns: ['nomeClienteEmpresa', 'estado'],
  fields: ['nomeClienteEmpresa', 'estado', 'indexed', 'numeroDocumentos'].map(key => ({
    key, label: key, group: 'Dados', type: key === 'indexed' ? 'boolean' : 'string',
    defaultVisible: key === 'nomeClienteEmpresa' || key === 'estado', filterable: true, sortable: false, source: 'stored',
  })),
};
const preference: ContractTablePreference = {
  provider: 'repsol', catalogueVersion: 3, customized: true, columns: ['indexed', 'estado'],
};
const user: AuthUser = {
  id: 'usr/test', username: 'test', name: 'Test', role: 'DU', email: '', phone: '',
  active: true, defaultTeam: null, teams: [],
};
interface Call { method: string; url: string; params?: HttpParams; body?: unknown }
function setup(initialUser: AuthUser | null = user) {
  const currentUser$ = new BehaviorSubject(initialUser);
  const calls: Call[] = [];
  let response = (call: Call): Observable<unknown> => of(call.url.endsWith('/fields') ? catalogue : preference);
  const send = (call: Call) => { calls.push(call); return response(call); };
  const injector = Injector.create({ providers: [
    ContractTableService, ContractTableStateService, ContractTablePreferenceWriter,
    { provide: Auth, useValue: { currentUser$ } },
    { provide: HttpClient, useValue: {
      get: (url: string, options?: { params: HttpParams }) => send({ method: 'GET', url, params: options?.params }),
      patch: (url: string, body: unknown) => send({ method: 'PATCH', url, body }),
      delete: (url: string) => send({ method: 'DELETE', url }),
    } },
  ] });
  return {
    service: injector.get(ContractTableService), store: injector.get(ContractTableStateService),
    calls, currentUser$, respond: (next: (call: Call) => Observable<unknown>) => { response = next; },
    destroy: () => injector.destroy(),
  };
}

describe('Contract table infrastructure', () => {
  it('uses the catalogue and user-specific GET, PATCH and DELETE without replacing general preferences', () => {
    const s = setup();
    try {
      s.service.getCatalogue('repsol').subscribe();
      s.service.getPreference('repsol').subscribe();
      s.service.savePreference('repsol', catalogue, ['indexed', 'estado']).subscribe();
      s.service.resetPreference('repsol').subscribe();
      const url = `${environment.apiUrl}/api/user-preferences/user/usr%2Ftest/contract-tables/repsol`;
      expect(s.calls).toEqual([
        { method: 'GET', url: `${environment.apiUrl}/api/contracts/repsol/table/fields`, params: undefined },
        { method: 'GET', url, params: undefined },
        { method: 'PATCH', url, body: { columns: ['indexed', 'estado'] } },
        { method: 'DELETE', url },
      ]);
    } finally { s.destroy(); }
  });

  it('preserves filter and pagination parameters on projected tables and overrides injected fields', () => {
    const s = setup();
    try {
      const row = { id: 'rep_1', estado: 'Ativo', indexed: false, numeroDocumentos: 0 };
      const result = { total: 1, offset: 55, limit: 55, hasMore: false, nextOffset: null, orderBy: 'updatedAt', order: 'desc', contracts: [row] };
      s.respond(() => of(result));
      s.service.getProjectedTable('repsol', catalogue, ['indexed', 'numeroDocumentos'], {
        offset: 55, orderBy: 'dataContrato', order: 'asc', estado: ['Ativo', 'Baixa'], filters: { search: 'Cliente + Teste', indexed: false, fields: 'observacoesInternas' },
      }).subscribe(value => expect(value.contracts[0]).toBe(row));
      expect(s.calls[0].url).toBe(`${environment.apiUrl}/api/contracts/repsol/followers/usr%2Ftest/table`);
      const params = s.calls[0].params!;
      expect(params.get('offset')).toBe('55');
      expect(params.get('orderBy')).toBe('dataContrato');
      expect(params.get('order')).toBe('asc');
      expect(params.getAll('estado')).toEqual(['Ativo', 'Baixa']);
      expect(params.get('search')).toBe('Cliente + Teste');
      expect(params.get('indexed')).toBe('false');
      expect(params.get('fields')).toBe('indexed,numeroDocumentos');
    } finally { s.destroy(); }
  });

  it('uses the selective row endpoint with unique IDs, filters and no offset', () => {
    const s = setup();
    try {
      const result = { provider: 'repsol', contracts: [], missingIds: ['rep_1'] };
      s.respond(() => of(result));
      s.service.getRows('repsol', catalogue, ['estado'], ['rep_1', 'rep_1', 'rep_2'], { estado: 'Ativo', filters: { search: 'X' }, orderBy: 'dataContrato', order: 'desc' }).subscribe(value => expect(value).toBe(result));
      expect(s.calls[0].url).toBe(`${environment.apiUrl}/api/contracts/repsol/table/rows`);
      const params = s.calls[0].params!;
      expect(params.get('ids')).toBe('rep_1,rep_2');
      expect(params.get('fields')).toBe('estado');
      expect(params.get('estado')).toBe('Ativo');
      expect(params.get('search')).toBe('X');
      expect(params.has('offset')).toBeFalse();
      expect(params.get('orderBy')).toBe('dataContrato');
      expect(params.get('order')).toBe('desc');
    } finally { s.destroy(); }
  });

  it('rejects empty, duplicate or unauthorized columns and a catalogue for another provider', () => {
    const s = setup();
    try {
      for (const columns of [[], ['estado', 'estado'], ['observacoesInternas']]) {
        s.service.savePreference('repsol', catalogue, columns).subscribe({ error: error => expect(error instanceof RangeError).toBeTrue() });
        s.service.getProjectedTable('repsol', catalogue, columns).subscribe({ error: error => expect(error instanceof RangeError).toBeTrue() });
      }
      s.service.savePreference('edp', catalogue, ['estado']).subscribe({ error: error => expect(error instanceof Error).toBeTrue() });
      expect(s.calls).toEqual([]);
    } finally { s.destroy(); }
  });

  it('rejects invalid batches and accepts exactly 100 distinct IDs', () => {
    const s = setup();
    try {
      for (const ids of [[], [''], ['x,y'], Array.from({ length: 101 }, (_, i) => `rep_${i}`)]) {
        s.service.getRows('repsol', catalogue, ['estado'], ids).subscribe({ error: error => expect(error instanceof RangeError).toBeTrue() });
      }
      expect(s.calls.length).toBe(0);
      s.respond(() => of({ provider: 'repsol', contracts: [], missingIds: [] }));
      s.service.getRows('repsol', catalogue, ['estado'], Array.from({ length: 100 }, (_, i) => `rep_${i}`)).subscribe();
      expect(s.calls.length).toBe(1);
    } finally { s.destroy(); }
  });

  it('rejects requests without a user and deferred requests from an old session even after relogin', () => {
    const s = setup(null);
    try {
      s.service.getCatalogue('repsol').subscribe({ error: error => expect(error.status).toBe(401) });
      s.currentUser$.next(user);
      const pending = s.service.savePreference('repsol', catalogue, ['estado']);
      s.currentUser$.next(null);
      s.currentUser$.next(user);
      pending.subscribe({ error: error => expect(error.status).toBe(401) });
      expect(s.calls.length).toBe(0);
    } finally { s.destroy(); }
  });

  it('cancels in-flight reads when the account or known permission context changes', () => {
    const s = setup();
    try {
      const response = new Subject<unknown>();
      s.respond(() => response);
      const received: unknown[] = [];
      const first = s.service.getCatalogue('repsol').subscribe(value => received.push(value));
      s.currentUser$.next({ ...user, role: 'Super Admin' });
      expect(first.closed).toBeTrue();
      const second = s.service.getPreference('repsol').subscribe(value => received.push(value));
      s.currentUser$.next({ ...user, id: 'usr_next' });
      expect(second.closed).toBeTrue();
      response.next(catalogue);
      expect(received).toEqual([]);
    } finally { s.destroy(); }
  });

  it('loads the state only when requested and clears it on a session change', () => {
    const s = setup();
    try {
      expect(s.store.snapshot.status).toBe('idle');
      expect(s.calls.length).toBe(0);
      s.store.load('repsol');
      const state = s.store.snapshot;
      expect(state.status).toBe('ready');
      if (state.status === 'ready') expect(state.columns).toEqual(['indexed', 'estado']);
      s.currentUser$.next(null);
      expect(s.store.snapshot).toEqual({ status: 'idle' });
    } finally { s.destroy(); }
  });

  it('ignores a previous provider response and supports retry after an error', () => {
    const s = setup();
    try {
      const stale = new Subject<unknown>();
      s.respond(() => stale);
      s.store.load('repsol');
      s.respond(() => throwError(() => new Error('test')));
      s.store.load('edp');
      expect(s.store.snapshot.status).toBe('error');
      stale.next(catalogue); stale.complete();
      expect(s.store.snapshot.status).toBe('error');
      s.respond(call => of(call.url.endsWith('/fields') ? { ...catalogue, provider: 'edp' } : { ...preference, provider: 'edp' }));
      s.store.load('edp');
      const state = s.store.snapshot;
      expect(state.status).toBe('ready');
      if (state.status === 'ready') expect(state.provider).toBe('edp');
    } finally { s.destroy(); }
  });

  it('filters unauthorized columns, preserves order and respects customized=false', () => {
    expect(authorizedContractTableColumns(catalogue, ['indexed', 'observacoesInternas', 'estado', 'indexed'])).toEqual(['indexed', 'estado']);
    expect(effectiveContractTableColumns(catalogue, { ...preference, customized: false })).toEqual(catalogue.defaultColumns);
    expect(effectiveContractTableColumns(catalogue, { ...preference, columns: ['observacoesInternas'] })).toEqual(catalogue.defaultColumns);
    expect(sameContractTableColumns(['estado', 'indexed'], ['indexed', 'estado'])).toBeFalse();
    expect(sameContractTableColumns(['estado'], ['estado'])).toBeTrue();
    expect(contractTableNeedsProjection(['estado', 'indexed'], ['indexed', 'estado'])).toBeFalse();
    expect(contractTableNeedsProjection(['estado', 'indexed'], ['estado'])).toBeFalse();
    expect(contractTableNeedsProjection(['estado'], ['estado', 'indexed'])).toBeTrue();
  });
});

describe('Contract table automatic preference persistence', () => {
  const saved = (columns: string[]): ContractTablePreference => ({ ...preference, columns });
  it('debounces consecutive edits and ignores intermediate and unchanged selections', () => {
    jasmine.clock().install();
    const s = setup();
    try {
      s.store.load('repsol');
      s.respond(call => of(saved((call.body as { columns: string[] }).columns)));
      s.store.setColumns(['estado']);
      jasmine.clock().tick(200);
      s.store.setColumns(['estado', 'numeroDocumentos']);
      s.store.setColumns(['estado', 'numeroDocumentos']);
      jasmine.clock().tick(349);
      expect(s.calls.filter(c => c.method === 'PATCH').length).toBe(0);
      jasmine.clock().tick(1);
      expect(s.calls.filter(c => c.method === 'PATCH').map(c => c.body)).toEqual([{ columns: ['estado', 'numeroDocumentos'] }]);
      const state = s.store.snapshot;
      if (state.status !== 'ready') fail('Expected ready state');
      else expect(state.persistence).toBe('saved');
    } finally { s.destroy(); jasmine.clock().uninstall(); }
  });
  it('avoids writing if the selection reverts before the debounce expires', () => {
    jasmine.clock().install(); const s = setup();
    try {
      s.store.load('repsol');
      s.store.setColumns(['estado']);
      s.store.setColumns(preference.columns);
      jasmine.clock().tick(1000);
      expect(s.calls.filter(c => c.method === 'PATCH').length).toBe(0);
    } finally { s.destroy(); jasmine.clock().uninstall(); }
  });
  it('serializes writes and never replaces a newer layout with an older response', () => {
    const s = setup();
    try {
      s.store.load('repsol');
      const first = new Subject<unknown>(); const second = new Subject<unknown>();
      let n = 0; s.respond(() => ++n === 1 ? first : second);
      s.store.setColumns(['estado']); s.store.flush();
      s.store.setColumns(['numeroDocumentos', 'estado']); s.store.flush();
      expect(n).toBe(1);
      first.next(saved(['estado'])); first.complete();
      expect(n).toBe(2);
      const state = s.store.snapshot;
      if (state.status !== 'ready') fail('Expected ready state');
      else expect(state.columns).toEqual(['numeroDocumentos', 'estado']);
      second.next(saved(['numeroDocumentos', 'estado'])); second.complete();
      const final = s.store.snapshot;
      if (final.status !== 'ready') fail('Expected ready state');
      else expect(final.persistence).toBe('saved');
    } finally { s.destroy(); }
  });
  it('serializes DELETE after an in-flight PATCH and keeps the original layout flag', () => {
    const s = setup();
    try {
      s.store.load('repsol'); const first = new Subject<unknown>();
      s.respond(call => call.method === 'PATCH' ? first : of({ ...preference, customized: false, columns: catalogue.defaultColumns }));
      s.store.setColumns(['estado']); s.store.flush(); s.store.restore();
      expect(s.calls.filter(c => c.method === 'DELETE').length).toBe(0);
      first.next(saved(['estado'])); first.complete();
      expect(s.calls.slice(-2).map(c => c.method)).toEqual(['PATCH', 'DELETE']);
      const state = s.store.snapshot;
      if (state.status !== 'ready') fail('Expected ready state');
      else { expect(state.preference.customized).toBeFalse(); expect(state.columns).toEqual(catalogue.defaultColumns); }
    } finally { s.destroy(); }
  });
  it('retains the latest selection after an error and retries explicitly', () => {
    const s = setup();
    try {
      s.store.load('repsol'); s.respond(() => throwError(() => new Error('network')));
      s.store.setColumns(['estado']); s.store.flush();
      const failed = s.store.snapshot;
      if (failed.status !== 'ready') fail('Expected ready state');
      else { expect(failed.persistence).toBe('error'); expect(failed.columns).toEqual(['estado']); }
      s.respond(() => of(saved(['estado']))); s.store.retry();
      const state = s.store.snapshot;
      if (state.status !== 'ready') fail('Expected ready state');
      else expect(state.persistence).toBe('saved');
    } finally { s.destroy(); }
  });
  it('refreshes the catalogue and preference once after invalid columns and removes the invalid selection', () => {
    const s = setup();
    try {
      s.store.load('repsol');
      s.respond(call => call.method === 'PATCH' ? throwError(() => new HttpErrorResponse({ status: 400, error: { code: 'INVALID_CONTRACT_TABLE_COLUMNS' } })) : of(call.url.endsWith('/fields') ? { ...catalogue, fields: catalogue.fields.filter(f => f.key !== 'indexed') } : { ...preference, customized: false }));
      s.store.setColumns(['indexed']); s.store.flush();
      const state = s.store.snapshot;
      if (state.status !== 'ready') fail('Expected ready state');
      else { expect(state.columns).toEqual(catalogue.defaultColumns); expect(state.notice).toBeTruthy(); }
      expect(s.calls.map(c => c.method)).toEqual(['GET', 'GET', 'PATCH', 'GET', 'GET']);
    } finally { s.destroy(); }
  });
  it('removes catalogue and preference from visible state after permission rejection', () => {
    const s = setup();
    try {
      s.store.load('repsol'); s.respond(() => throwError(() => new HttpErrorResponse({ status: 403 })));
      s.store.setColumns(['estado']); s.store.flush();
      expect(s.store.snapshot.status).toBe('error');
      expect('catalogue' in s.store.snapshot).toBeFalse();
    } finally { s.destroy(); }
  });
  it('cancels a pending save on logout instead of writing for a new account', () => {
    jasmine.clock().install(); const s = setup();
    try {
      s.store.load('repsol'); s.store.setColumns(['estado']);
      s.currentUser$.next(null); s.currentUser$.next({ ...user, id: 'another' });
      jasmine.clock().tick(1000);
      expect(s.calls.filter(c => c.method === 'PATCH').length).toBe(0);
      expect(s.store.snapshot.status).toBe('idle');
    } finally { s.destroy(); jasmine.clock().uninstall(); }
  });
  it('rejects removing the last column and never sends unauthorized keys', () => {
    const s = setup();
    try {
      s.store.load('repsol');
      expect(() => s.store.setColumns([])).toThrowError(RangeError);
      expect(() => s.store.setColumns(['secret'])).toThrowError(RangeError);
      expect(s.calls.length).toBe(2);
    } finally { s.destroy(); }
  });
});

describe('Contract table preference queue lifecycle', () => {
  it('keeps the queued write after the page state is cleared and waits before reloading the same provider', () => {
    const s = setup();
    try {
      s.store.load('repsol');
      const delayed = new Subject<unknown>();
      const updated = { ...preference, columns: ['estado'] };
      s.respond(call => call.method === 'PATCH' ? delayed : of(call.url.endsWith('/fields') ? catalogue : updated));
      s.store.setColumns(['estado']);
      s.store.clear();
      expect(s.store.snapshot.status).toBe('idle');
      s.store.load('repsol');
      expect(s.store.snapshot.status).toBe('loading');
      expect(s.calls.map(c => c.method)).toEqual(['GET', 'GET', 'PATCH']);
      delayed.next(updated); delayed.complete();
      expect(s.calls.map(c => c.method)).toEqual(['GET', 'GET', 'PATCH', 'GET', 'GET']);
      const state = s.store.snapshot;
      if (state.status !== 'ready') fail('Expected ready state');
      else expect(state.columns).toEqual(['estado']);
    } finally { s.destroy(); }
  });
  it('does not send a redundant DELETE when restore is clicked twice while saving', () => {
    const s = setup();
    try {
      s.store.load('repsol');
      const delayed = new Subject<unknown>(); s.respond(() => delayed);
      s.store.restore(); s.store.restore();
      delayed.next({ ...preference, customized: false, columns: catalogue.defaultColumns }); delayed.complete();
      expect(s.calls.filter(c => c.method === 'DELETE').length).toBe(1);
    } finally { s.destroy(); }
  });
  it('cancels unsent writes when permissions are invalidated explicitly', () => {
    jasmine.clock().install(); const s = setup();
    try {
      s.store.load('repsol'); s.store.setColumns(['estado']);
      s.store.invalidatePermissions(); jasmine.clock().tick(1000);
      expect(s.store.snapshot.status).toBe('idle');
      expect(s.calls.filter(c => c.method === 'PATCH').length).toBe(0);
    } finally { s.destroy(); jasmine.clock().uninstall(); }
  });
  it('keeps provider queues independent while another provider has an in-flight save', () => {
    const s = setup();
    try {
      s.store.load('repsol'); const delayed = new Subject<unknown>();
      s.respond(call => {
        if (call.url.includes('/repsol')) return delayed;
        return of(call.url.endsWith('/fields') ? { ...catalogue, provider: 'edp' } : { ...preference, provider: 'edp', columns: call.method === 'PATCH' ? ['estado'] : preference.columns });
      });
      s.store.setColumns(['estado']); s.store.flush(); s.store.load('edp');
      s.store.setColumns(['estado']); s.store.flush();
      delayed.next({ ...preference, columns: ['estado'] }); delayed.complete();
      const state = s.store.snapshot;
      if (state.status !== 'ready') fail('Expected ready state');
      else { expect(state.provider).toBe('edp'); expect(state.columns).toEqual(['estado']); expect(state.persistence).toBe('saved'); }
      expect(s.calls.filter(c => c.method === 'PATCH').length).toBe(2);
    } finally { s.destroy(); }
  });
});


describe('Contract table authorization audit', () => {
  it('recovers a fully revoked selection using authorized defaults without writing', () => {
    const s = setup(); try {
      s.respond(call => of(call.url.endsWith('/fields') ? catalogue : { ...preference, columns: ['restricted'] }));
      s.store.load('repsol'); const state = s.store.snapshot;
      expect(state.status).toBe('ready');
      if (state.status === 'ready') expect(state.columns).toEqual(catalogue.defaultColumns);
      expect(s.calls.every(call => call.method === 'GET')).toBeTrue();
    } finally { s.destroy(); }
  });
  it('fails closed if the catalogue has no authorized fields', () => {
    const s = setup(); try {
      s.respond(call => of(call.url.endsWith('/fields') ? { ...catalogue, fields: [], defaultColumns: [] } : preference));
      s.store.load('repsol'); expect(s.store.snapshot.status).toBe('error');
      expect(s.calls.length).toBe(2);
    } finally { s.destroy(); }
  });
  it('uses the first authorized field when all configured defaults are unavailable', () => {
    const reduced = { ...catalogue, defaultColumns: ['restricted'], fields: catalogue.fields.filter(f => f.key === 'estado') };
    expect(effectiveContractTableColumns(reduced, { ...preference, columns: ['restricted'] })).toEqual(['estado']);
  });
});


describe('Contract table preference session audit', () => {
  it('keeps distinct user layouts independent and restores them on a new session', () => {
    const a = setup(); const b = setup({ ...user, id: 'usr_second' });
    const persisted = new Map<string, ContractTablePreference>();
    const respond = (call: Call): Observable<unknown> => {
      if (call.url.endsWith('/fields')) return of(catalogue);
      if (call.method === 'PATCH') {
        const next = { ...preference, columns: (call.body as { columns: string[] }).columns };
        persisted.set(call.url, next); return of(next);
      }
      return of(persisted.get(call.url) ?? preference);
    };
    try {
      a.respond(respond); b.respond(respond);
      a.store.load('repsol'); b.store.load('repsol');
      a.store.setColumns(['estado']); a.store.flush();
      b.store.setColumns(['numeroDocumentos']); b.store.flush();
      expect(persisted.size).toBe(2);
      a.currentUser$.next(null); a.currentUser$.next(user);
      a.store.load('repsol');
      const first = a.store.snapshot; const second = b.store.snapshot;
      expect(first.status).toBe('ready'); expect(second.status).toBe('ready');
      if (first.status === 'ready') expect(first.columns).toEqual(['estado']);
      if (second.status === 'ready') expect(second.columns).toEqual(['numeroDocumentos']);
    } finally { a.destroy(); b.destroy(); }
  });
});
