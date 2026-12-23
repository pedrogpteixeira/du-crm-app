import { ChangeDetectorRef, createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, of, throwError } from 'rxjs';
import { Auth } from '../../../core/services/auth';
import { SocketService } from '../../../core/services/socket';
import { Team, TeamService } from '../../../core/services/team';
import { UserService } from '../../../core/services/user';
import { ToastService } from '../../../core/services/toast';
import { BulkTeamCommissionRequest, CreateTeamCommissionRequest, TeamCommission, TeamCommissionField, TeamCommissionProfile, TeamCommissionService, UpdateTeamCommissionRequest } from '../../../core/services/team-commission';
import { TeamDetail } from './team-detail';

// Synthetic fixtures verify the frontend's behavior, not the production tariff values.
const fields: TeamCommissionField[] = ['electricityCommission', 'electricityPowerCommissions', 'gasCommission', 'directDebitCommission', 'electronicInvoiceCommission', 'SVACommission', 'PELCommission', 'PGICommission', 'MGICommission', 'PELPlusCommission'];
const providers = ['repsol', 'galp-power-gas', 'galp-solar', 'edp', 'edp-solar', 'iberdrola', 'iberdrola-solar', 'wallbox', 'yes-energy', 'meo-energias', 'portulogos', 'portulogos-b2b', 'ezu-b2b', 'nossa-energia-b2b', 'audax-b2b', 'plenitude-b2b', 'endesa-b2b', 'vodafone'];
const makeProfile = (provider: string, overrides: Partial<TeamCommissionProfile> = {}): TeamCommissionProfile => ({
  companyId: provider === 'edp' ? 'cmp_ijGIgzDUrA' : `fixture_${provider}`,
  provider, name: provider === 'edp' ? 'EDP' : provider === 'edp-solar' ? 'EDP Solar' : provider,
  catalogName: provider === 'edp' ? 'EDP Power & Gas' : null, companyExists: true, companyActive: true,
  contractSegments: ['business'], availableSegments: ['residential', 'business', 'condominium'], segmentMode: 'enum',
  indexedSupported: false, suggestedFields: ['electricityCommission'], additionalFields: fields.filter(field => field !== 'electricityCommission'),
  electricityLabel: provider.includes('solar') ? 'Comissão Solar' : 'Comissão de Luz', autosSupported: false, financialRulesPending: false,
  ...overrides,
});
const makeTeam = (id: string, active = true): Team => ({ id, name: id, role: 'DU', positionList: [], active });
const makeCommission = (companyId: string, overrides: Partial<TeamCommission> = {}): TeamCommission => ({
  id: 'tc_fixture', teamId: 'tea_one', companyId, segment: 'business', active: true,
  electricityCommission: 30, electricityPowerCommissions: [], gasCommission: 0, directDebitCommission: 0,
  electronicInvoiceCommission: 0, SVACommission: 0, PELCommission: 0, PELPlusCommission: 0, PGICommission: 0, MGICommission: 0, ...overrides,
});

function withComponent(test: (component: TeamDetail, state: {
  created: CreateTeamCommissionRequest[]; updates: UpdateTeamCommissionRequest[]; deleted: string[];
  bulk: BulkTeamCommissionRequest[]; coverageReads: string[]; authorized: boolean; bulkFails: boolean;
}) => void): void {
  const state = { created: [] as CreateTeamCommissionRequest[], updates: [] as UpdateTeamCommissionRequest[], deleted: [] as string[], bulk: [] as BulkTeamCommissionRequest[], coverageReads: [] as string[], authorized: true, bulkFails: false };
  const teams = [{ ...makeTeam('tea_one'), name: 'Equipa - Luís Almeida' }, { ...makeTeam('tea_two'), name: 'Equipa - André Ferreira' }, { ...makeTeam('tea_inactive', false), name: 'Equipa - Luís Inativa' }];
  const profiles = providers.map(provider => makeProfile(provider));
  const service = {
    getProfiles: () => of(profiles), getByTeamId: () => of([]),
    getCoverage: (teamId: string) => { state.coverageReads.push(teamId); return of({ teamId, teamActive: true, entries: [], outOfProfile: [], summary: { total: 0, active: 0, inactive: 0, missing: 0 }, indexedSummary: { total: 0, active: 0, inactive: 0, missing: 0 } }); },
    getById: () => of(makeCommission(profiles[0].companyId)),
    create: (body: CreateTeamCommissionRequest) => { state.created.push(body); return of(makeCommission(body.companyId, { ...body, id: `tc_created_${state.created.length}` })); },
    update: (_id: string, body: UpdateTeamCommissionRequest) => { state.updates.push(body); return of(makeCommission(profiles[0].companyId, { ...body, id: _id })); },
    delete: (id: string) => { state.deleted.push(id); return of(undefined); },
    bulkAllTeams: (body: BulkTeamCommissionRequest) => {
      state.bulk.push(body);
      return state.bulkFails ? throwError(() => ({ error: { message: 'Falha simulada' } })) : of({ message: 'OK', companyId: body.companyId, segment: body.segment, indexed: body.indexed === true, totalTeams: body.teamIds?.length ?? 0, created: 1, updated: 0, skipped: 0, overwriteExisting: body.overwriteExisting ?? false });
    },
  };
  const injector = createEnvironmentInjector([
    { provide: ActivatedRoute, useValue: { paramMap: EMPTY } }, { provide: Router, useValue: {} },
    { provide: TeamService, useValue: { teamsState$: EMPTY, getTeamsSnapshot: () => teams, ensureTeamsLoaded: () => of(teams) } },
    { provide: UserService, useValue: {} }, { provide: SocketService, useValue: { listenTeamMembershipChanged: () => EMPTY, listenUsersChanged: () => EMPTY, listenTeamsInvalidated: () => EMPTY, listenConnected: () => EMPTY } },
    { provide: TeamCommissionService, useValue: service }, { provide: FormBuilder, useValue: new FormBuilder() },
    { provide: Auth, useValue: { roleIncludes: (role: string) => state.authorized && role === 'Super Admin' } },
    { provide: ChangeDetectorRef, useValue: { detectChanges: () => {}, markForCheck: () => {} } },
    { provide: ToastService, useValue: { error: () => {}, success: () => {} } },
  ], null!);
  try {
    const component = runInInjectionContext(injector, () => new TeamDetail());
    component.ngOnInit();
    component.teamId = 'tea_one';
    component.team = teams[0];
    component.toggleCommissions();
    test(component, state);
  } finally { injector.destroy(); }
}

