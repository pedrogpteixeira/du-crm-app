import { HttpClient } from '@angular/common/http';
import { ChangeDetectorRef, Injector, runInInjectionContext } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { EMPTY, of, Subject, throwError } from 'rxjs';
import { Auth } from '../../core/services/auth';
import { SocketService, AutosInvalidationEvent } from '../../core/services/socket';
import { TeamCommissionService } from '../../core/services/team-commission';
import { ToastService } from '../../core/services/toast';
import { DocumentPreviewService } from '../../core/services/document-preview';
import { FileAccessService } from '../../core/services/file-access';
import {
  ActiveAutoProvider, AutoDetail as AutoDetailModel, AutoItem, AutoPreview, AutoPreviewChunk,
  AUTO_PROVIDER_OPTIONS, AutoService, autoChargebackDraftRequiresRecreation,
  AUTO_CHARGEBACK_RULES_CHANGED_CODE, AUTO_CHARGEBACK_PREVIEW_MESSAGE,
  AUTO_SOLAR_COMMISSION_CHANGED_CODE, AUTO_SOLAR_PREVIEW_MESSAGE, AUTO_SOLAR_DRAFT_MESSAGE,
  solarItemsRequireRecreation, indexedItemsRequireRecreation, autoTariffLabel, isIndexedAutoProvider, AUTO_COLUMNS_BY_PROVIDER,
  AUTO_INDEXED_COMMISSION_CHANGED_CODE, AUTO_INDEXED_PREVIEW_MESSAGE, AUTO_INDEXED_DRAFT_MESSAGE,
} from '../../core/services/auto';
import { Autos } from './autos';
import { AutoDetail } from './auto-detail/auto-detail';
import { AutoItemsTable } from './auto-items-table/auto-items-table';
import { AutoChargebackSummary } from './auto-chargeback-summary/auto-chargeback-summary';
import { AutoMovementDescriptionModal } from './auto-movement-description-modal/auto-movement-description-modal';
import { chargebackTooltip, hasChargebackInformation } from './auto-chargeback-info';

const event = (reason: string): AutosInvalidationEvent => ({ reason, timestamp: '2026-11-28T00:00:00Z' });
const changed = { status: 409, error: { code: AUTO_CHARGEBACK_RULES_CHANGED_CODE } };
const reasons = ['auto:chargeback-config-changed', 'auto:campaign-chargeback-config-changed'];
const preview = (provider: ActiveAutoProvider = 'repsol'): AutoPreview => ({
  provider, periodicity: 'monthly', previewId: 'p1', periodStart: '2026-11-01T00:00:00.000Z',
  periodEnd: '2026-12-01T00:00:00.000Z', expiresAt: '', reused: false, chargebackRulesVersion: 2,
  contractsCount: 1, totalPositive: 10, totalNegative: 0, totalNet: 10, paymentCount: 1,
  refundCount: 0, zeroCount: 0, warningCount: 0, items: [{ id: 'i1', contractId: 'c1', movementType: 'payment', commission: 10, indexed: false }],
  pagination: { offset: 0, limit: 50, total: 1, hasMore: false },
});

function setup(operationError = changed) {
  const events = new Subject<AutosInvalidationEvent>();
  const reads = new Subject<AutoPreview>();
  const chunks = new Subject<AutoPreviewChunk>();
  let createCalls = 0;
  let finalizeCalls = 0;
  const service = {
    autosInvalidated$: events, autosState$: EMPTY, refreshAutos: () => of([]),
    previewAuto: () => reads, getPreviewChunk: () => chunks,
    createAuto: () => { createCalls++; return throwError(() => operationError); },
    finalizeAuto: () => { finalizeCalls++; return throwError(() => operationError); },
  };
  const injector = Injector.create({ providers: [
    { provide: AutoService, useValue: service },
    { provide: Auth, useValue: { isSuperAdmin: () => true } },
    { provide: ChangeDetectorRef, useValue: { markForCheck() {} } },
    { provide: Router, useValue: {} }, { provide: ActivatedRoute, useValue: { paramMap: EMPTY } },
    { provide: TeamCommissionService, useValue: {} },
    { provide: DocumentPreviewService, useValue: {} }, { provide: FileAccessService, useValue: {} },
    { provide: ToastService, useValue: { error() {}, success() {} } },
  ] });
  const component = runInInjectionContext(injector, () => new Autos());
  const detail = runInInjectionContext(injector, () => new AutoDetail());
  component.ngOnInit();
  component.showGenerateModal = true;
  component.generationProviderOptions = AUTO_PROVIDER_OPTIONS;
  component.generateForm = { provider: 'repsol', periodicity: 'monthly', periodStart: '2026-11-01', periodEnd: '2026-11-30' };
  detail.isSuperAdmin = true;
  const draft = (provider: ActiveAutoProvider = 'repsol', version?: number): AutoDetailModel => ({
    ...preview(provider), id: 'a1', status: 'draft', type: 'manual', createdAt: '', chargebackRulesVersion: version,
  });
  return { component, detail, draft, events, reads, chunks, createCalls: () => createCalls,
    finalizeCalls: () => finalizeCalls, destroy: () => injector.destroy() };
}

