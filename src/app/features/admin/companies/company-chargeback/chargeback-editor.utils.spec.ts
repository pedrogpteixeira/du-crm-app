import { describe, it, expect } from 'vitest';
import type {
  ChargebackFieldDefinition,
  ChargebackRule,
  CompanyChargebackConfig,
} from '../../../../core/models/chargeback.model';
import {
  chargebackPatch,
  validChargebackDays,
  validateChargebackRule,
} from './chargeback-editor.utils';

const fields: ChargebackFieldDefinition[] = [
  { field: 'boolean', label: 'Boolean', type: 'boolean' },
  { field: 'number', label: 'Number', type: 'number', options: [0, 10] },
  { field: 'text', label: 'Text', type: 'string' },
];
const first: ChargebackRule = { field: 'boolean', value: false, chargebackDays: 0 };
const second: ChargebackRule = { field: 'number', value: 0, chargebackDays: null };
const config: CompanyChargebackConfig = {
  companyId: 'test',
  provider: 'test',
  configurable: true,
  autosSupported: false,
  chargebackDays: 30,
  chargebackRules: [first, second],
  fields,
};

describe('Company chargeback editor', () => {
  it('accepts null and zero days but not negatives or fractions', () => {
    expect(validChargebackDays(null)).toBe(true);
    expect(validChargebackDays(0)).toBe(true);
    for (const invalid of [-1, 1.5, NaN, Infinity])
      expect(validChargebackDays(invalid)).toBe(false);
  });
  it('preserves false and zero as typed values', () => {
    expect(validateChargebackRule(first, fields, [])).toBeNull();
    expect(validateChargebackRule(second, fields, [])).toBeNull();
    expect(validateChargebackRule({ ...first, value: 'false' }, fields, [])).not.toBeNull();
    expect(validateChargebackRule({ ...second, value: '0' }, fields, [])).not.toBeNull();
  });
  it('rejects duplicate rules even when days differ', () => {
    expect(
      validateChargebackRule({ ...first, chargebackDays: null }, fields, [first]),
    ).not.toBeNull();
    expect(validateChargebackRule({ ...first, value: true }, fields, [first])).toBeNull();
  });
  it('rejects unavailable fields, invalid options and missing values', () => {
    expect(validateChargebackRule({ ...first, field: 'unknown' }, fields, [])).not.toBeNull();
    expect(validateChargebackRule({ ...second, value: 9 }, fields, [])).not.toBeNull();
    expect(validateChargebackRule({ ...first, value: null }, fields, [])).not.toBeNull();
    expect(
      validateChargebackRule({ field: 'text', value: '  ', chargebackDays: 0 }, fields, []),
    ).not.toBeNull();
  });
  it('omits unchanged properties and preserves null and zero in the PATCH', () => {
    expect(chargebackPatch(config, 30, [{ ...first }, { ...second }])).toEqual({});
    expect(chargebackPatch(config, null, [first, second])).toEqual({ chargebackDays: null });
    expect(chargebackPatch(config, 0, [first, second])).toEqual({ chargebackDays: 0 });
  });
  it('sends the complete ordered replacement and clears the last rule using []', () => {
    expect(chargebackPatch(config, 30, [second, first])).toEqual({
      chargebackRules: [second, first],
    });
    expect(chargebackPatch(config, null, [])).toEqual({
      chargebackDays: null,
      chargebackRules: [],
    });
  });
});