function selectConfiguration(component: TeamDetail, profile: TeamCommissionProfile): void {
  component.commissionForm.controls.companyId.setValue(profile.companyId);
  component.commissionForm.controls.segment.setValue('business');
}

function withConfirm(answer: boolean, test: () => void): void {
  const original = window.confirm;
  try { window.confirm = () => answer; test(); } finally { window.confirm = original; }
}

describe('TeamDetail — TeamCommissions', () => {
  it('groups all configurations by company ID without merging equal company names or dropping historical records', () => withComponent(c => {
    const galp = makeProfile('galp-power-gas', { name: 'Galp' });
    const solar = makeProfile('galp-solar', { name: 'Galp Solar' });
    const other = makeProfile('legacy-galp', { name: 'Galp' });
    c.commissionProfiles = [solar, other, galp];
    const residential = makeCommission(galp.companyId, { id: 'tc_a', segment: 'residential' });
    const business = makeCommission(galp.companyId, { id: 'tc_b', active: false });
    const solarCommission = makeCommission(solar.companyId, { id: 'tc_c' });
    const legacy = makeCommission(other.companyId, { id: 'tc_d' });
    const unknown = makeCommission('unknown-company', { id: 'tc_e' });
    c.teamCommissions = [solarCommission, residential, legacy, business, unknown];
    const groups = c.commissionCompanyGroups;
    expect(groups.length).toBe(4);
    expect(groups.map(group => group.name)).toEqual(['Galp', 'Galp', 'Galp Solar', 'unknown-company']);
    expect(groups.find(group => group.companyId === galp.companyId)?.commissions).toEqual([residential, business]);
    expect(groups.flatMap(group => group.commissions.map(item => item.id)).sort()).toEqual(['tc_a', 'tc_b', 'tc_c', 'tc_d', 'tc_e']);
    expect(c.trackCommissionCompanyById(0, groups[0])).toBe(groups[0].companyId);
    c.teamCommissions = c.teamCommissions.filter(item => item.companyId !== galp.companyId);
    expect(c.commissionCompanyGroups.some(group => group.companyId === galp.companyId)).toBe(false);
    c.teamCommissions = [];
    expect(c.commissionCompanyGroups).toEqual([]);
  }));

  it('creates with companyId and numeric fields for all 18 synthetic provider profiles', () => withComponent((c, s) => {
    for (const profile of c.commissionProfiles) {
      c.openCreateCommissionModal(); selectConfiguration(c, profile);
      c.commissionForm.controls.electricityCommission.setValue(42); c.saveCommission();
    }
    expect(s.created.length).toBe(18);
    expect(s.created.map(item => item.companyId).sort()).toEqual(c.commissionProfiles.map(item => item.companyId).sort());
    expect(s.created.every(item => item.electricityCommission === 42 && item.gasCommission === 0 && item.electricityPowerCommissions.length === 0)).toBe(true);
  }));
  it('uses EDP profile names, separates solar, respects segment modes and resets data on company change', () => withComponent(c => {
    const edp = c.commissionProfiles.find(p => p.provider === 'edp')!;
    const solar = c.commissionProfiles.find(p => p.provider === 'edp-solar')!;
    c.openCreateCommissionModal(); selectConfiguration(c, edp);
    expect(c.getCompanyName(edp.companyId)).toBe('EDP');
    expect(c.getCompanyName(solar.companyId)).toBe('EDP Solar');
    expect(c.selectableCommissionSegments).toEqual(['business']);
    c.commissionForm.controls.segment.setValue('residential');
    c.commissionForm.controls.PELCommission.setValue(9);
    c.commissionForm.controls.companyId.setValue(solar.companyId);
    expect(c.commissionForm.controls.segment.value).toBe(null);
    expect(c.commissionForm.controls.PELCommission.value).toBe(0);
    expect(c.commissionFieldLabel('electricityCommission')).toBe('Comissão Solar');
  }));
  it('restricts individual, bulk and coverage creation to normal contract segments', () => withComponent((c, s) => {
    const profile = c.commissionProfiles[0];
    expect(c.canCreateCoverageCommission(profile.companyId, 'residential')).toBe(false);
    c.openCoverageCreate(profile.companyId, 'residential');
    expect(c.showCommissionModal).toBe(false);
    c.openCreateCommissionModal(); selectConfiguration(c, profile);
    c.commissionForm.controls.segment.setValue('residential'); c.saveCommission();
    expect(s.created.length).toBe(0);
    c.closeCommissionModal();
    c.openBulkCommissionModal(); selectConfiguration(c, profile); c.toggleAllCommissionTeams(true);
    c.commissionForm.controls.segment.setValue('condominium'); c.saveCommission();
    expect(s.bulk.length).toBe(0);
  }));
  it('retains the available-segment fallback for profiles without contract segments', () => withComponent(c => {
    const profile = makeProfile('free-text-fixture', { contractSegments: [], segmentMode: 'free-text' });
    c.commissionProfiles.push(profile);
    c.openCreateCommissionModal(); selectConfiguration(c, profile);
    expect(c.selectableCommissionSegments).toEqual(profile.availableSegments);
  }));
  it('includes unknown and inactive catalog profiles, but excludes nonexistent companies', () => withComponent(c => {
    c.commissionProfiles.push(makeProfile('unknown', { companyActive: false }), makeProfile('missing', { companyExists: false }));
    expect(c.selectableCommissionProfiles.some(p => p.provider === 'unknown')).toBe(true);
    expect(c.selectableCommissionProfiles.some(p => p.provider === 'missing')).toBe(false);
  }));
  it('locks identity and sends only changed amounts without clearing historical fields', () => withComponent((c, s) => {
    const existing = makeCommission(c.commissionProfiles[0].companyId, { segment: 'residential', PGICommission: 14, electricityPowerCommissions: [{ powerKva: 6.9, commission: 25 }] });
    c.teamCommissions = [existing]; c.openEditCommissionModal(existing);
    expect(c.commissionForm.controls.companyId.disabled).toBe(true);
    expect(c.commissionForm.controls.segment.disabled).toBe(true);
    expect(c.selectableCommissionSegments).toContain('residential');
    expect(c.commissionForm.controls.PGICommission.value).toBe(14);
    c.commissionForm.controls.gasCommission.setValue(18); c.saveCommission();
    expect(s.updates).toEqual([{ gasCommission: 18 }]);
    expect(s.coverageReads.length).toBe(2);
  }));
  it('rejects duplicate identity and duplicate power after two-decimal normalization', () => withComponent((c, s) => {
    const profile = c.commissionProfiles[0];
    c.teamCommissions = [makeCommission(profile.companyId)];
    c.openCreateCommissionModal(); selectConfiguration(c, profile); c.saveCommission();
    expect(s.created.length).toBe(0); expect(c.commissionFormError.includes('Já existe')).toBe(true);
    c.teamCommissions = []; c.addPowerCommission(); c.addPowerCommission();
    c.powerCommissions.at(0).patchValue({ powerKva: 6.901, commission: 3 });
    c.powerCommissions.at(1).patchValue({ powerKva: 6.90, commission: 3 });
    c.saveCommission(); expect(s.created.length).toBe(0); expect(c.commissionFormError.includes('potência')).toBe(true);
  }));
  it('prefills a missing coverage configuration and prevents creation of an existing one', () => withComponent(c => {
    const profile = c.commissionProfiles[0]; c.openCoverageCreate(profile.companyId, 'business');
    expect(c.commissionForm.controls.companyId.value).toBe(profile.companyId);
    expect(c.commissionForm.controls.segment.value).toBe('business'); c.closeCommissionModal();
    c.teamCommissions = [makeCommission(profile.companyId, { active: false })];
    expect(c.canCreateCoverageCommission(profile.companyId, 'business')).toBe(false);
    c.openCoverageCommission('tc_fixture'); expect(c.editingCommission?.id).toBe('tc_fixture');
  }));
  it('refreshes coverage after activation, deactivation and confirmed deletion', () => withComponent((c, s) => {
    const item = makeCommission(c.commissionProfiles[0].companyId); c.teamCommissions = [item];
    c.toggleCommissionActive(item); c.toggleCommissionActive({ ...item, active: false });
    expect(s.updates).toEqual([{ active: false }, { active: true }]);
    withConfirm(false, () => c.deleteCommission(item)); expect(s.deleted.length).toBe(0);
    withConfirm(true, () => c.deleteCommission(item)); expect(s.deleted).toEqual(['tc_fixture']); expect(s.coverageReads.length).toBe(4);
  }));
  it('bulk requires explicit active teams, defaults to non-overwrite and preserves the result', () => withComponent((c, s) => {
    c.openBulkCommissionModal(); selectConfiguration(c, c.commissionProfiles[0]); c.saveCommission();
    expect(s.bulk.length).toBe(0); c.toggleAllCommissionTeams(true);
    expect(c.selectedCommissionTeamIds.sort()).toEqual(['tea_one', 'tea_two']);
    c.saveCommission(); expect(s.bulk.length).toBe(1); expect(s.bulk[0].overwriteExisting).toBe(false);
    expect(s.bulk[0].teamIds?.sort()).toEqual(['tea_one', 'tea_two']); expect(c.bulkCommissionResult?.totalTeams).toBe(2);
    c.saveCommission(); expect(s.bulk.length).toBe(1);
  }));
  it('filters active teams by name without case or accent sensitivity and preserves hidden selections', () => withComponent((c, s) => {
    c.openBulkCommissionModal(); selectConfiguration(c, c.commissionProfiles[0]);
    c.toggleCommissionTeam('tea_two', true);
    c.commissionTeamSearch = '  LUIS   almeida  ';
    expect(c.filteredCommissionTeams.map(team => team.id)).toEqual(['tea_one']);
    expect(c.allCommissionTeamsSelected).toBe(false);
    expect(c.someCommissionTeamsSelected).toBe(false);
    c.toggleAllCommissionTeams(true);
    expect(c.allCommissionTeamsSelected).toBe(true);
    expect(c.selectedCommissionTeamIds.slice().sort()).toEqual(['tea_one', 'tea_two']);
    c.toggleAllCommissionTeams(false);
    expect(c.selectedCommissionTeamIds).toEqual(['tea_two']);
    c.toggleAllCommissionTeams(true);
    c.commissionTeamSearch = 'inexistente';
    expect(c.filteredCommissionTeams).toEqual([]);
    expect(c.allCommissionTeamsSelected).toBe(false);
    c.toggleAllCommissionTeams(false);
    expect(c.selectedCommissionTeamIds.slice().sort()).toEqual(['tea_one', 'tea_two']);
    c.saveCommission();
    expect(s.bulk[0].teamIds?.slice().sort()).toEqual(['tea_one', 'tea_two']);
  }));
  it('clears only the search when the query is emptied and resets the search on reopening', () => withComponent(c => {
    c.openBulkCommissionModal(); c.commissionTeamSearch = 'andre';
    c.toggleAllCommissionTeams(true);
    c.commissionTeamSearch = '';
    expect(c.filteredCommissionTeams.length).toBe(2);
    expect(c.someCommissionTeamsSelected).toBe(true);
    expect(c.selectedCommissionTeamIds).toEqual(['tea_two']);
    c.commissionTeamSearch = 'luis';
    c.closeCommissionModal(); c.openBulkCommissionModal();
    expect(c.commissionTeamSearch).toBe('');
    expect(c.selectedCommissionTeamIds).toEqual([]);
  }));
  it('requires confirmation for overwrites and never retries a failed batch automatically', () => withComponent((c, s) => {
    c.openBulkCommissionModal(); selectConfiguration(c, c.commissionProfiles[0]); c.toggleCommissionTeam('tea_two', true);
    c.setBulkOverwriteExisting(true); expect(c.showAdditionalCommissionFields).toBe(true);
    withConfirm(false, () => c.saveCommission()); expect(s.bulk.length).toBe(0);
    s.bulkFails = true; withConfirm(true, () => c.saveCommission()); expect(s.bulk.length).toBe(1);
    expect(s.bulk[0].overwriteExisting).toBe(true); expect(s.bulk[0].teamIds).toEqual(['tea_two']);
    expect(c.commissionFormError.includes('parcialmente')).toBe(true);
  }));
  it('blocks commission management when the current role is not Super Admin', () => withComponent((c, s) => {
    s.authorized = false; c.openCreateCommissionModal(); c.openBulkCommissionModal();
    expect(c.showCommissionModal).toBe(false); c.saveCommission(); expect(s.created.length + s.bulk.length).toBe(0);
  }));
});

