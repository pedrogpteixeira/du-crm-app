import type { AutoItem, SolarCommissionBreakdown } from '../../core/services/auto';

const currency = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });

export function solarMoneyLabel(value?: number | null): string {
  return typeof value === 'number' && Number.isFinite(value) ? currency.format(value) : '-';
}

export function solarPanelLabel(value?: number | null): string {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? String(value) : '-';
}

export function solarBatteryLabel(value?: boolean | null): string {
  return value === true ? 'Sim' : value === false ? 'Não' : '-';
}

export function solarCalculatedAmount(item: Pick<AutoItem, 'solarCommissionBreakdown'>): string {
  // The backend's breakdown total is not the signed settlement movement.
  // Historical records without a breakdown have no solar calculation to display.
  return solarMoneyLabel(item.solarCommissionBreakdown?.total);
}

export function solarTierLabel(tier: Pick<SolarCommissionBreakdown, 'minPanels' | 'maxPanels'>): string {
  const min = tier.minPanels;
  const max = tier.maxPanels;
  if (!Number.isSafeInteger(min) || min <= 0) return '-';
  if (max === null) return `${min}+ painéis`;
  if (!Number.isSafeInteger(max) || max < min) return '-';
  if (min === max) return `${min} ${min === 1 ? 'painel' : 'painéis'}`;
  return `${min}–${max} painéis`;
}
