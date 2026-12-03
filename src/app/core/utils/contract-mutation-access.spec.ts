import { hasScopedContractManagementAccess, canMutateContractByBusinessRule } from './contract-mutation-access';
import { canAccessInternalObservations } from './internal-observations-access';
import { hasSuperAdminContractDeleteAccess } from './contract-delete-access';

const user = { id: 'usr_JtUHUWXBwF', role: 'Comercial' };
const scopes = [
  ['portulogos-b2b', 'cmp_8rkornAQ4H'], ['edp', 'cmp_ijGIgzDUrA'],
  ['edp-solar', 'cmp_yH50RBtMbI'], ['ezu-b2b', 'cmp_cYTHohh7uo'],
  ['nossa-energia-b2b', 'cmp_s4mjPGw-gJ'], ['audax-b2b', 'cmp_r26ycsfqpu'],
  ['plenitude-b2b', 'cmp_KXGnjPcbx-'], ['endesa-b2b', 'cmp_4xFQ0RiwtJ'],
];

describe('scoped contract management', () => {
  for (const [provider, companyId] of scopes) {
    it(`allows the specified user for ${provider} only`, () => {
      const scope = { provider, companyId };
      expect(hasScopedContractManagementAccess(user.id, scope)).toBe(true);
      expect(hasScopedContractManagementAccess(user.id, { provider })).toBe(true);
      expect(hasScopedContractManagementAccess(user.id, { companyId })).toBe(true);
      expect(hasScopedContractManagementAccess('another-user', scope)).toBe(false);
      expect(canAccessInternalObservations(user, scope)).toBe(true);
      expect(canAccessInternalObservations({ id: 'another-user', role: 'Comercial' }, scope)).toBe(false);
    });
  }
  it('fails closed outside scope, without identity, and for mismatched identifiers', () => {
    for (const provider of ['repsol', 'portulogos', 'galp-solar', 'vodafone', 'toString', 'EDP']) {
      expect(hasScopedContractManagementAccess(user.id, { provider })).toBe(false);
      expect(canAccessInternalObservations(user, { provider })).toBe(false);
    }
    expect(hasScopedContractManagementAccess(user.id, undefined)).toBe(false);
    expect(hasScopedContractManagementAccess(user.id, { provider: 'edp', companyId: 'cmp_Q5MgNAInW6' })).toBe(false);
    expect(hasScopedContractManagementAccess(null, { provider: 'edp' })).toBe(false);
    expect(canAccessInternalObservations(user)).toBe(false);
  });
  it('preserves ordinary role and locked-state rules', () => {
    for (const role of ['Super Admin', 'DU - Backoffice']) {
      expect(canAccessInternalObservations({ role }, { provider: 'repsol' })).toBe(true);
    }
    expect(hasSuperAdminContractDeleteAccess(user)).toBe(false);
    expect(hasSuperAdminContractDeleteAccess({ role: 'Super Admin' })).toBe(true);
    for (const state of ['Ativo', 'Atribuído', 'Anulado', 'Cancelado', 'Baixa', 'Parcialmente Baixa']) {
      expect(canMutateContractByBusinessRule(state, false)).toBe(false);
      expect(canMutateContractByBusinessRule(state, true)).toBe(true);
    }
  });
});