describe('TeamDetail — individual solar configuration', () => {
  const solarProfile = (c: TeamDetail) => {
    const profile = c.commissionProfiles.find(p => p.provider === 'edp-solar')!;
    profile.suggestedFields = ['solarCommission'];
    return profile;
  };
  const config = { panelTiers: [{ minPanels: 3, maxPanels: 3, commission: 220 }, { minPanels: 6, maxPanels: null, commission: 0 }], batteryCommission: 0 };
  it('creates solar settings from the profile, with zero legacy fields and explicit zero battery', () => withComponent((c, s) => {
    c.openCreateCommissionModal(); selectConfiguration(c, solarProfile(c));
    expect(c.solarEditorActive).toBe(true);
    expect(c.solarTiers.length).toBe(0);
    for (const tier of config.panelTiers) { c.addSolarTier(); c.solarTiers.at(c.solarTiers.length - 1).setValue(tier); }
    c.solarForm.controls.batteryCommission.setValue(0);
    c.commissionForm.controls.electricityCommission.setValue(99);
    c.saveCommission();
    expect(s.created.length).toBe(1);
    expect(s.created[0].solarCommission).toEqual(config);
    expect(s.created[0].electricityCommission).toBe(0);
    expect(s.created[0].electricityPowerCommissions).toEqual([]);
  }));
  it('preserves legacy values and omits unchanged solar configuration', () => withComponent((c, s) => {
    const existing = makeCommission(solarProfile(c).companyId, { solarCommission: config, electricityCommission: 123, PGICommission: 34 });
    c.openEditCommissionModal(existing); c.commissionForm.controls.active.setValue(false); c.saveCommission();
    expect(s.updates).toEqual([{ active: false }]);
    c.openEditCommissionModal(existing); c.solarForm.controls.batteryCommission.setValue(null); c.saveCommission();
    expect(s.updates[1]).toEqual({ solarCommission: { ...config, batteryCommission: null } });
  }));
  it('clears explicitly without changing legacy amounts', () => withComponent((c, s) => {
    c.openEditCommissionModal(makeCommission(solarProfile(c).companyId, { solarCommission: config, electricityCommission: 99 }));
    c.solarForm.controls.enabled.setValue(false); c.saveCommission();
    expect(s.updates).toEqual([{ solarCommission: null }]);
  }));
  it('rejects overlapping tiers and resets state on provider change', () => withComponent((c, s) => {
    c.openCreateCommissionModal(); selectConfiguration(c, solarProfile(c));
    c.addSolarTier(); c.solarTiers.at(0).setValue({ minPanels: 3, maxPanels: null, commission: 0 });
    c.addSolarTier(); c.solarTiers.at(1).setValue({ minPanels: 5, maxPanels: 6, commission: 10 });
    expect(c.commissionSaveBlocked).toBe(true); c.saveCommission(); expect(s.created.length).toBe(0);
    selectConfiguration(c, c.commissionProfiles.find(p => p.provider === 'repsol')!);
    expect(c.solarTiers.length).toBe(0); expect(c.solarEditorActive).toBe(false); c.saveCommission();
    expect(s.created.length).toBe(1); expect(s.created[0].solarCommission).toBeUndefined();
  }));
  it('uses the same solar editor in bulk and preserves hidden team selections', () => withComponent((c, s) => {
    c.openBulkCommissionModal(); selectConfiguration(c, solarProfile(c));
    expect(c.solarEditorActive).toBe(true);
    expect(c.solarForm.controls.enabled.value).toBe(true);
    expect(c.solarTiers.length).toBe(0);
    for (const tier of config.panelTiers) { c.addSolarTier(); c.solarTiers.at(c.solarTiers.length - 1).setValue(tier); }
    c.solarForm.controls.batteryCommission.setValue(0);
    c.commissionForm.controls.electricityCommission.setValue(99);
    c.toggleCommissionTeam('tea_two', true);
    c.commissionTeamSearch = 'luis'; c.toggleAllCommissionTeams(true);
    c.saveCommission();
    expect(s.bulk.length).toBe(1);
    expect(s.bulk[0].solarCommission).toEqual(config);
    expect(s.bulk[0].electricityCommission).toBe(0);
    expect(s.bulk[0].electricityPowerCommissions).toEqual([]);
    expect(s.bulk[0].teamIds?.slice().sort()).toEqual(['tea_one', 'tea_two']);
    expect(s.bulk[0].overwriteExisting).toBe(false);
    expect(s.coverageReads.length).toBe(2);
    expect(c.bulkCommissionResult?.totalTeams).toBe(2);
  }));
  it('blocks invalid solar bulk intervals and allows removal of a conflicting tier', () => withComponent((c, s) => {
    c.openBulkCommissionModal(); selectConfiguration(c, solarProfile(c)); c.toggleAllCommissionTeams(true);
    c.addSolarTier(); c.solarTiers.at(0).setValue({ minPanels: 3, maxPanels: null, commission: 10 });
    c.addSolarTier(); c.solarTiers.at(1).setValue({ minPanels: 6, maxPanels: 7, commission: 20 });
    expect(c.commissionSaveBlocked).toBe(true); c.saveCommission(); expect(s.bulk.length).toBe(0);
    c.removeSolarTier(1); expect(c.commissionSaveBlocked).toBe(false); c.saveCommission();
    expect(s.bulk[0].solarCommission).toEqual({ panelTiers: [{ minPanels: 3, maxPanels: null, commission: 10 }], batteryCommission: null });
  }));
  it('requires explicit confirmation to clear solar settings with bulk overwrite', () => withComponent((c, s) => {
    c.openBulkCommissionModal(); selectConfiguration(c, solarProfile(c)); c.toggleCommissionTeam('tea_two', true);
    c.setBulkOverwriteExisting(true); c.solarForm.controls.enabled.setValue(false);
    c.commissionForm.controls.active.setValue(false);
    withConfirm(false, () => c.saveCommission()); expect(s.bulk.length).toBe(0);
    withConfirm(true, () => c.saveCommission()); expect(s.bulk.length).toBe(1);
    expect(s.bulk[0].solarCommission).toBeNull();
    expect(s.bulk[0].overwriteExisting).toBe(true); expect(s.bulk[0].active).toBe(false);
    expect(s.bulk[0].teamIds).toEqual(['tea_two']);
  }));
  it('resets solar tiers when switching providers without changing selected teams', () => withComponent((c, s) => {
    c.openBulkCommissionModal(); selectConfiguration(c, solarProfile(c)); c.toggleCommissionTeam('tea_two', true);
    c.addSolarTier(); c.solarTiers.at(0).setValue(config.panelTiers[0]);
    selectConfiguration(c, c.commissionProfiles.find(p => p.provider === 'repsol')!);
    expect(c.solarEditorActive).toBe(false); expect(c.solarTiers.length).toBe(0);
    expect(c.selectedCommissionTeamIds).toEqual(['tea_two']);
    c.saveCommission(); expect(s.bulk[0].solarCommission).toBeUndefined();
  }));
  it('counts explicit missing solar coverage separately from active status and absent flags', () => withComponent(c => {
    const profile = solarProfile(c);
    c.commissionCoverage = {
      teamId: 'tea_one', teamActive: true, outOfProfile: [], summary: { total: 3, active: 3, inactive: 0, missing: 0 }, indexedSummary: { total: 0, active: 0, inactive: 0, missing: 0 },
      entries: [{ companyId: profile.companyId, provider: profile.provider, name: profile.name,
        companyExists: true, companyActive: true, autosSupported: false, segmentMode: 'enum', segments: [
          { segment: 'residential', status: 'active', commissionId: 'tc_one', solarConfigured: false },
          { segment: 'business', status: 'active', commissionId: 'tc_two', solarConfigured: true },
          { segment: 'condominium', status: 'active', commissionId: 'tc_three' },
        ] }],
    };
    expect(c.solarUnconfiguredCoverageCount).toBe(1);
    expect(c.commissionCoverage.summary.active).toBe(3);
    c.commissionCoverage = null; expect(c.solarUnconfiguredCoverageCount).toBe(0);
  }));
});

