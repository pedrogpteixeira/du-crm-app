import { HttpErrorResponse } from '@angular/common/http';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { ActivatedRoute, ActivatedRouteSnapshot, Router, RouterStateSnapshot, convertToParamMap } from '@angular/router';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';
import { routes } from '../../../app.routes';
import { roleIncludesGuard } from '../../../core/guards/role-includes-guard';
import type { TeamWalletStatement, TeamWalletMovementQuery, WalletMovement } from '../../../core/models/team-wallet.model';
import { SocketService, TeamsInvalidationEvent } from '../../../core/services/socket';
import { Auth } from '../../../core/services/auth';
import { TeamWalletService } from '../../../core/services/team-wallet';
import { TeamWalletStatementPage } from './team-wallet-statement';
import { walletDate, walletMoney, walletMovementLabel, walletProviderOptions, walletProviderLabel, walletAutoRoute, walletContractRoute, walletChargebackInfo, walletDateSourceLabel, walletNeedsRefresh } from './team-wallet-statement.utils';

const statement = (id: string, total = 0): TeamWalletStatement => ({
  teamId: id, teamName: `Equipa ${id}`, currency: 'EUR', walletBalance: 0,
  historyTotals: { credits: 0, debits: 0, net: 0, count: total },
  filteredTotals: { credits: 0, debits: 0, net: 0, count: total },
  reconciliation: { status: 'reconciled', difference: 0, undatedCount: 0, excludedUnfinalizedCount: 0, orphanedPaymentCount: 0 },
  page: 1, limit: 50, total, items: [],
});

function setup(response: (id: string, query: TeamWalletMovementQuery) => Observable<TeamWalletStatement>, id = 'tea_one') {
  const params = new BehaviorSubject(convertToParamMap({ id }));
  const invalidated = new Subject<TeamsInvalidationEvent>();
  const calls: { id: string; query: unknown }[] = [];
  const injector = createEnvironmentInjector([
    { provide: SocketService, useValue: { listenTeamsInvalidated: () => invalidated } },
    { provide: ActivatedRoute, useValue: { paramMap: params } },
    { provide: TeamWalletService, useValue: { getMovements: (teamId: string, query: TeamWalletMovementQuery) => { calls.push({ id: teamId, query }); return response(teamId, query); } } },
  ], null!);
  const page = runInInjectionContext(injector, () => new TeamWalletStatementPage());
  page.ngOnInit();
  return { page, params, calls, invalidated, destroy: () => injector.destroy() };
}

