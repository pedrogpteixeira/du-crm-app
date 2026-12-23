import { canCreateTicketForContractState, TICKET_CREATION_EXCEPTION_STATES } from './ticket-access';

describe('Ticket creation permissions', () => {
  const ordinaryRoles = ['Comercial', 'Admin', 'Equipa - Backoffice', 'DU - Coordenador', 'DU - Backoffice Extra', 'Super Admin - Comercial'];
  const otherStates = ['Pedido de Chamada', 'Ativo', 'Anulado', 'Documentos Enviados', 'Não Conformidade Outro', 'Pendente', undefined];

  it('only allows non-privileged active users to create tickets in the four exception states', () => {
    for (const role of ordinaryRoles) {
      for (const state of TICKET_CREATION_EXCEPTION_STATES) {
        expect(canCreateTicketForContractState({ active: true, role }, state)).toBe(true);
      }
      for (const state of otherStates) {
        expect(canCreateTicketForContractState({ active: true, role }, state)).toBe(false);
      }
    }
  });

  it('recognizes actual Super Admin positions and precisely DU - Backoffice', () => {
    for (const role of ['Super Admin', 'Manutenção CRM - Super Admin', ' DU - Backoffice ', 'du - backoffice']) {
      for (const state of [...TICKET_CREATION_EXCEPTION_STATES, ...otherStates]) {
        expect(canCreateTicketForContractState({ active: true, role }, state)).toBe(true);
      }
    }
    for (const role of ['Not Super Admin', 'Super Admin - Comercial', 'DU', 'Backoffice', 'DU - Backoffice Extra']) {
      expect(canCreateTicketForContractState({ active: true, role }, 'Pedido de Chamada')).toBe(false);
    }
  });

  it('denies inactive and missing users, even in an exception state', () => {
    expect(canCreateTicketForContractState({ active: false, role: 'Super Admin' }, 'Não Conformidade')).toBe(false);
    expect(canCreateTicketForContractState({ active: false, role: 'Comercial' }, 'Pendente Docs')).toBe(false);
    expect(canCreateTicketForContractState(null, 'Pendente Docs')).toBe(false);
  });

  it('recomputes permissions after the contract changes state', () => {
    const actor = { active: true, role: 'Comercial' };
    expect(canCreateTicketForContractState(actor, 'Não Conformidade Broker')).toBe(true);
    expect(canCreateTicketForContractState(actor, 'Documentos Enviados')).toBe(false);
  });
});