describe('Chargeback draft and preview invalidation', () => {
  it('requires v2 for Repsol, permits v1 and v2 elsewhere, and preserves history and Vodafone', () => {
    for (const { id: provider } of AUTO_PROVIDER_OPTIONS) {
      for (const chargebackRulesVersion of [undefined, 0, 1, 2, 3]) {
        const compatible = provider === 'vodafone' || chargebackRulesVersion === 2 ||
          (provider !== 'repsol' && chargebackRulesVersion === 1);
        expect(autoChargebackDraftRequiresRecreation({ provider, status: 'draft', chargebackRulesVersion })).toBe(!compatible);
        expect(autoChargebackDraftRequiresRecreation({ provider, status: 'finalized', chargebackRulesVersion })).toBeFalse();
      }
    }
  });
  it('rejects old Repsol previews but accepts v2 and other providers v1', () => {
    const f = setup();
    f.component.previewAuto(); f.reads.next({ ...preview(), chargebackRulesVersion: 1 });
    expect(f.component.preview).toBeNull(); expect(f.component.modalErrorMessage).toBe(AUTO_CHARGEBACK_PREVIEW_MESSAGE);
    expect(f.component.canCreatePreviewAuto).toBeFalse();
    f.component.previewAuto(); f.reads.next(preview());
    expect(f.component.canCreatePreviewAuto).toBeTrue(); f.destroy();
    const g = setup(); g.component.generateForm.provider = 'galp-power-gas';
    g.component.previewAuto(); g.reads.next({ ...preview('galp-power-gas'), chargebackRulesVersion: 1 });
    expect(g.component.canCreatePreviewAuto).toBeTrue(); g.destroy();
  });
  it('rejects a stale Repsol continuation response and preserves optional version on valid pages', () => {
    const f = setup(); f.component.previewAuto();
    const initial = preview(); initial.pagination.hasMore = true;
    f.reads.next(initial); f.reads.complete(); f.component.loadMorePreview();
    f.chunks.next({ items: [], pagination: initial.pagination, chargebackRulesVersion: 1 });
    expect(f.component.preview).toBeNull(); expect(f.component.modalErrorMessage).toBe(AUTO_CHARGEBACK_PREVIEW_MESSAGE); f.destroy();
    const g = setup(); g.component.previewAuto(); g.reads.next(initial); g.reads.complete(); g.component.loadMorePreview();
    g.chunks.next({ items: [], pagination: initial.pagination });
    expect(g.component.preview?.chargebackRulesVersion).toBe(2); g.destroy();
  });
  it('blocks an old draft in the service without issuing an HTTP request', () => {
    const events = new Subject<AutosInvalidationEvent>();
    const calls: string[] = [];
    const injector = Injector.create({ providers: [AutoService,
      { provide: HttpClient, useValue: { post: (url: string) => { calls.push(url); return EMPTY; } } },
      { provide: Auth, useValue: { isAuthenticated: () => true, authenticationState$: of('authenticated') } },
      { provide: SocketService, useValue: { isConnected: () => false, listenAutosInvalidated: () => events, listenConnected: () => EMPTY } },
    ] });
    const service = injector.get(AutoService);
    const errors: string[] = [];
    service.finalizeAuto('a1', {}, 'repsol').subscribe({ error: e => errors.push(e.code) });
    service.finalizeAuto('a1', {}, 'repsol', 0).subscribe({ error: e => errors.push(e.code) });
    service.finalizeAuto('a1', {}, 'repsol', 1).subscribe({ error: e => errors.push(e.code) });
    expect(errors).toEqual([AUTO_CHARGEBACK_RULES_CHANGED_CODE, AUTO_CHARGEBACK_RULES_CHANGED_CODE, AUTO_CHARGEBACK_RULES_CHANGED_CODE]);
    expect(calls.length).toBe(0);
    service.finalizeAuto('a1', {}, 'repsol', 2).subscribe();
    service.finalizeAuto('a1', {}, 'vodafone').subscribe();
    expect(calls.length).toBe(2);
    service.finalizeAuto('solar', {}, 'galp-solar', 2, [{}]).subscribe({ error: e => errors.push(e.code) });
    expect(errors.at(-1)).toBe(AUTO_SOLAR_COMMISSION_CHANGED_CODE);
    expect(calls.length).toBe(2);
    service.finalizeAuto('solar', {}, 'galp-solar', 2, [{ solarCalculationVersion: 1 }]).subscribe();
    expect(calls.length).toBe(3);
    service.finalizeAuto('energy', {}, 'repsol', 2, [{}]).subscribe({ error: e => errors.push(e.code) });
    expect(errors.at(-1)).toBe(AUTO_INDEXED_COMMISSION_CHANGED_CODE);
    expect(calls.length).toBe(3);
    service.finalizeAuto('energy', {}, 'repsol', 2, [{ indexed: false }, { indexed: true }]).subscribe();
    expect(calls.length).toBe(4);
    const received: string[] = [];
    service.autosInvalidated$.subscribe(e => received.push(e.reason ?? ''));
    const financialReasons = [...reasons, 'auto:solar-commission-config-changed', 'auto:indexed-commission-config-changed'];
    for (const reason of financialReasons) events.next(event(reason));
    events.next(event('ordinary-event'));
    expect(received).toEqual(financialReasons); // must be immediate, even before the ordinary debounce fires
    injector.destroy();
  });
  for (const reason of reasons) {
    it(`discards current preview and pending confirmation for ${reason}`, () => {
      const f = setup();
      f.component.previewAuto(); f.reads.next(preview()); f.reads.complete();
      expect(f.component.canCreatePreviewAuto).toBeTrue();
      f.component.createAuto(); expect(f.component.showCreateConfirm).toBeTrue();
      f.events.next(event(reason));
      expect(f.component.preview).toBeNull(); expect(f.component.showCreateConfirm).toBeFalse();
      expect(f.component.modalErrorMessage).toBe(AUTO_CHARGEBACK_PREVIEW_MESSAGE);
      f.component.confirmCreateAuto(); expect(f.createCalls()).toBe(0);
      expect(f.component.generateForm.periodStart).toBe('2026-11-01');
      f.destroy();
    });
  }
  it('cancels in-flight preview generation and rejects late responses', () => {
    const f = setup(); f.component.previewAuto(); expect(f.component.isPreviewing).toBeTrue();
    f.events.next(event(reasons[0])); f.reads.next(preview());
    expect(f.component.preview).toBeNull(); expect(f.component.isPreviewing).toBeFalse();
    expect(f.component.modalErrorMessage).toBe(AUTO_CHARGEBACK_PREVIEW_MESSAGE); f.destroy();
  });
  it('cancels in-flight pagination without replacing the invalidation notice', () => {
    const f = setup(); f.component.previewAuto();
    const initial = preview(); initial.pagination.hasMore = true;
    f.reads.next(initial); f.reads.complete(); f.component.loadMorePreview();
    expect(f.component.isLoadingMore).toBeTrue(); f.events.next(event(reasons[1]));
    f.chunks.error({ status: 500 });
    expect(f.component.preview).toBeNull(); expect(f.component.isLoadingMore).toBeFalse();
    expect(f.component.modalErrorMessage).toBe(AUTO_CHARGEBACK_PREVIEW_MESSAGE); f.destroy();
  });
  it('permits a fresh preview after invalidation and discards the stale selection', () => {
    const f = setup(); f.component.previewAuto(); f.reads.next(preview());
    f.component.clearPreviewSelection(); expect(f.component.previewSelectedCount).toBe(0);
    f.events.next(event(reasons[0])); f.component.previewAuto();
    f.reads.next({ ...preview(), previewId: 'p2' }); f.reads.complete();
    expect(f.component.currentPreviewId).toBe('p2'); expect(f.component.previewSelectedCount).toBe(1);
    expect(f.component.modalErrorMessage).toBe(''); f.destroy();
  });
  it('handles a generation or pagination 409 with the same regeneration notice', () => {
    const f = setup(); f.component.previewAuto(); f.reads.error(changed);
    expect(f.component.isPreviewing).toBeFalse(); expect(f.component.preview).toBeNull();
    expect(f.component.modalErrorMessage).toBe(AUTO_CHARGEBACK_PREVIEW_MESSAGE); f.destroy();
    const g = setup(); g.component.previewAuto(); const initial = preview(); initial.pagination.hasMore = true;
    g.reads.next(initial); g.reads.complete(); g.component.loadMorePreview(); g.chunks.error(changed);
    expect(g.component.preview).toBeNull(); expect(g.component.modalErrorMessage).toBe(AUTO_CHARGEBACK_PREVIEW_MESSAGE); g.destroy();
  });
  it('conservatively invalidates a non-Vodafone preview after reconnection without claiming a rule changed', () => {
    const f = setup(); f.component.previewAuto(); f.reads.next(preview()); f.reads.complete();
    f.events.next(event('socket:reconnected'));
    expect(f.component.preview).toBeNull(); expect(f.component.modalErrorMessage).toContain('A ligação foi restabelecida'); f.destroy();
  });
  it('does not invalidate Vodafone on chargeback-only socket events', () => {
    const f = setup(); f.component.generateForm.provider = 'vodafone';
    f.component.previewAuto(); f.reads.next(preview('vodafone')); f.reads.complete();
    for (const reason of reasons) f.events.next(event(reason));
    expect(f.component.hasCurrentPreview).toBeTrue(); f.destroy();
  });
  it('handles 409 during creation by allowing a fresh preview without automatic deletion', () => {
    const f = setup(); f.component.previewAuto(); f.reads.next(preview()); f.reads.complete();
    f.component.createAuto(); f.component.confirmCreateAuto();
    expect(f.createCalls()).toBe(1); expect(f.component.preview).toBeNull();
    expect(f.component.isCreating).toBeFalse(); expect(f.component.showCreateConfirm).toBeFalse();
    expect(f.component.modalErrorMessage).toBe(AUTO_CHARGEBACK_PREVIEW_MESSAGE); f.destroy();
  });
  it('blocks old drafts, preserves deletion, and remembers a finalization 409 after detail reload', () => {
    const f = setup(); f.detail.autoId = 'a1'; f.detail.auto = f.draft();
    expect(f.detail.canFinalize).toBeFalse(); expect(f.detail.canDelete).toBeTrue();
    f.detail.confirmFinalize(); expect(f.finalizeCalls()).toBe(0);
    f.detail.auto = f.draft('repsol', 2); expect(f.detail.canFinalize).toBeTrue();
    f.detail.requestFinalize(); f.detail.confirmFinalize();
    expect(f.finalizeCalls()).toBe(1); expect(f.detail.showFinalizeConfirm).toBeFalse();
    expect(f.detail.canFinalize).toBeFalse(); expect(f.detail.canDelete).toBeTrue();
    f.detail.auto = f.draft('repsol', 2); expect(f.detail.canFinalize).toBeFalse();
    f.detail.auto = { ...f.draft(), status: 'finalized' }; expect(f.detail.requiresRecreation).toBeFalse();
    f.detail.auto = { ...f.draft('vodafone'), id: 'a2' }; expect(f.detail.canFinalize).toBeTrue();
    f.destroy();
  });
});


