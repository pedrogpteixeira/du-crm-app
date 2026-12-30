import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Subscription } from 'rxjs';
import type { ContractFilterDefinition, ContractFilterSelection } from '../models/contract-filter.model';
import type { ContractTableCatalogue } from '../models/contract-table.model';
import { compileContractFilters, getContractFilterDefinitions, hasContractFilterValue, type ContractFilterCompilation } from '../utils/contract-filter-engine';
import type { ContractApiFilters } from '../utils/contract-kanban';
import type { ClientContractProvider } from './client';
import { ContractTableService, type ContractTableSession } from './contract-table';
import { loadRecentContractFilterKeys, rememberRecentContractFilterKeys } from '../utils/contract-filter-recent';

export type ValidFilters = Extract<ContractFilterCompilation, { valid: true }>;
export interface ContractFilterState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  provider?: ClientContractProvider;
  catalogue?: ContractTableCatalogue;
  definitions: readonly ContractFilterDefinition[];
  /** Local, authorized field shortcuts only (never selected values). */
  recentFilterKeys: readonly string[];
  draft: readonly ContractFilterSelection[];
  applied: readonly ContractFilterSelection[];
  validation: ContractFilterCompilation;
  appliedValidation: ContractFilterCompilation;
  notice?: string;
  /** A rejected or superseded applied query must not be used by reads or writes. */
  requiresApply: boolean;
}
const unavailable = (): ContractFilterCompilation => ({ valid: false, activeCount: 0, issues: [{ key: '', message: 'Catálogo de filtros indisponível.' }] });
const emptyState = (): ContractFilterState => ({ status: 'idle', definitions: [], recentFilterKeys: [], draft: [], applied: [], validation: unavailable(), appliedValidation: unavailable(), requiresApply: false });
export function isInvalidContractFilter(error: unknown): boolean {
  const response = error as { status?: number; error?: { code?: string; error?: string } } | null;
  return response?.status === 400 && (response.error?.code === 'INVALID_CONTRACT_FILTER' || response.error?.error === 'INVALID_CONTRACT_FILTER');
}

/** Shared filter editor surface; administrative reports can supply a local catalogue
 * without masquerading as a contract provider or making catalogue requests. */
export type ContractFilterEditorState = Pick<ContractFilterStateService,
  'snapshot' | 'state$' | 'setSelection' | 'remove' | 'clearDraft' | 'restoreAppliedDraft' | 'apply' | 'refresh'>;

