import { Injector } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { BehaviorSubject, of, Subject, throwError } from 'rxjs';
import { Auth } from '../services/auth';
import { ContractExportService } from '../services/contract-export';
import { CreateVodafoneContractRequest, VodafoneContractService } from '../services/vodafone-contract';
import { applyContractDuplicateDraft, clearContractDuplicateDraft, storeContractDuplicateDraft } from './contract-duplicate';
import { commissionInputValue, formatVodafoneCommission, parseVodafoneCommission, vodafoneCommissionCreatePayload, vodafoneCommissionPatchPayload } from './vodafone-commercial-commission';

function setup(role: string) {
  const users = new BehaviorSubject<{ id: string; role: string } | null>({ id: 'usr_test', role });
  const auth = {
    currentUser$: users.asObservable(),
    getCurrentUser: () => users.value,
    roleIncludes: Auth.prototype.roleIncludes,
  };
  const result = { id: 'vdf_test', comissaoComercial: 125.5 };
  const fields = [{ key: 'id', label: 'ID', type: 'String' }, { key: 'comissaoComercial', label: 'Comissão Comercial (€)', type: 'Number' }];
  const calls: { method: string; url: string; body?: unknown }[] = [];
  const pending = new Subject<typeof result>();
  let delay = false;
  let failure: HttpErrorResponse | null = null;
  const http = {
    get: (url: string) => {
      calls.push({ method: 'GET', url });
      return url.endsWith('/fields') ? of({ fields }) : delay ? pending : of(result);
    },
    post: (url: string, body: unknown) => {
      calls.push({ method: 'POST', url, body });
      return url.includes('/export/') ? of(new HttpResponse({ body: new Blob() })) : of(result);
    },
    patch: (url: string, body: unknown) => {
      calls.push({ method: 'PATCH', url, body });
      return failure ? throwError(() => failure) : of(result);
    },
  };
  const injector = Injector.create({ providers: [VodafoneContractService, ContractExportService, { provide: Auth, useValue: auth }, { provide: HttpClient, useValue: http }] });
  return { users, calls, pending, setDelay: () => { delay = true; }, fail: (error: HttpErrorResponse) => { failure = error; }, contracts: injector.get(VodafoneContractService), exports: injector.get(ContractExportService) };
}

