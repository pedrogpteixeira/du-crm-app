import { CONTRACT_COMPANY_IDS } from '../../../core/config/contract-company';
import { getContractProviderName, getContractDetailRoute, getContractDetailRouteByProvider } from '../../../core/config/contract-detail-route';
import type { ClientContractProvider } from '../../../core/services/client';
import type { ChargebackItemInformation, ChargebackSource } from '../../../core/models/chargeback.model';
import type { TeamsInvalidationEvent } from '../../../core/services/socket';
import type { WalletMovement, WalletMovementType } from '../../../core/models/team-wallet.model';

export const WALLET_MOVEMENT_TYPES: ReadonlyArray<{ value: WalletMovementType; label: string }> = [
  { value: 'commission', label: 'Comissão' },
  { value: 'advance', label: 'Adiantamento' },
  { value: 'adjustment', label: 'Ajuste de comissão' },
  { value: 'chargeback', label: 'Chargeback' },
  { value: 'partial-chargeback', label: 'Chargeback parcial' },
  { value: 'payment', label: 'Pagamento à equipa' },
];

export function walletMovementLabel(type: WalletMovementType): string {
  return WALLET_MOVEMENT_TYPES.find(option => option.value === type)?.label ?? type;
}

export function walletProviderLabel(provider: string | null | undefined): string {
  if (!provider) return '-';
  if (provider === 'galp') return 'Galp Power & Gás (histórico)';
  if (provider === 'edp-power-gas') return 'EDP (histórico)';
  return Object.prototype.hasOwnProperty.call(CONTRACT_COMPANY_IDS, provider)
    ? getContractProviderName(provider as ClientContractProvider)
    : provider;
}

export function walletProviderOptions(observed: readonly string[]): { value: string; label: string }[] {
  return [...new Set([...Object.keys(CONTRACT_COMPANY_IDS), 'galp', 'edp-power-gas', ...observed.filter(Boolean)])]
    .map(value => ({ value, label: walletProviderLabel(value) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'pt-PT'));
}

const currency = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const dateTime = new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', dateStyle: 'short', timeStyle: 'short' });

export function walletMoney(value: number | null | undefined): string {
  return value == null ? '-' : currency.format(value);
}

export function walletDate(value: string | null): string {
  if (!value) return '-';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? dateTime.format(date) : '-';
}

/** Historical navigation does not depend on whether a provider supports new Autos. */
export function walletAutoRoute(item: WalletMovement): string[] | null {
  return item.autoId?.trim() ? ['/home/autos', item.autoId] : null;
}

export function walletContractRoute(item: WalletMovement): string[] | null {
  if (!item.contractId?.trim()) return null;
  const provider = item.provider === 'galp' ? 'galp-power-gas' : item.provider === 'edp-power-gas' ? 'edp' : item.provider;
  return getContractDetailRoute(item.companyId ?? '', item.contractId) ??
    (provider && Object.hasOwn(CONTRACT_COMPANY_IDS, provider)
      ? getContractDetailRouteByProvider(provider as ClientContractProvider, item.contractId) : null);
}

const CHARGEBACK_SOURCES: readonly ChargebackSource[] = ['contract-rule', 'campaign', 'company', 'none', 'not-applicable'];
export function walletChargebackInfo(item: WalletMovement): ChargebackItemInformation | null {
  if (item.chargebackDays === undefined && item.chargebackSource === undefined && !item.chargebackProration) return null;
  return {
    chargebackDays: item.chargebackDays,
    chargebackSource: CHARGEBACK_SOURCES.includes(item.chargebackSource as ChargebackSource) ? item.chargebackSource as ChargebackSource : undefined,
    chargebackProration: item.chargebackProration,
  };
}

export function walletDateSourceLabel(source: WalletMovement['dateSource']): string {
  switch (source) {
    case 'settledAt': return 'Data de liquidação';
    case 'finalizedAt': return 'Data de finalização';
    case 'walletAppliedAt': return 'Data de aplicação na wallet';
    case 'paidAt': return 'Data de pagamento';
    default: return 'Origem da data desconhecida';
  }
}

export function walletNeedsRefresh(event: TeamsInvalidationEvent): boolean {
  const reason = event?.reason?.trim().toLowerCase();
  // Legacy invalidations can omit the reason; refresh conservatively in that case.
  return !reason || reason === 'team:wallet-updated' || reason === 'team:wallet-payment-registered';
}
