import { Injector } from '@angular/core';
import { Router } from '@angular/router';
import { of, throwError, EMPTY } from 'rxjs';
import { Auth } from '../../core/services/auth';
import { ClientService } from '../../core/services/client';
import { CampaignService } from '../../core/services/campaign';
import { ContractPreflightService } from '../../core/services/contract-preflight';
import { PreferencesService } from '../../core/services/preferences';
import { UserService } from '../../core/services/user';
import { ToastService } from '../../core/services/toast';
import { RepsolContractService, type CreateRepsolContractRequest, type UpdateRepsolContractRequest } from '../../core/services/repsol-contract';
import { REPSOL_SVA_TYPES, REPSOL_SVA_REQUIRED_MESSAGE, repsolSvaValidationError, isInvalidRepsolSvaTypeError, type RepsolSvaForm } from '../../core/utils/repsol-sva';
import { clearContractDuplicateDraft, storeContractDuplicateDraft } from '../../core/utils/contract-duplicate';
import { ContractBulkUpdateModalComponent } from '../../shared/components/contract-bulk-update-modal/contract-bulk-update-modal';
import type { ContractBulkUpdatePreviewRequest } from '../../core/utils/contract-bulk-update';
import { ContractExportService } from '../../core/services/contract-export';
import { ContractExportModalComponent } from '../../shared/components/contract-export-modal/contract-export-modal';
import { RepsolContractCreate } from './repsol-contract-create/repsol-contract-create';
import { RepsolContractDetail } from './repsol-contract-detail/repsol-contract-detail';

const invalidSva = { status: 400, error: { code: 'INVALID_REPSOL_SVA_TYPE' } };

function createHarness() {
  const createRequest = jasmine.createSpy().and.returnValue(throwError(() => invalidSva));
  const injector = Injector.create({ providers: [RepsolContractCreate,
    ...[ClientService, CampaignService, ContractPreflightService, PreferencesService, UserService, Router].map(provide => ({ provide, useValue: {} })),
    { provide: Auth, useValue: { getCurrentUser: () => null } },
    { provide: ToastService, useValue: { error: jasmine.createSpy(), success: jasmine.createSpy() } },
    { provide: RepsolContractService, useValue: { createRepsolContract: createRequest } },
  ] });
  const component = injector.get(RepsolContractCreate);
  component.client = { id: 'cli_test', name: 'Cliente', nif: 123456789, createdAt: '', updatedAt: '' };
  component.currentUser = { id: 'usr_test' } as NonNullable<typeof component.currentUser>;
  component.assignedUserId = 'usr_test';
  component.selectedTeamIds = ['team_test'];
  component.availableTeams = [{ id: 'team_test', name: 'Equipa', registrationNumber: 1, positionIndex: 1, position: 'Comercial' }];
  component.contractForm.telefone = 912345678;
  component.contractForm.campanha = 'camp_test';
  const methods = component as unknown as {
    runPreflight(payload: CreateRepsolContractRequest): void;
    buildContractPayload(): CreateRepsolContractRequest;
    applyDuplicateContractDraft(): void;
    createContractAfterPreflight(payload: CreateRepsolContractRequest, warnings: []): void;
  };
  const preflight = spyOn(methods, 'runPreflight');
  return { component, methods, preflight, createRequest, destroy: () => injector.destroy() };
}

interface DetailHarness {
  editForm: RepsolSvaForm & { email: string };
  originalEditForm: RepsolSvaForm;
  svaReactivated: boolean;
  svaTypeRequired: boolean;
  initializeEditForm(contract: Record<string, unknown>): void;
  buildPatchPayload(): UpdateRepsolContractRequest;
  onSvaChange(value: boolean): void;
  mergeExternalContract(contract: Record<string, unknown>): void;
  saveChanges(): void;
  campaigns: unknown[];
  canManageQualityControl(): boolean;
}
function detailHarness(initial: Record<string, unknown>) {
  const component = Object.create(RepsolContractDetail.prototype) as DetailHarness;
  component.campaigns = [];
  component.canManageQualityControl = () => false;
  component.initializeEditForm({ estado: 'Pedido de Chamada', ...initial });
  return component;
}

