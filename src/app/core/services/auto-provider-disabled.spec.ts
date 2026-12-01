import { HttpClient } from '@angular/common/http';
import { Injector } from '@angular/core';
import { EMPTY, of } from 'rxjs';
import { Auth } from './auth';
import { SocketService } from './socket';
import {
  AUTO_COLUMNS_BY_PROVIDER, AUTO_HISTORY_PROVIDER_OPTIONS, AUTO_PROVIDER_OPTIONS,
  AutoItem, AutoItemPayment, AutoProvider, AutoService, CreateAutoRequest,
  GenerateAutoRequest, getAutoProviderLabel, isAutoProviderActive,
  autoRequiresRecreation, getAutoPeriodicityLabel, getAutoPeriodicityError,
} from './auto';
import { AutoItemsTable } from '../../features/autos/auto-items-table/auto-items-table';
import { AutoDetail } from '../../features/autos/auto-detail/auto-detail';

const dates = { periodStart: '2026-11-01', periodEnd: '2026-12-01' };
const disabledProviders = ['edp', 'edp-solar'] as const;
type DisabledProvider = (typeof disabledProviders)[number];
const historical = { id: 'auto_edp', provider: 'edp' as AutoProvider, status: 'draft', contractsCount: 1 };
const item: AutoItem = { contractId: 'epg_test', id: 'item_test', movementType: 'payment', commission: 30 };

function setup(provider: DisabledProvider = 'edp') {
  const calls: { method: string; url: string }[] = [];
  const http = {
    get: (url: string) => {
      calls.push({ method: 'GET', url });
      return of({ auto: { ...historical, provider }, items: [item] });
    },
    post: (url: string) => { calls.push({ method: 'POST', url }); return EMPTY; },
    delete: (url: string) => { calls.push({ method: 'DELETE', url }); return of(undefined); },
  };
  const injector = Injector.create({ providers: [AutoService,
    { provide: HttpClient, useValue: http },
    { provide: Auth, useValue: { isAuthenticated: () => true, authenticationState$: of('authenticated') } },
    { provide: SocketService, useValue: { isConnected: () => false, listenAutosInvalidated: () => EMPTY, listenConnected: () => EMPTY } },
  ] });
  return { service: injector.get(AutoService), calls, destroy: () => injector.destroy() };
}

