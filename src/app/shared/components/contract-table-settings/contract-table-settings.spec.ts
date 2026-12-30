import { ElementRef } from '@angular/core';
import type { ContractTableField } from '../../../core/models/contract-table.model';
import { ContractTableSettings } from './contract-table-settings';

const dateField: ContractTableField = {
  key: 'dataContrato', label: 'Data do contrato', group: 'Datas',
  type: 'date', defaultVisible: true, filterable: true, sortable: true, source: 'stored',
};

function setup() {
  const component = new ContractTableSettings();
  const panel = { matches: jasmine.createSpy().and.returnValue(true), hidePopover: jasmine.createSpy() };
  const trigger = { focus: jasmine.createSpy() };
  const sortControl = { open: jasmine.createSpy() };
  // No DOM is necessary for verifying event delegation and permissions.
  Object.assign(component, { panel: new ElementRef(panel), trigger: new ElementRef(trigger), sortControl });
  return { component, panel, trigger, sortControl };
}

describe('Unified contract settings', () => {
  it('uses the existing filters action in both modes and closes the popover', () => {
    const { component, panel, trigger } = setup();
    const requested = jasmine.createSpy();
    component.filtersRequested.subscribe(requested);
    component.requestFilters();
    component.showColumns = false;
    component.requestFilters();
    expect(requested).toHaveBeenCalledTimes(2);
    expect(panel.hidePopover).toHaveBeenCalledTimes(2);
    expect(trigger.focus).toHaveBeenCalledTimes(2);
  });

  it('does not open column customization in Kanban or without authorization', () => {
    const { component } = setup();
    const requested = jasmine.createSpy();
    component.columnsRequested.subscribe(requested);
    component.requestColumns();
    component.canCustomize = true;
    component.showColumns = false;
    component.requestColumns();
    expect(requested).not.toHaveBeenCalled();
    component.showColumns = true;
    component.requestColumns();
    expect(requested).toHaveBeenCalledTimes(1);
  });

  it('opens the same sorting dialog after closing settings in both views', () => {
    const { component, panel, trigger, sortControl } = setup();
    component.sortFields = [dateField];
    component.requestSort();
    expect(panel.hidePopover).toHaveBeenCalledBefore(sortControl.open);
    expect(trigger.focus).toHaveBeenCalledBefore(sortControl.open);
    component.showColumns = false;
    component.requestSort();
    expect(sortControl.open).toHaveBeenCalledTimes(2);
  });

  it('does not open sorting until its catalogue is ready or a save finishes', () => {
    const { component, sortControl, panel } = setup();
    component.requestSort();
    component.sortFields = [dateField];
    component.sortSaving = true;
    component.requestSort();
    expect(sortControl.open).not.toHaveBeenCalled();
    expect(panel.hidePopover).not.toHaveBeenCalled();
  });

  it('retains the filter count and identifies an active personal order', () => {
    const { component } = setup();
    expect(component.active).toBeFalse();
    component.sortFields = [dateField];
    component.sortValue = { orderBy: dateField.key, order: 'asc' };
    expect(component.sortActive).toBeTrue();
    expect(component.active).toBeTrue();
    expect(component.sortSummary).toBe('Data do contrato · Mais antigos primeiro');
    component.sortValue = { orderBy: 'updatedAt', order: 'desc' };
    component.activeFilterCount = 2;
    expect(component.active).toBeTrue();
    expect(component.sortActive).toBeFalse();
  });
});