function bulkHarness(provider: 'repsol' | 'galp-power-gas' = 'repsol') {
  const component = Object.create(ContractBulkUpdateModalComponent.prototype) as ContractBulkUpdateModalComponent;
  Object.assign(component, { provider, mode: 'filtered', filteredTotal: 5, maxContracts: 250, phase: 'configure', isLoadingFields: false,
    isPreviewing: false, isExecuting: false, svaTypeAutoEnabled: false });
  component.fieldStates = [
    { field: { key: 'sva', label: 'SVA', type: 'boolean', operations: ['set'] }, enabled: true, operation: 'set', value: true, teamIds: [] },
    { field: { key: 'tipoSVA', label: 'Tipo de SVA', type: 'string', operations: ['set'], options: [...REPSOL_SVA_TYPES] }, enabled: false, operation: 'set', value: null, teamIds: [] },
  ];
  const methods = component as unknown as {
    syncRepsolSvaContext(): void;
    buildPreviewRequest(): ContractBulkUpdatePreviewRequest;
    getApiErrorMessage(error: unknown, fallback: string): string;
  };
  return { component, methods, sva: component.fieldStates[0], type: component.fieldStates[1] };
}

describe('Repsol SVA — creation and duplication', () => {
  afterEach(() => clearContractDuplicateDraft());

  it('sends false and explicit null for new contracts without SVA', () => {
    const s = createHarness(); try {
      s.component.createContract();
      expect(s.preflight).toHaveBeenCalledOnceWith(jasmine.objectContaining({ sva: false, tipoSVA: null }));
    } finally { s.destroy(); }
  });
  it('blocks creation without a type and accepts all three valid types', () => {
    const s = createHarness(); try {
      s.component.onSvaChange(true);
      s.component.createContract();
      expect(s.preflight).not.toHaveBeenCalled();
      expect(s.component.errorMessage).toBe(REPSOL_SVA_REQUIRED_MESSAGE);
      for (const tipoSVA of REPSOL_SVA_TYPES) {
        s.component.contractForm.tipoSVA = tipoSVA;
        s.component.createContract();
        expect(s.preflight.calls.mostRecent().args[0]).toEqual(jasmine.objectContaining({ sva: true, tipoSVA }));
      }
      s.component.onSvaChange(false);
      expect(s.component.contractForm.tipoSVA).toBeNull();
      expect(s.methods.buildContractPayload().tipoSVA).toBeNull();
      s.component.onSvaChange(true);
      expect(repsolSvaValidationError(s.component.contractForm)).toBe(REPSOL_SVA_REQUIRED_MESSAGE);
    } finally { s.destroy(); }
  });
  it('copies the real stored duplicate type and rejects an untyped historical duplicate', () => {
    const s = createHarness(); try {
      storeContractDuplicateDraft('repsol', { sva: true, tipoSVA: 'Apoio Luz +' });
      s.methods.applyDuplicateContractDraft();
      expect(s.component.contractForm.tipoSVA).toBe('Apoio Luz +');
      expect(repsolSvaValidationError(s.component.contractForm)).toBeNull();
      s.component.contractForm.tipoSVA = null;
      storeContractDuplicateDraft('repsol', { sva: true });
      s.methods.applyDuplicateContractDraft();
      expect(s.component.contractForm.sva).toBeTrue();
      expect(repsolSvaValidationError(s.component.contractForm)).toBe(REPSOL_SVA_REQUIRED_MESSAGE);
    } finally { s.destroy(); }
  });
  it('clears a stale type from a duplicated inactive SVA', () => {
    const s = createHarness(); try {
      storeContractDuplicateDraft('repsol', { sva: false, tipoSVA: 'Apoio Total' });
      s.methods.applyDuplicateContractDraft();
      expect(s.component.contractForm.tipoSVA).toBeNull();
    } finally { s.destroy(); }
  });
  it('shows the specific HTTP 400 error and preserves the form', () => {
    const s = createHarness(); try {
      s.component.onSvaChange(true); s.component.contractForm.tipoSVA = 'Apoio Dual';
      s.methods.createContractAfterPreflight(s.methods.buildContractPayload(), []);
      expect(s.createRequest).toHaveBeenCalled();
      expect(s.component.errorMessage).toBe(REPSOL_SVA_REQUIRED_MESSAGE);
      expect(s.component.contractForm.tipoSVA).toBe('Apoio Dual');
      expect(s.component.isCreatingContract).toBeFalse();
    } finally { s.destroy(); }
  });
});

