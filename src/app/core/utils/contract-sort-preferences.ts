import { CONTRACT_COMPANY_IDS } from '../config/contract-company';
import type { ContractTableField } from '../models/contract-table.model';
import type { ClientContractProvider } from '../services/client';
import type { ContractTableSort } from './contract-table';

export type ContractSortPreferences = Partial<Record<ClientContractProvider, ContractTableSort>>;
export const DEFAULT_CONTRACT_SORT: Readonly<ContractTableSort> = { orderBy: 'updatedAt', order: 'desc' };

export function sameContractSort(a: ContractTableSort, b: ContractTableSort): boolean {
  return a.orderBy === b.orderBy && a.order === b.order;
}

/** Never trust arbitrary provider or path names from localStorage. Actual field
 * availability is revalidated against the existing authorized catalogue. */
export function normalizeContractSortPreferences(value: unknown): ContractSortPreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: ContractSortPreferences = {};
  for (const [provider, entry] of Object.entries(value)) {
    if (!Object.prototype.hasOwnProperty.call(CONTRACT_COMPANY_IDS, provider) ||
        !entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
    const sort = entry as Partial<ContractTableSort>;
    if (typeof sort.orderBy === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,79}$/.test(sort.orderBy) &&
        (sort.order === 'asc' || sort.order === 'desc')) {
      result[provider as ClientContractProvider] = { orderBy: sort.orderBy, order: sort.order };
    }
  }
  return result;
}

export function contractSortFields(fields: readonly ContractTableField[]): ContractTableField[] {
  return fields.filter(field => field.type === 'date' && field.sortable === true && field.source === 'stored')
    .sort((a, b) => Number(b.key === 'updatedAt') - Number(a.key === 'updatedAt') ||
      Number(b.key === 'createdAt') - Number(a.key === 'createdAt'));
}
