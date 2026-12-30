export type ContractFilterOperator = 'eq' | 'ne' | 'contains' | 'in' | 'gt' | 'gte' | 'lt' | 'lte';
export type ContractFilterType = 'string' | 'number' | 'boolean' | 'date' | 'enum' | 'identifier';

export interface ContractFilterDefinition {
  key: string;
  label: string;
  group: string;
  filterKey: string;
  type: ContractFilterType;
  operators: ContractFilterOperator[];
  defaultOperator: ContractFilterOperator;
  digitsOnly?: boolean;
  options?: string[];
}

/** Calendar dates in Portugal. Both user-selected endpoints are inclusive. */
export interface ContractFilterDateRange {
  from?: string;
  to?: string;
}

/** Inclusive numeric limits; distinct from calendar dates. Either may be omitted. */
export interface ContractFilterNumberRange {
  kind: 'number-range';
  min?: string;
  max?: string;
}

export type ContractFilterScalar = string | number | boolean;
export type ContractFilterValue = ContractFilterScalar | readonly ContractFilterScalar[] | ContractFilterDateRange | ContractFilterNumberRange | null;

/** Uses the catalogue key, never a UI-generated API parameter. */
export interface ContractFilterSelection {
  key: string;
  operator?: ContractFilterOperator;
  value: ContractFilterValue;
}