describe('Repsol SVA — editing', () => {
  function saveHarness(sva: boolean) {
    const initial = { estado: 'Pedido de Chamada', id: 'rep_test', sva,
      telefone: 912345678, tipoProduto: 'Luz', cpe: 'PT 0002 123456789012 AA', potencia: '6.9', cicloHorario: 'Simples',
      campaign: { id: 'camp_test', name: 'Campanha' } };
    const component = detailHarness(initial);
    Object.defineProperty(component, 'canEditContract', { value: true });
    const showError = jasmine.createSpy();
    const update = jasmine.createSpy().and.returnValue(throwError(() => invalidSva));
    // Preserve all business validators; isolate authorization, HTTP and toast timers.
    Object.assign(component, { contract: initial, contractId: initial.id, isEditing: true,
      selectedFiles: [], showError, toast: { error: jasmine.createSpy(), success: jasmine.createSpy() },
      repsolContractService: { updateRepsolContract: update }, prepareOwnSocketSuppression: () => {}, clearOwnSocketSuppression: () => {} });
    return { component, update, showError };
  }
  it('blocks the real save handler when activating SVA without a type', () => {
    const s = saveHarness(false); s.component.onSvaChange(true); s.component.saveChanges();
    expect(s.update).not.toHaveBeenCalled(); expect(s.showError).toHaveBeenCalledWith(REPSOL_SVA_REQUIRED_MESSAGE);
  });
  it('allows the real save handler to PATCH unrelated historical fields and handles the specific 400', () => {
    const s = saveHarness(true); s.component.editForm.email = 'teste@example.com'; s.component.saveChanges();
    expect(s.update).toHaveBeenCalledOnceWith('rep_test', { email: 'teste@example.com' });
    expect(s.showError).toHaveBeenCalledWith(REPSOL_SVA_REQUIRED_MESSAGE);
  });
  it('preserves historical SVA true with absent or null type while editing other fields', () => {
    for (const initial of [{ sva: true }, { sva: true, tipoSVA: null }]) {
      const component = detailHarness(initial);
      expect(component.svaTypeRequired).toBeFalse();
      expect(repsolSvaValidationError(component.editForm, component.originalEditForm)).toBeNull();
      component.editForm.email = 'teste@example.com';
      expect(component.buildPatchPayload()).toEqual({ email: 'teste@example.com' });
    }
  });
  it('requires a valid type on activation and sends both fields', () => {
    const component = detailHarness({ sva: false });
    component.onSvaChange(true);
    expect(component.svaTypeRequired).toBeTrue();
    expect(repsolSvaValidationError(component.editForm, component.originalEditForm, component.svaReactivated)).toBe(REPSOL_SVA_REQUIRED_MESSAGE);
    component.editForm.tipoSVA = 'Apoio Dual';
    expect(component.buildPatchPayload()).toEqual({ sva: true, tipoSVA: 'Apoio Dual' });
  });
  it('explicitly clears the type when disabling an active historical or typed SVA', () => {
    for (const initial of [{ sva: true }, { sva: true, tipoSVA: 'Apoio Total' }]) {
      const component = detailHarness(initial);
      component.onSvaChange(false);
      expect(component.editForm.tipoSVA).toBeNull();
      expect(component.buildPatchPayload()).toEqual({ sva: false, tipoSVA: null });
    }
  });
  it('does not send an unchanged SVA and patches only a changed type', () => {
    const component = detailHarness({ sva: true, tipoSVA: 'Apoio Dual' });
    expect(component.buildPatchPayload()).toEqual({});
    component.editForm.tipoSVA = 'Apoio Total';
    expect(component.buildPatchPayload()).toEqual({ tipoSVA: 'Apoio Total' });
  });
  it('allows backfilling the historical type without sending an unchanged boolean', () => {
    const component = detailHarness({ sva: true });
    component.editForm.tipoSVA = 'Apoio Luz +';
    expect(component.buildPatchPayload()).toEqual({ tipoSVA: 'Apoio Luz +' });
  });
  it('requires a type if an untyped historical SVA is switched off and on during editing', () => {
    const component = detailHarness({ sva: true });
    component.onSvaChange(false); component.onSvaChange(true);
    expect(component.svaTypeRequired).toBeTrue();
    expect(repsolSvaValidationError(component.editForm, component.originalEditForm, component.svaReactivated)).toBe(REPSOL_SVA_REQUIRED_MESSAGE);
  });
  it('does not reintroduce a type from socket updates when the local SVA is disabled', () => {
    const component = detailHarness({ sva: true, tipoSVA: 'Apoio Luz +' });
    component.onSvaChange(false);
    component.mergeExternalContract({ estado: 'Pedido de Chamada', sva: true, tipoSVA: 'Apoio Total' });
    expect(component.editForm.tipoSVA).toBeNull();
    expect(component.buildPatchPayload()).toEqual({ sva: false, tipoSVA: null });
  });
});

