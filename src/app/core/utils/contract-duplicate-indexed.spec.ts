import type { ClientContractProvider } from '../services/client';
import { applyContractDuplicateDraft, clearContractDuplicateDraft, storeContractDuplicateDraft } from './contract-duplicate';

const indexedProviders: ClientContractProvider[] = [
  'repsol', 'galp-power-gas', 'iberdrola', 'yes-energy', 'meo-energias', 'edp',
  'portulogos', 'portulogos-b2b', 'ezu-b2b', 'nossa-energia-b2b', 'audax-b2b',
  'plenitude-b2b', 'endesa-b2b',
];

describe('Contract duplication — tariff modality', () => {
  afterEach(() => clearContractDuplicateDraft());

  for (const provider of indexedProviders) {
    it(`preserves explicit true and false for ${provider}`, () => {
      for (const indexed of [true, false]) {
        const form = { indexed: !indexed, tipoProduto: 'Luz' };
        storeContractDuplicateDraft(provider, { indexed, tipoProduto: 'Luz' });
        expect(applyContractDuplicateDraft(provider, form)).not.toBeNull();
        expect(form.indexed).toBe(indexed);
      }
    });

    it(`defaults legacy contracts to fixed for ${provider} without interpreting the campaign`, () => {
      const form = { indexed: true, tipoProduto: 'Luz', campanha: '' };
      storeContractDuplicateDraft(provider, { tipoProduto: 'Luz', campanha: 'Campanha Indexada' });
      expect(applyContractDuplicateDraft(provider, form)).not.toBeNull();
      expect(form.indexed).toBeFalse();
      expect(form.campanha).toBe('Campanha Indexada');
    });
  }

  it('does not convert invalid non-boolean values to indexed', () => {
    for (const indexed of ['true', 'false', 1, 0, null]) {
      const form = { indexed: true };
      storeContractDuplicateDraft('repsol', { indexed });
      applyContractDuplicateDraft('repsol', form);
      expect(form.indexed).toBeFalse();
    }
  });

  it('does not add indexed to a form without the field', () => {
    const form = { tipoProduto: 'Luz' };
    storeContractDuplicateDraft('vodafone', { tipoProduto: 'Luz', indexed: true });
    applyContractDuplicateDraft('vodafone', form);
    expect(Object.hasOwn(form, 'indexed')).toBeFalse();
  });

  it('preserves the historical MEO prohibition on duplicating gas contracts', () => {
    storeContractDuplicateDraft('meo-energias', { tipoProduto: 'Gás', indexed: true });
    expect(applyContractDuplicateDraft('meo-energias', { indexed: false })).toBeNull();
  });
});
