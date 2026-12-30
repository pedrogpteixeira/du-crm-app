import { canChooseContractCreationState, contractCreationStateError, contractCreationStateFields, resolveContractCreationState } from './contract-creation-state';

describe('contract creation state', () => {
  const states = ['Pedido de Chamada', 'Ativo'] as const;
  const backoffice = { active: true, role: 'DU - Backoffice' };
  const admin = { active: true, role: 'DU - Super Admin' };
  it('allows only the active authorized profiles', () => {
    expect(canChooseContractCreationState(backoffice)).toBeTrue();
    expect(canChooseContractCreationState(admin)).toBeTrue();
    expect(canChooseContractCreationState({ active: true, role: 'Super Admin' })).toBeTrue();
    for (const role of ['DU - Comercial', 'Other - Backoffice', 'Super Admin - Comercial', 'DU - Admin']) {
      expect(canChooseContractCreationState({ active: true, role })).toBeFalse();
      expect(resolveContractCreationState(states, 'Ativo', { active: true, role })).toBe(states[0]);
    }
    expect(canChooseContractCreationState({ ...backoffice, active: false })).toBeFalse();
    expect(resolveContractCreationState(states, 'Ativo', admin)).toBe('Ativo');
  });
  it('validates advanced states with existing lifecycle rules', () => {
    expect(contractCreationStateError('repsol', 'Atribuído', {}, '', '')).toContain('Registo');
    expect(contractCreationStateError('repsol', 'Ativo', { tipoProduto: 'Luz' }, '', '')).toContain('Ativação');
    expect(contractCreationStateError('repsol', 'Ativo', { tipoProduto: 'Luz', dataAtivacaoCPE: '2026-12-01' }, '', '')).toBeNull();
    expect(contractCreationStateError('repsol', 'Anulado', {}, '', '')).toContain('motivo');
    expect(contractCreationStateError('repsol', 'Anulado', {}, 'Outras', '')).toContain('Descreva');
  });
  it('includes only applicable dates and cancellation detail', () => {
    expect(contractCreationStateFields('repsol', 'Ativo', {
      tipoProduto: 'Luz', dataContrato: '2026-12-01', dataAtivacaoCPE: '2026-12-02', dataAtivacaoCUI: '2026-12-03'
    }, 'Outras', 'not applicable')).toEqual({ dataContrato: '2026-12-01', dataAtivacaoCPE: '2026-12-02' });
    expect(contractCreationStateFields('repsol', 'Anulado', {}, 'Outras', '  motivo  ')).toEqual({ motivoAnulacao: 'Outras', motivoAnulacaoOutras: 'motivo' });
  });
});
