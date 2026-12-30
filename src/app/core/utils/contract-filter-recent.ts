import type { ContractFilterDefinition, ContractFilterSelection } from '../models/contract-filter.model';
import type { ClientContractProvider } from '../services/client';
import { hasContractFilterValue } from './contract-filter-engine';
import { recentContractFilters } from './contract-filter-presentation';

/** Scoped to the authenticated user and provider. Never store filter values,
 * operators, names of clients or search results. */
function storageKey(userId: string, provider: ClientContractProvider): string {
  return 'crm:contract-recent-filters:v1:' + encodeURIComponent(userId) + ':' + provider;
}

export function loadRecentContractFilterKeys(
  userId: string, provider: ClientContractProvider,
  definitions: readonly ContractFilterDefinition[], fallback: readonly string[] = [],
): string[] {
  if (!userId) return [];
  let stored: unknown;
  try {
    const raw = globalThis.localStorage.getItem(storageKey(userId, provider));
    if (raw !== null) stored = JSON.parse(raw);
  } catch {
    // Storage may be disabled or corrupt. History is nonessential.
  }
  return recentContractFilters(definitions, Array.isArray(stored) ? stored : fallback).map(f => f.key);
}

/** Invoked only after an explicit valid application. Clearing/resetting criteria
 * does not delete the shortcut history. The last edited field is placed first. */
export function rememberRecentContractFilterKeys(
  userId: string, provider: ClientContractProvider,
  definitions: readonly ContractFilterDefinition[], applied: readonly ContractFilterSelection[],
  fallback: readonly string[] = [],
): string[] {
  if (!userId) return [];
  const previous = loadRecentContractFilterKeys(userId, provider, definitions, fallback);
  const used = applied.filter(selection => hasContractFilterValue(selection.value)).map(selection => selection.key).reverse();
  const next = recentContractFilters(definitions, [...used, ...previous]).map(f => f.key);
  if (next.length && (next.length !== previous.length || next.some((key, index) => key !== previous[index]))) {
    try {
      globalThis.localStorage.setItem(storageKey(userId, provider), JSON.stringify(next));
    } catch {
      // The page can still use the returned in-memory history.
    }
  }
  return next;
}
