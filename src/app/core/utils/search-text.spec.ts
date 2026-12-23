import { normalizeSearchText } from './search-text';
import { filterContractsBySearch } from './contract-list-search';
import { normalizeContractFilterText } from './contract-list-filters';

describe('Accent-insensitive searches', () => {
  it('folds Portuguese diacritics in either direction and handles decomposed input', () => {
    for (const [left, right] of [
      ['Luís', 'Luis'], ['João', 'JOAO'], ['Conceição', 'Conceicao'],
      ['São', 'SA\u0303O'], ['Álvaro', 'ALVARO'], ['LUI\u0301S', 'Luis'],
    ]) {
      expect(normalizeSearchText(left)).toBe(normalizeSearchText(right));
      expect(normalizeContractFilterText(left)).toBe(normalizeContractFilterText(right));
    }
  });

  it('supports all fields of local contract search without changing stored values', () => {
    const rows = [
      { nomeClienteEmpresa: 'Luís', campanha: 'Ação', detalhes: { morada: 'São João' } },
      { nomeClienteEmpresa: 'Luis', campanha: 'Acao', detalhes: { morada: 'Sao Joao' } },
      { nomeClienteEmpresa: 'Maria', campanha: 'Outras', detalhes: { morada: 'Porto' } },
    ];
    expect(filterContractsBySearch(rows, 'Luís')).toEqual(rows.slice(0, 2));
    expect(filterContractsBySearch(rows, 'acao "São João"')).toEqual(rows.slice(0, 2));
    expect(rows[0].nomeClienteEmpresa).toBe('Luís');
  });

  it('normalizes missing values safely and leaves punctuation and digits intact', () => {
    expect(normalizeSearchText(null)).toBe('');
    expect(normalizeSearchText(undefined)).toBe('');
    expect(normalizeSearchText('A+B, 123')).toBe('a+b, 123');
  });
});
