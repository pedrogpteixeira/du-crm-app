import { canonicalContractState } from '../../../core/config/canonical-contract-state';
import { BehaviorSubject } from 'rxjs';
import type { ContractFilterDefinition, ContractFilterSelection } from '../../../core/models/contract-filter.model';
import type { ContractFilterEditorState, ContractFilterState, ValidFilters } from '../../../core/services/contract-filter-state';
import { hasContractFilterValue, type ContractFilterCompilation } from '../../../core/utils/contract-filter-engine';
import type { ContractFilterOption } from '../../../core/utils/contract-list-filters';
import type { ReentryCompany } from '../../../core/services/supply-point-reentry';

export const REENTRY_QUICK_KEYS = ['companyIds', 'type', 'statuses', 'nomeRegistoCE', 'codigoRegistoCE', 'identifier', 'nif'];
const storageKey = (userId: string) => 'crm:reentry-recent-filters:v1:' + encodeURIComponent(userId);
const empty: ValidFilters = {valid: true, activeCount: 0, filters: {}};
const field = (key: string, label: string, group: string, filterKey = key): ContractFilterDefinition =>
  ({key, label, group, filterKey, type: 'string', operators: ['contains'], defaultOperator: 'contains'});
const choice = (key: string, label: string, group: string, options: string[], multiple = false): ContractFilterDefinition =>
  ({key, label, group, filterKey: key, type: 'enum', options, operators: multiple ? ['in'] : ['eq'], defaultOperator: multiple ? 'in' : 'eq'});

export class ReentryFilterState implements ContractFilterEditorState {
  private readonly subject = new BehaviorSubject<ContractFilterState>({
    status: 'ready', definitions: [], recentFilterKeys: [], draft: [], applied: [],
    validation: empty, appliedValidation: empty, requiresApply: false,
  });
  readonly state$ = this.subject.asObservable();
  entityOptions: Record<string, ContractFilterOption[]> = {};
  constructor(private readonly userId = '') { this.setCompanies([]); }
  get snapshot() { return this.subject.value; }
  setCompanies(companies: readonly ReentryCompany[]): void {
    this.entityOptions = {
      companyIds: companies.map(c => ({value:c.id, label:c.name + (c.active ? '' : ' (Inativa)')})),
      source: [{value:'deactivation', label:'Baixa'}, {value:'activation', label:'Ativação'}],
      recent: ['7','30','90'].map(value => ({value, label:'Últimos ' + value + ' dias'})),
    };
    const definitions = [
      choice('companyIds', 'Comercializadora', 'Contrato', companies.map(c => c.id), true),
      choice('statuses', 'Estado do contrato', 'Contrato', [...new Set(companies.flatMap(c => c.statuses.map(canonicalContractState)))].sort((a,b) => a.localeCompare(b,'pt')), true),
      field('nomeRegistoCE', 'Nome Registo CE', 'Contrato', 'team'),
      field('codigoRegistoCE', 'Código Registo CE', 'Contrato', 'registrationCode'),
      field('clientName', 'Cliente / Empresa', 'Cliente'),
      {...field('nif', 'NIF', 'Cliente'), type: 'identifier' as const, digitsOnly: true},
      field('identifier', 'CPE / CUI', 'Fornecimento'),
      choice('type', 'Tipo de ponto', 'Fornecimento', ['CPE','CUI']),
      choice('source', 'Origem da referência', 'Elegibilidade', ['deactivation','activation']),
      choice('recent', 'Prazo cumprido', 'Elegibilidade', ['7','30','90']),
      field('search', 'Pesquisa geral', 'Cliente'),
    ];
    let recent: unknown = this.snapshot.recentFilterKeys;
    if (this.userId) try { recent = JSON.parse(localStorage.getItem(storageKey(this.userId)) ?? 'null') ?? recent; } catch {}
    const recentFilterKeys = Array.isArray(recent) ? [...new Set(recent.filter(k => typeof k === 'string' && definitions.some(f => f.key === k)))].slice(0,6) : [];
    const s = this.snapshot;
    this.subject.next({...s, definitions, recentFilterKeys, validation: this.compile(s.draft, definitions), appliedValidation: this.compile(s.applied, definitions)});
  }
  refresh(): void { /* The page already provides the catalogue in its list response. */ }
  setSelection(selection: ContractFilterSelection): void {
    const next = this.snapshot.draft.filter(s => s.key !== selection.key);
    if (hasContractFilterValue(selection.value)) next.push(structuredClone(selection));
    this.update(next);
  }
  remove(key: string): void { this.update(this.snapshot.draft.filter(s => s.key !== key)); }
  clearDraft(): void { this.update([]); }
  restoreAppliedDraft(): void { this.update(structuredClone(this.snapshot.applied)); }
  apply(): ValidFilters | null {
    const s = this.snapshot;
    if (!s.validation.valid) return null;
    const applied = structuredClone(s.draft);
    const recentFilterKeys = [...new Set([...applied.map(f => f.key).reverse(), ...s.recentFilterKeys])]
      .filter(key => !REENTRY_QUICK_KEYS.includes(key)).slice(0,6);
    if (this.userId && recentFilterKeys.length) try { localStorage.setItem(storageKey(this.userId), JSON.stringify(recentFilterKeys)); } catch {}
    this.subject.next({...s, applied, appliedValidation: s.validation, recentFilterKeys});
    return structuredClone(s.validation);
  }
  private update(draft: readonly ContractFilterSelection[]): void {
    const s = this.snapshot;
    this.subject.next({...s, draft, validation: this.compile(draft, s.definitions)});
  }
  private compile(selections: readonly ContractFilterSelection[], defs: readonly ContractFilterDefinition[]): ContractFilterCompilation {
    const filters: ValidFilters['filters'] = {};
    const issues: {key:string;message:string}[] = [];
    for (const selection of selections) {
      const f = defs.find(d => d.key === selection.key);
      const invalid = (message: string) => issues.push({key:selection.key,message});
      if (!f) { invalid('Campo indisponível.'); continue; }
      if (!hasContractFilterValue(selection.value)) continue;
      const v = selection.value;
      if (f.operators.includes('in')) {
        if (!Array.isArray(v) || !v.length || v.length > 100 || v.some(x => typeof x !== 'string' || !x.trim() || x.length > 100)) invalid('Seleção inválida.');
        else filters[f.filterKey] = [...new Set(v.map(x => f.key === 'statuses' ? canonicalContractState(String(x).trim()) : String(x).trim()))];
      } else if (typeof v !== 'string' || v.trim().length > 100) invalid('Introduz um valor até 100 caracteres.');
      else if (f.options && !f.options.includes(v)) invalid('Seleciona uma opção válida.');
      else if (f.key === 'nif' && !/^\d{1,9}$/.test(v)) invalid('Introduz até 9 algarismos.');
      else filters[f.filterKey] = v.trim();
    }
    return issues.length ? {valid:false, issues, activeCount:selections.length} : {valid:true, filters, activeCount:selections.length};
  }
}