describe('TeamWalletStatementPage — dedicated route and initial read', () => {
  it('registers a lazy route guarded exclusively by Super Admin', () => {
    const route = routes.find(entry => entry.path === 'home')?.children?.find(entry => entry.path === 'teams/:id/wallet');
    expect(route?.canActivate).toContain(roleIncludesGuard);
    expect(route?.data?.['allowedRoles']).toEqual(['Super Admin']);
    expect(route?.loadComponent).toBeDefined();
    let role = 'Super Admin - Financeiro';
    const denied = {};
    const injector = createEnvironmentInjector([
      { provide: Auth, useValue: { roleIncludes: (required: string) => role.includes(required) } },
      { provide: Router, useValue: { createUrlTree: () => denied } },
    ], null!);
    try {
      const invoke = () => runInInjectionContext(injector, () => roleIncludesGuard({ data: route?.data } as ActivatedRouteSnapshot, {} as RouterStateSnapshot));
      expect(invoke()).toBeTrue();
      for (role of ['DU - Backoffice', 'Coordenador', 'Admin', '']) expect(invoke()).toBe(denied as ReturnType<typeof invoke>);
    } finally { injector.destroy(); }
  });
  it('loads the requested team and initial page without financial transformations', () => {
    const value = statement('tea_one', 3);
    const { page, calls, destroy } = setup(() => of(value));
    try {
      expect(calls).toEqual([{ id: 'tea_one', query: { page: 1, limit: 50 } }]);
      expect(page.teamId()).toBe('tea_one');
      expect(page.state()).toEqual({ kind: 'ready', statement: value });
      const state = page.state();
      if (state.kind === 'ready') expect(state.statement).toBe(value);
    } finally { destroy(); }
  });
  it('cancels the old request and never restores the old team after navigation', () => {
    const first = new Subject<TeamWalletStatement>();
    const second = new Subject<TeamWalletStatement>();
    const { page, params, calls, destroy } = setup(id => id === 'tea_one' ? first : second);
    try {
      expect(page.state().kind).toBe('loading');
      params.next(convertToParamMap({ id: 'tea_two' }));
      first.next(statement('tea_one'));
      expect(page.state().kind).toBe('loading');
      second.next(statement('tea_two'));
      expect(page.state()).toEqual({ kind: 'ready', statement: statement('tea_two') });
      expect(calls.map(call => call.id)).toEqual(['tea_one', 'tea_two']);
    } finally { destroy(); }
  });
  it('supports retry after transient errors and refresh after success', () => {
    let failed = true;
    const { page, calls, destroy } = setup(id => failed ? throwError(() => new HttpErrorResponse({ status: 500 })) : of(statement(id)));
    try {
      expect(page.state()).toEqual(jasmine.objectContaining({ kind: 'error', retryable: true }));
      failed = false;
      page.reload();
      expect(page.state().kind).toBe('ready');
      page.reload();
      expect(calls.length).toBe(3);
    } finally { destroy(); }
  });
  it('does not send a request without a valid route id', () => {
    const { page, calls, destroy } = setup(id => of(statement(id)), ' ');
    try {
      expect(calls.length).toBe(0);
      expect(page.state()).toEqual(jasmine.objectContaining({ kind: 'error', retryable: false }));
    } finally { destroy(); }
  });
  it('shows access denied and missing team as non-retryable errors', () => {
    for (const status of [401, 403, 404]) {
      const { page, destroy } = setup(() => throwError(() => new HttpErrorResponse({ status })));
      try { expect(page.state()).toEqual(jasmine.objectContaining({ kind: 'error', retryable: false })); }
      finally { destroy(); }
    }
  });
  it('does not duplicate a request while loading, and unsubscribes on destruction', () => {
    const pending = new Subject<TeamWalletStatement>();
    const { page, calls, destroy } = setup(() => pending);
    page.reload();
    expect(calls.length).toBe(1);
    destroy();
    expect(pending.observed).toBeFalse();
  });
});


