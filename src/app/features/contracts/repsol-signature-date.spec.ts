import { Injector } from '@angular/core';
import { Router } from '@angular/router';
import { Auth } from '../../core/services/auth';
import { ClientService } from '../../core/services/client';
import { CampaignService } from '../../core/services/campaign';
import { ContractPreflightService } from '../../core/services/contract-preflight';
import { PreferencesService } from '../../core/services/preferences';
import { UserService } from '../../core/services/user';
import { ToastService } from '../../core/services/toast';
import { RepsolContractService, type CreateRepsolContractRequest, type UpdateRepsolContractRequest } from '../../core/services/repsol-contract';
import { clearContractDuplicateDraft, storeContractDuplicateDraft } from '../../core/utils/contract-duplicate';
import { RepsolContractCreate } from './repsol-contract-create/repsol-contract-create';
import { RepsolContractDetail } from './repsol-contract-detail/repsol-contract-detail';

function createHarness() {
  const injector = Injector.create({providers: [RepsolContractCreate,
    ...[ClientService, CampaignService, ContractPreflightService, PreferencesService, UserService, Router, ToastService, RepsolContractService].map(provide => ({provide, useValue: {}})),
    {provide: Auth, useValue: {getCurrentUser: () => null}},
  ]});
  const component = injector.get(RepsolContractCreate);
  component.client = {id: 'cli_test', name: 'Cliente', nif: 123456789, createdAt: '', updatedAt: ''};
  component.currentUser = {id: 'usr_test'} as NonNullable<typeof component.currentUser>;
  component.assignedUserId = 'usr_test';
  component.selectedTeamIds = ['team_test'];
  component.availableTeams = [{id: 'team_test', name: 'Equipa', registrationNumber: 1, positionIndex: 1, position: 'Comercial'}];
  const methods = component as unknown as {
    buildContractPayload(): CreateRepsolContractRequest;
    applyDuplicateContractDraft(): void;
  };
  return {component, methods, destroy: () => injector.destroy()};
}

interface DetailHarness {
  campaigns: unknown[];
  editForm: {dataAssinatura: string; email: string};
  initializeEditForm(contract: Record<string, unknown>): void;
  mergeExternalContract(contract: Record<string, unknown>): void;
  buildPatchPayload(): UpdateRepsolContractRequest;
  formatDateOnly(value: string | null | undefined): string;
  canManageQualityControl(): boolean;
}
function detailHarness(dataAssinatura?: string | null) {
  const component = Object.create(RepsolContractDetail.prototype) as DetailHarness;
  component.campaigns = [];
  component.canManageQualityControl = () => false;
  component.initializeEditForm({estado: 'Pedido de Chamada', dataAssinatura});
  return component;
}

describe('Repsol — Data de assinatura', () => {
  afterEach(() => clearContractDuplicateDraft());

  it('sends an optional calendar date in both creation layouts', () => {
    const h = createHarness();
    try {
      for (const layout of ['light', 'pro'] as const) {
        h.component.contractLayout = layout;
        h.component.contractForm.dataAssinatura = '2026-11-25';
        expect(h.methods.buildContractPayload().dataAssinatura).toBe('2026-11-25');
        h.component.contractForm.dataAssinatura = '';
        expect(Object.hasOwn(h.methods.buildContractPayload(), 'dataAssinatura')).toBeFalse();
      }
    } finally { h.destroy(); }
  });

  it('preloads a duplicated ISO date in the date input and handles null', () => {
    const h = createHarness();
    try {
      for (const value of ['2026-11-25T00:00:00.000Z', null]) {
        storeContractDuplicateDraft('repsol', {id: 'rct_test', dataAssinatura: value});
        h.methods.applyDuplicateContractDraft();
        expect(h.component.contractForm.dataAssinatura).toBe(value ? '2026-11-25' : '');
      }
    } finally { h.destroy(); }
  });

  it('displays the stored date in Portuguese format and uses a dash for missing values', () => {
    const h = detailHarness('2026-11-25T00:00:00.000Z');
    expect(h.formatDateOnly('2026-11-25T00:00:00.000Z')).toBe('25/11/2026');
    expect(h.formatDateOnly(null)).toBe('-');
    expect(h.formatDateOnly(undefined)).toBe('-');
    expect(h.editForm.dataAssinatura).toBe('2026-11-25');
  });

  it('omits unchanged dates and sends only the updated signature date', () => {
    const h = detailHarness('2026-11-25T00:00:00.000Z');
    expect(h.buildPatchPayload()).toEqual({});
    h.editForm.dataAssinatura = '2026-11-26';
    expect(h.buildPatchPayload()).toEqual({dataAssinatura: '2026-11-26'});
  });

  it('sends null when explicitly clearing and omits already missing values', () => {
    const h = detailHarness('2026-11-25T00:00:00.000Z');
    h.editForm.dataAssinatura = '';
    expect(h.buildPatchPayload()).toEqual({dataAssinatura: null});
    for (const value of [undefined, null]) {
      const missing = detailHarness(value);
      expect(missing.editForm.dataAssinatura).toBe('');
      expect(missing.buildPatchPayload()).toEqual({});
      missing.editForm.dataAssinatura = '2026-11-25';
      expect(missing.buildPatchPayload()).toEqual({dataAssinatura: '2026-11-25'});
    }
  });

  it('refreshes an untouched date on external updates and preserves a local edit', () => {
    const h = detailHarness(null);
    h.mergeExternalContract({estado: 'Pedido de Chamada', dataAssinatura: '2026-11-25T00:00:00.000Z'});
    expect(h.editForm.dataAssinatura).toBe('2026-11-25');
    expect(h.buildPatchPayload()).toEqual({});
    h.editForm.dataAssinatura = '2026-11-26';
    h.mergeExternalContract({estado: 'Pedido de Chamada', dataAssinatura: '2026-11-27T00:00:00.000Z'});
    expect(h.editForm.dataAssinatura).toBe('2026-11-26');
    expect(h.buildPatchPayload()).toEqual({dataAssinatura: '2026-11-26'});
  });
});