describe('Autos: EDP and EDP Solar historical-only', () => {
  it('has nine active providers and retains both EDP providers for history', () => {
    expect(AUTO_PROVIDER_OPTIONS.map(option => option.id)).toEqual([
      'repsol', 'galp-power-gas', 'galp-solar', 'wallbox',
      'iberdrola', 'iberdrola-solar', 'yes-energy', 'meo-energias', 'vodafone',
    ]);
    expect(AUTO_HISTORY_PROVIDER_OPTIONS.length).toBe(11);
    expect(AUTO_HISTORY_PROVIDER_OPTIONS.some(option => option.id === 'edp')).toBeTrue();
    expect(getAutoProviderLabel('edp')).toBe('EDP');
    expect(AUTO_COLUMNS_BY_PROVIDER.edp).toContain('contractId');
    expect(isAutoProviderActive('edp')).toBeFalse();
    expect(isAutoProviderActive('edp-solar')).toBeFalse();
    expect(AUTO_HISTORY_PROVIDER_OPTIONS.some(option => option.id === 'edp-solar')).toBeTrue();
    expect(getAutoProviderLabel('edp-solar')).toBe('EDP Solar');
    expect(AUTO_COLUMNS_BY_PROVIDER['edp-solar']).toContain('contractId');
  });
  it('blocks stale or directly invoked preview, creation and finalization for both providers without HTTP', () => {
    const { service, calls, destroy } = setup();
    const errors: unknown[] = [];
    for (const provider of disabledProviders) {
      service.previewAuto({ ...dates, provider } as unknown as GenerateAutoRequest).subscribe({ error: error => errors.push(error) });
      service.createAuto({ ...dates, provider, periodicity: 'monthly', previewId: 'old' } as unknown as CreateAutoRequest).subscribe({ error: error => errors.push(error) });
      service.finalizeAuto('auto_test', {}, provider).subscribe({ error: error => errors.push(error) });
    }
    expect(errors.length).toBe(6);
    expect(errors.every(error => (error as { code: string }).code === 'auto-provider-disabled')).toBeTrue();
    expect(calls).toEqual([]);
    destroy();
  });
  it('does not restrict preview, creation or finalization for the other nine providers', () => {
    const { service, calls, destroy } = setup();
    for (const { id: provider } of AUTO_PROVIDER_OPTIONS) {
      service.previewAuto({ ...dates, provider, periodicity: 'monthly' }).subscribe();
      service.createAuto({ ...dates, provider, periodicity: 'monthly', previewId: 'preview' }).subscribe();
      service.finalizeAuto('auto_test', {}, provider, provider === 'repsol' ? 2 : 1).subscribe();
    }
    expect(calls.length).toBe(27);
    expect(calls.every(call => call.method === 'POST')).toBeTrue();
    destroy();
  });
  for (const provider of disabledProviders) {
    describe(provider, () => {
      it('keeps historical detail, export and draft deletion available', () => {
        const { service, calls, destroy } = setup(provider);
        service.getAuto('auto_edp').subscribe(auto => expect(auto.provider).toBe(provider));
        service.exportAuto('auto_edp').subscribe();
        service.deleteAuto('auto_edp').subscribe();
        expect(calls.map(call => call.method)).toEqual(['GET', 'GET', 'DELETE']);
        expect(calls[1].url).toContain('/api/autos/auto_edp/export');
        destroy();
      });
      it('shows provider-disabled payments as blocked even for legacy positive items', () => {
        const table = new AutoItemsTable();
        table.provider = provider;
        table.canManagePayments = true;
        const blocked = { ...item, paymentBlocked: true, paymentBlockReason: 'provider-disabled', payableAmount: 0 };
        expect(table.paymentView(blocked).paymentStatus).toBe('blocked');
        expect(table.paymentView(blocked).paymentHint).toContain('novas regras financeiras');
        expect(table.paymentView(item).paymentStatus).toBe('blocked');
        let registered = false;
        table.registerPayment.subscribe(() => registered = true);
        table.onRegisterPayment({ stopPropagation() {} } as MouseEvent, blocked);
        expect(registered).toBeFalse();
      });
      it('preserves already registered payments for consultation', () => {
        const table = new AutoItemsTable();
        table.provider = provider;
        const payment = { autoItemId: 'item_test', amount: 30 } as AutoItemPayment;
        table.paymentsByAutoItemId = new Map([['item_test', payment]]);
        const view = table.paymentView({ ...item, paymentBlocked: true, paymentBlockReason: 'provider-disabled', payableAmount: 0 });
        expect(view.paymentStatus).toBe('paid');
        expect(view.payment).toBe(payment);
      });
    });
  }
  it('preserves active solar payment eligibility and other provider block reasons', () => {
    const table = new AutoItemsTable();
    table.provider = 'galp-solar';
    expect(table.paymentView({ ...item, payableAmount: 30, paymentAllowed: true }).paymentStatus).toBe('unpaid');
    expect(table.paymentView({ ...item, paymentBlockReason: 'refunded', payableAmount: 0 }).paymentStatus).toBe('refunded');
  });
  it('blocks finalization and new payment in the detail, while allowing historical draft deletion', () => {
    const detail = Object.create(AutoDetail.prototype) as AutoDetail;
    Object.defineProperties(detail, {
      isSuperAdmin: { value: true },
      auto: { value: { ...historical }, writable: true },
      draftSelectedCount: { value: 1 },
      isFilteringItems: { value: false },
      paymentsByAutoItemId: { value: new Map() },
    });
    expect(detail.canFinalize).toBeFalse();
    expect(detail.canDelete).toBeTrue();
    detail.auto = { ...historical, status: 'finalized' } as NonNullable<AutoDetail['auto']>;
    // Direct invocation must not open the payment modal for historical EDP items.
    detail.openRegisterPayment(item);
    expect(detail.showRegisterPaymentModal).toBeFalsy();
    detail.auto = { ...historical, provider: 'edp-solar' as AutoProvider } as NonNullable<AutoDetail['auto']>;
    expect(detail.canFinalize).toBeFalse();
    expect(detail.canDelete).toBeTrue();
    detail.auto = { ...historical, provider: 'edp-solar', status: 'finalized' } as NonNullable<AutoDetail['auto']>;
    detail.openRegisterPayment(item);
    expect(detail.showRegisterPaymentModal).toBeFalsy();
    detail.auto = { ...historical, provider: 'galp-solar', chargebackRulesVersion: 1 } as NonNullable<AutoDetail['auto']>;
    expect(detail.canFinalize).toBeTrue();
  });
});


