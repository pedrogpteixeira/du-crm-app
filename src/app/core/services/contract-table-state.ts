import { HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, filter, forkJoin, map, skip, Subscription, switchMap, take } from 'rxjs';

import type { ContractTableCatalogue, ContractTablePreference } from '../models/contract-table.model';
import { effectiveContractTableColumns, sameContractTableColumns, validateContractTableColumns } from '../utils/contract-table-preferences';
import type { ClientContractProvider } from './client';
import { ContractTableService } from './contract-table';
import { ContractTablePreferenceWriter, type TablePreferenceIntent, type TablePreferenceWriteState } from './contract-table-preference-writer';

export type ContractTableReadyState = {
  status: 'ready';
  provider: ClientContractProvider;
  catalogue: ContractTableCatalogue;
  /** Effective (optimistic) preference; the writer serializes the server updates. */
  preference: ContractTablePreference;
  columns: readonly string[];
  persistence: 'saved' | 'pending' | 'saving' | 'error';
  persistenceError?: unknown;
  notice?: string;
};
export type ContractTableState =
  | { status: 'idle' }
  | { status: 'loading'; provider: ClientContractProvider }
  | { status: 'error'; provider: ClientContractProvider; error: unknown }
  | ContractTableReadyState;

/** Provide at table/page scope. The modal shares the parent instance. */
@Injectable()
export class ContractTableStateService {
  private readonly api = inject(ContractTableService);
  private readonly writer = inject(ContractTablePreferenceWriter);
  private readonly destroyRef = inject(DestroyRef);
  private readonly subject = new BehaviorSubject<ContractTableState>({ status: 'idle' });
  readonly state$ = this.subject.asObservable();
  private pending?: Subscription;
  private writes?: Subscription;
  private confirmed?: ContractTablePreference;
  private generation = 0;