describe('TeamWalletStatementPage — filters, pagination and financial presentation', () => {
  const paged = (id: string, query: TeamWalletMovementQuery): TeamWalletStatement => ({
    ...statement(id, 141), page: query.page ?? 1, limit: query.limit ?? 50,
  });
  it('uses API pagination, resets to page one on filter changes, and preserves filters on refresh', () => {
    const { page, calls, destroy } = setup((id, query) => of(paged(id, query)));
    try {
      page.goToPage(3);
      expect(calls.at(-1)?.query).toEqual({ page: 3, limit: 50 });
      page.setFilter('type', 'payment');
      expect(calls.at(-1)?.query).toEqual({ page: 1, limit: 50, type: 'payment' });
      page.setFilter('provider', 'edp-solar');
      page.goToPage(2);
      page.reload();
      expect(calls.at(-1)?.query).toEqual({ page: 2, limit: 50, type: 'payment', provider: 'edp-solar' });
      page.setLimit(100);
      expect(calls.at(-1)?.query).toEqual({ page: 1, limit: 100, type: 'payment', provider: 'edp-solar' });
      const count = calls.length;
      page.goToPage(0); page.goToPage(3); page.setLimit(101);
      expect(calls.length).toBe(count);
      page.clearFilters();
      expect(calls.at(-1)?.query).toEqual({ page: 1, limit: 100 });
      expect(page.hasFilters()).toBeFalse();
    } finally { destroy(); }
  });
  it('uses Lisbon day boundaries and does not send an invalid interval', () => {
    const { page, calls, destroy } = setup((id, query) => of(paged(id, query)));
    try {
      page.setFilter('fromDay', '2026-03-29');
      page.setFilter('toDay', '2026-03-29');
      expect(calls.at(-1)?.query).toEqual({ page: 1, limit: 50, from: '2026-03-29T00:00:00.000Z', to: '2026-03-29T23:00:00.000Z' });
      const count = calls.length;
      page.setFilter('toDay', '2026-03-28');
      expect(calls.length).toBe(count);
      expect(page.filterError()).not.toBe('');
      page.setFilter('toDay', '2026-03-30');
      expect(page.filterError()).toBe('');
      expect(calls.at(-1)?.query).toEqual({ page: 1, limit: 50, from: '2026-03-29T00:00:00.000Z', to: '2026-03-30T23:00:00.000Z' });
    } finally { destroy(); }
  });
  it('debounces search and cancels outdated requests before displaying results', () => {
    jasmine.clock().install();
    const old = new Subject<TeamWalletStatement>();
    const { page, calls, destroy } = setup((id, query) => query.search ? of(paged(id, query)) : old);
    try {
      page.setFilter('search', 'Cli');
      expect(old.observed).toBeFalse();
      page.setFilter('search', ' Cliente  ');
      jasmine.clock().tick(299);
      expect(calls.length).toBe(1);
      jasmine.clock().tick(1);
      expect(calls.length).toBe(2);
      expect(calls.at(-1)?.query).toEqual({ page: 1, limit: 50, search: 'Cliente' });
      expect(page.state().kind).toBe('ready');
      page.setFilter('search', 'outro');
      page.setFilter('type', 'commission');
      jasmine.clock().tick(300);
      expect(calls.length).toBe(3);
      expect(calls.at(-1)?.query).toEqual({ page: 1, limit: 50, search: 'outro', type: 'commission' });
    } finally { destroy(); jasmine.clock().uninstall(); }
  });
  it('resets filters and page on team navigation and cancels queued searches', () => {
    jasmine.clock().install();
    const { page, calls, params, destroy } = setup((id, query) => of(paged(id, query)));
    try {
      page.setFilter('provider', 'repsol');
      page.goToPage(2);
      page.setFilter('search', 'cliente');
      params.next(convertToParamMap({ id: 'tea_two' }));
      jasmine.clock().tick(400);
      expect(calls.at(-1)).toEqual({ id: 'tea_two', query: { page: 1, limit: 50 } });
      expect(page.hasFilters()).toBeFalse();
      expect(page.teamName()).toBe('Equipa tea_two');
    } finally { destroy(); jasmine.clock().uninstall(); }
  });
  it('preserves walletBalance, historical totals, filtered totals, signed amounts, null and ordering', () => {
    const value: TeamWalletStatement = {
      ...statement('tea_one', 141), walletBalance: 700,
      historyTotals: { credits: 1500, debits: 900, net: 600, count: 141 },
      filteredTotals: { credits: 500, debits: 400, net: 100, count: 9 },
      total: 9,
      items: [
        { id: 'mov_two', teamId: 'tea_one', autoId: 'auto_1', autoItemId: 'item_1', contractId: 'ctr_1', type: 'payment', occurredAt: null, dateSource: 'unknown', provider: 'legacy-provider', clientName: '', description: 'Pagamento', amount: -80, balanceAfter: null },
        { id: 'mov_one', teamId: 'tea_one', autoId: 'auto_1', autoItemId: 'item_2', contractId: 'ctr_1', type: 'commission', occurredAt: '2026-07-01T10:00:00Z', dateSource: 'settledAt', provider: 'repsol', clientName: 'Cliente', description: 'Comissão', amount: 0, balanceAfter: 0 },
      ],
    };
    const { page, destroy } = setup(() => of(value));
    try {
      expect(page.state()).toEqual({ kind: 'ready', statement: value });
      expect(page.historicalSummary()).toEqual({ walletBalance: 700, historyTotals: value.historyTotals });
      expect(page.providerOptions().some(option => option.value === 'legacy-provider')).toBeTrue();
      expect(page.firstItem(value)).toBe(1);
      expect(page.lastItem(value)).toBe(2);
      expect(page.pageCount(value)).toBe(1);
    } finally { destroy(); }
  });
  it('clears previously loaded financial data if access is revoked', () => {
    let denied = false;
    const { page, destroy } = setup((id, query) => denied ? throwError(() => new HttpErrorResponse({ status: 403 })) : of(paged(id, query)));
    try {
      expect(page.historicalSummary()).not.toBeNull();
      denied = true; page.reload();
      expect(page.historicalSummary()).toBeNull();
      expect(page.teamName()).toBe('');
    } finally { destroy(); }
  });
  it('formats money with sign, preserves zero and leaves missing balances blank', () => {
    const eur = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
    expect(walletMoney(0)).toBe(eur.format(0));
    expect(walletMoney(-67.5)).toBe(eur.format(-67.5));
    expect(walletMoney(null)).toBe('-');
    expect(walletMoney(undefined)).toBe('-');
  });
  it('formats dates in Lisbon, independent of the browser timezone, and handles missing dates', () => {
    expect(walletDate('2026-07-01T23:00:00Z')).toContain('00:00');
    expect(walletDate(null)).toBe('-');
    expect(walletDate('invalid')).toBe('-');
  });
  it('keeps historical provider IDs and translates all six movement types', () => {
    expect(walletProviderLabel('edp')).toBe('EDP');
    expect(walletProviderLabel('retired')).toBe('retired');
    expect(walletProviderOptions(['retired', 'retired']).filter(option => option.value === 'retired').length).toBe(1);
    expect(walletProviderOptions([]).some(option => option.value === 'edp-solar')).toBeTrue();
    expect(walletMovementLabel('commission')).toBe('Comissão');
    expect(walletMovementLabel('advance')).toBe('Adiantamento');
    expect(walletMovementLabel('adjustment')).toBe('Ajuste de comissão');
    expect(walletMovementLabel('chargeback')).toBe('Chargeback');
    expect(walletMovementLabel('partial-chargeback')).toBe('Chargeback parcial');
    expect(walletMovementLabel('payment')).toBe('Pagamento à equipa');
  });
});


