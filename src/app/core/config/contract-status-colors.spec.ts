import { getContractStatusColor } from './contract-status-colors';

describe('Contract status palette', () => {
  it('uses the same red for all non-conformity variants', () => {
    for (const status of ['Não Conformidade', 'Não conformidade', 'Não Conformidade Broker', 'Não Conformidade Plataforma 3M']) {
      expect(getContractStatusColor(status)).toBe('#c52222');
    }
  });

  it('preserves pending documents, cancellation and active status colors', () => {
    expect(getContractStatusColor('Pendente Docs')).toBe('#b45309');
    expect(getContractStatusColor('Pendente')).toBe('#b45309');
    expect(getContractStatusColor('Cancelado')).toBe('#b91c1c');
    expect(getContractStatusColor('Ativo')).toBe('#15803d');
  });
});
