import { PortulogosB2BContractDetail } from './portulogos-b2b-contract-detail/portulogos-b2b-contract-detail';
import { EdpPowerGasContractDetail } from './edp-power-gas-contract-detail/edp-power-gas-contract-detail';
import { EdpSolarContractDetail } from './edp-solar-contract-detail/edp-solar-contract-detail';
import { EzuB2BContractDetail } from './ezu-b2b-contract-detail/ezu-b2b-contract-detail';
import { NossaEnergiaB2BContractDetail } from './nossa-energia-b2b-contract-detail/nossa-energia-b2b-contract-detail';
import { AudaxB2BContractDetail } from './audax-b2b-contract-detail/audax-b2b-contract-detail';
import { PlenitudeB2BContractDetail } from './plenitude-b2b-contract-detail/plenitude-b2b-contract-detail';
import { EndesaB2BContractDetail } from './endesa-b2b-contract-detail/endesa-b2b-contract-detail';
import { RepsolContractDetail } from './repsol-contract-detail/repsol-contract-detail';
import { PortulogosContractDetail } from './portulogos-contract-detail/portulogos-contract-detail';
import { GalpPowerGasContractDetail } from './galp-power-gas-contract-detail/galp-power-gas-contract-detail';
import { GalpSolarContractDetail } from './galp-solar-contract-detail/galp-solar-contract-detail';
import { IberdrolaContractDetail } from './iberdrola-contract-detail/iberdrola-contract-detail';
import { IberdrolaSolarContractDetail } from './iberdrola-solar-contract-detail/iberdrola-solar-contract-detail';
import { YesEnergyContractDetail } from './yes-energy-contract-detail/yes-energy-contract-detail';
import { MeoEnergiasContractDetail } from './meo-energias-contract-detail/meo-energias-contract-detail';
import { VodafoneContractDetail } from './vodafone-contract-detail/vodafone-contract-detail';
import { WallboxContractDetail } from './wallbox-contract-detail/wallbox-contract-detail';
import { of } from 'rxjs';
import { NotificationService } from '../../core/services/notification';
import { ContractObservationMessagesService } from '../../core/services/contract-observation-messages';
import { ClientService } from '../../core/services/client';
import { ObservationsThread } from '../../shared/components/observations-thread/observations-thread';
import type { ObservationThreadMessage } from '../../shared/components/observations-thread/observation-thread-message';

const userId = 'usr_JtUHUWXBwF';
const lockedStates = ['Ativo', 'Atribuído', 'Anulado', 'Cancelado', 'Baixa', 'Parcialmente Baixa'];
const scoped: readonly [string, object, string][] = [
  ['portulogos-b2b', PortulogosB2BContractDetail.prototype, 'cmp_8rkornAQ4H'],
  ['edp-power-gas', EdpPowerGasContractDetail.prototype, 'cmp_ijGIgzDUrA'],
  ['edp-solar', EdpSolarContractDetail.prototype, 'cmp_yH50RBtMbI'],
  ['ezu-b2b', EzuB2BContractDetail.prototype, 'cmp_cYTHohh7uo'],
  ['nossa-energia-b2b', NossaEnergiaB2BContractDetail.prototype, 'cmp_s4mjPGw-gJ'],
  ['audax-b2b', AudaxB2BContractDetail.prototype, 'cmp_r26ycsfqpu'],
  ['plenitude-b2b', PlenitudeB2BContractDetail.prototype, 'cmp_KXGnjPcbx-'],
  ['endesa-b2b', EndesaB2BContractDetail.prototype, 'cmp_4xFQ0RiwtJ'],
];
const ordinary: readonly [string, object][] = [
  ['repsol', RepsolContractDetail.prototype],
  ['portulogos', PortulogosContractDetail.prototype],
  ['galp-power-gas', GalpPowerGasContractDetail.prototype],
  ['galp-solar', GalpSolarContractDetail.prototype],
  ['iberdrola', IberdrolaContractDetail.prototype],
  ['iberdrola-solar', IberdrolaSolarContractDetail.prototype],
  ['yes-energy', YesEnergyContractDetail.prototype],
  ['meo-energias', MeoEnergiasContractDetail.prototype],
  ['vodafone', VodafoneContractDetail.prototype],
  ['wallbox', WallboxContractDetail.prototype],
];

