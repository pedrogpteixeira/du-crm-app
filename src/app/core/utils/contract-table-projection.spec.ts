import { of, Subject } from 'rxjs';
import type { ContractTableField } from '../models/contract-table.model';
import { contractTableGrid, formatContractTableCell, loadContractTableWindow } from './contract-table-projection';
import type { ContractTableResponse } from './contract-table';

const field = (key: string, type: ContractTableField['type'], format?: ContractTableField['format']): ContractTableField => ({
  key, type, format, label: key, group: 'Dados', defaultVisible: false, filterable: false, sortable: false, source: 'stored',
});
const row = { id: 'rep_1', estado: 'Ativo', nif: '001234567', indexed: false, numeroDocumentos: 0, temObservacoes: false };
const page = (offset: number, ids: string[], nextOffset: number | null): ContractTableResponse<{ id: string }> => ({
  total: 4, limit: 2, offset, nextOffset, hasMore: nextOffset !== null, orderBy: 'updatedAt', order: 'desc', contracts: ids.map(id => ({ id })),
});

describe('Shared projected table rendering and pagination', () => {
  it('preserves false, zero and identifiers with leading zeros', () => {
    expect(formatContractTableCell(field('indexed', 'boolean', 'tariff-mode'), row)).toBe('Fixo');
    expect(formatContractTableCell(field('numeroDocumentos', 'number'), row)).toBe('0');
    expect(formatContractTableCell(field('temObservacoes', 'boolean'), row)).toBe('Não');
    expect(formatContractTableCell(field('nif', 'string', 'identifier'), row)).toBe('001234567');
  });
  it('distinguishes legacy fixed tariff, indexed, and unavailable values', () => {
    const tariff = field('indexed', 'boolean', 'tariff-mode');
    expect(formatContractTableCell(tariff, { id: 'x', estado: 'Ativo' })).toBe('Fixo');
    expect(formatContractTableCell(tariff, { ...row, indexed: true })).toBe('Indexado');
    expect(formatContractTableCell(tariff, { ...row, indexed: null })).toBe('-');
    expect(formatContractTableCell(field('email', 'string'), row)).toBe('-');
  });
  it('does not expose arbitrary nested objects and preserves historical user label', () => {
    expect(formatContractTableCell(field('email', 'string'), { ...row, email: { secret: 'private' } })).toBe('-');
    expect(formatContractTableCell(field('user', 'string'), { ...row, unassignedHistoricalUser: true })).toBe('Sem utilizador atribuído');
    expect(formatContractTableCell(field('user', 'string'), { ...row, user: { name: 'Ana' } })).toBe('Ana');
  });
  it('uses the existing date format and monetary format', () => {
    expect(formatContractTableCell(field('dataContrato', 'date'), { ...row, dataContrato: '2026-12-04' })).toBe('04/12/2026');
    expect(formatContractTableCell(field('amount', 'number', 'currency'), { ...row, amount: 0 })).toContain('0,00');
  });
  it('builds ordered column tracks and widths', () => {
    const grid = contractTableGrid([field('nif','string'), field('estado','enum')]);
    expect(grid.columns).toBe('minmax(100px, 1fr) minmax(190px, 1fr)');
    expect(grid.minWidth).toBeGreaterThan(290);
  });
  it('reloads a previously visible window and uses nextOffset from the server', () => {
    const offsets: number[] = [];
    loadContractTableWindow(offset => { offsets.push(offset); return of(offset === 0 ? page(0,['a','b'],2) : page(2,['c','d'],null)); }, 4)
      .subscribe(result => { expect(result.contracts.map(row => row.id)).toEqual(['a','b','c','d']); expect(result.hasMore).toBeFalse(); });
    expect(offsets).toEqual([0,2]);
  });
  it('stops at the first page when there is no previous window to reload', () => {
    const fetch = jasmine.createSpy().and.returnValue(of(page(0,['a','b'],2)));
    loadContractTableWindow(fetch,0).subscribe(result => expect(result.nextOffset).toBe(2));
    expect(fetch).toHaveBeenCalledOnceWith(0);
  });
  it('cancels the pending page on unsubscribe', () => {
    const pending = new Subject<ContractTableResponse<{ id: string }>>();
    const next = jasmine.createSpy();
    const sub = loadContractTableWindow(() => pending, 4).subscribe(next);
    sub.unsubscribe(); pending.next(page(0,['a','b'],2)); pending.complete();
    expect(next).not.toHaveBeenCalled();
  });
});
