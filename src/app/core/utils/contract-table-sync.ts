import { concatMap, from, map, reduce, take, throwIfEmpty, type Observable } from 'rxjs';
import type { ContractTableRow, ContractTableRowsResponse } from '../models/contract-table.model';

export interface ContractTableSyncBatch {
  readonly revalidate: boolean;
  readonly reloadCatalogue: boolean;
  readonly ids: readonly string[];
}

/** One queue per table instance, not per event or per combination of fields.
 * A bounded debounce coalesces bursts without starving a long-running bulk update.
 */
export class ContractTableSyncQueue {
  private ids = new Set<string>();
  private full = false;
  private catalogue = false;
  private timer?: ReturnType<typeof setTimeout>;
  private deadline?: ReturnType<typeof setTimeout>;

  constructor(private readonly consume: (batch: ContractTableSyncBatch) => void,
    private readonly delay = 120, private readonly maxDelay = 400) {}

  get pending(): boolean { return this.timer !== undefined; }
  get authorizationPending(): boolean { return this.catalogue; }

  enqueue(id?: string, revalidate = false, reloadCatalogue = false): void {
    this.full ||= revalidate || reloadCatalogue;
    this.catalogue ||= reloadCatalogue;
    if (this.full) this.ids.clear();
    else if (id?.trim()) this.ids.add(id.trim());
    if (!this.full && !this.ids.size) return;
    if (this.timer !== undefined) clearTimeout(this.timer);
    else this.deadline = setTimeout(() => this.flush(), this.maxDelay);
    this.timer = setTimeout(() => this.flush(), this.delay);
  }

  clear(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    if (this.deadline !== undefined) clearTimeout(this.deadline);
    this.timer = this.deadline = undefined;
    this.ids.clear();
    this.full = this.catalogue = false;
  }

  private flush(): void {
    const batch = { revalidate: this.full, reloadCatalogue: this.catalogue, ids: [...this.ids] };
    this.clear();
    this.consume(batch);
  }
}

export interface ContractTableRowBatch {
  contracts: ContractTableRow[];
  missingIds: string[];
}

/** At most 100 unique IDs per request. Never accept rows outside the requested IDs.
 * A missing/omitted ID wins over a returned row (fail closed).
 */
export function readContractTableRows(ids: readonly string[],
  fetch: (ids: readonly string[]) => Observable<ContractTableRowsResponse>): Observable<ContractTableRowBatch> {
  const unique = [...new Set(ids)];
  const batches: string[][] = [];
  for (let i = 0; i < unique.length; i += 100) batches.push(unique.slice(i, i + 100));
  return from(batches).pipe(
    concatMap(batch => fetch(batch).pipe(take(1), throwIfEmpty(() => new Error('Leitura seletiva interrompida.')), map(response => {
      const requested = new Set(batch);
      const missing = new Set(response.missingIds.filter(id => requested.has(id)));
      const returned = new Map(response.contracts.filter(row => requested.has(row.id) && !missing.has(row.id)).map(row => [row.id, row]));
      for (const id of batch) if (!returned.has(id)) missing.add(id);
      return { contracts: [...returned.values()], missingIds: [...missing] };
    }))),
    reduce((result, part) => ({ contracts: [...result.contracts, ...part.contracts], missingIds: [...result.missingIds, ...part.missingIds] }),
      { contracts: [], missingIds: [] } as ContractTableRowBatch),
  );
}

function orderStamp(row: ContractTableRow): string | undefined {
  const value = row['updatedAt'];
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : undefined;
}

/** A refresh event does not promise that updatedAt or membership stayed unchanged.
 * Selective reads are safe only for known IDs without filters and where ordering
 * is immaterial (one total row) or can be checked against an authorized timestamp.
 * Do not request hidden/unauthorized timestamps to manufacture that guarantee.
 */
export function canReadContractTableRows(rows: readonly ContractTableRow[], ids: readonly string[],
  total: number, hasFilters: boolean, columns: readonly string[]): boolean {
  if (hasFilters || !ids.length) return false;
  const byId = new Map(rows.map(row => [row.id, row]));
  return ids.every(id => byId.has(id)) && ((total === 1 && rows.length === 1) ||
    (columns.includes('updatedAt') && ids.every(id => !!orderStamp(byId.get(id)!))));
}

export function contractTableRowsNeedRevalidation(previous: readonly ContractTableRow[], result: ContractTableRowBatch, total: number): boolean {
  if (result.missingIds.length) return true;
  const byId = new Map(previous.map(row => [row.id, row]));
  return result.contracts.some(row => {
    const old = byId.get(row.id);
    return !old || old.estado !== row.estado || (!(total === 1 && previous.length === 1) &&
      (!orderStamp(old) || orderStamp(old) !== orderStamp(row)));
  });
}
