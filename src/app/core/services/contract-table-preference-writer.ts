import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Observable, skip, Subscription } from 'rxjs';
import type { ContractTableCatalogue, ContractTablePreference } from '../models/contract-table.model';
import { effectiveContractTableColumns, sameContractTableColumns } from '../utils/contract-table-preferences';
import type { ClientContractProvider } from './client';
import { ContractTableService } from './contract-table';

export type TablePreferenceIntent =
  | { kind: 'save'; catalogue: ContractTableCatalogue; columns: string[] }
  | { kind: 'reset' };
export type TablePreferenceWriteState =
  | { status: 'idle' }
  | { status: 'pending' | 'saving'; intent: TablePreferenceIntent }
  | { status: 'saved'; preference: ContractTablePreference }
  | { status: 'error'; intent: TablePreferenceIntent; error: unknown };
interface Queue {
  state: BehaviorSubject<TablePreferenceWriteState>;
  desired?: TablePreferenceIntent;
  baseline?: ContractTablePreference;
  timer?: ReturnType<typeof setTimeout>;
  request?: Subscription;
}

/** Serializes writes per provider. Survives closing the modal or navigating within the SPA.
 * Nothing is persisted locally; session changes cancel and discard all queues. */
@Injectable({ providedIn: 'root' })
export class ContractTablePreferenceWriter {
  private readonly api = inject(ContractTableService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly queues = new Map<ClientContractProvider, Queue>();
  private readonly debounceMs = 350;
  private unloadGuardActive = false;
  private readonly beforeUnload = (event: BeforeUnloadEvent): void => {
    event.preventDefault();
    event.returnValue = '';
  };

  constructor() {
    this.api.session$.pipe(skip(1), takeUntilDestroyed(this.destroyRef)).subscribe(() => this.clear());
    this.destroyRef.onDestroy(() => this.clear());
  }

  observe(provider: ClientContractProvider): Observable<TablePreferenceWriteState> {
    return this.queue(provider).state.asObservable();
  }

  enqueue(provider: ClientContractProvider, intent: TablePreferenceIntent, baseline: ContractTablePreference): void {
    const q = this.queue(provider);
    if (q.desired && q.state.value.status !== 'error' && q.desired.kind === intent.kind &&
        (intent.kind === 'reset' || (q.desired.kind === 'save' && sameContractTableColumns(q.desired.columns, intent.columns)))) return;
    if (!q.request && !q.desired) q.baseline = baseline;
    q.desired = intent.kind === 'save' ? { ...intent, columns: [...intent.columns] } : intent;
    this.cancelTimer(q);
    this.updateUnloadGuard();
    if (!q.request && this.matchesBaseline(q, q.desired)) {
      q.desired = undefined;
      this.updateUnloadGuard();
      q.state.next({ status: 'saved', preference: q.baseline! });
      return;
    }
    q.state.next({ status: q.request ? 'saving' : 'pending', intent: q.desired });
    if (!q.request) {
      if (intent.kind === 'reset') this.flush(provider);
      else q.timer = setTimeout(() => this.flush(provider), this.debounceMs);
    }
  }

  flushPending(provider: ClientContractProvider): void {
    if (this.queues.get(provider)?.state.value.status === 'pending') this.flush(provider);
  }

  flush(provider: ClientContractProvider): void {
    const q = this.queues.get(provider);
    if (!q) return;
    this.cancelTimer(q);
    if (q.request || !q.desired) return;
    const intent = q.desired;
    if (this.matchesBaseline(q, intent)) {
      q.desired = undefined;
      this.updateUnloadGuard();
      q.state.next({ status: 'saved', preference: q.baseline! });
      return;
    }
    const request = new Subscription();
    q.request = request;
    q.state.next({ status: 'saving', intent });
    if (this.queues.get(provider) !== q || q.request !== request) return;
    const operation = intent.kind === 'reset'
      ? this.api.resetPreference(provider)
      : this.api.savePreference(provider, intent.catalogue, intent.columns);
    let received = false;
    request.add(operation.subscribe({
      next: preference => {
        if (this.queues.get(provider) !== q || q.request !== request) return;
        received = true;
        q.baseline = preference;
      },
      error: error => {
        if (this.queues.get(provider) !== q || q.request !== request) return;
        q.request = undefined;
        // Never skip a retry after an ambiguous failure: the server may have applied the write.
        q.baseline = undefined;
        q.state.next({ status: 'error', intent: q.desired!, error });
      },
      complete: () => {
        if (this.queues.get(provider) !== q || q.request !== request) return;
        q.request = undefined;
        if (!received) {
          q.baseline = undefined;
          q.state.next({ status: 'error', intent: q.desired!, error: new Error('Gravação interrompida.') });
          return;
        }
        if (q.desired === intent) {
          q.desired = undefined;
          this.updateUnloadGuard();
          q.state.next({ status: 'saved', preference: q.baseline! });
        } else {
          // A newer intent arrived during the request. Do not emit the old layout.
          this.flush(provider);
        }
      },
    }));
  }

  discard(provider: ClientContractProvider): void {
    const q = this.queues.get(provider);
    if (!q) return;
    this.cancelTimer(q);
    const request = q.request;
    q.request = undefined;
    q.desired = undefined;
    q.baseline = undefined;
    request?.unsubscribe();
    this.updateUnloadGuard();
    q.state.next({ status: 'idle' });
  }

  private queue(provider: ClientContractProvider): Queue {
    let q = this.queues.get(provider);
    if (!q) {
      q = { state: new BehaviorSubject<TablePreferenceWriteState>({ status: 'idle' }) };
      this.queues.set(provider, q);
    }
    return q;
  }

  private matchesBaseline(q: Queue, intent: TablePreferenceIntent): boolean {
    if (!q.baseline) return false;
    // Reset is always DELETE when explicitly requested, even if the server is already at defaults.
    return intent.kind === 'save' && sameContractTableColumns(
      effectiveContractTableColumns(intent.catalogue, q.baseline), intent.columns);
  }

  private cancelTimer(q: Queue): void {
    if (q.timer !== undefined) clearTimeout(q.timer);
    q.timer = undefined;
  }

  private updateUnloadGuard(): void {
    if (typeof window === 'undefined') return;
    const needed = [...this.queues.values()].some(q => !!q.desired);
    if (needed === this.unloadGuardActive) return;
    this.unloadGuardActive = needed;
    if (needed) window.addEventListener('beforeunload', this.beforeUnload);
    else window.removeEventListener('beforeunload', this.beforeUnload);
  }

  private clear(): void {
    const queues = [...this.queues.values()];
    this.queues.clear();
    this.updateUnloadGuard();
    for (const q of queues) {
      this.cancelTimer(q);
      q.request?.unsubscribe();
      q.state.complete();
    }
  }
}
