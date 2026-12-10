import { HttpParams, type HttpParameterCodec } from '@angular/common/http';
import type { ContractApiFilters } from './contract-kanban';

const TECHNICAL_KEYS = new Set(['offset', 'limit', 'fields', 'ids', 'orderBy', 'order']);
const STATE_KEYS = ['estado', 'estado__eq', 'estado__in'];

export function isContractFilterKey(key: string): boolean {
  return typeof key === 'string' && /^[A-Za-z][A-Za-z0-9_.]*$/.test(key) && !key.includes('__') &&
    !TECHNICAL_KEYS.has(key) && !key.split('.').some(part => ['__proto__', 'constructor', 'prototype'].includes(part));
}

/** Shared transport shape. Explicit state overrides are used by Kanban column pagination. */
export function contractFilterPayload(filters: ContractApiFilters = {}, estado?: string | readonly string[]): ContractApiFilters {
  const states = (typeof estado === 'string' ? [estado] : estado ?? []).map(s => s.trim()).filter(Boolean);
  const entries = Object.entries(filters).filter(([key, value]) => {
    if (TECHNICAL_KEYS.has(key.split('__')[0]) || (states.length && STATE_KEYS.includes(key))) return false;
    if (value === undefined || value === null || (typeof value === 'string' && !value.trim())) return false;
    return !Array.isArray(value) || value.length > 0;
  });
  const result: ContractApiFilters = Object.fromEntries(entries.map(([key, value]) => [key, Array.isArray(value) ? [...value] : value]));
  if (states.length) {
    const unique = [...new Set(states)];
    result['estado'] = unique.length === 1 ? unique[0] : unique;
  }
  return result;
}

// Angular's default codec leaves commas unescaped. Encode literal commas and plus signs.
const filterCodec: HttpParameterCodec = {
  encodeKey: encodeURIComponent, encodeValue: encodeURIComponent,
  decodeKey: decodeURIComponent, decodeValue: decodeURIComponent,
};

export function buildContractFilterHttpParams(filters: ContractApiFilters = {}, estado?: string | readonly string[]): HttpParams {
  let params = new HttpParams({ encoder: filterCodec });
  for (const [key, value] of Object.entries(contractFilterPayload(filters, estado))) {
    if (Array.isArray(value)) {
      const values = value.map(String);
      // A repeated parameter preserves array members containing literal commas.
      // Keep the existing repeated-state format, too.
      if (key === 'estado' || values.some(v => v.includes(','))) {
        for (const item of values) params = params.append(key, item);
      } else {
        params = params.set(key, values.join(','));
      }
    } else {
      params = params.set(key, String(value));
    }
  }
  return params;
}
