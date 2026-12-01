import { HttpClient } from '@angular/common/http';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { BulkTeamCommissionRequest, TeamCommissionService } from './team-commission';

describe('TeamCommissionService — API contract', () => {
  it('uses the existing URLs, companyId and only the requested mutation fields', () => {
    const calls: { method: string; url: string; body?: unknown }[] = [];
    const capture = (method: string) => (url: string, body?: unknown) => {
      calls.push({ method, url, ...(body === undefined ? {} : { body }) });
      return of(null);
    };
    const injector = createEnvironmentInjector([
      { provide: HttpClient, useValue: { get: capture('GET'), post: capture('POST'), patch: capture('PATCH'), delete: capture('DELETE') } },
    ], null!);
    try {
      const service = runInInjectionContext(injector, () => new TeamCommissionService());
      const base = `${environment.apiUrl}/api/team-commissions`;
      const bulk: BulkTeamCommissionRequest = {
        companyId: 'cmp_ijGIgzDUrA', segment: 'business', teamIds: ['tea_one'], overwriteExisting: false,
        electricityCommission: 30, electricityPowerCommissions: [], gasCommission: 20,
        directDebitCommission: 0, electronicInvoiceCommission: 0, SVACommission: 0,
        PELCommission: 0, PELPlusCommission: 0, PGICommission: 0, MGICommission: 0, active: true,
      };
      service.getProfiles().subscribe();
      service.getCoverage('tea_one').subscribe();
      service.getByTeamId('tea_one').subscribe();
      service.update('tc_one', { gasCommission: 12 }).subscribe();
      service.bulkAllTeams(bulk).subscribe();
      service.delete('tc_one').subscribe();
      expect(calls).toEqual([
        { method: 'GET', url: `${base}/profiles` },
        { method: 'GET', url: `${base}/team/tea_one/coverage` },
        { method: 'GET', url: `${base}/team/tea_one` },
        { method: 'PATCH', url: `${base}/tc_one`, body: { gasCommission: 12 } },
        { method: 'POST', url: `${base}/bulk/all-teams`, body: bulk },
        { method: 'DELETE', url: `${base}/tc_one` },
      ]);
    } finally { injector.destroy(); }
  });
});
