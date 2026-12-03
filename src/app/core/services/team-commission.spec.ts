import { HttpClient } from '@angular/common/http';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { of } from 'rxjs';
import { environment } from '../../../environments/environment';
import { BulkTeamCommissionRequest, BulkTeamCommissionResult, TeamCommissionCoverage, CreateTeamCommissionRequest, SolarCommissionConfig, TeamCommissionProfile, TeamCommissionService, supportsSolarCommission, supportsIndexedCommission, isIndexedCommission, teamCommissionIdentity } from './team-commission';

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


describe('TeamCommissionService — solar commissions', () => {
  it('uses the profile capability regardless of Autos availability', () => {
    const profile: TeamCommissionProfile = {
      companyId: 'company', provider: 'edp-solar', name: 'EDP Solar',
      catalogName: null, companyExists: true, companyActive: true,
      contractSegments: ['residential'], availableSegments: ['residential'],
      segmentMode: 'enum', suggestedFields: ['solarCommission'], additionalFields: [], indexedSupported: false,
      electricityLabel: 'Comissão de Luz', autosSupported: false, financialRulesPending: true,
    };
    expect(supportsSolarCommission(profile)).toBeTrue();
    expect(supportsSolarCommission({ ...profile, suggestedFields: ['electricityCommission'] })).toBeFalse();
    expect(supportsSolarCommission(null)).toBeFalse();
    expect(supportsSolarCommission(undefined)).toBeFalse();
  });

  it('preserves solar configuration, null, zero and omission in the existing mutation endpoints', () => {
    const calls: { method: string; url: string; body: unknown }[] = [];
    const capture = (method: string) => (url: string, body: unknown) => {
      calls.push({ method, url, body: JSON.parse(JSON.stringify(body)) });
      return of(null);
    };
    const injector = createEnvironmentInjector([
      { provide: HttpClient, useValue: { post: capture('POST'), patch: capture('PATCH') } },
    ], null!);
    try {
      const service = runInInjectionContext(injector, () => new TeamCommissionService());
      const base = `${environment.apiUrl}/api/team-commissions`;
      const solar: SolarCommissionConfig = {
        panelTiers: [{ minPanels: 3, maxPanels: 3, commission: 0 }, { minPanels: 6, maxPanels: null, commission: 250.25 }],
        batteryCommission: 0,
      };
      const create: CreateTeamCommissionRequest = {
        teamId: 'tea_one', companyId: 'solar_company', segment: 'residential',
        electricityCommission: 0, electricityPowerCommissions: [], gasCommission: 0,
        directDebitCommission: 0, electronicInvoiceCommission: 0, SVACommission: 0,
        PELCommission: 0, PELPlusCommission: 0, PGICommission: 0, MGICommission: 0,
        solarCommission: solar,
      };
      const { teamId, ...configuration } = create;
      const bulk: BulkTeamCommissionRequest = {
        ...configuration, teamIds: [teamId], overwriteExisting: true, active: true,
        solarCommission: { ...solar, batteryCommission: null },
      };
      service.create(create).subscribe();
      service.update('tc_one', { solarCommission: solar }).subscribe();
      service.update('tc_one', { solarCommission: null }).subscribe();
      service.update('tc_one', { active: false }).subscribe();
      service.bulkAllTeams(bulk).subscribe();
      expect(calls).toEqual([
        { method: 'POST', url: base, body: create },
        { method: 'PATCH', url: `${base}/tc_one`, body: { solarCommission: solar } },
        { method: 'PATCH', url: `${base}/tc_one`, body: { solarCommission: null } },
        { method: 'PATCH', url: `${base}/tc_one`, body: { active: false } },
        { method: 'POST', url: `${base}/bulk/all-teams`, body: bulk },
      ]);
    } finally { injector.destroy(); }
  });
});