describe('Autos: periodicidade e Vodafone', () => {
  it('exige periodicidade explícita e rejeita Vodafone semanal antes do HTTP', () => {
    const { service, calls, destroy } = setup();
    const errors: string[] = [];
    service.previewAuto({ ...dates, provider: 'iberdrola' }).subscribe({ error: e => errors.push(e.code) });
    service.previewAuto({ ...dates, provider: 'vodafone', periodicity: 'weekly' }).subscribe({ error: e => errors.push(e.code) });
    service.createAuto({ ...dates, provider: 'vodafone', periodicity: 'weekly', previewId: 'p' }).subscribe({ error: e => errors.push(e.code) });
    expect(errors).toEqual(['auto-periodicity-required', 'auto-periodicity-not-supported', 'auto-periodicity-not-supported']);
    expect(calls.length).toBe(0);
    destroy();
  });
  it('aceita semanal e mensal nos restantes providers e só mensal na Vodafone', () => {
    for (const { id } of AUTO_PROVIDER_OPTIONS) {
      expect(getAutoPeriodicityError(id, 'monthly')).toBeNull();
      expect(getAutoPeriodicityError(id, 'weekly')).toBe(id === 'vodafone' ? 'auto-periodicity-not-supported' : null);
    }
  });
  it('preserva a periodicidade ausente e bloqueia apenas os drafts incompatíveis', () => {
    expect(getAutoPeriodicityLabel(undefined)).toBe('Não registada');
    expect(getAutoPeriodicityLabel('weekly')).toBe('Semanal');
    for (const provider of ['galp-power-gas', 'iberdrola', 'yes-energy'] as const) {
      expect(autoRequiresRecreation({ provider, status: 'draft' })).toBeTrue();
      expect(autoRequiresRecreation({ provider, status: 'draft', periodicity: 'weekly' })).toBeFalse();
      expect(autoRequiresRecreation({ provider, status: 'finalized' })).toBeFalse();
    }
    expect(autoRequiresRecreation({ provider: 'vodafone', status: 'draft', periodicity: 'weekly' })).toBeTrue();
    expect(autoRequiresRecreation({ provider: 'galp-solar', status: 'draft' })).toBeFalse();
  });
  it('apresenta campos Vodafone distintos sem colunas energéticas', () => {
    const columns = AUTO_COLUMNS_BY_PROVIDER.vodafone;
    for (const key of ['comissaoComercial', 'calculatedCommission', 'commission', 'dataAtivacao', 'registrationCode'] as const) expect(columns).toContain(key);
    for (const key of ['cpe','cui','power','PEL','PELPlus','MGI','sva'] as const) expect(columns).not.toContain(key);
    expect(AUTO_COLUMNS_BY_PROVIDER['meo-energias']).not.toContain('cui');
  });
});