describe('Repsol Condomínios proportional chargeback presentation', () => {
  const proration = {
    termMonths: 12, completedMonths: 3, remainingMonths: 9,
    baseCommission: 90, targetRefund: 67.5, previouslyRefunded: 20, refundAmount: 47.5,
  };
  const item: AutoItem = {
    id: 'i2', contractId: 'c2', movementType: 'refund', commission: -47.5, indexed: false,
    chargebackDays: 365, chargebackSource: 'contract-rule',
    chargebackRule: { field: 'tipoSegmento', value: 'Condomínios' },
    chargebackProration: proration,
    diagnostic: 'Dual: validar repartição da comissão',
  };
  it('passes backend amounts and signed movement to the modal without recomputing', () => {
    const table = new AutoItemsTable(); table.provider = 'repsol'; table.items = [item];
    table.openMovementDescription({ stopPropagation() {}, currentTarget: null } as unknown as MouseEvent, item);
    const selected = table.selectedMovementDescription!;
    expect(selected.amount).toBe(-47.5);
    expect(selected.chargebackInfo?.chargebackProration).toBe(proration);
    expect(selected.diagnostic).toBe(item.diagnostic!);
    const summary = new AutoChargebackSummary(); summary.info = selected.chargebackInfo!;
    expect(summary.periodLabel(summary.info)).toBe('365 dias');
    expect(summary.sourceLabel(summary.info.chargebackSource)).toBe('Regra específica');
    expect(summary.ruleLabel(summary.info)).toBe('Tipo Segmento = Condomínios');
    expect(summary.formatAmount(proration.targetRefund)).toContain('67,50');
    expect(summary.formatAmount(proration.previouslyRefunded)).toContain('20,00');
    expect(summary.formatAmount(proration.refundAmount)).toContain('47,50');
    const modal = new AutoMovementDescriptionModal(); modal.amount = selected.amount;
    expect(modal.formatAmount()).toMatch(/^[-−]47,50/);
  });
  it('keeps legacy items unchanged and preserves zero amounts from the backend', () => {
    expect(hasChargebackInformation({})).toBeFalse();
    expect(chargebackTooltip({ chargebackDays: 365 })).not.toContain('Chargeback proporcional');
    const zeroProration = { ...proration, completedMonths: 12, remainingMonths: 0, targetRefund: 0, previouslyRefunded: 0, refundAmount: 0 };
    expect(hasChargebackInformation({ chargebackProration: zeroProration })).toBeTrue();
    expect(chargebackTooltip({ chargebackProration: zeroProration })).toContain('Método: Chargeback proporcional');
    const summary = new AutoChargebackSummary();
    expect(summary.formatAmount(zeroProration.refundAmount)).toContain('0,00');
  });
  it('preserves backend Dual warnings and proportional metadata in the preview and paginated rows', () => {
    const f = setup(); f.component.previewAuto();
    const initial = preview(); initial.pagination.hasMore = true;
    initial.diagnostics = [{ code: 'dual-example', message: 'Validar repartição da comissão Dual' }];
    f.reads.next(initial); f.reads.complete(); f.component.loadMorePreview();
    f.chunks.next({ items: [item], pagination: { ...initial.pagination, hasMore: false } });
    expect(f.component.preview?.items[1].chargebackProration).toBe(proration);
    expect(f.component.preview?.items[1].commission).toBe(-47.5);
    expect(f.component.preview?.diagnostics).toBe(initial.diagnostics);
    expect(f.component.diagnosticLabel(initial.diagnostics[0])).toBe('Validar repartição da comissão Dual');
    expect(f.detail.diagnosticLabel(initial.diagnostics[0])).toBe('Validar repartição da comissão Dual');
    f.destroy();
  });
});


