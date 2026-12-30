import { MAX_ACCENT_SEARCH_LENGTH } from './search-text';
import type { ContractFilterDateRange, ContractFilterNumberRange, ContractFilterDefinition, ContractFilterOperator, ContractFilterScalar, ContractFilterSelection, ContractFilterValue } from '../models/contract-filter.model';
import type { ContractTableCatalogue } from '../models/contract-table.model';
import type { ContractApiFilters } from './contract-kanban';
import { isContractFilterKey } from './contract-filter-transport';

export const CONTRACT_FILTER_VERSION = 2;
export const CONTRACT_FILTER_OPERATOR_LABELS: Readonly<Record<ContractFilterOperator, string>> = {
  eq: 'Igual a', ne: 'Diferente de', contains: 'Contém', in: 'Um dos valores selecionados',
  gt: 'Superior a', gte: 'Superior ou igual a', lt: 'Inferior a', lte: 'Inferior ou igual a',
};

export interface ContractFilterIssue {
  key: string;
  message: string;
}

export type ContractFilterCompilation =
  | { valid: true; filters: ContractApiFilters; activeCount: number }
  | { valid: false; issues: ContractFilterIssue[]; activeCount: number };

export function isContractFilterNumberRange(value: ContractFilterValue): value is ContractFilterNumberRange {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && 'kind' in value && value.kind === 'number-range';
}

function isDateRange(value: ContractFilterValue): value is ContractFilterDateRange {
  return value !== null && typeof value === 'object' && !Array.isArray(value) && !isContractFilterNumberRange(value);
}

export function hasContractFilterValue(value: ContractFilterValue): boolean {
  if (value === null || value === undefined) return false;
  if (typeof value === 'string') return !!value.trim();
  if (Array.isArray(value)) return value.length > 0;
  if (isContractFilterNumberRange(value)) return !!(value.min?.trim() || value.max?.trim());
  if (isDateRange(value)) return !!(value.from || value.to);
  return true; // false and zero are active values.
}

export function countContractFilterSelections(selections: readonly ContractFilterSelection[]): number {
  return selections.filter(s => hasContractFilterValue(s.value)).length;
}

export function clearContractFilterSelections(): ContractFilterSelection[] { return []; }

/** No inference from display-column metadata, even if a field is not visible. */
export function getContractFilterDefinitions(catalogue: ContractTableCatalogue): readonly ContractFilterDefinition[] {
  if (catalogue.filterVersion !== CONTRACT_FILTER_VERSION || !Array.isArray(catalogue.filters)) {
    throw new Error('Catálogo de filtros indisponível ou incompatível.');
  }
  const keys = new Set<string>();
  const apiKeys = new Set<string>();
  for (const definition of catalogue.filters) {
    if (!definition || typeof definition.key !== 'string' || !definition.key.trim() || keys.has(definition.key) ||
      ['__proto__', 'constructor', 'prototype'].includes(definition.key) ||
      typeof definition.label !== 'string' || typeof definition.group !== 'string' ||
      !isContractFilterKey(definition.filterKey) || apiKeys.has(definition.filterKey) ||
      !['string', 'number', 'boolean', 'date', 'enum', 'identifier'].includes(definition.type) ||
      !Array.isArray(definition.operators) || !definition.operators.length ||
      definition.operators.some(op => !Object.hasOwn(CONTRACT_FILTER_OPERATOR_LABELS, op)) ||
      !definition.operators.includes(definition.defaultOperator) ||
      (definition.options !== undefined && (!Array.isArray(definition.options) || definition.options.some(v => typeof v !== 'string')))) {
      throw new Error('Definição de filtro inválida no catálogo.');
    }
    keys.add(definition.key); apiKeys.add(definition.filterKey);
  }
  return catalogue.filters;
}

function assertOperator(field: ContractFilterDefinition, op: ContractFilterOperator): void {
  if (!field.operators.includes(op)) throw new Error(`O operador ${op} não está autorizado.`);
}

function isNif(field: ContractFilterDefinition): boolean {
  return field.type === 'identifier' && (field.key === 'nif' || field.filterKey === 'nif');
}