describe('TeamDetail — Tarifários fixos e indexados', () => {
  function enableIndexed(c: TeamDetail): TeamCommissionProfile {
    const profile = c.commissionProfiles.find(item => item.provider === 'repsol')!;
    profile.indexedSupported = true;
    return profile;
  }

  it('creates both modalities independently and rejects duplicates including legacy fixed records', () => withComponent((c, s) => {
    const profile = enableIndexed(c);
    c.teamCommissions = [makeCommission(profile.companyId)];
    c.openCreateCommissionModal(); selectConfiguration(c, profile);
    expect(c.selectedSupportsIndexed).toBeTrue();
    expect(c.commissionForm.controls.indexed.value).toBeFalse();
    c.saveCommission(); expect(s.created.length).toBe(0);
    c.commissionForm.controls.indexed.setValue(true); c.saveCommission();
    expect(s.created.length).toBe(1); expect(s.created[0].indexed).toBeTrue();
    expect(c.teamCommissions.length).toBe(2);
    c.openCreateCommissionModal(); selectConfiguration(c, profile);
    c.commissionForm.controls.indexed.setValue(true); c.saveCommission();
    expect(s.created.length).toBe(1); expect(c.commissionFormError).toContain('modalidade tarifária');
  }));

  it('sends an explicit false when creating a fixed configuration', () => withComponent((c, s) => {
    const profile = enableIndexed(c);
    c.teamCommissions = [makeCommission(profile.companyId, { indexed: true })];
    c.openCreateCommissionModal(); selectConfiguration(c, profile); c.saveCommission();
    expect(s.created.length).toBe(1); expect(s.created[0].indexed).toBeFalse();
  }));

  it('locks the stored modality and never sends it in the edit payload', () => withComponent((c, s) => {
    const profile = enableIndexed(c);
    const fixed = makeCommission(profile.companyId, { id: 'tc_fixed' });
    const indexed = makeCommission(profile.companyId, { id: 'tc_indexed', indexed: true });
    c.teamCommissions = [fixed, indexed];
    c.openEditCommissionModal(indexed);
    expect(c.commissionForm.controls.indexed.disabled).toBeTrue();
    expect(c.commissionForm.controls.indexed.value).toBeTrue();
    c.commissionForm.controls.indexed.setValue(false);
    c.commissionForm.controls.gasCommission.setValue(20); c.saveCommission();
    expect(s.updates).toEqual([{ gasCommission: 20 }]);
    c.openCreateCommissionModal(); expect(c.commissionForm.controls.indexed.enabled).toBeTrue();
    expect(c.commissionForm.controls.indexed.value).toBeFalse();
  }));

  it('defaults legacy records to fixed when editing', () => withComponent(c => {
    const profile = enableIndexed(c);
    c.openEditCommissionModal(makeCommission(profile.companyId));
    expect(c.commissionForm.controls.indexed.value).toBeFalse();
    expect(c.commissionForm.controls.indexed.disabled).toBeTrue();
  }));

  it('resets the modality on a provider change and rejects unsupported indexed writes', () => withComponent((c, s) => {
    const profile = enableIndexed(c);
    c.openCreateCommissionModal(); selectConfiguration(c, profile);
    c.commissionForm.controls.indexed.setValue(true);
    for (const provider of ['galp-solar', 'iberdrola-solar', 'edp-solar', 'wallbox', 'vodafone']) {
      const unsupported = c.commissionProfiles.find(item => item.provider === provider)!;
      unsupported.indexedSupported = true;
      selectConfiguration(c, unsupported);
      expect(c.selectedSupportsIndexed).toBeFalse(); expect(c.commissionForm.controls.indexed.value).toBeFalse();
      c.commissionForm.controls.indexed.setValue(true); c.saveCommission();
      expect(s.created.length).toBe(0);
    }
  }));

  it('searches and groups by provider, segment and displayed modality without losing historical records', () => withComponent(c => {
    const profile = enableIndexed(c);
    const fixed = makeCommission(profile.companyId, { id: 'tc_fixed' });
    const indexed = makeCommission(profile.companyId, { id: 'tc_indexed', indexed: true });
    const other = makeCommission('historical-company', { id: 'tc_legacy', active: false });
    c.teamCommissions = [fixed, indexed, other];
    expect(c.commissionCompanyGroups.length).toBe(2);
    c.commissionSearch = 'REPSOL Empresárial INDEXADO';
    expect(c.filteredTeamCommissions).toEqual([indexed]);
    c.commissionSearch = 'fixo'; expect(c.filteredTeamCommissions).toEqual([fixed]);
    c.commissionSearch = 'sem resultados'; expect(c.commissionCompanyGroups).toEqual([]);
    c.commissionSearch = ''; expect(c.filteredTeamCommissions.length).toBe(3);
  }));

  it('does not prevent creating the fixed coverage configuration when only indexed exists', () => withComponent(c => {
    const profile = enableIndexed(c);
    c.teamCommissions = [makeCommission(profile.companyId, { indexed: true })];
    expect(c.canCreateCoverageCommission(profile.companyId, 'business')).toBeTrue();
    c.openCoverageCreate(profile.companyId, 'business');
    expect(c.commissionForm.controls.indexed.value).toBeFalse();
  }));

  it('sends the selected indexed modality in bulk without losing filtered team selections', () => withComponent((c, s) => {
    const profile = enableIndexed(c);
    c.openBulkCommissionModal(); selectConfiguration(c, profile);
    expect(c.commissionForm.controls.indexed.value).toBeFalse();
    c.toggleCommissionTeam('tea_one', true);
    c.commissionTeamSearch = 'andre'; c.toggleAllCommissionTeams(true);
    c.commissionForm.controls.indexed.setValue(true); c.saveCommission();
    expect(s.bulk.length).toBe(1); expect(s.bulk[0].indexed).toBeTrue();
    expect(s.bulk[0].teamIds?.slice().sort()).toEqual(['tea_one', 'tea_two']);
    expect(s.bulk[0].overwriteExisting).toBeFalse();
    expect(c.bulkCommissionResult?.indexed).toBeTrue();
  }));

  it('scopes confirmed bulk replacement to the selected modality and defaults the next operation to fixed', () => withComponent((c, s) => {
    const profile = enableIndexed(c);
    c.openBulkCommissionModal(); selectConfiguration(c, profile); c.toggleAllCommissionTeams(true);
    c.commissionForm.controls.indexed.setValue(true); c.setBulkOverwriteExisting(true);
    withConfirm(false, () => c.saveCommission()); expect(s.bulk.length).toBe(0);
    const original = window.confirm;
    let confirmation = '';
    try {
      window.confirm = (message?: string) => { confirmation = message ?? ''; return true; };
      c.saveCommission();
    } finally { window.confirm = original; }
    expect(confirmation).toContain('Indexado');
    expect(confirmation).toContain('a outra modalidade não será alterada');
    expect(s.bulk[0].indexed).toBeTrue(); expect(s.bulk[0].overwriteExisting).toBeTrue();
    c.closeCommissionModal(); c.openBulkCommissionModal(); selectConfiguration(c, profile); c.toggleAllCommissionTeams(true);
    expect(c.commissionForm.controls.indexed.value).toBeFalse();
    c.setBulkOverwriteExisting(true); withConfirm(true, () => c.saveCommission());
    expect(s.bulk.length).toBe(2); expect(s.bulk[1].indexed).toBeFalse();
    expect(c.bulkCommissionResult?.indexed).toBeFalse();
  }));

  it('creates indexed coverage independently and opens the correct existing modality', () => withComponent((c, s) => {
    const profile = enableIndexed(c);
    const fixed = makeCommission(profile.companyId, { id: 'tc_fixed' });
    c.teamCommissions = [fixed];
    expect(c.canCreateCoverageCommission(profile.companyId, 'business')).toBeFalse();
    expect(c.canCreateCoverageCommission(profile.companyId, 'business', true)).toBeTrue();
    c.openCoverageCreate(profile.companyId, 'business', true);
    expect(c.commissionForm.controls.indexed.value).toBeTrue();
    c.saveCommission(); expect(s.created[0].indexed).toBeTrue();
    const indexed = c.teamCommissions.find(item => item.indexed === true)!;
    expect(c.canCreateCoverageCommission(profile.companyId, 'business', true)).toBeFalse();
    c.openCoverageCommission(indexed.id); expect(c.editingCommission?.id).toBe(indexed.id);
    expect(c.commissionForm.controls.indexed.value).toBeTrue();
    c.closeCommissionModal(); c.openCoverageCommission(fixed.id);
    expect(c.commissionForm.controls.indexed.value).toBeFalse();
  }));

  it('rejects indexed bulk and coverage creation for unsupported profiles', () => withComponent((c, s) => {
    const profile = c.commissionProfiles.find(item => item.provider === 'galp-solar')!;
    profile.indexedSupported = true;
    expect(c.canCreateCoverageCommission(profile.companyId, 'business', true)).toBeFalse();
    c.openCoverageCreate(profile.companyId, 'business', true); expect(c.showCommissionModal).toBeFalse();
    c.openBulkCommissionModal(); selectConfiguration(c, profile); c.toggleAllCommissionTeams(true);
    c.commissionForm.controls.indexed.setValue(true); c.saveCommission();
    expect(s.bulk.length).toBe(0);
  }));
});

