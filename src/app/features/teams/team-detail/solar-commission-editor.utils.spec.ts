import { validateSolarCommission, sameSolarCommission } from './solar-commission-editor.utils';

describe('Solar commission editor validation', () => {
  const tier = (minPanels: number, maxPanels: number | null, commission = 0) => ({ minPanels, maxPanels, commission });
  it('preserves zero, null, gaps and unsorted non-overlapping ranges', () => {
    const panelTiers = [tier(6, null), tier(3, 3, 220.01)];
    expect(validateSolarCommission(true, panelTiers, 0)).toEqual({ valid: true, config: { panelTiers, batteryCommission: 0 } });
    expect(validateSolarCommission(true, panelTiers, null)).toEqual({ valid: true, config: { panelTiers, batteryCommission: null } });
  });
  it('rejects overlaps including touching inclusive bounds and unlimited ranges', () => {
    for (const panelTiers of [[tier(3, 5), tier(5, 6)], [tier(6, null), tier(3, null)], [tier(3, 3), tier(3, 3)]]) {
      expect(validateSolarCommission(true, panelTiers, null).valid).toBe(false);
    }
  });
  it('rejects invalid limits and precision', () => {
    for (const item of [tier(0, 3), tier(1.5, 3), tier(5, 3), tier(3, 3, -1), tier(3, 3, 1.001), tier(3, 3, Infinity)]) {
      expect(validateSolarCommission(true, [item], null).valid).toBe(false);
    }
    for (const value of [-1, 0.001, Infinity, NaN]) expect(validateSolarCommission(true, [], value).valid).toBe(false);
    expect(validateSolarCommission(true, [{ minPanels: null, maxPanels: null, commission: null }], null).valid).toBe(false);
  });
  it('allows exactly 100 tiers and rejects 101', () => {
    const rows = Array.from({ length: 101 }, (_, i) => tier(i + 1, i + 1));
    expect(validateSolarCommission(true, rows.slice(0, 100), null).valid).toBe(true);
    expect(validateSolarCommission(true, rows, null).valid).toBe(false);
  });
  it('distinguishes removal and zero from unchanged values', () => {
    const config = { panelTiers: [tier(3, null)], batteryCommission: 0 };
    expect(validateSolarCommission(false, [], null)).toEqual({ valid: true, config: null });
    expect(sameSolarCommission(config, { ...config, panelTiers: [...config.panelTiers] })).toBe(true);
    expect(sameSolarCommission(config, { ...config, batteryCommission: null })).toBe(false);
    expect(sameSolarCommission(undefined, null)).toBe(true);
  });
});
