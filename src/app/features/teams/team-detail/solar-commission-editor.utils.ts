import type { SolarCommissionConfig } from '../../../core/services/team-commission';

export const MAX_SOLAR_TIERS = 100;

export interface SolarTierDraft {
  minPanels: number | null;
  maxPanels: number | null;
  commission: number | null;
}

export type SolarEditorResult =
  | { valid: true; config: SolarCommissionConfig | null }
  | { valid: false; error: string };

function positiveInteger(value: number | null): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function validMoney(value: number | null): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 &&
    Number.isSafeInteger(Math.round(value * 100)) && Number(value.toFixed(2)) === value;
}

export function validateSolarCommission(
  enabled: boolean, tiers: readonly SolarTierDraft[], batteryCommission: number | null,
): SolarEditorResult {
  if (!enabled) return { valid: true, config: null };
  if (tiers.length > MAX_SOLAR_TIERS) return { valid: false, error: 'São permitidos no máximo 100 escalões.' };
  if (batteryCommission !== null && !validMoney(batteryCommission)) {
    return { valid: false, error: 'Introduz uma comissão adicional com bateria não negativa, com até duas casas decimais.' };
  }
  const panelTiers: SolarCommissionConfig['panelTiers'] = [];
  for (const [index, tier] of tiers.entries()) {
    const { minPanels, maxPanels, commission } = tier;
    if (!positiveInteger(minPanels) || (maxPanels !== null && (!positiveInteger(maxPanels) || maxPanels < minPanels))) {
      return { valid: false, error: `Escalão ${index + 1}: os limites devem ser inteiros positivos e o máximo não pode ser inferior ao mínimo.` };
    }
    if (!validMoney(commission)) {
      return { valid: false, error: `Escalão ${index + 1}: introduz uma comissão não negativa, com até duas casas decimais.` };
    }
    panelTiers.push({ minPanels, maxPanels, commission });
  }
  const sorted = [...panelTiers].sort((a, b) => a.minPanels - b.minPanels);
  for (let i = 1; i < sorted.length; i++) {
    const previous = sorted[i - 1];
    if (previous.maxPanels === null || sorted[i].minPanels <= previous.maxPanels) {
      return { valid: false, error: 'Os escalões de painéis não podem sobrepor-se.' };
    }
  }
  return { valid: true, config: { panelTiers, batteryCommission } };
}

export function sameSolarCommission(a: SolarCommissionConfig | null | undefined, b: SolarCommissionConfig | null | undefined): boolean {
  if (a == null || b == null) return a == null && b == null;
  return a.batteryCommission === b.batteryCommission && a.panelTiers.length === b.panelTiers.length &&
    a.panelTiers.every((tier, i) => tier.minPanels === b.panelTiers[i].minPanels &&
      tier.maxPanels === b.panelTiers[i].maxPanels && tier.commission === b.panelTiers[i].commission);
}