describe('TeamWalletStatementPage — movement details and real-time updates', () => {
  const movement: WalletMovement = { id: 'm1', teamId: 'tea_one', autoId: 'auto_1', autoItemId: 'item_1', contractId: 'ctr_1', type: 'partial-chargeback', occurredAt: null, dateSource: 'unknown', provider: 'repsol', clientName: 'Cliente', description: 'Estorno', amount: -47.5, balanceAfter: null, chargebackDays: 0, chargebackSource: 'contract-rule', chargebackProration: { termMonths: 12, completedMonths: 3, remainingMonths: 9, baseCommission: 90, targetRefund: 67.5, previouslyRefunded: 20, refundAmount: 47.5 } };
  it('uses the existing Auto and contract routes, including historical providers', () => {
    expect(walletAutoRoute(movement)).toEqual(['/home/autos', 'auto_1']);
    expect(walletContractRoute(movement)).toEqual(['/home/contracts', 'repsol', 'ctr_1']);
    expect(walletContractRoute({...movement, provider: 'edp-power-gas'})).toEqual(['/home/contracts', 'edp', 'ctr_1']);
    expect(walletContractRoute({...movement, provider: 'edp-solar'})).toEqual(['/home/contracts', 'edp-solar', 'ctr_1']);
    expect(walletContractRoute({...movement, provider: 'galp'})).toEqual(['/home/contracts', 'galp-power-gas', 'ctr_1']);
    expect(walletContractRoute({...movement, provider: 'legacy'})).toBeNull();
    expect(walletContractRoute({...movement, provider: null, companyId: 'cmp_ijGIgzDUrA'})).toEqual(['/home/contracts', 'edp', 'ctr_1']);
    expect(walletContractRoute({...movement, contractId: ''})).toBeNull();
    expect(walletAutoRoute({...movement, autoId: ''})).toBeNull();
  });
  it('preserves proportional financial data and never invents historical rules', () => {
    const info = walletChargebackInfo(movement);
    expect(info?.chargebackProration).toBe(movement.chargebackProration);
    expect(info?.chargebackDays).toBe(0);
    expect(info?.chargebackSource).toBe('contract-rule');
    expect(info?.chargebackRule).toBeUndefined();
    expect(walletChargebackInfo({...movement, chargebackDays: undefined, chargebackSource: undefined, chargebackProration: undefined})).toBeNull();
    expect(walletChargebackInfo({...movement, chargebackSource: 'future-source'})?.chargebackSource).toBeUndefined();
    expect(walletDateSourceLabel('unknown')).toBe('Origem da data desconhecida');
  });
  it('expands one movement, preserves it on refresh, and closes it on filter changes', () => {
    const {page, destroy} = setup(id => of({...statement(id, 1), items: [movement]}));
    try {
      page.toggleMovement(movement); expect(page.expandedMovementId()).toBe('m1');
      page.reload(); expect(page.expandedMovementId()).toBe('m1');
      page.toggleMovement(movement); expect(page.expandedMovementId()).toBeNull();
      page.toggleMovement(movement); page.setFilter('type', 'partial-chargeback'); expect(page.expandedMovementId()).toBeNull();
    } finally { destroy(); }
  });
  it('coalesces wallet events without losing them to unrelated reasons, keeping filters and page', () => {
    jasmine.clock().install();
    const {page, calls, invalidated, destroy} = setup((id, query) => of({...statement(id, 101), page: query.page ?? 1, limit: query.limit ?? 50}));
    try {
      page.setFilter('provider', 'repsol'); page.goToPage(2);
      const count = calls.length;
      invalidated.next({reason: 'team:wallet-updated', timestamp: ''});
      invalidated.next({reason: 'team:wallet-payment-registered', timestamp: ''});
      invalidated.next({reason: 'team:membership-changed', timestamp: ''});
      jasmine.clock().tick(151);
      expect(calls.length).toBe(count + 1);
      expect(calls.at(-1)?.query).toEqual({page: 2, limit: 50, provider: 'repsol'});
      invalidated.next({reason: 'team:membership-changed', timestamp: ''}); jasmine.clock().tick(151);
      expect(calls.length).toBe(count + 1);
    } finally { destroy(); jasmine.clock().uninstall(); }
    expect(invalidated.observed).toBeFalse();
  });
  it('cancels a pending request on a wallet event and retains API reconciliation values', () => {
    jasmine.clock().install();
    const old = new Subject<TeamWalletStatement>();
    const next = new Subject<TeamWalletStatement>();
    let count = 0;
    const {page, invalidated, destroy} = setup(() => ++count === 1 ? old : next);
    try {
      invalidated.next({reason: 'team:wallet-payment-registered', timestamp: ''}); jasmine.clock().tick(151);
      expect(old.observed).toBeFalse();
      const value: TeamWalletStatement = {...statement('tea_one'), walletBalance: 700, reconciliation: {status: 'unreconciled', difference: -10, undatedCount: 2, excludedUnfinalizedCount: 3, orphanedPaymentCount: 4}};
      next.next(value); old.next(statement('wrong'));
      expect(page.state()).toEqual({kind: 'ready', statement: value});
      expect(page.historicalSummary()?.walletBalance).toBe(700);
    } finally { destroy(); jasmine.clock().uninstall(); }
  });
  it('recognises legacy invalidations and both wallet reasons', () => {
    expect(walletNeedsRefresh({timestamp: ''})).toBeTrue();
    expect(walletNeedsRefresh({timestamp: '', reason: 'team:wallet-updated'})).toBeTrue();
    expect(walletNeedsRefresh({timestamp: '', reason: 'team:wallet-payment-registered'})).toBeTrue();
    expect(walletNeedsRefresh({timestamp: '', reason: 'team:membership-changed'})).toBeFalse();
  });
});