function scalar(field: ContractFilterDefinition, value: ContractFilterScalar, op: ContractFilterOperator): ContractFilterScalar {
  if (field.type === 'boolean') {
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    throw new Error('Selecione Sim ou Não.');
  }
  if (field.type === 'number') {
    if (op === 'contains') throw new Error('Uma quantidade numérica não admite pesquisa parcial.');
    if (typeof value !== 'number' && (typeof value !== 'string' || !/^[+-]?(?:(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d+)?|[.,]\d+)$/.test(value.trim()))) {
      throw new Error('Introduza um número válido.');
    }
    const n = typeof value === 'number' ? value : Number(value.trim().replace(/[ \u00a0\u202f]/g, '').replace(',', '.'));
    if (!Number.isFinite(n)) throw new Error('Introduza um número válido.');
    if (field.options?.length && !field.options.includes(String(value).trim()) && !field.options.includes(String(n))) throw new Error('Selecione um valor autorizado pelo catálogo.');
    // JSON/URL serialization can turn a valid decimal into scientific notation,
    // which the API deliberately does not accept as user-entered numeric text.
    return /e/i.test(String(n)) ? n.toLocaleString('en-US', {useGrouping:false, maximumSignificantDigits:21}) : n;
  }
  if (typeof value !== 'string' || !value.trim()) throw new Error('Introduza um valor válido.');
  const text = value.trim();
  if (text.length > MAX_ACCENT_SEARCH_LENGTH &&
      ((op === 'contains' && field.type !== 'identifier') ||
        (field.type === 'string' && /[a-z]/i.test(text.normalize('NFD'))))) {
    throw new Error(`A pesquisa de texto não pode exceder ${MAX_ACCENT_SEARCH_LENGTH} caracteres.`);
  }
  if ((field.digitsOnly || isNif(field)) && !/^\d+$/.test(text)) throw new Error('Introduza apenas algarismos.');
  if (isNif(field) && (text.length > 9 || (op !== 'contains' && text.length !== 9))) {
    throw new Error('O NIF deve ter nove algarismos para uma pesquisa exata, ou até nove para uma pesquisa parcial.');
  }
  if (field.options?.length && !field.options.includes(text)) throw new Error('Selecione um valor autorizado pelo catálogo.');
  return text;
}

/** Convert a Portuguese calendar midnight to an instant, independently of browser timezone. */
const lisbonParts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
function calendarDate(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 1000) throw new Error('Introduza uma data válida.');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error('Introduza uma data válida.');
  return date;
}
export function lisbonCalendarBoundary(value: string, nextDay = false): string {
  const day = calendarDate(value);
  if (nextDay) day.setUTCDate(day.getUTCDate() + 1);
  const target = day.getTime();
  let instant = target;
  for (let i = 0; i < 4; i++) {
    const p = Object.fromEntries(lisbonParts.formatToParts(new Date(instant)).map(part => [part.type, part.value]));
    const observed = Date.UTC(+p['year'], +p['month'] - 1, +p['day'], +p['hour'], +p['minute'], +p['second']);
    const correction = target - observed;
    if (!correction) return new Date(instant).toISOString();
    instant += correction;
  }
  throw new Error('Não foi possível determinar o limite da data.');
}

function dateEntries(field: ContractFilterDefinition, selection: ContractFilterSelection): [string, string][] {
  const value = selection.value;
  if (selection.operator) assertOperator(field, selection.operator);
  const range = isDateRange(value) ? value : typeof value === 'string' && (!selection.operator || selection.operator === 'eq') ? { from: value, to: value } : null;
  const entries: [string, string][] = [];
  const add = (op: ContractFilterOperator, day: string, next = false) => {
    assertOperator(field, op);
    entries.push([`${field.filterKey}__${op}`, lisbonCalendarBoundary(day, next)]);
  };
  if (range) {
    if (isDateRange(value) && selection.operator !== undefined) throw new Error('Selecione um intervalo sem operador individual.');
    if (range.from && range.to && range.from > range.to) throw new Error('A data inicial deve anteceder ou igualar a final.');
    if (range.from) add('gte', range.from);
    if (range.to) add('lt', range.to, true);
    return entries;
  }
  if (typeof value !== 'string' || !selection.operator) throw new Error('Introduza uma data ou intervalo válido.');
  assertOperator(field, selection.operator);
  // Comparisons have calendar-day semantics. Use exclusive next-day bounds for inclusive end dates.
  switch (selection.operator) {
    case 'gte': add('gte', value); break;
    case 'lt': add('lt', value); break;
    case 'gt': add('gte', value, true); break;
    case 'lte': add('lt', value, true); break;
    default: throw new Error('O operador não pode representar um dia do calendário.');
  }
  return entries;
}