describe('TeamDetail — directory authorization', () => {
  it('clears previously visible members and leaves an unauthorized direct team URL', () => {
    const navigations: string[] = [];
    const injector = createEnvironmentInjector([
      { provide: ActivatedRoute, useValue: { paramMap: EMPTY } },
      { provide: Router, useValue: { navigateByUrl: (url: string) => { navigations.push(url); return Promise.resolve(true); } } },
      { provide: TeamService, useValue: { teamsState$: EMPTY, getTeamsSnapshot: () => [], getTeamUsers: () => throwError(() => ({ status: 404 })) } },
      { provide: UserService, useValue: {} },
      { provide: SocketService, useValue: { listenTeamMembershipChanged: () => EMPTY, listenUsersChanged: () => EMPTY, listenTeamsInvalidated: () => EMPTY, listenConnected: () => EMPTY } },
      { provide: TeamCommissionService, useValue: {} },
      { provide: FormBuilder, useValue: new FormBuilder() },
      { provide: Auth, useValue: { roleIncludes: () => false } },
      { provide: ChangeDetectorRef, useValue: { detectChanges: () => {}, markForCheck: () => {} } },
      { provide: ToastService, useValue: {} },
    ], null!);
    try {
      const component = runInInjectionContext(injector, () => new TeamDetail());
      component.teamId = 'tea_external';
      component.team = makeTeam(component.teamId);
      component.users = [{ id: 'outside', name: 'External member', positionIndex: 0, position: 'Comercial' }];
      component.loadTeam(component.teamId);
      expect(component.team).toBeNull();
      expect(component.users).toEqual([]);
      expect(navigations).toEqual(['/home/teams']);
    } finally { injector.destroy(); }
  });
});