describe('TeamCommissionService — tariff modality', () => {
  const profile: TeamCommissionProfile = {
    companyId: 'company', provider: 'repsol', name: 'Repsol', catalogName: null,
    companyExists: true, companyActive: true, contractSegments: ['residential'],
    availableSegments: ['residential'], segmentMode: 'enum', suggestedFields: ['electricityCommission'],
    additionalFields: [], electricityLabel: 'Comissão de Luz', indexedSupported: true,
    autosSupported: false, financialRulesPending: true,
  };
  it('uses the server capability without reactivating providers in Autos', () => {
    expect(supportsIndexedCommission(profile)).toBeTrue();
    expect(supportsIndexedCommission({ ...profile, indexedSupported: false })).toBeFalse();
    expect(supportsIndexedCommission(undefined)).toBeFalse();
    expect(supportsIndexedCommission({ ...profile, suggestedFields: ['solarCommission'] })).toBeFalse();
    for (const provider of ['galp-solar', 'iberdrola-solar', 'edp-solar', 'wallbox', 'vodafone']) {
      expect(supportsIndexedCommission({ ...profile, provider })).toBeFalse();
    }
  });
  it('normalizes missing commission modality to fixed and separates identity by modality', () => {
    const base = { teamId: 'tea_one', companyId: 'company', segment: 'residential' as const };
    expect(isIndexedCommission({})).toBeFalse();
    expect(isIndexedCommission({ indexed: false })).toBeFalse();
    expect(isIndexedCommission({ indexed: true })).toBeTrue();
    expect(teamCommissionIdentity(base)).toBe(teamCommissionIdentity({ ...base, indexed: false }));
    expect(teamCommissionIdentity(base)).not.toBe(teamCommissionIdentity({ ...base, indexed: true }));
    expect(teamCommissionIdentity(base)).not.toBe(teamCommissionIdentity({ ...base, teamId: 'tea_two' }));
    expect(teamCommissionIdentity(base)).not.toBe(teamCommissionIdentity({ ...base, companyId: 'other' }));
    expect(teamCommissionIdentity(base)).not.toBe(teamCommissionIdentity({ ...base, segment: 'business' }));
  });
  it('preserves independent coverage statuses and summaries and the modality in bulk results', () => {
    const coverage: TeamCommissionCoverage = {
      teamId: 'team', teamActive: true, outOfProfile: [],
      entries: [{ companyId: 'company', provider: 'repsol', name: 'Repsol',
        companyExists: true, companyActive: true, autosSupported: true, segmentMode: 'enum',
        segments: [{ segment: 'residential', status: 'active', commissionId: 'tc_fixed',
          indexed: { status: 'missing', commissionId: null } }],
      }],
      summary: { total: 1, active: 1, inactive: 0, missing: 0 },
      indexedSummary: { total: 1, active: 0, inactive: 0, missing: 1 },
    };
    const result: BulkTeamCommissionResult = {
      message: 'OK', companyId: 'company', segment: 'residential', indexed: true,
      totalTeams: 1, created: 1, updated: 0, skipped: 0, overwriteExisting: true,
    };
    const payload: BulkTeamCommissionRequest = {
      companyId: 'company', segment: 'residential', indexed: true, overwriteExisting: true,
      electricityCommission: 30, electricityPowerCommissions: [], gasCommission: 0,
      directDebitCommission: 0, electronicInvoiceCommission: 0, SVACommission: 0,
      PELCommission: 0, PELPlusCommission: 0, PGICommission: 0, MGICommission: 0,
    };
    const injector = createEnvironmentInjector([
      { provide: HttpClient, useValue: { get: () => of(coverage), post: () => of(result) } },
    ], null!);
    try {
      const service = runInInjectionContext(injector, () => new TeamCommissionService());
      service.getCoverage('team').subscribe(response => expect(response).toEqual(coverage));
      service.bulkAllTeams(payload).subscribe(response => expect(response).toEqual(result));
    } finally { injector.destroy(); }
  });
  it('forwards explicit false, true and omission on create and bulk, never changes identity via PATCH', () => {
    const calls: unknown[] = [];
    const capture = (method: string) => (url: string, body: unknown) => {
      calls.push({ method, url, body: JSON.parse(JSON.stringify(body)) });
      return of(null);
    };
    const injector = createEnvironmentInjector([
      { provide: HttpClient, useValue: { post: capture('POST'), patch: capture('PATCH') } },
    ], null!);
    try {
      const service = runInInjectionContext(injector, () => new TeamCommissionService());
      const base = `${environment.apiUrl}/api/team-commissions`;
      const create: CreateTeamCommissionRequest = {
        teamId: 'tea_one', companyId: 'company', segment: 'residential',
        electricityCommission: 30, electricityPowerCommissions: [], gasCommission: 0,
        directDebitCommission: 0, electronicInvoiceCommission: 0, SVACommission: 0,
        PELCommission: 0, PELPlusCommission: 0, PGICommission: 0, MGICommission: 0,
      };
      const { teamId, ...configuration } = create;
      const bulk: BulkTeamCommissionRequest = { ...configuration, teamIds: [teamId], overwriteExisting: true };
      for (const indexed of [undefined, false, true]) {
        const modality = indexed === undefined ? {} : { indexed };
        service.create({ ...create, ...modality }).subscribe();
        service.bulkAllTeams({ ...bulk, ...modality }).subscribe();
      }
      service.update('tc_one', { indexed: true, gasCommission: 20 }).subscribe();
      service.update('tc_two', { indexed: false, active: false }).subscribe();
      expect(calls).toEqual([
        ...[undefined, false, true].flatMap(indexed => {
          const modality = indexed === undefined ? {} : { indexed };
          return [
            { method: 'POST', url: base, body: { ...create, ...modality } },
            { method: 'POST', url: `${base}/bulk/all-teams`, body: { ...bulk, ...modality } },
          ];
        }),
        { method: 'PATCH', url: `${base}/tc_one`, body: { gasCommission: 20 } },
        { method: 'PATCH', url: `${base}/tc_two`, body: { active: false } },
      ]);
    } finally { injector.destroy(); }
  });
});
