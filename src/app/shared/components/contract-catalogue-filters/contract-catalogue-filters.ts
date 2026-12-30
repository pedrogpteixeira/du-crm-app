import { EnterActionDirective } from '../../directives/enter-action.directive';
import { LoadingSkeleton } from '../loading-skeleton/loading-skeleton';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, ElementRef, EventEmitter, HostListener, AfterViewChecked, QueryList, ViewChildren, ViewChild, Input, Output, OnChanges, OnDestroy, SimpleChanges } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import type { ContractFilterDefinition, ContractFilterOperator, ContractFilterDateRange, ContractFilterNumberRange, ContractFilterValue, ContractFilterScalar } from '../../../core/models/contract-filter.model';
import type { ContractFilterEditorState, ContractFilterState } from '../../../core/services/contract-filter-state';
import { CONTRACT_FILTER_OPERATOR_LABELS, hasContractFilterValue, isContractFilterNumberRange } from '../../../core/utils/contract-filter-engine';
import type { ContractApiFilters } from '../../../core/utils/contract-kanban';
import { quickContractFilters, recentContractFilters, type FilterEditorFocusRequest } from '../../../core/utils/contract-filter-presentation';
import type { ContractFilterOption } from '../../../core/utils/contract-list-filters';

@Component({
  selector: 'app-contract-catalogue-filters', standalone: true,
  imports: [EnterActionDirective, LoadingSkeleton, CommonModule, FormsModule],
  templateUrl: './contract-catalogue-filters.html',
  styleUrls: ['../contract-list-filters/contract-list-filters.scss', './contract-catalogue-filters.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContractCatalogueFiltersComponent implements OnChanges, OnDestroy, AfterViewChecked {
  @Input({ required: true }) state!: ContractFilterEditorState;
  /** Existing authorized team/user lookups, keyed by catalogue filterKey, values are IDs. */
  @Input() entityOptions: Readonly<Record<string, readonly ContractFilterOption[]>> = {};
  @Input() loadedCount = 0;
  @Input() hasMore = false;
  @Input() isLoading = false;
  @Input() providerLabel = '';
  @Input() resultLabel = 'contratos carregados';
  @Input() quickKeys?: readonly string[];
  @Input() focusRequest?: FilterEditorFocusRequest;
  @ViewChildren('filterCard', { read: ElementRef }) private filterCards?: QueryList<ElementRef<HTMLElement>>;
  @ViewChild('editorRoot') private editorRoot?: ElementRef<HTMLElement>;
  optionSearch = '';
  private pendingFocus = false;
  private localFocus?: { key?: string; selector?: string; cardSelector?: string };
  private returnFocus?: HTMLElement;
  private focusOriginCaptured = false;
  @Output() readonly closed = new EventEmitter<void>();
  @Output() readonly applied = new EventEmitter<ContractApiFilters>();
  readonly operatorLabels = CONTRACT_FILTER_OPERATOR_LABELS;
  pickerOpen = false;
  expandedGroups = new Set<string>();
  private selectedKeys: string[] = [];
  search = '';
  menuKey = '';
  entries: Record<string, string> = {};
  operatorChoices: Record<string, ContractFilterOperator | 'range'> = {};
  private stateSubscription?: Subscription;
  private contextProvider?: string;
  ngOnChanges(changes: SimpleChanges): void {
    if (changes['state']) {
      this.stateSubscription?.unsubscribe();
      this.clearTransient();
      // Reopening the panel starts with the applied criteria. A rejected query
      // must remain visible for explicit repair rather than silently discarded.
      const initial = this.state.snapshot;
      if (initial.status === 'ready' && !initial.requiresApply && JSON.stringify(initial.draft) !== JSON.stringify(initial.applied)) {
        this.state.restoreAppliedDraft();
      }
      this.stateSubscription = this.state.state$.subscribe(s => {
        if (s.status === 'idle' || s.provider !== this.contextProvider) this.clearTransient();
        this.contextProvider = s.provider;
        if (s.status === 'ready') {
          this.syncSelectedKeys(s);
          this.prepareFocus();
        }
      });
    }
    if (changes['focusRequest'] || changes['state']) this.prepareFocus();
  }
  private prepareFocus(): void {
    const request = this.focusRequest;
    if (!request || request.handled) return;
    const s = this.state.snapshot;
    if (s.status !== 'ready') return;
    if (request.key && s.definitions.some(f => f.key === request.key)) {
      this.addField(request.key);
    }
    this.pendingFocus = true;
  }
  ngAfterViewChecked(): void {
    const root = this.editorRoot?.nativeElement;
    if (root && !this.focusOriginCaptured) {
      this.focusOriginCaptured = true;
      const active = root.ownerDocument.activeElement as HTMLElement | null;
      if (active && active !== root.ownerDocument.body && !root.contains(active)) this.returnFocus = active;
    }
    const request = this.focusRequest;
    if (this.pendingFocus && request && !request.handled && this.state.snapshot.status === 'ready') {
      this.pendingFocus = false;
      request.handled = true;
      this.focusTarget(request.key ? { key: request.key } : { selector: '.catalogue-add-button' });
    }
    if (this.localFocus) {
      const target = this.localFocus;
      this.localFocus = undefined;
      this.focusTarget(target);
    }
  }
  private focusTarget(request: { key?: string; selector?: string; cardSelector?: string }): void {
    const root = this.editorRoot?.nativeElement;
    const card = request.key ? this.filterCards?.find(ref => ref.nativeElement.dataset['filterKey'] === request.key)?.nativeElement : undefined;
    const target = (card && (card.querySelector<HTMLElement>(request.cardSelector ?? '.catalogue-value-control, .status-select-trigger') ?? card))
      || (request.selector ? root?.querySelector<HTMLElement>(request.selector) : undefined);
    const focusable = target && !target.matches(':disabled') ? target : (root?.querySelector<HTMLElement>('.catalogue-add-button:not(:disabled)') ?? root?.querySelector<HTMLElement>('.catalogue-close-button'));
    if (!focusable) return;
    focusable.focus({ preventScroll: true });
    focusable.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  private restoreFocus(): void {
    const root = this.editorRoot?.nativeElement;
    if (!root) return;
    const fallback = root.closest('.contracts-page')?.querySelector<HTMLElement>('.settings-trigger, .filters-toggle-button');
    const origin = this.returnFocus;
    const target = origin?.isConnected && !origin.matches(':disabled') ? origin : fallback;
    target?.focus({ preventScroll: true });
  }
  quickFields(s: ContractFilterState): ContractFilterDefinition[] { return this.quickKeys ? this.quickKeys.flatMap(key => s.definitions.filter(f => f.key === key)) : quickContractFilters(s.definitions); }
  recentFields(s: ContractFilterState): ContractFilterDefinition[] { return this.quickKeys ? s.recentFilterKeys.flatMap(key => s.definitions.filter(f => f.key === key && !this.quickKeys!.includes(key))).slice(0, 6) : recentContractFilters(s.definitions, s.recentFilterKeys); }
  isSelected(key: string): boolean { return this.selectedKeys.includes(key); }
  ngOnDestroy(): void { this.stateSubscription?.unsubscribe(); }
  private clearTransient(): void { this.localFocus = undefined; this.pendingFocus = false; this.selectedKeys = []; this.closePicker(); this.menuKey = ''; this.optionSearch = ''; this.entries = {}; this.operatorChoices = {}; this.dateMode = {}; }
  onScalarInput(s: ContractFilterState, f: ContractFilterDefinition, event: Event): void {
    const input = event.target as HTMLInputElement;
    this.scalarInput(s, f, input.validity?.badInput ? 'Valor inválido' : input.value);
    if (f.digitsOnly || this.isNif(f)) input.value = this.textValue(this.state.snapshot, f);
  }
  onEntryInput(f: ContractFilterDefinition, event: Event): void {
    const input = event.target as HTMLInputElement;
    this.setEntry(f, input.validity?.badInput ? 'Valor inválido' : input.value);
    if (f.digitsOnly || this.isNif(f)) input.value = this.entries[f.key];
  }
  remove(key: string, focus = false): void {
    this.selectedKeys = this.selectedKeys.filter(k => k !== key);
    delete this.entries[key]; delete this.operatorChoices[key]; delete this.dateMode[key];
    if (this.menuKey === key) this.closeMenu();
    this.state.remove(key);
    if (focus) this.localFocus = { selector: '.catalogue-add-button' };
  }
  private syncSelectedKeys(s: ContractFilterState): void {
    const authorized = new Set(s.definitions.map(f => f.key));
    const draftKeys = s.draft.map(f => f.key);
    // Keep incompatible populated criteria visible for explicit removal; discard
    // only empty presentation slots that no longer belong to the catalogue.
    this.selectedKeys = [...new Set([...this.selectedKeys.filter(k => authorized.has(k) || draftKeys.includes(k)), ...draftKeys])];
    for (const key of new Set([...Object.keys(this.entries), ...Object.keys(this.operatorChoices), ...Object.keys(this.dateMode)])) {
      if (!authorized.has(key)) { delete this.entries[key]; delete this.operatorChoices[key]; delete this.dateMode[key]; }
    }
    if (this.menuKey && !authorized.has(this.menuKey)) this.closeMenu();
  }
  selectedFields(s: ContractFilterState): ContractFilterDefinition[] {
    return this.selectedKeys.flatMap(key => { const field = s.definitions.find(f => f.key === key); return field ? [field] : []; });
  }
  unavailableKeys(s: ContractFilterState): string[] {
    return s.draft.filter(item => !s.definitions.some(f => f.key === item.key)).map(item => item.key);
  }
  selectedCount(s: ContractFilterState): number { return this.selectedFields(s).length + this.unavailableKeys(s).length; }
  private normalize(value: string): string { return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-PT'); }
  visibleFields(s: ContractFilterState): readonly ContractFilterDefinition[] {
    const query = this.normalize(this.search.trim());
    return s.definitions.filter(f => !this.selectedKeys.includes(f.key) && this.normalize(`${f.label} ${f.group}`).includes(query));
  }
  availableCount(s: ContractFilterState): number { return s.definitions.filter(f => !this.selectedKeys.includes(f.key)).length; }
  groups(s: ContractFilterState): string[] { return [...new Set(this.visibleFields(s).map(f => f.group || 'Filtros'))]; }
  groupFields(s: ContractFilterState, group: string): readonly ContractFilterDefinition[] { return this.visibleFields(s).filter(f => (f.group || 'Filtros') === group); }
  groupExpanded(group: string): boolean { return !!this.search.trim() || this.expandedGroups.has(group); }
  toggleGroup(group: string): void {
    if (this.search.trim()) return;
    if (this.expandedGroups.has(group)) this.expandedGroups.delete(group); else this.expandedGroups.add(group);
  }
  togglePicker(): void {
    if (this.pickerOpen) { this.closePicker(); this.localFocus = { selector: '.catalogue-add-button' }; }
    else { this.closeMenu(); this.pickerOpen = true; this.localFocus = { selector: '#catalogue-filter-search' }; }
  }
  closePicker(): void { this.pickerOpen = false; this.search = ''; this.expandedGroups.clear(); }
  addField(key: string, focus = false): void {
    const s = this.state.snapshot;
    if (s.status !== 'ready' || this.selectedKeys.includes(key) || !s.definitions.some(f => f.key === key)) return;
    this.selectedKeys = [...this.selectedKeys, key];
    this.closePicker();
    if (focus) this.localFocus = { key };
  }
  hasIncompleteFields(s: ContractFilterState): boolean { return this.selectedFields(s).some(f => !hasContractFilterValue(this.value(s, f))); }
  pending(s: ContractFilterState): boolean { return s.requiresApply || JSON.stringify(s.draft) !== JSON.stringify(s.applied); }
  hasDraftChanges(s: ContractFilterState): boolean { return this.pending(s) || this.hasIncompleteFields(s) || this.hasUncommittedEntries(s); }
  value(s: ContractFilterState, f: ContractFilterDefinition): ContractFilterValue { return s.draft.find(x => x.key === f.key)?.value ?? null; }
  isNif(f: ContractFilterDefinition): boolean { return f.type === 'identifier' && (f.key === 'nif' || f.filterKey === 'nif'); }
  isEntity(f: ContractFilterDefinition): boolean { return f.filterKey === 'teamId' || f.filterKey === 'userId'; }
  options(f: ContractFilterDefinition): readonly ContractFilterOption[] {
    const lookup = this.entityOptions[f.filterKey] ?? [];
    if (f.options) return f.options.map(value => ({ value, label: lookup.find(o => o.value === value)?.label ?? value }));
    return lookup;
  }
  filteredOptions(f: ContractFilterDefinition): readonly ContractFilterOption[] {
    const q = this.normalize(this.optionSearch.trim());
    return this.options(f).filter(o => this.normalize(`${o.label} ${o.value}`).includes(q));
  }
  optionField(f: ContractFilterDefinition): boolean { return !!f.options || this.options(f).length > 0; }
  operators(f: ContractFilterDefinition): ContractFilterOperator[] {
    if (f.type === 'date' || f.type === 'boolean' || this.optionField(f)) return [];
    return f.operators.filter(op => !(this.isNif(f) && (op === 'eq' || op === 'contains')) && !(f.type === 'number' && op === 'contains'));
  }
  showOperator(f: ContractFilterDefinition): boolean { return !this.isNif(f) && this.operators(f).length > 1 || this.isNif(f) && this.operators(f).length > 0; }
  supportsNumberRange(f: ContractFilterDefinition): boolean {
    return f.type === 'number' && !this.optionField(f) && f.operators.includes('gte') && f.operators.includes('lte');
  }
  operator(s: ContractFilterState, f: ContractFilterDefinition): ContractFilterOperator | 'range' | '' {
    const draft = s.draft.find(x => x.key === f.key);
    if (isContractFilterNumberRange(draft?.value ?? null)) return 'range';
    const selected = draft?.operator ?? this.operatorChoices[f.key];
    if (selected === 'range' && this.supportsNumberRange(f)) return selected;
    if (selected && selected !== 'range' && f.operators.includes(selected)) return selected;
    return this.isNif(f) ? '' : this.isEntity(f) && f.operators.includes('eq') ? 'eq' : f.defaultOperator;
  }
  setOperator(s: ContractFilterState, f: ContractFilterDefinition, operator: ContractFilterOperator | 'range' | ''): void {
    if (operator === 'range' ? !this.supportsNumberRange(f) : operator && !f.operators.includes(operator)) return;
    const value = this.value(s, f);
    if (operator !== 'in' && Array.isArray(value) && value.length > 1) return;
    const previous = this.operator(s, f);
    if (operator) this.operatorChoices[f.key] = operator; else delete this.operatorChoices[f.key];
    this.entries[f.key] = '';
    if (operator === 'range') {
      // Preserve the bound implied by the previous comparison.
      if (isContractFilterNumberRange(value)) return;
      const raw = Array.isArray(value) ? String(value[0] ?? '') : this.textValue(s, f);
      this.state.setSelection({ key: f.key, value: {
        kind: 'number-range',
        min: previous === 'lt' || previous === 'lte' ? '' : raw,
        max: previous === 'gt' || previous === 'gte' ? '' : previous === 'lt' || previous === 'lte' ? raw : ''
      } });
      return;
    }
    const next = isContractFilterNumberRange(value) ? (operator === 'lt' || operator === 'lte' ? value.max || value.min : value.min || value.max) ?? null
      : operator !== 'in' && Array.isArray(value) ? value[0] ?? null : value;
    if (hasContractFilterValue(next)) this.state.setSelection({ key: f.key, operator: operator || undefined, value: next });
  }
  numberRangeValue(s: ContractFilterState, f: ContractFilterDefinition, bound: 'min' | 'max'): string {
    const value = this.value(s, f);
    return isContractFilterNumberRange(value) ? value[bound] ?? '' : '';
  }
  onNumberRangeInput(s: ContractFilterState, f: ContractFilterDefinition, bound: 'min' | 'max', event: Event): void {
    this.operatorChoices[f.key] = 'range';
    const range: ContractFilterNumberRange = { kind: 'number-range', min: this.numberRangeValue(s, f, 'min'), max: this.numberRangeValue(s, f, 'max') };
    range[bound] = (event.target as HTMLInputElement).value;
    this.state.setSelection({ key: f.key, value: range });
  }
  scalarValue(s: ContractFilterState, f: ContractFilterDefinition): string | number | boolean { const v = this.value(s, f); return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? v : ''; }
  textValue(s: ContractFilterState, f: ContractFilterDefinition): string { return String(this.scalarValue(s, f)); }
  scalarInput(s: ContractFilterState, f: ContractFilterDefinition, value: string | number | null): void {
    let next = value;
    if (typeof next === 'string' && (f.digitsOnly || this.isNif(f))) next = next.replace(/\D/g, '');
    if (typeof next === 'string' && this.isNif(f)) next = next.slice(0, 9);
    const operator = this.operator(s, f);
    if (operator === 'range') return;
    this.state.setSelection({ key: f.key, operator: operator || undefined, value: next });
  }
  booleanInput(f: ContractFilterDefinition, value: string): void { this.state.setSelection({ key: f.key, operator: f.operators.includes('eq') ? 'eq' : f.defaultOperator, value: value === '' ? null : value === 'true' }); }
  booleanLabel(f: ContractFilterDefinition, yes: boolean): string { return f.filterKey === 'indexed' || f.key === 'indexed' ? (yes ? 'Indexado' : 'Fixo') : yes ? 'Sim' : 'Não'; }
  choiceValues(s: ContractFilterState, f: ContractFilterDefinition): ContractFilterScalar[] { const v = this.value(s, f); return Array.isArray(v) ? [...v] : typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean' ? [v] : []; }
  choiceSelected(s: ContractFilterState, f: ContractFilterDefinition, v: string): boolean { return this.choiceValues(s, f).some(value => String(value) === v); }
  setChoice(f: ContractFilterDefinition, value: string): void { this.state.setSelection({ key: f.key, operator: f.operators.includes('eq') ? 'eq' : f.defaultOperator, value: value || null }); }
  toggleChoice(s: ContractFilterState, f: ContractFilterDefinition, value: string): void {
    const values = this.choiceValues(s, f).map(String);
    const next = values.includes(value) ? values.filter(v => v !== value) : [...values, value];
    this.state.setSelection({ key: f.key, value: next });
  }
  choiceSummary(s: ContractFilterState, f: ContractFilterDefinition): string { const values = this.choiceValues(s, f); return values.length === 0 ? 'Todos' : values.length === 1 ? this.options(f).find(o => o.value === String(values[0]))?.label ?? String(values[0]) : `${values.length} selecionados`; }
  dateValue(s: ContractFilterState, f: ContractFilterDefinition, bound: keyof ContractFilterDateRange): string { const v = this.value(s, f); return v && typeof v === 'object' && !Array.isArray(v) ? (v as ContractFilterDateRange)[bound] ?? '' : typeof v === 'string' ? v : ''; }
  setDate(s: ContractFilterState, f: ContractFilterDefinition, bound: keyof ContractFilterDateRange, value: string): void {
    const range = { from: this.dateValue(s, f, 'from'), to: this.dateValue(s, f, 'to'), [bound]: value };
    this.state.setSelection({ key: f.key, value: range });
  }
  setDay(f: ContractFilterDefinition, value: string): void { this.state.setSelection({ key: f.key, value: value || null }); }
  dateIsSingle(s: ContractFilterState, f: ContractFilterDefinition): boolean { return typeof this.value(s, f) === 'string' || this.dateMode[f.key] === 'day'; }
  dateMode: Record<string, 'day' | 'range'> = {};
  onDateInput(s: ContractFilterState, f: ContractFilterDefinition, bound: keyof ContractFilterDateRange | 'day', event: Event): void {
    const input = event.target as HTMLInputElement;
    const value = input.validity?.badInput ? 'Data inválida' : input.value;
    if (bound === 'day') this.setDay(f, value); else this.setDate(s, f, bound, value);
  }
  changeDateMode(s: ContractFilterState, f: ContractFilterDefinition, mode: 'day' | 'range'): void {
    this.dateMode[f.key] = mode;
    const from = this.dateValue(s, f, 'from'), to = this.dateValue(s, f, 'to');
    this.state.setSelection({ key: f.key, value: mode === 'day' ? from || to || null : { from, to } });
  }
  listMode(s: ContractFilterState, f: ContractFilterDefinition): boolean { return this.operator(s, f) === 'in'; }
  setEntry(f: ContractFilterDefinition, value: string): void { this.entries[f.key] = (f.digitsOnly || this.isNif(f) ? value.replace(/\D/g, '') : value).slice(0, this.isNif(f) ? 9 : undefined); }
  addEntry(s: ContractFilterState, f: ContractFilterDefinition): void {
    const value = (this.entries[f.key] ?? '').trim(); if (!value) return;
    this.state.setSelection({ key: f.key, operator: 'in', value: [...new Set([...this.choiceValues(s, f), value])] });
    this.entries[f.key] = '';
  }
  removeEntry(s: ContractFilterState, f: ContractFilterDefinition, value: ContractFilterScalar): void { this.state.setSelection({ key: f.key, operator: 'in', value: this.choiceValues(s, f).filter(v => v !== value) }); }
  hasUncommittedEntries(s: ContractFilterState): boolean { return s.definitions.some(f => this.listMode(s, f) && !!this.entries[f.key]?.trim()); }
  issues(s: ContractFilterState, key: string): string[] { return s.validation.valid ? [] : s.validation.issues.filter(i => i.key === key).map(i => i.message); }
  label(s: ContractFilterState, key: string): string { return s.definitions.find(f => f.key === key)?.label ?? key; }
  selectionLabel(s: ContractFilterState, key: string): string {
    const f = s.definitions.find(d => d.key === key); const v = s.draft.find(x => x.key === key)?.value;
    if (typeof v === 'boolean') return f ? this.booleanLabel(f, v) : String(v);
    if (Array.isArray(v)) return f ? this.choiceSummary(s, f) : v.join(' · ');
    if (isContractFilterNumberRange(v ?? null)) { const range = v as ContractFilterNumberRange; return `${range.min || '…'} — ${range.max || '…'}`; }
    if (v && typeof v === 'object') { const range = v as ContractFilterDateRange; return `${range.from || '…'} — ${range.to || '…'}`; }
    return f ? this.options(f).find(o => o.value === String(v))?.label ?? String(v ?? '') : String(v ?? '');
  }
  toggleMenu(key: string, event: Event): void {
    event.stopPropagation(); this.optionSearch = ''; this.menuKey = this.menuKey === key ? '' : key;
    if (this.menuKey) this.localFocus = { key, cardSelector: '.catalogue-option-search input, .status-option' };
  }
  chooseOption(s: ContractFilterState, f: ContractFilterDefinition, value: string): void {
    if (f.operators.includes('in')) this.toggleChoice(s, f, value);
    else { this.setChoice(f, value); this.closeMenu(); this.localFocus = { key: f.key, cardSelector: '.status-select-trigger' }; }
  }
  @HostListener('document:click') closeMenu(): void { this.menuKey = ''; this.optionSearch = ''; }
  // The editor is inline, not a modal: Escape only handles its own popups.
  // Never intercept Escape in an unrelated contract dialog or native date/select picker.
  closePopup(event?: Event): void {
    if (event?.defaultPrevented || (event?.target as HTMLElement | null)?.matches?.('select, input[type=date]')) return;
    if (this.menuKey) {
      const key = this.menuKey;
      this.closeMenu(); this.localFocus = { key, cardSelector: '.status-select-trigger' };
    } else if (this.pickerOpen) {
      this.closePicker(); this.localFocus = { selector: '.catalogue-add-button' };
    } else return;
    event?.preventDefault(); event?.stopPropagation();
  }
  apply(): void { if (this.isLoading || this.hasUncommittedEntries(this.state.snapshot) || this.hasIncompleteFields(this.state.snapshot) || !this.pending(this.state.snapshot)) return; const result = this.state.apply(); if (result) { this.closeMenu(); this.closePicker(); this.applied.emit(result.filters); } }
  reset(focus = false): void { if (this.isLoading) return; this.clearTransient(); this.state.clearDraft(); if (focus) this.localFocus = { selector: '.catalogue-add-button' }; }
  cancel(focus = false): void {
    if (this.isLoading) return;
    this.clearTransient();
    this.state.restoreAppliedDraft();
    this.syncSelectedKeys(this.state.snapshot);
    if (focus) this.localFocus = { selector: '.catalogue-add-button' };
  }
  close(): void {
    // During catalogue refresh retain the service's criteria for recovery.
    if (this.state.snapshot.status === 'ready' && !this.isLoading) this.cancel();
    this.restoreFocus();
    this.closed.emit();
  }
}