interface DetailHarness {
  contract: { id: string; companyId: string; estado: string; tipoProduto: string; isFollower: boolean };
  contractId: string;
  currentUserId: string;
  isSuperAdmin: boolean;
  isRequiredTeamMember: boolean;
  auth: { getCurrentUser: () => { id: string; role: string } };
  canEditContract: boolean;
  canDeleteContract: boolean;
  canAccessInternalObservations: boolean;
  canMutateContract: boolean;
  canDuplicateContract: boolean;
  startEditing(): void;
  requestDeleteContract(): void;
  isEditing: boolean;
  showDeleteContractConfirm: boolean;
}
function detail(prototype: object, companyId: string, id = userId, role = 'Comercial'): DetailHarness {
  const page = Object.create(prototype) as DetailHarness;
  page.auth = { getCurrentUser: () => ({ id, role }) };
  page.currentUserId = id;
  page.contractId = 'contract-test';
  page.contract = { id: page.contractId, companyId, estado: 'Ativo', tipoProduto: 'Luz', isFollower: true };
  page.isSuperAdmin = role.toLowerCase().includes('super admin') || role.toLowerCase().includes('du');
  page.isRequiredTeamMember = false;
  return page;
}

describe('Contract details — scoped management', () => {
  for (const [provider, prototype, companyId] of scoped) {
    it(`${provider}: permits editing, deletion and internal observations in locked states without changing ticket rules`, () => {
      const page = detail(prototype, companyId);
      for (const estado of lockedStates) {
        page.contract.estado = estado;
        expect(page.canEditContract).toBeTrue();
        expect(page.canDeleteContract).toBeTrue();
        expect(page.canAccessInternalObservations).toBeTrue();
        expect(page.canMutateContract).toBeFalse();
        if (estado !== 'Atribuído') expect(page.canDuplicateContract).toBeFalse();
      }
      page.requestDeleteContract();
      expect(page.showDeleteContractConfirm).toBeTrue();
    });
    it(`${provider}: denies the exception for another user, inaccessible contracts and mismatched companies`, () => {
      const other = detail(prototype, companyId, 'usr_other');
      expect(other.canEditContract).toBeFalse();
      expect(other.canDeleteContract).toBeFalse();
      expect(other.canAccessInternalObservations).toBeFalse();
      const page = detail(prototype, companyId);
      page.contract.isFollower = false;
      expect(page.canEditContract).toBeFalse();
      expect(page.canDeleteContract).toBeFalse();
      expect(page.canAccessInternalObservations).toBeFalse();
      page.contract.isFollower = true;
      page.contract.companyId = 'cmp_Q5MgNAInW6';
      expect(page.canEditContract).toBeFalse();
      expect(page.canDeleteContract).toBeFalse();
      expect(page.canAccessInternalObservations).toBeFalse();
    });
  }
  for (const [provider, prototype] of ordinary) {
    it(`${provider}: no longer grants global editing; preserves regular role rules`, () => {
      const page = detail(prototype, 'cmp_other');
      expect(page.canEditContract).toBeFalse();
      expect(page.canDeleteContract).toBeFalse();
      expect(page.canAccessInternalObservations).toBeFalse();
      const admin = detail(prototype, 'cmp_other', 'usr_admin', 'Super Admin');
      admin.isRequiredTeamMember = true;
      expect(admin.canEditContract).toBeTrue();
      expect(admin.canDeleteContract).toBeTrue();
      expect(admin.canAccessInternalObservations).toBeTrue();
    });
  }
});

