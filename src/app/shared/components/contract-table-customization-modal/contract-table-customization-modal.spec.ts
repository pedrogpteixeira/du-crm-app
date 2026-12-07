import { filterTableFields, moveTableColumn } from './contract-table-customization-modal';
import type { ContractTableField } from '../../../core/models/contract-table.model';
const fields: ContractTableField[] = ['Potência Contratada', 'Fatura Eletrónica', 'Nome do cliente'].map(label => ({ key: label, label, group: 'Dados', type: 'string', defaultVisible: true, filterable: true, sortable: false, source: 'stored' }));
describe('Contract table customization editor', () => {
  it('searches by label ignoring accents, case and whitespace', () => {
    expect(filterTableFields(fields, ' POTENCIA contratada ')).toEqual([fields[0]]);
    expect(filterTableFields(fields, 'eletronica')).toEqual([fields[1]]);
    expect(filterTableFields(fields, '  ')).toEqual(fields);
    expect(filterTableFields(fields, 'missing')).toEqual([]);
  });
  it('moves a column once without mutating the original array', () => {
    const columns = ['a', 'b', 'c'];
    expect(moveTableColumn(columns, 'a', 'c')).toEqual(['b', 'c', 'a']);
    expect(moveTableColumn(columns, 'c', 'a')).toEqual(['c', 'a', 'b']);
    expect(moveTableColumn(columns, 'a', 'a')).toEqual(columns);
    expect(moveTableColumn(columns, 'a', 'missing')).toEqual(columns);
    expect(columns).toEqual(['a', 'b', 'c']);
  });
});

import { ContractTableCustomizationModal } from './contract-table-customization-modal';
import type { ContractTableReadyState } from '../../../core/services/contract-table-state';
describe('Contract table editor selection and drag interactions', () => {
  const state: ContractTableReadyState = { status: 'ready', provider: 'repsol', catalogue: {
    provider: 'repsol', version: 1, fields, defaultColumns: [fields[0].key],
  }, preference: { provider: 'repsol', catalogueVersion: 1, customized: false, columns: [fields[0].key] },
    columns: fields.map(f => f.key), persistence: 'saved' };
  function editor() {
    const component = Object.create(ContractTableCustomizationModal.prototype) as ContractTableCustomizationModal;
    const setColumns = jasmine.createSpy('setColumns');
    Object.defineProperty(component, 'store', { value: { setColumns } });
    return { component, setColumns };
  }
  it('removes a group without removing the last data column', () => {
    const { component, setColumns } = editor();
    component.toggleGroup(state, 'Dados');
    expect(setColumns).toHaveBeenCalledOnceWith([fields[0].key]);
    setColumns.calls.reset();
    component.remove({ ...state, columns: [fields[0].key] }, fields[0].key);
    expect(setColumns).not.toHaveBeenCalled();
  });
  it('selects all authorized fields while keeping the selected order', () => {
    const { component, setColumns } = editor();
    component.selectAll({ ...state, columns: [fields[2].key] });
    expect(setColumns).toHaveBeenCalledOnceWith([fields[2].key, fields[0].key, fields[1].key]);
  });
  it('updates order only on drop, not on intermediate dragover', () => {
    const { component, setColumns } = editor();
    const event = { preventDefault: jasmine.createSpy(), dataTransfer: { setData: jasmine.createSpy(), dropEffect: '', effectAllowed: '' } } as unknown as DragEvent;
    component.dragStart(event, fields[0].key);
    component.dragOver(event, fields[1].key);
    component.dragOver(event, fields[2].key);
    expect(setColumns).not.toHaveBeenCalled();
    component.drop(event, state, fields[2].key);
    expect(setColumns).toHaveBeenCalledOnceWith([fields[1].key, fields[2].key, fields[0].key]);
    expect(component.draggedKey).toBeNull();
  });
});