function selectionEntries(field: ContractFilterDefinition, selection: ContractFilterSelection): [string, ContractApiFilters[string]][] {
  const value = selection.value;
  if (isContractFilterNumberRange(value)) {
    if (field.type !== 'number' || selection.operator !== undefined) throw new Error('Introduza um intervalo numérico válido.');
    const entries: [string, ContractApiFilters[string]][] = [];
    const min = value.min?.trim() ? scalar(field, value.min, 'gte') : undefined;
    const max = value.max?.trim() ? scalar(field, value.max, 'lte') : undefined;
    if (min !== undefined && max !== undefined && Number(min) > Number(max)) throw new Error('O mínimo não pode ser superior ao máximo.');
    if (min !== undefined) { assertOperator(field, 'gte'); entries.push([`${field.filterKey}__gte`, min]); }
    if (max !== undefined) { assertOperator(field, 'lte'); entries.push([`${field.filterKey}__lte`, max]); }
    return entries;
  }
  if (field.type === 'date') return dateEntries(field, selection);
  if (value === null || isDateRange(value)) throw new Error('Introduza um valor válido.');
  if (selection.operator) assertOperator(field, selection.operator);
  const values = Array.isArray(value) ? [...new Set(value as readonly ContractFilterScalar[])] : [value as ContractFilterScalar];
  let op = selection.operator ?? field.defaultOperator;
  if (Array.isArray(value) || (!selection.operator && field.type === 'enum')) {
    if (selection.operator === 'ne') op = 'ne';
    else if (!selection.operator || selection.operator === 'eq' || selection.operator === 'in') op = values.length > 1 || !field.operators.includes('eq') ? 'in' : 'eq';
    else throw new Error('Operador incompatível com a seleção.');
  }
  if (isNif(field) && values.length === 1 && typeof values[0] === 'string' && (!selection.operator || selection.operator === 'contains')) {
    op = values[0].trim().length === 9 ? 'eq' : 'contains';
  }
  assertOperator(field, op);
  if (values.length > 1 && op !== 'in' && op !== 'ne') throw new Error('Selecione apenas um valor para este operador.');
  const normalized = [...new Set(values.map(v => scalar(field, v, op)))];
  // Normalization can collapse multiple inputs to a single value (e.g. 'A,B' and ' A,B ').
  // Prefer authorized equality, since a single __in parameter containing a comma
  // is interpreted as a comma-separated scalar list by the API.
  if (op === 'in' && normalized.length === 1 && field.operators.includes('eq')) op = 'eq';
  const output = op === 'in' || (op === 'ne' && normalized.length > 1) ? normalized : normalized[0];
  if (op === 'in' && normalized.length === 1 && typeof normalized[0] === 'string' && normalized[0].includes(',')) {
    throw new Error('Uma seleção individual com vírgula requer o operador de igualdade.');
  }
  // A single repeated query parameter cannot be distinguished from a scalar list by all parsers.
  if (op === 'ne' && typeof output === 'string' && output.includes(',')) {
    throw new Error('Uma exclusão individual com vírgula não pode ser serializada sem ambiguidade.');
  }
  return [[`${field.filterKey}__${op}`, output]];
}

/** Atomic validation: an incompatible selection never yields a partially broadened query. */
export function compileContractFilters(catalogue: ContractTableCatalogue, selections: readonly ContractFilterSelection[]): ContractFilterCompilation {
  const activeCount = countContractFilterSelections(selections);
  let definitions: readonly ContractFilterDefinition[];
  try { definitions = getContractFilterDefinitions(catalogue); }
  catch (error) { return { valid: false, issues: [{ key: '', message: (error as Error).message }], activeCount }; }
  const byKey = new Map(definitions.map(field => [field.key, field]));
  const issues: ContractFilterIssue[] = [];
  const entries = new Map<string, ContractApiFilters[string]>();
  const selectedKeys = new Set<string>();
  for (const selection of selections) {
    if (!hasContractFilterValue(selection.value)) continue;
    try {
      const field = byKey.get(selection.key);
      if (!field) throw new Error('O filtro deixou de estar disponível para esta comercializadora.');
      if (selectedKeys.has(selection.key)) throw new Error('O filtro está repetido.');
      selectedKeys.add(selection.key);
      for (const [key, value] of selectionEntries(field, selection)) entries.set(key, value);
    } catch (error) { issues.push({ key: selection.key, message: (error as Error).message }); }
  }
  return issues.length ? { valid: false, issues, activeCount } : { valid: true, filters: Object.fromEntries(entries), activeCount };
}