describe('Solar calculation invalidation', () => {
  const solarEvent = 'auto:solar-commission-config-changed';
  const solarError = { status: 409, error: { code: AUTO_SOLAR_COMMISSION_CHANGED_CODE } };
  const fresh = (provider: ActiveAutoProvider = 'galp-solar'): AutoPreview => {
    const result = preview(provider);
    return { ...result, items: result.items.map(item => ({ ...item, solarCalculationVersion: 1 })) };
  };
  it('only requires positive integral versions in solar items', () => {
    for (const version of [undefined, 0, -1, 0.5, NaN]) {
      expect(solarItemsRequireRecreation('galp-solar', [{ solarCalculationVersion: version }])).toBeTrue();
      expect(solarItemsRequireRecreation('iberdrola-solar', [{ solarCalculationVersion: version }])).toBeTrue();
      expect(solarItemsRequireRecreation('repsol', [{ solarCalculationVersion: version }])).toBeFalse();
    }
    expect(solarItemsRequireRecreation('galp-solar', [{ solarCalculationVersion: 1 }])).toBeFalse();
    expect(solarItemsRequireRecreation('galp-solar', [])).toBeFalse();
  });
  it('rejects historical previews and permits new solar previews', () => {
    const f = setup(); f.component.generateForm.provider = 'galp-solar';
    f.component.previewAuto(); f.reads.next(preview('galp-solar'));
    expect(f.component.preview).toBeNull();
    expect(f.component.modalErrorMessage).toBe(AUTO_SOLAR_PREVIEW_MESSAGE);
    f.component.previewAuto(); f.reads.next(fresh());
    expect(f.component.canCreatePreviewAuto).toBeTrue(); f.destroy();
  });
  it('invalidates an old paginated item', () => {
    const f = setup(); f.component.generateForm.provider = 'galp-solar';
    const initial = fresh(); initial.pagination.hasMore = true;
    f.component.previewAuto(); f.reads.next(initial); f.reads.complete(); f.component.loadMorePreview();
    f.chunks.next({ items: [{ ...initial.items[0], id: 'old', solarCalculationVersion: undefined }], pagination: initial.pagination });
    expect(f.component.preview).toBeNull(); expect(f.component.modalErrorMessage).toBe(AUTO_SOLAR_PREVIEW_MESSAGE); f.destroy();
  });
  it('invalidates solar previews immediately and cancels in-flight reads', () => {
    const f = setup(); f.component.generateForm.provider = 'iberdrola-solar';
    f.component.previewAuto(); f.events.next(event(solarEvent)); f.reads.next(fresh('iberdrola-solar'));
    expect(f.component.preview).toBeNull(); expect(f.component.isPreviewing).toBeFalse();
    expect(f.component.modalErrorMessage).toBe(AUTO_SOLAR_PREVIEW_MESSAGE); f.destroy();
  });
  it('does not invalidate a non-solar preview on solar-only events', () => {
    const f = setup(); f.component.previewAuto(); f.reads.next(preview()); f.reads.complete();
    f.events.next(event(solarEvent)); expect(f.component.canCreatePreviewAuto).toBeTrue(); f.destroy();
  });
  it('handles solar 409 in creation and generation', () => {
    const f = setup(solarError); f.component.generateForm.provider = 'galp-solar';
    f.component.previewAuto(); f.reads.next(fresh()); f.reads.complete();
    f.component.createAuto(); f.component.confirmCreateAuto();
    expect(f.createCalls()).toBe(1); expect(f.component.preview).toBeNull();
    expect(f.component.showCreateConfirm).toBeFalse(); expect(f.component.modalErrorMessage).toBe(AUTO_SOLAR_PREVIEW_MESSAGE); f.destroy();
    const g = setup(); g.component.generateForm.provider = 'galp-solar';
    g.component.previewAuto(); g.reads.error(solarError);
    expect(g.component.modalErrorMessage).toBe(AUTO_SOLAR_PREVIEW_MESSAGE); g.destroy();
  });
  it('blocks old drafts and remembers solar 409 without blocking deletion or history', () => {
    const f = setup(solarError); f.detail.autoId = 'a1'; f.detail.auto = f.draft('galp-solar', 2);
    expect(f.detail.canFinalize).toBeFalse(); expect(f.detail.canDelete).toBeTrue();
    f.detail.confirmFinalize(); expect(f.finalizeCalls()).toBe(0);
    f.detail.auto = { ...f.draft('galp-solar', 2), items: fresh().items };
    expect(f.detail.canFinalize).toBeTrue(); f.detail.requestFinalize(); f.detail.confirmFinalize();
    expect(f.finalizeCalls()).toBe(1); expect(f.detail.rulesChangedMessage).toBe(AUTO_SOLAR_DRAFT_MESSAGE);
    expect(f.detail.canFinalize).toBeFalse(); expect(f.detail.canDelete).toBeTrue();
    f.detail.auto = { ...f.detail.auto!, status: 'finalized' }; expect(f.detail.requiresRecreation).toBeFalse(); f.destroy();
  });
  it('translates solar diagnostics and preserves the detailed backend message and signed movement', () => {
    const f = setup();
    const diagnostic = { code: 'missing-solar-commission', message: 'Não existe escalão para 8 painéis.' };
    expect(f.component.diagnosticLabel(diagnostic)).toContain(diagnostic.message);
    expect(f.detail.diagnosticLabel(diagnostic)).toContain('Comissão solar não configurada');
    const table = new AutoItemsTable(); table.provider = 'galp-solar';
    const item: AutoItem = { contractId: 'c1', commission: 0, movementType: 'zero', calculationStatus: 'missing-solar-data', calculationMessage: 'Número de painéis inválido.' };
    table.openMovementDescription({ stopPropagation() {}, currentTarget: null } as unknown as MouseEvent, item);
    expect(table.selectedMovementDescription?.diagnostic).toContain('Dados da instalação solar em falta ou inválidos.');
    expect(table.selectedMovementDescription?.diagnostic).toContain(item.calculationMessage!);
    expect(table.selectedMovementDescription?.amount).toBe(0); f.destroy();
  });
});


