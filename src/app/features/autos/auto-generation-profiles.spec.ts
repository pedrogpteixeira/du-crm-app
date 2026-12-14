import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { Router } from '@angular/router';
import { Subject } from 'rxjs';
import { AutoService } from '../../core/services/auto';
import { Auth } from '../../core/services/auth';
import { TeamCommissionProfile, TeamCommissionService } from '../../core/services/team-commission';
import { ToastService } from '../../core/services/toast';
import { Autos } from './autos';

function setup() {
  const profiles = new Subject<TeamCommissionProfile[]>();
  const markForCheck = jasmine.createSpy('markForCheck');
  const getProfiles = jasmine.createSpy('getProfiles').and.returnValue(profiles);
  const injector = Injector.create({ providers: [
    { provide: AutoService, useValue: {} },
    { provide: Auth, useValue: {} },
    { provide: Router, useValue: {} },
    { provide: ChangeDetectorRef, useValue: { markForCheck } },
    { provide: TeamCommissionService, useValue: { getProfiles } },
    { provide: ToastService, useValue: {} },
  ] });
  const autos = runInInjectionContext(injector, () => new Autos());
  autos.isSuperAdmin = true;
  return { autos, profiles, markForCheck, getProfiles, destroy: () => injector.destroy() };
}

const profile = (provider: string, autosSupported: boolean): TeamCommissionProfile => ({
  companyId: provider, provider, name: provider, catalogName: null,
  companyExists: true, companyActive: true, contractSegments: [], availableSegments: [],
  segmentMode: 'unknown', suggestedFields: [], indexedSupported: false, additionalFields: [],
  electricityLabel: '', autosSupported, financialRulesPending: !autosSupported,
});

describe('Carregamento de perfis na geração de Autos', () => {
  it('disponibiliza os filtros após receber os perfis, mesmo sem datas e sem conclusão do stream', () => {
    const f = setup();
    f.autos.openGenerateModal();
    expect(f.autos.isLoadingAutoProfiles).toBeTrue();
    expect(f.autos.generationProviderOptions).toEqual([]);
    f.profiles.next([profile('repsol', true), profile('edp', false)]);
    expect(f.autos.isLoadingAutoProfiles).toBeFalse();
    expect(f.autos.generationProviderOptions.map(option => option.id)).toEqual(['repsol']);
    expect(f.autos.generateForm.periodStart).toBe('');
    expect(f.autos.generateForm.periodEnd).toBe('');
    expect(f.markForCheck).toHaveBeenCalled();
    expect(f.getProfiles).toHaveBeenCalledTimes(1);
    f.autos.applyDatePreset(7);
    expect(f.getProfiles).toHaveBeenCalledTimes(1);
    expect(f.autos.isLoadingAutoProfiles).toBeFalse();
    f.destroy();
  });

  it('mantém a seleção restrita às comercializadoras autorizadas pelo perfil', () => {
    const f = setup();
    f.autos.openGenerateModal();
    f.profiles.next([profile('repsol', false), profile('vodafone', true)]);
    expect(f.autos.isLoadingAutoProfiles).toBeFalse();
    expect(f.autos.generateForm.provider).toBe('vodafone');
    expect(f.autos.generateForm.periodicity).toBe('monthly');
    f.destroy();
  });

  it('termina o carregamento e apresenta o erro sem depender das datas', () => {
    const f = setup();
    f.autos.openGenerateModal();
    f.profiles.error(new Error('Network error'));
    expect(f.autos.isLoadingAutoProfiles).toBeFalse();
    expect(f.autos.generationProviderOptions).toEqual([]);
    expect(f.autos.autoProfilesError).not.toBe('');
    expect(f.markForCheck).toHaveBeenCalled();
    f.destroy();
  });
});