/** Page-scoped: both views share the same selection; no global filter or catalogue cache. */
@Injectable()
export class ContractFilterStateService {
  private readonly api = inject(ContractTableService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly subject = new BehaviorSubject<ContractFilterState>(emptyState());
  readonly state$ = this.subject.asObservable();
  private request?: Subscription;
  private generation = 0;
  private session: ContractTableSession | null = null;
  private lastAppliedQuery: ContractApiFilters | undefined;

  constructor() {
    this.api.session$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(session => {
      if (this.session !== session) { this.session = session; this.clear(); }
    });
    this.destroyRef.onDestroy(() => { this.clear(); this.subject.complete(); });
  }
  get snapshot(): ContractFilterState { return this.subject.value; }
  /** Only a fully validated, explicitly accepted filter set may be sent to any endpoint. */
  get appliedQuery(): ValidFilters | null {
    const s = this.snapshot;
    return s.status === 'ready' && !s.requiresApply && s.appliedValidation.valid ? structuredClone(s.appliedValidation) : null;
  }

  /** Supply the page's already authorized catalogue to avoid fetching it twice. */
  load(provider: ClientContractProvider, catalogue?: ContractTableCatalogue, force = false): void {
    const s = this.snapshot;
    if (!force && !catalogue && s.provider === provider && (s.status === 'ready' || s.status === 'loading')) return;
    this.begin(provider, catalogue, s.provider !== undefined && s.provider !== provider);
  }
  refresh(notice?: string): void {
    const provider = this.snapshot.provider;
    if (provider) this.begin(provider, undefined, true, notice);
  }
  reject(error: unknown): boolean {
    if (!isInvalidContractFilter(error)) return false;
    const provider = this.snapshot.provider;
    if (provider && this.snapshot.status !== 'loading') this.refresh('A API rejeitou os filtros. Reveja a configuração e volte a aplicar.');
    return true;
  }
  /** The table is refreshing its own catalogue; keep selections but suspend all queries. */
  suspend(provider: ClientContractProvider, notice?: string, requireApply = false, failed = false): void {
    ++this.generation;
    this.request?.unsubscribe();
    this.request = undefined;
    const s = this.snapshot;
    this.subject.next({ ...s, provider, status: failed ? 'error' : 'loading', catalogue: undefined,
      definitions: [], recentFilterKeys: [], validation: unavailable(), appliedValidation: unavailable(),
      requiresApply: s.requiresApply || requireApply, notice: notice ?? s.notice });
  }
  setSelection(selection: ContractFilterSelection): void {
    const s = this.snapshot;
    if (s.status !== 'ready') return;
    if (!s.definitions.some(d => d.key === selection.key)) return;
    const next = s.draft.filter(item => item.key !== selection.key);
    if (hasContractFilterValue(selection.value)) next.push(structuredClone(selection));
    this.updateDraft(next);
  }
  remove(key: string): void { this.updateDraft(this.snapshot.draft.filter(item => item.key !== key)); }
  clearDraft(): void { this.updateDraft([]); }
  /** Discard only pending edits; never change the applied query or recovery guard. */
  restoreAppliedDraft(): void { this.updateDraft(structuredClone(this.snapshot.applied)); }
  apply(): ValidFilters | null {
    const s = this.snapshot;
    if (s.status !== 'ready' || !s.validation.valid) return null;
    const applied = structuredClone(s.draft);
    this.lastAppliedQuery = structuredClone(s.validation.filters);
    const recentFilterKeys = this.session?.userId && s.provider
      ? rememberRecentContractFilterKeys(this.session.userId, s.provider, s.definitions, applied, s.recentFilterKeys)
      : s.recentFilterKeys;
    this.subject.next({ ...s, applied, recentFilterKeys, appliedValidation: s.validation, requiresApply: false, notice: undefined });
    return structuredClone(s.validation);
  }
  clear(): void {
    ++this.generation;
    this.request?.unsubscribe();
    this.request = undefined;
    this.lastAppliedQuery = undefined;
    this.subject.next(emptyState());
  }
  private updateDraft(draft: readonly ContractFilterSelection[]): void {
    const s = this.snapshot;
    if (s.status !== 'ready' || !s.catalogue) return;
    this.subject.next({ ...s, draft, validation: compileContractFilters(s.catalogue, draft) });
  }
  private begin(provider: ClientContractProvider, catalogue?: ContractTableCatalogue, requireApply = false, notice?: string): void {
    if (!this.session) { this.clear(); return; }
    const userId = this.session.userId;
    const generation = ++this.generation;
    this.request?.unsubscribe();
    const previous = this.snapshot;
    const state: ContractFilterState = { ...previous, provider, status: 'loading', catalogue: undefined, definitions: [], recentFilterKeys: [], validation: unavailable(), appliedValidation: unavailable(), requiresApply: previous.requiresApply || requireApply, notice: notice ?? previous.notice };
    this.subject.next(state);
    const accept = (result: ContractTableCatalogue) => {
      if (generation !== this.generation) return;
      try {
        if (result.provider !== provider) throw new Error('Catálogo de comercializadora inesperado.');
        const definitions = getContractFilterDefinitions(result);
        const recentFilterKeys = loadRecentContractFilterKeys(userId, provider, definitions,
          previous.provider === provider ? previous.recentFilterKeys : []);
        const validation = compileContractFilters(result, state.draft);
        const appliedValidation = compileContractFilters(result, state.applied);
        const changedAppliedQuery = this.lastAppliedQuery !== undefined && appliedValidation.valid &&
          JSON.stringify(this.lastAppliedQuery) !== JSON.stringify(appliedValidation.filters);
        if (appliedValidation.valid && !changedAppliedQuery && !state.requiresApply) this.lastAppliedQuery = structuredClone(appliedValidation.filters);
        this.subject.next({ ...state, catalogue: result, definitions, recentFilterKeys, status: 'ready', validation, appliedValidation,
          requiresApply: state.requiresApply || !appliedValidation.valid || changedAppliedQuery,
          notice: changedAppliedQuery ? 'O catálogo alterou os filtros aplicados. Reveja a configuração.' : state.notice });
      } catch (error) { fail(error); }
    };
    const fail = (error: unknown) => {
      if (generation !== this.generation) return;
      this.subject.next({ ...state, status: 'error', notice: error instanceof Error ? error.message : 'Não foi possível carregar os filtros autorizados.' });
    };
    if (catalogue) accept(catalogue);
    else this.request = this.api.getCatalogue(provider).subscribe({ next: accept, error: fail });
  }
}
