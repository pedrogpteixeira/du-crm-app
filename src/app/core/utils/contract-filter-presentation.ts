import type { ContractFilterDefinition, ContractFilterScalar, ContractFilterDateRange } from '../models/contract-filter.model';
import type { ContractFilterState } from '../services/contract-filter-state';
import type { ContractFilterOption } from './contract-list-filters';
import { CONTRACT_FILTER_OPERATOR_LABELS } from './contract-filter-engine';

/** Presentation-only request, consumed by the editor after rendering. */
export interface FilterEditorFocusRequest { key: string; handled?: boolean }
const quickKeys = [
  ['nomeClienteEmpresa', 'nomeCliente', 'nome'], ['nif'], ['estado'], ['teamId'], ['userId'], ['dataContrato'],
] as const;
export function quickContractFilters(definitions: readonly ContractFilterDefinition[]): ContractFilterDefinition[] {
  return quickKeys.flatMap(keys => {
    const field = definitions.find(f => (keys as readonly string[]).includes(f.filterKey) || (keys as readonly string[]).includes(f.key));
    return field ? [field] : [];
  }).filter((f, index, all) => all.findIndex(other => other.key === f.key) === index);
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
      return (field.filterKey === 'teamId' || field.filterKey === 'userId')
        ? entityOptions[field.filterKey]?.find(o => o.value === String(v))?.label ?? String(v) : String(v);
    };
    let display: string;
    if (Array.isArray(value)) display = value.map(scalar).join(', ');
    else if (typeof value === 'object') {
      const range = value as ContractFilterDateRange;
      display = range.from && range.to ? `${displayDay(range.from)} – ${displayDay(range.to)}` : range.from ? `Desde ${displayDay(range.from)}` : `Até ${displayDay(range.to)}`;
    } else display = field.type === 'date' ? displayDay(String(value)) : scalar(value);
    // Distinguish comparisons from equality without making chips technical.
    const op = field.type === 'date' ? selection.operator : field.operators.find(operator => Object.hasOwn(s.appliedValidation.valid ? s.appliedValidation.filters : {}, `${field.filterKey}__${operator}`));
    if (op && op !== 'eq' && op !== 'in') display = `${CONTRACT_FILTER_OPERATOR_LABELS[op]} ${display}`;
    return [{ key: field.key, label: tariff ? 'Tarifa' : field.label, value: display }];
  });
}