describe('TeamWalletStatementPage — final refresh and pagination regressions', () => {
  it('keeps the existing statement and expansion during a same-query refresh and prevents duplicate refreshes', () => {
    const movement: WalletMovement = { id: 'm', teamId: 'tea_one', autoId: 'a', autoItemId: 'i', contractId: 'c', type: 'commission', occurredAt: null, dateSource: 'unknown', provider: 'repsol', clientName: 'Cliente', description: 'Comissão', amount: 0, balanceAfter: 0 };
    const before = { ...statement('tea_one', 1), items: [movement] };
    const after = { ...before, walletBalance: 90 };
    const pending = new Subject<TeamWalletStatement>();
    let count = 0;
    const { page, destroy } = setup(() => ++count === 1 ? of(before) : pending);
    try {
      page.toggleMovement(movement);
      page.reload();
      expect(page.refreshing()).toBeTrue();
      expect(page.state()).toEqual({ kind: 'ready', statement: before });
      page.reload();
      expect(count).toBe(2);
      pending.next(after);
      expect(page.refreshing()).toBeFalse();
      expect(page.expandedMovementId()).toBe('m');
      expect(page.historicalSummary()?.walletBalance).toBe(90);
    } finally { destroy(); }
  });
  it('discards the visible statement immediately when a different filter is requested during refresh', () => {
    const pending = new Subject<TeamWalletStatement>();
    const filtered = new Subject<TeamWalletStatement>();
    let count = 0;
    const { page, destroy } = setup(() => ++count === 1 ? of(statement('tea_one')) : count === 2 ? pending : filtered);
    try {
      page.reload();
      page.setFilter('type', 'payment');
      expect(pending.observed).toBeFalse();
      expect(page.refreshing()).toBeFalse();
      expect(page.state().kind).toBe('loading');
      filtered.next(statement('tea_one', 2));
      expect(page.state().kind).toBe('ready');
    } finally { destroy(); }
  });
  it('recovers once to the last available API page when the current page disappears', () => {
    let total = 101;
    const { page, calls, destroy } = setup((id, query) => of({ ...statement(id, total), page: query.page ?? 1, limit: query.limit ?? 50 }));
    try {
      page.goToPage(3);
      total = 51;
      page.reload();
      expect(calls.slice(-2).map(call => call.query)).toEqual([{ page: 3, limit: 50 }, { page: 2, limit: 50 }]);
      expect(page.page()).toBe(2);
    } finally { destroy(); }
  });
  it('removes previously visible movements and historical summary on a permission error during refresh', () => {
    const pending = new Subject<TeamWalletStatement>();
    let count = 0;
    const { page, destroy } = setup(() => ++count === 1 ? of(statement('tea_one')) : pending);
    try {
      page.reload();
      expect(page.refreshing()).toBeTrue();
      pending.error(new HttpErrorResponse({ status: 403 }));
      expect(page.refreshing()).toBeFalse();
      expect(page.state()).toEqual(jasmine.objectContaining({ kind: 'error', retryable: false }));
      expect(page.historicalSummary()).toBeNull();
      page.reload();
      expect(count).toBe(2);
    } finally { destroy(); }
  });
});