describe('Indexed tariff calculation invalidation', () => {
  const reason = 'auto:indexed-commission-config-changed';
  const error = { status: 409, error: { code: AUTO_INDEXED_COMMISSION_CHANGED_CODE } };
  const old = (provider: ActiveAutoProvider = 'repsol'): AutoPreview => {
    const result = preview(provider);
    return { ...result, items: result.items.map(item => ({ ...item, indexed: undefined })) };
  };
  it('distinguishes false, true and historical absence and only shows the tariff on supported columns', () => {
    expect([autoTariffLabel(false), autoTariffLabel(true), autoTariffLabel(undefined), autoTariffLabel(null)]).toEqual(['Fixo','Indexado','-','-']);
    for (const [provider, columns] of Object.entries(AUTO_COLUMNS_BY_PROVIDER)) {
      expect(columns.includes('indexed')).toBe(isIndexedAutoProvider(provider));
      expect(columns[columns.indexOf('state') + 1]).toBe('activeDays');
    }
    expect(indexedItemsRequireRecreation('repsol', [{ indexed: false }, { indexed: true }])).toBeFalse();
    expect(indexedItemsRequireRecreation('repsol', [{}])).toBeTrue();
    for (const provider of ['galp-solar','iberdrola-solar','wallbox','vodafone','edp','edp-solar','portulogos-b2b']) {
      expect(indexedItemsRequireRecreation(provider, [{}])).toBeFalse();
    }
  });
  it('rejects older energy previews and accepts both new modalities', () => {
    const f = setup(); f.component.previewAuto(); f.reads.next(old());
    expect(f.component.preview).toBeNull(); expect(f.component.modalErrorMessage).toBe(AUTO_INDEXED_PREVIEW_MESSAGE);
    f.component.previewAuto(); const fresh = preview(); fresh.items.push({ ...fresh.items[0], id: 'i2', indexed: true });
    f.reads.next(fresh); expect(f.component.canCreatePreviewAuto).toBeTrue(); f.destroy();
  });
  it('invalidates an old item loaded on a subsequent page', () => {
    const f = setup(); f.component.previewAuto(); const initial = preview(); initial.pagination.hasMore = true;
    f.reads.next(initial); f.reads.complete(); f.component.loadMorePreview();
    f.chunks.next({ items: old().items, pagination: initial.pagination });
    expect(f.component.preview).toBeNull(); expect(f.component.modalErrorMessage).toBe(AUTO_INDEXED_PREVIEW_MESSAGE); f.destroy();
  });
  it('cancels pending preview and confirmation on a tariff configuration event', () => {
    const f = setup(); f.component.previewAuto(); f.events.next(event(reason)); f.reads.next(preview());
    expect(f.component.preview).toBeNull(); expect(f.component.modalErrorMessage).toBe(AUTO_INDEXED_PREVIEW_MESSAGE);
    f.component.previewAuto(); f.reads.next(preview()); f.component.createAuto(); expect(f.component.showCreateConfirm).toBeTrue();
    f.events.next(event(reason)); expect(f.component.showCreateConfirm).toBeFalse(); f.component.confirmCreateAuto();
    expect(f.createCalls()).toBe(0); f.destroy();
  });
  it('does not invalidate solar, Wallbox or Vodafone previews on tariff-only events', () => {
    for (const provider of ['galp-solar', 'iberdrola-solar', 'wallbox', 'vodafone'] as const) {
      const f = setup(); f.component.generateForm.provider = provider; f.component.previewAuto();
      const initial = preview(provider); initial.items = initial.items.map(item => ({ ...item, indexed: undefined, solarCalculationVersion: 1 }));
      f.reads.next(initial); f.reads.complete(); f.events.next(event(reason));
      expect(f.component.canCreatePreviewAuto).toBeTrue(); f.destroy();
    }
  });
  it('handles the indexed HTTP 409 in generation, pagination and creation', () => {
    const f = setup(error); f.component.previewAuto(); f.reads.error(error);
    expect(f.component.modalErrorMessage).toBe(AUTO_INDEXED_PREVIEW_MESSAGE); f.destroy();
    const g = setup(error); g.component.previewAuto(); const initial = preview(); initial.pagination.hasMore = true;
    g.reads.next(initial); g.reads.complete(); g.component.loadMorePreview(); g.chunks.error(error);
    expect(g.component.modalErrorMessage).toBe(AUTO_INDEXED_PREVIEW_MESSAGE); g.destroy();
    const h = setup(error); h.component.previewAuto(); h.reads.next(preview()); h.reads.complete(); h.component.createAuto(); h.component.confirmCreateAuto();
    expect(h.createCalls()).toBe(1); expect(h.component.preview).toBeNull(); expect(h.component.modalErrorMessage).toBe(AUTO_INDEXED_PREVIEW_MESSAGE); h.destroy();
  });
  it('blocks stale drafts and remembers finalization rejection while preserving deletion and finalized history', () => {
    const f = setup(error); f.detail.autoId = 'a1'; f.detail.auto = { ...f.draft('repsol', 2), items: old().items };
    expect(f.detail.canFinalize).toBeFalse(); expect(f.detail.canDelete).toBeTrue(); f.detail.confirmFinalize(); expect(f.finalizeCalls()).toBe(0);
    f.detail.auto = f.draft('repsol', 2); expect(f.detail.canFinalize).toBeTrue(); f.detail.requestFinalize(); f.detail.confirmFinalize();
    expect(f.finalizeCalls()).toBe(1); expect(f.detail.rulesChangedMessage).toBe(AUTO_INDEXED_DRAFT_MESSAGE); expect(f.detail.canFinalize).toBeFalse(); expect(f.detail.canDelete).toBeTrue();
    f.detail.auto = { ...f.detail.auto!, status: 'finalized' }; expect(f.detail.requiresRecreation).toBeFalse(); f.destroy();
  });
  it('blocks the displayed draft immediately on a socket event', () => {
    const f = setup(); f.detail.ngOnInit(); f.detail.auto = f.draft('repsol', 2);
    expect(f.detail.canFinalize).toBeTrue(); f.detail.requestFinalize(); f.events.next(event(reason));
    expect(f.detail.canFinalize).toBeFalse(); expect(f.detail.showFinalizeConfirm).toBeFalse(); expect(f.detail.rulesChangedMessage).toBe(AUTO_INDEXED_DRAFT_MESSAGE);
    f.detail.auto = { ...f.detail.auto!, status: 'finalized' }; expect(f.detail.requiresRecreation).toBeFalse(); f.destroy();
  });
  it('shows missing-commission diagnostics with the API message and preserves the signed amount', () => {
    const table = new AutoItemsTable(); table.provider = 'repsol';
    const item: AutoItem = { contractId: 'test', indexed: true, movementType: 'zero', commission: 0, calculationStatus: 'missing-commission', calculationMessage: 'Comissão indexada não configurada.' };
    table.openMovementDescription({ stopPropagation() {}, currentTarget: null } as unknown as MouseEvent, item);
    expect(table.selectedMovementDescription?.diagnostic).toContain('Comissão em falta para a modalidade tarifária');
    expect(table.selectedMovementDescription?.diagnostic).toContain(item.calculationMessage!);
    expect(table.selectedMovementDescription?.amount).toBe(0);
    const f = setup(); f.detail.auto = f.draft('repsol', 2);
    const diagnostic = { code: 'missing-commission', message: item.calculationMessage! };
    expect(f.component.diagnosticLabel(diagnostic)).toContain(diagnostic.message);
    expect(f.detail.diagnosticLabel(diagnostic)).toContain(diagnostic.message); f.destroy();
  });
});