describe('Repsol SVA — Bulk Update', () => {
  it('requires and includes an authorized type when activating the SVA for a mixed scope', () => {
    const s = bulkHarness(); s.methods.syncRepsolSvaContext();
    expect(s.type.enabled).toBeTrue(); expect(s.component.canPreview).toBeFalse();
    expect(s.component.isSvaTypeToggleLocked(s.type)).toBeTrue();
    s.component.setValue(s.type, 'Apoio Luz +');
    expect(s.component.canPreview).toBeTrue();
    expect(s.methods.buildPreviewRequest().changes).toEqual([
      { field: 'sva', operation: 'set', value: true },
      { field: 'tipoSVA', operation: 'set', value: 'Apoio Luz +' },
    ]);
  });
  it('blocks activation if the type is absent or not authorized by the catalogue', () => {
    const s = bulkHarness(); s.component.fieldStates = [s.sva];
    expect(s.component.canPreview).toBeFalse();
    s.component.fieldStates = [s.sva, s.type]; s.type.field.options = ['Apoio Dual'];
    s.methods.syncRepsolSvaContext(); s.component.setValue(s.type, 'Apoio Total');
    expect(s.component.canPreview).toBeFalse();
    s.component.setValue(s.type, 'Apoio Dual'); expect(s.component.canPreview).toBeTrue();
  });
  it('clears the dependent type when deactivating SVA and does not send a conflicting type', () => {
    const s = bulkHarness(); s.methods.syncRepsolSvaContext(); s.component.setValue(s.type, 'Apoio Total');
    s.sva.value = false; s.methods.syncRepsolSvaContext();
    expect(s.type.enabled).toBeFalse(); expect(s.type.value).toBeNull();
    expect(s.methods.buildPreviewRequest().changes).toEqual([{ field: 'sva', operation: 'set', value: false }]);
    expect(s.component.canPreview).toBeTrue();
  });
  it('preserves other suppliers and interprets the specific error only for Repsol', () => {
    const s = bulkHarness('galp-power-gas'); s.methods.syncRepsolSvaContext();
    expect(s.type.enabled).toBeFalse(); expect(s.component.canPreview).toBeTrue();
    expect(s.methods.getApiErrorMessage(invalidSva, 'fallback')).toBe('fallback');
    const repsol = bulkHarness(); expect(repsol.methods.getApiErrorMessage(invalidSva, 'fallback')).toBe(REPSOL_SVA_REQUIRED_MESSAGE);
  });
  it('detects the specific code in the supported HTTP 400 envelopes only', () => {
    expect(isInvalidRepsolSvaTypeError(invalidSva)).toBeTrue();
    expect(isInvalidRepsolSvaTypeError({ status: 400, error: { error: { code: 'INVALID_REPSOL_SVA_TYPE' } } })).toBeTrue();
    expect(isInvalidRepsolSvaTypeError({ status: 403, error: invalidSva.error })).toBeFalse();
    expect(isInvalidRepsolSvaTypeError({ status: 400, error: { code: 'OTHER' } })).toBeFalse();
  });
});


describe('Repsol SVA — Excel export', () => {
  it('accepts tipoSVA from the export catalogue without changing the existing default selection', () => {
    const exportContracts = jasmine.createSpy().and.returnValue(EMPTY);
    const injector = Injector.create({ providers: [ContractExportModalComponent,
      { provide: Auth, useValue: {} }, { provide: ToastService, useValue: {} },
      { provide: ContractExportService, useValue: {
        getFields: () => of({ provider: 'repsol', fields: [{ key: 'id', label: 'ID', type: 'string' }, { key: 'tipoSVA', label: 'Tipo de SVA', type: 'enum' }] }),
        getFieldPreference: () => undefined, exportContracts, session$: of(1),
      } },
    ] });
    try {
      const component = injector.get(ContractExportModalComponent);
      component.provider = 'repsol'; component.filteredTotal = 5; component.filters = { tipoSVA: 'Apoio Luz +' };
      component.ngOnInit();
      expect(component.fields.map(field => field.key)).toEqual(['id', 'tipoSVA']);
      expect(component.selectedFieldKeys.has('tipoSVA')).toBeFalse();
      component.selectAllFields(); component.export();
      expect(exportContracts).toHaveBeenCalledOnceWith('repsol', { mode: 'filtered', fields: ['id','tipoSVA'], filters: { tipoSVA: 'Apoio Luz +' } });
    } finally { injector.destroy(); }
  });
});