  constructor() {
    this.api.session$.pipe(skip(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.clear());
    this.destroyRef.onDestroy(() => { this.clear(); this.subject.complete(); });
  }

  get snapshot(): ContractTableState { return this.subject.value; }

  load(provider: ClientContractProvider, notice?: string): void {
    const generation = ++this.generation;
    this.pending?.unsubscribe();
    this.writes?.unsubscribe();
    this.confirmed = undefined;
    this.subject.next({ status: 'loading', provider });
    // A write from a previous page must finish before reading the server preference.
    this.writer.flushPending(provider);
    this.pending = this.writer.observe(provider).pipe(
      filter(write => write.status !== 'pending' && write.status !== 'saving'), take(1),
      switchMap(write => forkJoin({ catalogue: this.api.getCatalogue(provider), preference: this.api.getPreference(provider) })
        .pipe(map(result => {
          const columns = effectiveContractTableColumns(result.catalogue, result.preference);
          validateContractTableColumns(result.catalogue, columns);
          return { ...result, columns, write };
        }))),
    ).subscribe({
      next: ({ catalogue, preference, columns, write }) => {
        if (generation !== this.generation) return;
        this.confirmed = preference;
        this.subject.next({ status: 'ready', provider, catalogue, preference,
          columns, persistence: 'saved', notice });
        // The page can synchronously initiate recovery while processing ready.
        // Do not install a writer subscription for the superseded generation.
        if (generation !== this.generation) return;
        // Recover a failed write only if its fields are still authorized under the fresh catalogue.
        if (write.status === 'error') {
          if (this.isPermissionError(write.error) || this.isInvalidColumns(write.error)) {
            this.writer.discard(provider);
          } else {
            try {
              if (write.intent.kind === 'save') validateContractTableColumns(catalogue, write.intent.columns);
            } catch {
              this.writer.discard(provider);
            }
          }
        }
        this.writes = this.writer.observe(provider).subscribe(event => {
          if (generation === this.generation && event !== write) this.applyWrite(event);
        });
        if (write.status === 'error' && !this.isPermissionError(write.error) && !this.isInvalidColumns(write.error)) {
          try {
            if (write.intent.kind === 'save') validateContractTableColumns(catalogue, write.intent.columns);
            this.applyWrite(write);
          } catch { /* The fresh catalogue no longer permits the failed selection. */ }
        }
      },
      error: error => {
        if (generation === this.generation) this.subject.next({ status: 'error', provider, error });
      },
    });
  }

  setColumns(columns: readonly string[]): void {
    const state = this.snapshot;
    if (state.status !== 'ready' || !this.confirmed) return;
    const next = validateContractTableColumns(state.catalogue, columns);
    if (sameContractTableColumns(next, state.columns)) return;
    this.writer.enqueue(state.provider, { kind: 'save', catalogue: state.catalogue, columns: next }, this.confirmed);
  }

  restore(): void {
    const state = this.snapshot;
    if (state.status !== 'ready' || !this.confirmed) return;
    this.writer.enqueue(state.provider, { kind: 'reset' }, this.confirmed);
  }

  flush(): void {
    const state = this.snapshot;
    if (state.status === 'ready') this.writer.flush(state.provider);
  }

  retry(): void {
    const state = this.snapshot;
    if (state.status !== 'ready' || state.persistence !== 'error' || !this.confirmed) return;
    // Use the current authorized catalogue, including after a page reload.
    const intent: TablePreferenceIntent = state.preference.customized
      ? { kind: 'save', catalogue: state.catalogue, columns: validateContractTableColumns(state.catalogue, state.columns) }
      : { kind: 'reset' };
    this.writer.enqueue(state.provider, intent, this.confirmed);
    this.writer.flush(state.provider);
  }

  /** Discard writes even if the table is temporarily idle during reauthorization. */
  discardPendingWrites(provider: ClientContractProvider): void { this.writer.discard(provider); }

  /** Permission invalidation is stronger than leaving the page: also discard queued writes. */
  invalidatePermissions(provider?: ClientContractProvider): void {
    const state = this.snapshot;
    const affectedProvider = provider ?? (state.status !== 'idle' ? state.provider : undefined);
    if (affectedProvider) this.writer.discard(affectedProvider);
    this.clear();
  }

  /** Invalidate visible data on permission changes; no previous catalogue is reused. */
  clear(): void {
    this.generation += 1;
    this.pending?.unsubscribe();
    this.writes?.unsubscribe();
    this.pending = this.writes = undefined;
    this.confirmed = undefined;
    this.subject.next({ status: 'idle' });
  }

  private applyWrite(write: TablePreferenceWriteState): void {
    const state = this.snapshot;
    if (state.status !== 'ready' || write.status === 'idle') return;
    if (write.status === 'saved') {
      if (write.preference.catalogueVersion !== state.catalogue.version) {
        this.load(state.provider, 'Os campos disponíveis foram atualizados.');
        return;
      }
      this.confirmed = write.preference;
      this.subject.next({ ...state, preference: write.preference,
        columns: effectiveContractTableColumns(state.catalogue, write.preference), persistence: 'saved', persistenceError: undefined });
      return;
    }
    if (write.status === 'error' && (this.isPermissionError(write.error) || this.isInvalidColumns(write.error))) {
      // Remove stale authorized fields immediately. Do not retry the same invalid payload.
      this.writer.discard(state.provider);
      if (this.isPermissionError(write.error)) {
        this.confirmed = undefined;
        this.subject.next({ status: 'error', provider: state.provider, error: write.error });
      } else {
        this.load(state.provider, 'Os campos disponíveis foram atualizados. Reveja a seleção.');
      }
      return;
    }
    const preference = this.intentPreference(state, write.intent);
    this.subject.next({ ...state, preference, columns: effectiveContractTableColumns(state.catalogue, preference),
      persistence: write.status, persistenceError: write.status === 'error' ? write.error : undefined });
  }

  private intentPreference(state: ContractTableReadyState, intent: TablePreferenceIntent): ContractTablePreference {
    return { provider: state.provider, catalogueVersion: state.catalogue.version,
      customized: intent.kind === 'save', columns: intent.kind === 'save' ? [...intent.columns] : [...state.catalogue.defaultColumns] };
  }
  private isPermissionError(error: unknown): boolean {
    return error instanceof HttpErrorResponse && (error.status === 401 || error.status === 403);
  }
  private isInvalidColumns(error: unknown): boolean {
    return error instanceof HttpErrorResponse && error.status === 400 &&
      (error.error?.code === 'INVALID_CONTRACT_TABLE_COLUMNS' || error.error?.error === 'INVALID_CONTRACT_TABLE_COLUMNS');
  }
}
