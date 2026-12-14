import { Injector } from '@angular/core';
import { Router } from '@angular/router';
import { of, throwError } from 'rxjs';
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

import type { RepsolSvaForm } from '../../core/utils/repsol-sva';
import { repsolIdRegistoValidationError } from '../../core/utils/repsol-id-registo';
import { ContractBulkUpdateService } from '../../core/services/contract-bulk-update';
import { HttpClient } from '@angular/common/http';
import type { ContractBulkUpdatePreviewRequest } from '../../core/utils/contract-bulk-update';
import type { ContractTableCatalogue } from '../../core/models/contract-table.model';
import { compileContractFilters } from '../../core/utils/contract-filter-engine';
import { formatContractTableCell } from '../../core/utils/contract-table-projection';
import { buildContractFiltersParams } from '../../core/utils/contract-kanban';

const mockError = { status: 400, error: { code: 'TEST_ERROR' } };

function createHarness() {
  const createRequest = jasmine.createSpy().and.returnValue(throwError(() => mockError));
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
  editForm: RepsolSvaForm & { email: string; idRegisto: string };
  originalEditForm: RepsolSvaForm & { idRegisto: string };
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



describe('Repsol Broker ID Registo', () => {
  afterEach(() => clearContractDuplicateDraft());

  it('accepts empty and alphanumeric strings up to 64 characters without coercion', () => {
    for (const value of ['', '000AbC001', '0'.repeat(64)]) expect(repsolIdRegistoValidationError(value)).toBeNull();
    for (const value of [0, null, undefined, 'a'.repeat(65), 'A B', 'a-b', 'a\n']) expect(repsolIdRegistoValidationError(value)).not.toBeNull();
  });
  it('includes the exact optional ID in Light and Pro POST payloads', () => {
    const s = createHarness(); try {
      for (const layout of ['light', 'pro'] as const) {
        s.component.contractLayout = layout;
        s.component.contractForm.idRegisto = '000AbC';
        expect(s.methods.buildContractPayload().idRegisto).toBe('000AbC');
        s.component.contractForm.idRegisto = '';
        expect(s.methods.buildContractPayload().idRegisto).toBeUndefined();
      }
    } finally { s.destroy(); }
  });
  it('blocks invalid create values in the actual submit handler', () => {
    const s = createHarness(); try {
      s.component.contractForm.idRegisto = 'A'.repeat(65);
      s.component.createContract();
      expect(s.preflight).not.toHaveBeenCalled();
      expect(s.component.errorMessage).toContain('ID Registo');
      s.component.contractForm.idRegisto = '000AbC';
      s.component.createContract();
      expect(s.preflight).toHaveBeenCalledOnceWith(jasmine.objectContaining({idRegisto:'000AbC'}));
    } finally { s.destroy(); }
  });
  it('omits unchanged and historical values, preserves case changes and sends explicit empty PATCH', () => {
    const c = detailHarness({idRegisto:'000AbC'});
    expect(c.editForm.idRegisto).toBe('000AbC');
    expect(c.buildPatchPayload()).toEqual({});
    c.editForm.idRegisto = '000abc'; expect(c.buildPatchPayload()).toEqual({idRegisto:'000abc'});
    c.editForm.idRegisto = ''; expect(c.buildPatchPayload()).toEqual({idRegisto:''});
    const historical = detailHarness({});
    expect(historical.editForm.idRegisto).toBe('');
    expect(historical.buildPatchPayload()).toEqual({});
  });
  it('validates changed IDs in the real save handler and permits explicit clearing', () => {
    const initial = { estado:'Pedido de Chamada', id:'rep_test', idRegisto:'000AbC', telefone:912345678,
      tipoProduto:'Luz', cpe:'PT 0002 123456789012 AA', potencia:'6.9', cicloHorario:'Simples',
      campaign:{id:'camp_test',name:'Campanha'} };
    const c = detailHarness(initial);
    Object.defineProperty(c,'canEditContract',{value:true});
    const showError = jasmine.createSpy();
    const update = jasmine.createSpy().and.returnValue(throwError(()=>mockError));
    Object.assign(c,{contract:initial,contractId:initial.id,isEditing:true,selectedFiles:[],showError,
      repsolContractService:{updateRepsolContract:update},prepareOwnSocketSuppression:()=>{},clearOwnSocketSuppression:()=>{}});
    c.editForm.idRegisto = 'invalid ID'; c.saveChanges();
    expect(update).not.toHaveBeenCalled(); expect(showError).toHaveBeenCalledWith(jasmine.stringMatching('ID Registo'));
    c.editForm.idRegisto = ''; c.saveChanges();
    expect(update).toHaveBeenCalledOnceWith('rep_test',{idRegisto:''});
  });
  it('updates untouched IDs from sockets and preserves a local edit', () => {
    const c = detailHarness({idRegisto:'000AbC'});
    c.mergeExternalContract({estado:'Pedido de Chamada', idRegisto:'001X'});
    expect(c.editForm.idRegisto).toBe('001X'); expect(c.buildPatchPayload()).toEqual({});
    c.editForm.idRegisto = '002Y';
    c.mergeExternalContract({estado:'Pedido de Chamada',idRegisto:'003Z'});
    expect(c.buildPatchPayload()).toEqual({idRegisto:'002Y'});
  });
  it('clears only the Broker ID from a duplicate and from legacy session drafts', () => {
    const s = createHarness(); try {
      const original = {id:'rep_original',idRegisto:'000X',codigoRegistoCE:'064'};
      storeContractDuplicateDraft('repsol',original);
      const stored = JSON.parse(sessionStorage.getItem('certo:contract-duplicate-draft')!);
      expect(stored.contract.idRegisto).toBeUndefined();
      expect(original.idRegisto).toBe('000X');
      s.component.contractForm.idRegisto = 'old';
      s.methods.applyDuplicateContractDraft();
      expect(s.component.contractForm.idRegisto).toBe('');
      expect(s.component.contractForm.codigoRegistoCE).toBe('064');
      sessionStorage.setItem('certo:contract-duplicate-draft',JSON.stringify({provider:'repsol',contract:original,createdAt:Date.now()}));
      s.methods.applyDuplicateContractDraft();
      expect(s.component.contractForm.idRegisto).toBe('');
    } finally { s.destroy(); }
  });
  it('uses the existing v2 catalogue, filter operators and table formatting', () => {
    const field = {key:'idRegisto',label:'ID Registo',group:'Dados do contrato',type:'string',format:'identifier',filterable:true,sortable:false,defaultVisible:false,source:'stored'} as const;
    const catalogue: ContractTableCatalogue = {provider:'repsol',version:1,defaultColumns:[],fields:[field],filterVersion:2,filters:[{key:'idRegisto',filterKey:'idRegisto',label:'ID Registo',group:'Dados do contrato',type:'identifier',operators:['eq','ne','in','contains'],defaultOperator:'eq'}]};
    for (const operator of ['eq','ne','in','contains'] as const) {
      const value = operator === 'in' ? ['000AbC','00X'] : '000AbC';
      const result = compileContractFilters(catalogue,[{key:'idRegisto',operator,value}]);
      expect(result.valid).toBeTrue();
      if (result.valid) {
        expect(result.filters[`idRegisto__${operator}`]).toEqual(value);
        expect(buildContractFiltersParams(result.filters).getAll(`idRegisto__${operator}`)).toEqual(Array.isArray(value)?[value.join(",")]:[value]);
      }
    }
    expect(formatContractTableCell(field,{id:'rep_a',estado:'Ativo',idRegisto:'000AbC'})).toBe('000AbC');
    expect(formatContractTableCell(field,{id:'rep_a',estado:'Ativo'})).toBe('-');
    expect(compileContractFilters({...catalogue,provider:'galp-power-gas',filters:[]},[{key:'idRegisto',value:'000AbC'}]).valid).toBeFalse();
  });
  it('excludes the Broker ID from the Repsol bulk catalogue and rejects direct mutations', () => {
    const http = {get:jasmine.createSpy().and.returnValue(of({fields:[{key:'idRegisto'},{key:'sva'}]})),post:jasmine.createSpy().and.returnValue(of({}))};
    const injector = Injector.create({providers:[ContractBulkUpdateService,{provide:HttpClient,useValue:http}]});
    try {
      const service = injector.get(ContractBulkUpdateService);
      service.getFields('repsol').subscribe(response => expect(response.fields.map(f=>f.key)).toEqual(['sva']));
      service.getFields('galp-power-gas').subscribe(response => expect(response.fields.map(f=>f.key)).toEqual(['idRegisto','sva']));
      const payload: ContractBulkUpdatePreviewRequest = {mode:'filtered',filters:{idRegisto__eq:'000X'},changes:[{field:'idRegisto',operation:'set',value:'000Y'}]};
      const error = jasmine.createSpy();
      service.preview('repsol',payload).subscribe({error});
      service.execute('repsol',{...payload,idempotencyKey:'test'}).subscribe({error});
      expect(error).toHaveBeenCalledTimes(2);
      expect(http.post).not.toHaveBeenCalled();
      const permitted: ContractBulkUpdatePreviewRequest = {...payload,changes:[{field:'sva',operation:'set',value:true}]};
      service.preview('repsol',permitted).subscribe();
      expect(http.post.calls.mostRecent().args[1]).toEqual(permitted);
    } finally { injector.destroy(); }
  });
});