describe('Scoped internal observations — HTTP, notifications and client projection', () => {
  it('only accepts internal observation notifications with authorized resource scope', () => {
    const service = Object.create(NotificationService.prototype) as {
      canDisplayNotification: (notification: { title: string; resource?: string; resourceId?: string }, user: { id: string; role: string }) => boolean;
    };
    const user = { id: userId, role: 'Comercial' };
    const notification = { title: 'Observação interna atualizada', resourceId: 'contract-test' };
    for (const provider of ['edp', 'edp-solar', 'portulogos-b2b', 'ezu-b2b', 'nossa-energia-b2b', 'audax-b2b', 'plenitude-b2b', 'endesa-b2b']) {
      expect(service.canDisplayNotification({ ...notification, resource: `contracts/${provider}` }, user)).toBeTrue();
    }
    expect(service.canDisplayNotification({ ...notification, resource: 'contracts/repsol' }, user)).toBeFalse();
    expect(service.canDisplayNotification(notification, user)).toBeFalse();
    expect(service.canDisplayNotification({ title: 'Observação interna atualizada', resource: 'contracts/edp' }, user)).toBeFalse();
    expect(service.canDisplayNotification({ ...notification, resource: 'contracts/repsol' }, { id: 'admin', role: 'DU - Backoffice' })).toBeTrue();
    expect(service.canDisplayNotification({ title: 'Outra notificação' }, user)).toBeTrue();
  });
  it('does not send unauthorized B2C internal read/write requests', () => {
    const calls: string[] = [];
    const request = (url: string) => { calls.push(url); return of({}); };
    const service = Object.assign(Object.create(ContractObservationMessagesService.prototype), {
      http: { get: request, post: request, patch: request, delete: request },
      auth: { getCurrentUser: () => ({ id: userId, role: 'Comercial' }) }, baseUrl: '/api/contracts/observation-messages',
    }) as ContractObservationMessagesService;
    let denied = 0;
    const error = (e: { status: number }) => { expect(e.status).toBe(403); denied++; };
    service.getMessages('repsol', 'contract-test', 'internal').subscribe({ error });
    service.createMessage('repsol', 'contract-test', 'internal', 'message').subscribe({ error });
    service.updateMessage('repsol', 'contract-test', 'internal', 'msg', 'message').subscribe({ error });
    service.deleteMessage('repsol', 'contract-test', 'internal', 'msg').subscribe({ error });
    expect(denied).toBe(4);
    expect(calls.length).toBe(0);
    service.getMessages('edp', 'contract-test', 'internal').subscribe();
    service.createMessage('edp', 'contract-test', 'internal', 'message').subscribe();
    service.updateMessage('edp', 'contract-test', 'internal', 'msg', 'message').subscribe();
    service.deleteMessage('edp', 'contract-test', 'internal', 'msg').subscribe();
    service.getMessages('repsol', 'contract-test', 'normal').subscribe();
    expect(calls.length).toBe(5);
  });
  it('filters internal observations separately for mixed B2B/B2C client contracts', () => {
    const contracts = [
      { id: 'a', provider: 'edp', companyId: 'cmp_ijGIgzDUrA', observacoesInternas: 'B2B internal' },
      { id: 'b', provider: 'repsol', companyId: 'cmp_other', observacoesInternas: 'B2C internal' },
      { id: 'c', provider: 'portulogos-b2b', companyId: 'cmp_8rkornAQ4H', observacoesInternas: 'restricted' },
    ];
    const service = Object.assign(Object.create(ClientService.prototype), {
      http: { get: () => of({ id: 'client', contracts }) },
      auth: { getCurrentUser: () => ({ id: userId, role: 'EDP', teams: [] }) }, apiUrl: '',
    }) as ClientService;
    service.getClientById('client').subscribe(client => {
      expect(client.contracts.length).toBe(2); // team restriction still enforced
      expect(client.contracts[0]['observacoesInternas']).toBe('B2B internal');
      expect(client.contracts[1]['observacoesInternas']).toBeUndefined();
    });
  });
});


describe('Internal messages — authorship and read denial', () => {
  it('keeps the author-only and one-hour rules, including for the scoped manager', () => {
    const thread = Object.assign(Object.create(ObservationsThread.prototype), {
      internal: true, internalReadDenied: false, currentUserId: userId,
    }) as ObservationsThread;
    const message: ObservationThreadMessage = {
      id: 'm', authorId: userId, authorName: 'Author', content: 'Message',
      createdAt: new Date(Date.now() - 10 * 60_000).toISOString(),
    };
    expect(thread.canManageMessage(message)).toBeTrue();
    expect(thread.canManageMessage({ ...message, authorId: 'other' })).toBeFalse();
    expect(thread.canManageMessage({ ...message, createdAt: new Date(Date.now() - 61 * 60_000).toISOString() })).toBeFalse();
    expect(thread.canManageMessage({ ...message, deleted: true })).toBeFalse();
  });
  it('hides both legacy and individual messages when internal reading is forbidden', () => {
    const thread = Object.assign(Object.create(ObservationsThread.prototype), {
      internal: true, internalReadDenied: false, legacyEntries: [{}], apiMessages: [{}],
      editingId: 'm', confirmingDeleteId: 'm', expiryTimer: null,
      draft: 'Message', canSubmit: true, provider: 'edp', contractId: 'c',
      apiSubmitting: false, isLoadingMessages: false,
    }) as ObservationsThread;
    (thread as unknown as { denyInternalRead(): void }).denyInternalRead();
    expect(thread.legacyEntries.length).toBe(0);
    expect(thread.apiMessages.length).toBe(0);
    expect(thread.editingId).toBeNull();
    expect(thread.confirmingDeleteId).toBeNull();
    expect(thread.canSend).toBeFalse();
  });
});
