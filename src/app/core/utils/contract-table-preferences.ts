import type { ContractTableCatalogue, ContractTablePreference } from '../models/contract-table.model';

/** Preserve order; never add a field not present in the authorized catalogue. */
export function authorizedContractTableColumns(
  catalogue: ContractTableCatalogue,
  columns: readonly string[],
): string[] {
  const allowed = new Set(catalogue.fields.map(field => field.key));
  return [...new Set(columns.filter(key => allowed.has(key)))];
}

/** Resolve the authorized selection; fall back locally only when no selected field remains. */
export function effectiveContractTableColumns(
  catalogue: ContractTableCatalogue,
  preference: ContractTablePreference,
): string[] {
  if (preference.provider !== catalogue.provider) {
    throw new Error('A preferência e o catálogo pertencem a comercializadoras diferentes.');
  }
  const selected = authorizedContractTableColumns(
    catalogue,
    preference.customized ? preference.columns : catalogue.defaultColumns,
  );
  if (selected.length) return selected;
  // Permission changes can remove every previously selected field. Recover a
  // usable authorized layout locally, without silently writing a preference.
  const defaults = authorizedContractTableColumns(catalogue, catalogue.defaultColumns);
  return defaults.length ? defaults : catalogue.fields.slice(0, 1).map(field => field.key);
}

export function validateContractTableColumns(
  catalogue: ContractTableCatalogue,
  columns: readonly string[],
): string[] {
  const authorized = authorizedContractTableColumns(catalogue, columns);
  if (!columns.length || authorized.length !== columns.length ||
      columns.some(key => !key.trim() || key.includes(','))) {
    throw new RangeError('Selecione pelo menos uma coluna autorizada, sem duplicados.');
  }
  return authorized;
}

export function sameContractTableColumns(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((key, index) => key === b[index]);
}

/** Only adding a field outside the loaded projection requires more contract data. */
export function contractTableNeedsProjection(
  loadedFields: readonly string[],
  requestedFields: readonly string[],
): boolean {
  const loaded = new Set(loadedFields);
  return requestedFields.some(key => !loaded.has(key));
}
