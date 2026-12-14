import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { EMPTY, of } from 'rxjs';
import { Router } from '@angular/router';
import { AutoService, type Auto } from '../../../core/services/auto';
import { Auth } from '../../../core/services/auth';
import { CampaignService } from '../../../core/services/campaign';
import { TeamService } from '../../../core/services/team';
import { TeamCommissionService } from '../../../core/services/team-commission';
import { ToastService } from '../../../core/services/toast';
import { Autos } from '../autos';
import { AutoItemsFilters } from '../auto-items-filters/auto-items-filters';
import { AutoGenerationFilters } from '../auto-generation-filters/auto-generation-filters';
import { createEmptyAutoItemFilters, toAutoItemFilterRequest } from '../auto-items-selection';
import { isFilterFieldActive, normalizeFilterSearch, resetAutoFilterFields } from './auto-filter-editor';

const empty = createEmptyAutoItemFilters();
const initial = () => ({ ...createEmptyAutoItemFilters(), states: ['Ativo'], commissionMin: 0, directDebit: 'no' as const });

describe('Editor progressivo de filtros dos Autos', () => {
  it('deteta filtros com zero, Não e limites isolados, sem contar valores neutros', () => {
    expect(isFilterFieldActive(empty, empty, Object.keys(empty))).toBeFalse();
    const model = initial();
    expect(isFilterFieldActive(model, empty, ['commissionMin', 'commissionMax'])).toBeTrue();
    expect(isFilterFieldActive(model, empty, ['directDebit'])).toBeTrue();
    expect(isFilterFieldActive({ ...empty, signatureDateTo: '2026-12-01' }, empty, ['signatureDateFrom', 'signatureDateTo'])).toBeTrue();
    expect(isFilterFieldActive({ ...empty, search: '  ' }, empty, ['search'])).toBeFalse();
  });
  it('remove apenas os critérios solicitados, sem alterar o objeto original ou a referência neutra', () => {
    const model = { ...initial(), commissionMax: 10, registrationNames: ['Equipa'] };
    const removed = resetAutoFilterFields(model, empty, ['commissionMin', 'commissionMax', 'states']);
    expect(removed.commissionMin).toBeNull();
    expect(removed.commissionMax).toBeNull();
    expect(removed.states).toEqual([]);
    expect(removed.states).not.toBe(empty.states);
    expect(model.states).toEqual(['Ativo']);
    expect(removed.registrationNames).toEqual(['Equipa']);
    expect(removed.directDebit).toBe('no');
  });
  it('pesquisa sem acentos e sem distinção de capitalização', () => {
    expect(normalizeFilterSearch('  COMISSÃO  ')).toBe('comissao');
  });
  it('mantém a edição dos resultados isolada dos filtros aplicados até confirmar', () => {
    const editor = new AutoItemsFilters();
    editor.provider = 'repsol'; editor.appliedFilters = initial();
    const emitted = jasmine.createSpy('filtersApplied'); editor.filtersApplied.subscribe(emitted);
    editor.togglePanel();
    editor.removeDraft(['states']); editor.clearDraft();
    expect(emitted).not.toHaveBeenCalled();
    expect(editor.appliedFilters.states).toEqual(['Ativo']);
    editor.closePanel(); editor.togglePanel();
    expect(editor.draftFilters.states).toEqual(['Ativo']);
    editor.removeDraft(['states']); editor.apply();
    expect(emitted).toHaveBeenCalledTimes(1);
    expect(toAutoItemFilterRequest(emitted.calls.mostRecent().args[0])).toEqual({ commissionMin: 0, directDebit: false });
  });
  it('mantém as restrições de Vodafone e Meo e ignora edição quando desativado', () => {
    const editor = new AutoItemsFilters(); editor.provider = 'vodafone';
    expect(editor.movementOptions.map(option => option.value)).toEqual(['payment', 'zero']);
    editor.provider = 'meo-energias'; editor.appliedFilters = { ...initial(), productTypes: ['Luz', 'Gás'] };
    editor.togglePanel(); expect(editor.draftFilters.productTypes).toEqual(['Luz']);
    const emitted = jasmine.createSpy('filtersApplied'); editor.filtersApplied.subscribe(emitted);
    editor.disabled = true; editor.clearDraft(); editor.removeDraft(['states']); editor.apply();
    expect(emitted).not.toHaveBeenCalled(); expect(editor.draftFilters.states).toEqual(['Ativo']);
  });
  it('preserva a serialização da geração e não emite ao limpar ou cancelar', () => {
    const injector = Injector.create({ providers: [
      { provide: TeamService, useValue: {} }, { provide: CampaignService, useValue: {} },
      { provide: ChangeDetectorRef, useValue: { markForCheck() {} } },
    ] });
    const editor = runInInjectionContext(injector, () => new AutoGenerationFilters());
    editor.provider = 'repsol'; editor.appliedFilters = initial();
    const emitted = jasmine.createSpy('filtersApplied'); editor.filtersApplied.subscribe(emitted);
    editor.togglePanel(); editor.clearDraft(); editor.closePanel(); editor.togglePanel();
    expect(emitted).not.toHaveBeenCalled();
    editor.draftFilters.previousSettledMax = 25; editor.draftFilters.refundOutsideChargeback = 'yes'; editor.apply();
    expect(toAutoItemFilterRequest(emitted.calls.mostRecent().args[0])).toEqual({ states: ['Ativo'], commissionMin: 0, directDebit: false, previousSettledAmountMax: 25, refundOutsideChargeback: true });
    injector.destroy();
  });
  it('preserva a lógica da listagem e só altera a paginação quando aplica', () => {
    const injector = Injector.create({ providers: [
      { provide: AutoService, useValue: { autosInvalidated$: EMPTY, autosState$: EMPTY, refreshAutos: () => of([]) } },
      { provide: Auth, useValue: {} }, { provide: Router, useValue: {} },
      { provide: ChangeDetectorRef, useValue: { markForCheck() {} } },
      { provide: TeamCommissionService, useValue: {} }, { provide: ToastService, useValue: {} },
    ] });
    const list = runInInjectionContext(injector, () => new Autos());
    list.autos = [
      { id: 'a', provider: 'repsol', status: 'draft', periodicity: 'monthly', periodStart: '2026-12-01', periodEnd: '2026-12-10' },
      { id: 'b', provider: 'vodafone', status: 'finalized', periodicity: 'monthly', periodStart: '2026-12-01', periodEnd: '2026-12-10' },
    ] as Auto[];
    list.applyFilters(); list.currentPage = 2; list.toggleFilters();
    list.listDraftFilters.provider = 'repsol';
    expect(list.filteredAutos.length).toBe(2); expect(list.currentPage).toBe(2);
    list.cancelListFilters(); list.toggleFilters(); expect(list.listDraftFilters.provider).toBe('');
    list.listDraftFilters.provider = 'repsol'; list.applyListDraftFilters();
    expect(list.filteredAutos.map(auto => auto.id)).toEqual(['a']); expect(list.currentPage).toBe(1);
    list.toggleFilters(); list.clearListDraftFilters(); expect(list.filteredAutos.length).toBe(1);
    list.applyListDraftFilters(); expect(list.filteredAutos.length).toBe(2);
    injector.destroy();
  });
});
