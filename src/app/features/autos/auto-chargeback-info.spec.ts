import { describe, expect, it } from 'vitest';
import {
  chargebackPeriodLabel, chargebackRuleLabel, chargebackSourceLabel,
  chargebackTooltip, hasChargebackInformation, providedChargebackInformation,
} from './auto-chargeback-info';

describe('Auto chargeback display', () => {
  it('keeps historical absence distinct from explicit none and not applicable', () => {
    expect(hasChargebackInformation({})).toBe(false);
    expect(chargebackSourceLabel(undefined)).toBe('Origem não registada');
    expect(chargebackPeriodLabel({})).toBe('—');
    expect(chargebackPeriodLabel({ chargebackSource: 'none', chargebackDays: null })).toBe('Não definido');
    expect(chargebackPeriodLabel({ chargebackSource: 'not-applicable' })).toBe('Não aplicável');
  });
  it('preserves 0 days and a singular day', () => {
    expect(chargebackPeriodLabel({ chargebackDays: 0 })).toBe('0 dias');
    expect(chargebackPeriodLabel({ chargebackDays: 1 })).toBe('1 dia');
    expect(chargebackPeriodLabel({ chargebackDays: 365 })).toBe('365 dias');
  });
  it('renders the typed matching rule without inventing field names', () => {
    expect(chargebackRuleLabel({ chargebackSource: 'contract-rule', chargebackRule: { field: 'debitoDireto', value: false } })).toBe('Débito Direto = Não');
    expect(chargebackRuleLabel({ chargebackSource: 'contract-rule', chargebackRule: { field: 'newField', value: 0 } })).toBe('newField = 0');
    expect(chargebackRuleLabel({ chargebackSource: 'campaign', chargebackRule: { field: 'newField', value: 0 } })).toBeNull();
  });
  it('uses the source received from the backend', () => {
    expect(chargebackSourceLabel('contract-rule')).toBe('Regra específica');
    expect(chargebackSourceLabel('campaign')).toBe('Campanha');
    expect(chargebackSourceLabel('company')).toBe('Comercializadora');
    expect(chargebackSourceLabel('none')).toBe('Não configurado');
    expect(chargebackSourceLabel('not-applicable')).toBe('Não aplicável');
    expect(chargebackTooltip({ chargebackDays: 365, chargebackSource: 'contract-rule', chargebackRule: { field: 'tipoSegmento', value: 'Condomínios' } })).toContain('Regra: Tipo Segmento = Condomínios');
  });
  it('merges only returned metadata, preserving explicit null and 0', () => {
    const previous = { chargebackDays: 365, chargebackSource: 'campaign' as const };
    expect({ ...previous, ...providedChargebackInformation({}) }).toEqual(previous);
    expect({ ...previous, ...providedChargebackInformation({ chargebackDays: null }) }).toEqual({ ...previous, chargebackDays: null });
    expect({ ...previous, ...providedChargebackInformation({ chargebackDays: 0 }) }).toEqual({ ...previous, chargebackDays: 0 });
  });
});
