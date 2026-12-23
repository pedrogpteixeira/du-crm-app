import { HttpClient, HttpResponse } from '@angular/common/http';
import { Injector } from '@angular/core';
import { BehaviorSubject, of, Subject } from 'rxjs';
import { Auth } from './auth';
import { ContractExportService } from './contract-export';
import type { ContractExportFieldsResponse, ContractExportProvider } from '../utils/contract-export';

function setup() {
  const user = { id: 'usr_test', role: 'Super Admin', active: true, teams: [{ id: 'team_a' }] };
  const users = new BehaviorSubject<typeof user | null>(user);
  const requests: { url: string; result: Subject<ContractExportFieldsResponse> }[] = [];
  const posts: unknown[] = [];
  const http = {
    get: (url: string) => {
      const result = new Subject<ContractExportFieldsResponse>();
      requests.push({ url, result });
      return result;
    },
    post: (_url: string, body: unknown) => {
      posts.push(body);
      return of(new HttpResponse({ body: new Blob() }));
    },
  };
  const injector = Injector.create({ providers: [
    ContractExportService,
    { provide: HttpClient, useValue: http },
    { provide: Auth, useValue: {
      currentUser$: users.asObservable(),
      getCurrentUser: () => users.value,
      roleIncludes: Auth.prototype.roleIncludes,
    } },
  ] });
  const respond = (index: number, provider: ContractExportProvider, keys = ['id']) => {
    requests[index].result.next({ provider, fields: keys.map(key => ({ key, label: key, type: 'string' })) });
    requests[index].result.complete();
  };
  return { service: injector.get(ContractExportService), users, user, requests, posts, respond, destroy: () => injector.destroy() };
}

describe('Contract export catalogue cache', () => {
  let s: ReturnType<typeof setup>;
  beforeEach(() => { s = setup(); });
  afterEach(() => s.destroy());

  it('shares concurrent requests and reuses successful results without sharing mutable fields', () => {
    const results: ContractExportFieldsResponse[] = [];
    s.service.getFields('portulogos-b2b').subscribe(value => results.push(value));
    s.service.getFields('portulogos-b2b').subscribe(value => results.push(value));
    expect(s.requests.length).toBe(1);
    s.respond(0, 'portulogos-b2b', ['id', 'consumo']);
    results[0].fields[0].label = 'Changed';
    results[0].fields.pop();
    s.service.getFields('portulogos-b2b').subscribe(value => results.push(value));
    expect(s.requests.length).toBe(1);
    expect(results[1].fields).toEqual(results[2].fields);
    expect(results[2].fields.map(field => field.label)).toEqual(['id', 'consumo']);
  });

  it('isolates providers and refreshes on expiry measured from successful response', () => {
    let now = 1000;
    spyOn(Date, 'now').and.callFake(() => now);
    s.service.getFields('portulogos').subscribe();
    s.service.getFields('portulogos-b2b').subscribe();
    expect(s.requests.map(request => request.url.split('/').at(-2))).toEqual(['portulogos', 'portulogos-b2b']);
    now += 5000;
    s.respond(0, 'portulogos');
    s.respond(1, 'portulogos-b2b');
    now += 15 * 60 * 1000 - 1;
    s.service.getFields('portulogos').subscribe();
    expect(s.requests.length).toBe(2);
    now++;
    s.service.getFields('portulogos').subscribe();
    expect(s.requests.length).toBe(3);
  });

  it('does not cache errors, empty catalogues or cancelled requests', () => {
    const onError = jasmine.createSpy();
    s.service.getFields('repsol').subscribe({ error: onError });
    s.requests[0].result.error(new Error('offline'));
    expect(onError).toHaveBeenCalledTimes(1);
    s.service.getFields('repsol').subscribe();
    s.respond(1, 'repsol', []);
    const subscription = s.service.getFields('repsol').subscribe();
    subscription.unsubscribe();
    s.service.getFields('repsol').subscribe();
    expect(s.requests.length).toBe(4);
  });

  it('clears cached fields and selections and cancels in-flight calls on role change', () => {
    s.service.getFields('repsol').subscribe();
    s.respond(0, 'repsol', ['id', 'observacoesInternas']);
    s.service.setFieldPreference('repsol', ['observacoesInternas']);
    const received = jasmine.createSpy();
    const pending = s.service.getFields('vodafone').subscribe(received);
    s.users.next({ ...s.user, role: 'Comercial' });
    expect(pending.closed).toBeTrue();
    s.respond(1, 'vodafone', ['id', 'comissaoComercial']);
    expect(received).not.toHaveBeenCalled();
    expect(s.service.getFieldPreference('repsol')).toBeNull();
    s.service.getFields('repsol').subscribe(value => expect(value.fields.map(field => field.key)).toEqual(['id']));
    s.respond(2, 'repsol');
    s.service.getFields('vodafone').subscribe(value => expect(value.fields.map(field => field.key)).toEqual(['id']));
    s.respond(3, 'vodafone', ['id', 'comissaoComercial']);
    s.service.getFields('vodafone').subscribe(value => expect(value.fields.map(field => field.key)).toEqual(['id']));
    expect(s.requests.length).toBe(4);
  });

  it('invalidates when the user or team changes and after logout and login to the same account', () => {
    s.service.getFields('edp').subscribe();
    s.respond(0, 'edp');
    s.users.next({ ...s.user });
    s.service.getFields('edp').subscribe();
    expect(s.requests.length).toBe(1);
    s.users.next({ ...s.user, teams: [{ id: 'team_b' }] });
    s.service.getFields('edp').subscribe();
    s.respond(1, 'edp');
    s.users.next({ ...s.user, id: 'usr_other' });
    s.service.getFields('edp').subscribe();
    s.respond(2, 'edp');
    s.users.next(null);
    s.users.next({ ...s.user, id: 'usr_other' });
    s.service.getFields('edp').subscribe();
    expect(s.requests.length).toBe(4);
  });

  it('rejects a deferred request from a previous session and never caches the Excel export', () => {
    const oldRequest = s.service.getFields('repsol');
    s.users.next({ ...s.user, id: 'usr_other' });
    const onError = jasmine.createSpy();
    oldRequest.subscribe({ error: onError });
    expect(onError).toHaveBeenCalledTimes(1);
    expect(s.requests.length).toBe(0);
    const payload = { mode: 'selected' as const, ids: ['rep_1'], fields: ['id'] };
    s.service.exportContracts('repsol', payload).subscribe();
    s.service.exportContracts('repsol', payload).subscribe();
    expect(s.posts).toEqual([payload, payload]);
  });
});
