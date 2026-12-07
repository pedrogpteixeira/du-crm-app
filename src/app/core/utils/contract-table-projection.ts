import { EMPTY, defer, expand, filter, reduce, take, type Observable } from 'rxjs';
import type { ContractTableField, ContractTableRow } from '../models/contract-table.model';
import { formatContractListDate } from './contract-kanban';
import type { ContractTableResponse } from './contract-table';

/** Reload the previously visible window using the server's own pagination. */
export function loadContractTableWindow<T extends { id: string }>(
  fetch: (offset: number) => Observable<ContractTableResponse<T>>,
  minimumCount: number,
): Observable<ContractTableResponse<T>> {
  return defer(() => {
    const received = new Set<string>();
    const getPage = (offset: number) => fetch(offset).pipe(take(1));
    return getPage(0).pipe(
      expand(page => {
        for (const row of page.contracts) received.add(row.id);
        return received.size < minimumCount && page.hasMore && page.nextOffset !== null && page.nextOffset > page.offset
          ? getPage(page.nextOffset) : EMPTY;
      }, 1),
      reduce((previous, page) => {
        const rows = new Map((previous?.contracts ?? []).map(row => [row.id, row]));
        for (const row of page.contracts) rows.set(row.id, row);
        return { ...page, contracts: [...rows.values()] };
      }, null as ContractTableResponse<T> | null),
      filter((value): value is ContractTableResponse<T> => value !== null),
    );
  });
}

const currency = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
const number = new Intl.NumberFormat('pt-PT', { maximumFractionDigits: 20 });

/** The authorized catalogue controls rendering; never stringify arbitrary objects. */
export function formatContractTableCell(field: ContractTableField, row: ContractTableRow): string {
  const value = row[field.key];
  if (field.key === 'user' && row.unassignedHistoricalUser === true) return 'Sem utilizador atribuído';
  if (field.format === 'tariff-mode' || field.key === 'indexed') {
    if (value === true) return 'Indexado';
    if (value === false || value === undefined) return 'Fixo';
    return '-';
  }
  if (value === undefined || value === null || value === '') return '-';
  if (field.format === 'identifier') return typeof value === 'string' || typeof value === 'number' ? String(value) : '-';
  if (field.format === 'currency') return typeof value === 'number' && Number.isFinite(value) ? currency.format(value) : '-';
  if (field.type === 'boolean') return typeof value === 'boolean' ? (value ? 'Sim' : 'Não') : '-';
  if (field.type === 'date') return typeof value === 'string' ? formatContractListDate(value, field.key === 'dataAgendamento') : '-';
  if (field.type === 'number') return typeof value === 'number' && Number.isFinite(value) ? number.format(value) : typeof value === 'string' ? value : '-';
  if (field.key === 'user' && typeof value === 'object' && 'name' in value && typeof value.name === 'string') return value.name || '-';
  return typeof value === 'string' || typeof value === 'number' ? String(value) : '-';
}

/** Shared sizing for customized grids; legacy grids keep their original CSS. */
export function contractTableColumnWidth(field: ContractTableField): number {
  if (field.key === 'nomeClienteEmpresa') return 210;
  if (field.key === 'nomeRegistoCE' || field.key === 'estado') return 190;
  if (field.key === 'nif') return 100;
  if (field.type === 'date') return field.key === 'dataAgendamento' ? 165 : 135;
  if (field.key === 'numeroDocumentos' || field.type === 'boolean') return 135;
  return Math.max(130, Math.min(280, field.label.length * 8 + 30));
}
export function contractTableGrid(fields: readonly ContractTableField[]): { columns: string; minWidth: number } {
  const widths = fields.map(contractTableColumnWidth);
  return { columns: widths.map(width => `minmax(${width}px, 1fr)`).join(' '),
    minWidth: 74 + widths.reduce((total, width) => total + width, 0) + Math.max(0, widths.length - 1) * 16 };
}

/** The backend always includes technical fields, even if the user hides them. */
export function contractTableLoadedFields(columns: readonly string[]): string[] {
  return [...new Set(['id', 'estado', ...columns])];
}

/** Promote only known, authorized list fields to a partial row, never a full contract. */
export function projectLegacyTableRow<T extends { id: string; estado: string }>(row: T, fields: readonly string[], preserveHistoricalAssignment = false): ContractTableRow {
  const projected: ContractTableRow = { id: row.id, estado: row.estado };
  for (const field of fields) {
    if (Object.prototype.hasOwnProperty.call(row, field)) {
      Object.defineProperty(projected, field, { value: row[field as keyof T], enumerable: true, writable: true, configurable: true });
    }
  }
  if (preserveHistoricalAssignment && 'unassignedHistoricalUser' in row && typeof row.unassignedHistoricalUser === 'boolean') {
    projected.unassignedHistoricalUser = row.unassignedHistoricalUser;
  }
  return projected;
}
