import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injector } from '@angular/core';
import { of } from 'rxjs';
import { environment } from '../../../environments/environment';
import type { TeamWalletMovementQuery, TeamWalletStatement } from '../models/team-wallet.model';
import { teamWalletDateRange } from '../utils/team-wallet-dates';
import { Auth } from './auth';
import { TeamWalletService } from './team-wallet';

const statement: TeamWalletStatement = {
  teamId: 'tea_test', teamName: 'Equipa teste', currency: 'EUR', walletBalance: 0,
  historyTotals: { credits: 90, debits: 90, net: 0, count: 2 },
  filteredTotals: { credits: 0, debits: 90, net: -90, count: 1 },
  reconciliation: { status: 'unreconciled', difference: 10, undatedCount: 1, excludedUnfinalizedCount: 0, orphanedPaymentCount: 0 },
  page: 1, limit: 50, total: 1,
  items: [{ id: 'm1', type: 'chargeback', occurredAt: null, dateSource: 'unknown', teamId: 'tea_test', autoId: 'a1', autoItemId: 'i1', contractId: 'c1', provider: 'edp', clientName: 'Cliente teste', description: 'Estorno', amount: -90, balanceAfter: null, chargebackDays: 0, chargebackProration: { termMonths: 12, completedMonths: 0, remainingMonths: 12, baseCommission: 90, targetRefund: 90, previouslyRefunded: 0, refundAmount: 90 } }],
};

function setup(initialRole = 'Super Admin - Financeiro') {
  let role = initialRole;
  const calls: { url: string; params: HttpParams }[] = [];
  const injector = Injector.create({ providers: [
    TeamWalletService,
    { provide: Auth, useValue: { roleIncludes: (required: string) => role.toLowerCase().includes(required.toLowerCase()) } },
    { provide: HttpClient, useValue: { get: (url: string, options: { params: HttpParams }) => { calls.push({ url, params: options.params }); return of(statement); } } },
  ] });
  return { service: injector.get(TeamWalletService), calls, setRole: (next: string) => role = next, destroy: () => injector.destroy() };
}

describe('TeamWalletService — read-only statement', () => {
  it('uses the GET endpoint with optional filters omitted by default and preserves API values', () => {
    const { service, calls, destroy } = setup();
    try {
      let result: TeamWalletStatement | undefined;
      service.getMovements('tea/test').subscribe(value => result = value);
      expect(calls.length).toBe(1);
      expect(calls[0].url).toBe(`${environment.apiUrl}/api/teams/tea%2Ftest/wallet/movements`);
      expect(calls[0].params.keys()).toEqual([]);
      expect(result).toBe(statement);
    } finally { destroy(); }
  });
  it('sends all optional filters, including historical providers and explicit timezone', () => {
    const { service, calls, destroy } = setup();
    try {
      service.getMovements('tea_test', { page: 2, limit: 100, from: '2026-07-01T00:00:00+01:00', to: '2026-08-01T00:00:00+01:00', type: 'chargeback', provider: 'edp', search: '  Cliente + NIF  ' }).subscribe();
      const params = calls[0].params;
      expect(params.keys().length).toBe(7);
      expect(params.get('page')).toBe('2');
      expect(params.get('limit')).toBe('100');
      expect(params.get('from')).toBe('2026-07-01T00:00:00+01:00');
      expect(params.get('to')).toBe('2026-08-01T00:00:00+01:00');
      expect(params.get('type')).toBe('chargeback');
      expect(params.get('provider')).toBe('edp');
      expect(params.get('search')).toBe('Cliente + NIF');
    } finally { destroy(); }
  });
  it('omits empty optional text filters', () => {
    const { service, calls, destroy } = setup();
    try {
      service.getMovements('tea_test', { provider: ' ', search: ' ' }).subscribe();
      expect(calls[0].params.keys()).toEqual([]);
    } finally { destroy(); }
  });
  it('rejects unauthorized roles without making HTTP requests', () => {
    const { service, calls, setRole, destroy } = setup();
    try {
      for (const role of ['DU - Backoffice', 'Admin', 'Coordenador', '']) {
        setRole(role);
        expect(service.canViewStatement()).toBeFalse();
        let error: HttpErrorResponse | undefined;
        service.getMovements('tea_test').subscribe({ error: err => error = err });
        expect(error?.status).toBe(403);
      }
      expect(calls.length).toBe(0);
    } finally { destroy(); }
  });
  it('rechecks permission when subscribed after a role change', () => {
    const { service, calls, setRole, destroy } = setup();
    try {
      const request = service.getMovements('tea_test');
      setRole('DU');
      let status: number | undefined;
      request.subscribe({ error: err => status = err.status });
      expect(status).toBe(403);
      expect(calls.length).toBe(0);
    } finally { destroy(); }
  });
  it('rejects invalid pagination and unzoned or reversed timestamps before HTTP', () => {
    const { service, calls, destroy } = setup();
    try {
      const invalidQueries: TeamWalletMovementQuery[] = [{ page: 0 }, { page: 1.5 }, { limit: 0 }, { limit: 101 }, { from: '2026-07-01' }, { from: '2026-07-01T00:00:00' }, { from: '2026-07-02T00:00:00Z', to: '2026-07-01T00:00:00Z' }];
      for (const query of invalidQueries) {
        let error: unknown;
        service.getMovements('tea_test', query).subscribe({ error: err => error = err });
        expect(error instanceof RangeError).toBeTrue();
      }
      expect(calls.length).toBe(0);
    } finally { destroy(); }
  });
});

describe('teamWalletDateRange — Europe/Lisbon calendar days', () => {
  it('uses inclusive start and next-day exclusive end in winter', () => {
    expect(teamWalletDateRange('2026-11-30', '2026-11-30')).toEqual({ from: '2026-11-30T00:00:00.000Z', to: '2026-12-01T00:00:00.000Z' });
  });
  it('uses the Lisbon summer offset, independent of browser timezone', () => {
    expect(teamWalletDateRange('2026-07-01', '2026-07-01')).toEqual({ from: '2026-06-30T23:00:00.000Z', to: '2026-07-01T23:00:00.000Z' });
  });
  it('handles the 23-hour spring transition', () => {
    expect(teamWalletDateRange('2026-03-29', '2026-03-29')).toEqual({ from: '2026-03-29T00:00:00.000Z', to: '2026-03-29T23:00:00.000Z' });
  });
  it('handles the 25-hour autumn transition', () => {
    expect(teamWalletDateRange('2026-10-25', '2026-10-25')).toEqual({ from: '2026-10-24T23:00:00.000Z', to: '2026-10-26T00:00:00.000Z' });
  });
  it('supports open intervals and empty filters', () => {
    expect(teamWalletDateRange('', null)).toEqual({});
    expect(teamWalletDateRange('2026-01-01')).toEqual({ from: '2026-01-01T00:00:00.000Z' });
    expect(teamWalletDateRange(undefined, '2026-01-01')).toEqual({ to: '2026-01-02T00:00:00.000Z' });
  });
  it('rejects invalid calendar dates and reversed date filters', () => {
    expect(() => teamWalletDateRange('2026-02-30')).toThrowError(RangeError);
    expect(() => teamWalletDateRange('2026-11-30', '2026-11-29')).toThrowError(RangeError);
  });
});
