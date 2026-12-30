import type { ContractFilterDefinition, ContractFilterScalar, ContractFilterDateRange } from '../models/contract-filter.model';
import type { ContractFilterState } from '../services/contract-filter-state';
import type { ContractFilterOption } from './contract-list-filters';
import { CONTRACT_FILTER_OPERATOR_LABELS, isContractFilterNumberRange } from './contract-filter-engine';

/** Presentation-only request, consumed by the editor after rendering. */
export interface FilterEditorFocusRequest { key: string; handled?: boolean }
const quickKeys = ['nomeRegistoCE', 'codigoRegistoCE', 'cpe', 'cui', 'tipoProduto', 'nif'] as const;
const normalizedKey = (key: string) => key.toLowerCase();
export function quickContractFilters(definitions: readonly ContractFilterDefinition[]): ContractFilterDefinition[] {
  return quickKeys.flatMap(key => {
    const field = definitions.find(f => normalizedKey(f.key) === normalizedKey(key))
      ?? definitions.find(f => normalizedKey(f.filterKey) === normalizedKey(key));
    return field ? [field] : [];
  }).filter((f, index, all) => all.findIndex(other => other.key === f.key) === index);
}

export const MAX_RECENT_CONTRACT_FILTERS = 6;
/** Only currently authorized fields, most recent first. Fixed shortcuts are never duplicated. */
export function recentContractFilters(
  definitions: readonly ContractFilterDefinition[], keys: unknown,
): ContractFilterDefinition[] {
  if (!Array.isArray(keys)) return [];
  const quick = new Set(quickContractFilters(definitions).map(f => f.key));
  const fields = new Map(definitions.filter(f => !quick.has(f.key)).map(f => [f.key, f]));
  const recent: ContractFilterDefinition[] = [];
  const seen = new Set<string>();
  for (const key of keys) {
    if (typeof key !== 'string' || seen.has(key)) continue;
    const field = fields.get(key);
    if (!field) continue;
    seen.add(key);
    recent.push(field);
    if (recent.length === MAX_RECENT_CONTRACT_FILTERS) break;
  }
  return recent;
}
function displayDay(value?: string): string {
  return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value.split('-').reverse().join('/') : value ?? '';
}
export function appliedFilterChips(s: ContractFilterState, entityOptions: Readonly<Record<string, readonly ContractFilterOption[]>> = {}) {
  // Do not display stale or unauthorized values during catalogue recovery.
  if (s.status !== 'ready' || s.requiresApply || !s.appliedValidation.valid) return [];
  return s.applied.flatMap(selection => {
    const field = s.definitions.find(f => f.key === selection.key);
    if (!field) return [];
    const value = selection.value;
    if (value === null) return [];
    const tariff = field.filterKey === 'indexed' || field.key === 'indexed';
    const scalar = (v: ContractFilterScalar): string => {
      if (field.type === 'boolean' && (v === true || v === false || v === 'true' || v === 'false')) {
        const yes = v === true || v === 'true'; return tariff ? (yes ? 'Indexado' : 'Fixo') : (yes ? 'Sim' : 'Não');
      }
      return entityOptions[field.filterKey]?.find(o => o.value === String(v))?.label ?? String(v);
    };
    let display: string;
    if (Array.isArray(value)) display = value.map(scalar).join(', ');
    else if (isContractFilterNumberRange(value)) {
      display = value.min?.trim() && value.max?.trim() ? `${value.min} – ${value.max}` : value.min?.trim() ? `≥ ${value.min}` : `≤ ${value.max}`;
    } else if (typeof value === 'object') {
      const range = value as ContractFilterDateRange;
      display = range.from && range.to ? `${displayDay(range.from)} – ${displayDay(range.to)}` : range.from ? `Desde ${displayDay(range.from)}` : `Até ${displayDay(range.to)}`;
    } else display = field.type === 'date' ? displayDay(String(value)) : scalar(value);
    // Distinguish comparisons from equality without making chips technical.
    const op = field.type === 'date' ? selection.operator : field.operators.find(operator => Object.hasOwn(s.appliedValidation.valid ? s.appliedValidation.filters : {}, `${field.filterKey}__${operator}`));
    if (!isContractFilterNumberRange(value) && op && op !== 'eq' && op !== 'in') display = `${CONTRACT_FILTER_OPERATOR_LABELS[op]} ${display}`;
    return [{ key: field.key, label: tariff ? 'Tarifa' : field.label, value: display }];
  });
}
