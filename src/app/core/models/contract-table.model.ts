import type { ContractFilterDefinition, ContractFilterOperator, ContractFilterType } from './contract-filter.model';
import type { ContractTableQuery, ContractTableResponse } from '../utils/contract-table';

export interface ContractTableCatalogue {
  provider: string;
  version: number;
  defaultColumns: string[];
  fields: ContractTableField[];
  /** Optional during migration; the v2 engine refuses a missing or unsupported catalogue. */
  filterVersion?: number;
  filters?: ContractFilterDefinition[];
}

export interface ContractTableField {
  key: string;
  label: string;
  group: string;
  type: 'string' | 'number' | 'boolean' | 'date' | 'enum';
  defaultVisible: boolean;
  filterable: boolean;
  sortable: boolean;
  filterKey?: string;
  filterType?: ContractFilterType;
  filterDigitsOnly?: boolean;
  filterOperators?: ContractFilterOperator[];
  defaultFilterOperator?: ContractFilterOperator;
  options?: string[];
  format?: 'identifier' | 'currency' | 'tariff-mode';
  source: 'stored' | 'summary';
}

export interface ContractTablePreference {
  provider: string;
  catalogueVersion: number;
  customized: boolean;
  columns: string[];
}

export interface ContractTablePreferencePatch {
  columns: string[];
}

/** A projection, not a complete contract. Technical fields are always returned. */
export interface ContractTableRow {
  id: string;
  estado: string;
  unassignedHistoricalUser?: boolean;
  numeroDocumentos?: number;
  temObservacoes?: boolean;
  temObservacoesInternas?: boolean;
  [key: string]: unknown;
}

export type ProjectedContractTableResponse = ContractTableResponse<ContractTableRow>;
export type ContractTableRowsQuery = Pick<ContractTableQuery, 'estado' | 'filters' | 'orderBy' | 'order'>;

export interface ContractTableRowsResponse {
  provider: string;
  contracts: ContractTableRow[];
  missingIds: string[];
}

export interface ContractTableInvalidatedEvent {
  provider: string;
  contractId: string;
  operation: 'refresh' | 'remove';
}
