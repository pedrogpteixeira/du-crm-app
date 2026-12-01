import { getActiveDaysLines } from './auto-active-days';
import { AUTO_COLUMNS_BY_PROVIDER } from '../../../core/services/auto';

describe('Dias ativo nos Autos', () => {
  it('apresenta a coluna imediatamente após Estado em todas as comercializadoras', () => {
    for (const columns of Object.values(AUTO_COLUMNS_BY_PROVIDER)) {
      expect(columns.indexOf('state')).toBeGreaterThan(-1);
      expect(columns[columns.indexOf('state') + 1]).toBe('activeDays');
      expect(columns.filter(column => column === 'activeDays').length).toBe(1);
    }
  });

  it('apresenta Luz e Gás individuais sem rótulo redundante', () => {
    expect(getActiveDaysLines({ state: 'Baixa', tipoProduto: 'Luz', activeDays: { cpe: 90 } }))
      .toEqual([{ text: '90 dias', unavailable: false }]);
    expect(getActiveDaysLines({ state: 'Baixa', tipoProduto: 'Gás', activeDays: { cui: 127 } }))
      .toEqual([{ text: '127 dias', unavailable: false }]);
  });

  it('apresenta Dual em duas linhas na ordem Luz, Gás', () => {
    expect(getActiveDaysLines({ state: 'Baixa', tipoProduto: 'Luz + Gás', activeDays: { cpe: 90, cui: 75 } }))
      .toEqual([{ text: 'Luz: 90 dias', unavailable: false }, { text: 'Gás: 75 dias', unavailable: false }]);
  });

  it('identifica apenas o fornecimento devolvido numa baixa parcial', () => {
    expect(getActiveDaysLines({ state: 'Parcialmente Baixa', activeDays: { cpe: 90 } }))
      .toEqual([{ text: 'Luz: 90 dias', unavailable: false }]);
    expect(getActiveDaysLines({ state: 'Parcialmente Baixa', activeDays: { cui: 75 } }))
      .toEqual([{ text: 'Gás: 75 dias', unavailable: false }]);
  });

  it('não inventa uma linha de fornecimento ausente em Dual', () => {
    expect(getActiveDaysLines({ state: 'Baixa', tipoProduto: 'Luz + Gás', activeDays: { cui: 75 } }))
      .toEqual([{ text: 'Gás: 75 dias', unavailable: false }]);
  });

  it('distingue zero de null, inclusive numa baixa parcial', () => {
    expect(getActiveDaysLines({ state: 'Baixa', activeDays: { cpe: 0, cui: null } }))
      .toEqual([{ text: 'Luz: 0 dias', unavailable: false }, { text: 'Gás: -', unavailable: true }]);
    expect(getActiveDaysLines({ state: 'Parcialmente Baixa', activeDays: { cui: null } }))
      .toEqual([{ text: 'Gás: -', unavailable: true }]);
  });

  it('suporta dias genéricos, incluindo zero, sem duplicar os fornecimentos', () => {
    expect(getActiveDaysLines({ state: 'Baixa', activeDays: { contract: 0 } }))
      .toEqual([{ text: '0 dias', unavailable: false }]);
    expect(getActiveDaysLines({ state: 'Baixa', activeDays: { contract: 120, cpe: 90 } }))
      .toEqual([{ text: '90 dias', unavailable: false }]);
  });

  it('suporta históricos e dados insuficientes', () => {
    for (const activeDays of [undefined, null, {}, { contract: null }]) {
      expect(getActiveDaysLines({ state: 'Baixa', activeDays }))
        .toEqual([{ text: '-', unavailable: true }]);
    }
  });

  it('ignora dados de atividade nos restantes estados', () => {
    for (const state of ['Ativo', 'Anulado', 'Cancelado', undefined]) {
      expect(getActiveDaysLines({ state, activeDays: { cpe: 90 } }))
        .toEqual([{ text: '-', unavailable: false }]);
    }
  });
});
