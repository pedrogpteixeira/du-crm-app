import { HttpParams } from '@angular/common/http';

import { ContractApiFilters, buildContractFiltersParams } from './contract-kanban';

export interface ContractTableResponse<TContract> {
  total: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  nextOffset: number | null;
  orderBy: string;
  order: ContractTableOrder;
  contracts: TContract[];
}

export type ContractTableOrder = 'asc' | 'desc';

export interface ContractTableSort {
  orderBy: string;
  order: ContractTableOrder;
}

export interface ContractTableQuery {
  offset?: number;
  orderBy?: string;
  order?: ContractTableOrder;
  estado?: string | readonly string[];
  filters?: ContractApiFilters;
}

export function buildContractTableParams(query: ContractTableQuery = {}): HttpParams {
  let params = buildContractFiltersParams(query.filters, query.offset ?? 0, query.estado).delete('orderBy').delete('order');
  if (query.orderBy) params = params.set('orderBy', query.orderBy);
  if (query.order) params = params.set('order', query.order);
  return params;
}

/** Never merge pages fetched under a different server-applied ordering. */
export function assertContractTableOrder<T>(response: ContractTableResponse<T>, query: ContractTableQuery): ContractTableResponse<T> {
  if (response.orderBy !== (query.orderBy ?? 'updatedAt') || response.order !== (query.order ?? 'desc')) {
    throw new Error('A ordenação devolvida pela API não corresponde à consulta.');
  }
  return response;
}