describe('Vodafone commercial commission', () => {
  it('accepts Portuguese and dot decimals, integer and zero without rounding input', () => {
    expect(['125,50', '125.50', '100', '0', '0,01', ''].map(parseVodafoneCommission)).toEqual([125.5, 125.5, 100, 0, .01, null]);
    expect(commissionInputValue(0)).toBe('0');
    expect(commissionInputValue(null)).toBe('');
    expect(formatVodafoneCommission(0).replace(/\s/g, ' ')).toBe('0,00 €');
    expect(formatVodafoneCommission(125.5).replace(/\s/g, ' ')).toBe('125,50 €');
    expect(formatVodafoneCommission(undefined)).toBe('-');
  });
  it('rejects negatives, exponent notation, invalid text, nonfinite and excess precision', () => {
    for (const input of ['-1', '1,001', '1.001', 'abc', 'NaN', 'Infinity', '1e2', '9'.repeat(400)]) {
      expect(parseVodafoneCommission(input)).toBeUndefined();
    }
  });
  it('omits blank create inputs and preserves explicit zero', () => {
    expect(vodafoneCommissionCreatePayload('', true)).toEqual({});
    expect(vodafoneCommissionCreatePayload('0', true)).toEqual({ comissaoComercial: 0 });
    expect(vodafoneCommissionCreatePayload('125,50', true)).toEqual({ comissaoComercial: 125.5 });
  });
  it('only patches actual changes and uses null for removal', () => {
    expect(vodafoneCommissionPatchPayload('125,50', '125.5', true)).toEqual({});
    expect(vodafoneCommissionPatchPayload('', '0', true)).toEqual({ comissaoComercial: null });
    expect(vodafoneCommissionPatchPayload('0', '', true)).toEqual({ comissaoComercial: 0 });
    expect(vodafoneCommissionPatchPayload('', '', true)).toEqual({});
    expect(vodafoneCommissionPatchPayload('1.234', '1', true)).toEqual({});
  });
  it('omits restricted values in form and service requests for all non-Super Admin roles', () => {
    for (const role of ['DU - Backoffice', 'Coordenador', 'Backoffice', 'Admin', 'Comercial']) {
      const { contracts, calls } = setup(role);
      expect(vodafoneCommissionCreatePayload('0', false)).toEqual({});
      expect(vodafoneCommissionPatchPayload('', '125', false)).toEqual({});
      contracts.createVodafoneContract({ comissaoComercial: 0 } as CreateVodafoneContractRequest).subscribe(value => expect('comissaoComercial' in value).toBeFalse());
      contracts.updateVodafoneContract('vdf_test', { comissaoComercial: null, email: 'x@example.test' }).subscribe(value => expect('comissaoComercial' in value).toBeFalse());
      contracts.getVodafoneContractById('vdf_test').subscribe(value => expect('comissaoComercial' in value).toBeFalse());
      expect(calls[0].body).toEqual({});
      expect(calls[1].body).toEqual({ email: 'x@example.test' });
    }
  });
  it('allows roles containing Super Admin case-insensitively, including zero and null', () => {
    const { contracts, calls } = setup('Parceiros - SUPER ADMIN');
    contracts.getVodafoneContractById('vdf_test').subscribe(value => expect(value.comissaoComercial).toBe(125.5));
    contracts.createVodafoneContract({ comissaoComercial: 0 } as CreateVodafoneContractRequest).subscribe();
    contracts.updateVodafoneContract('vdf_test', { comissaoComercial: null }).subscribe();
    expect(calls[1].body).toEqual({ comissaoComercial: 0 });
    expect(calls[2].body).toEqual({ comissaoComercial: null });
  });
  it('discards an in-flight privileged response on account change', () => {
    const { contracts, users, pending, setDelay } = setup('Super Admin');
    setDelay();
    let received = false;
    const subscription = contracts.getVodafoneContractById('vdf_test').subscribe(() => { received = true; });
    users.next({ id: 'usr_other', role: 'Super Admin' });
    pending.next({ id: 'vdf_test', comissaoComercial: 125 });
    expect(received).toBeFalse();
    expect(subscription.closed).toBeTrue();
  });
  it('reloads Vodafone export fields on role change and clears previous selections', () => {
    const { exports, calls, users } = setup('Super Admin');
    exports.getFields('vodafone').subscribe(value => expect(value.fields.length).toBe(2));
    exports.setFieldPreference('vodafone', ['id', 'comissaoComercial']);
    users.next({ id: 'usr_test', role: 'DU - Backoffice' });
    exports.getFields('vodafone').subscribe(value => expect(value.fields.map(field => field.key)).toEqual(['id']));
    expect(exports.getFieldPreference('vodafone')).toBeNull();
    exports.exportContracts('vodafone', { mode: 'selected', ids: ['vdf_test'], fields: ['id', 'comissaoComercial'] }).subscribe();
    expect(calls.filter(call => call.method === 'GET').length).toBe(2);
    expect(calls[2].body).toEqual({ mode: 'selected', ids: ['vdf_test'], fields: ['id'] });
  });
  it('never serializes or prefills commission during duplication', () => {
    try {
      storeContractDuplicateDraft('vodafone', { id: 'vdf_test', nomeClienteEmpresa: 'Teste', nif: 123456789, comissaoComercial: 125.5 });
      expect(sessionStorage.getItem('certo:contract-duplicate-draft')).not.toContain('comissaoComercial');
      const form = { comissaoComercial: '', nomeClienteEmpresa: '' };
      applyContractDuplicateDraft('vodafone', form);
      expect(form.comissaoComercial).toBe('');
      expect(form.nomeClienteEmpresa).toBe('Teste');
    } finally { clearContractDuplicateDraft(); }
  });
  it('preserves backend 403 errors instead of replacing the message', () => {
    const { contracts, fail } = setup('Super Admin');
    const error = new HttpErrorResponse({ status: 403, error: { message: 'Sem permissão.' } });
    fail(error);
    contracts.updateVodafoneContract('vdf_test', { comissaoComercial: 5 }).subscribe({ error: received => expect(received).toBe(error) });
  });
});
