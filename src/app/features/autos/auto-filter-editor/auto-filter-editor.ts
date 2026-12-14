import { CommonModule } from '@angular/common';
import { Component, Directive, ElementRef, EventEmitter, Input, Output, OnChanges, SimpleChanges, TemplateRef, contentChildren, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';

export function filterValue(model: object, key: string): unknown {
  return (model as Record<string, unknown>)[key];
}

export function isFilterFieldActive(model: object, empty: object, keys: readonly string[]): boolean {
  return keys.some(key => {
    const value = filterValue(model, key);
    const neutral = filterValue(empty, key);
    if (typeof value === 'string' && neutral === '') return !!value.trim();
    return JSON.stringify(value) !== JSON.stringify(neutral);
  });
}

export function resetAutoFilterFields<T extends object>(model: T, empty: T, keys: readonly string[]): T {
  const next = { ...model } as Record<string, unknown>;
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(empty, key)) continue;
    const value = filterValue(empty, key);
    next[key] = Array.isArray(value) ? [...value] : value;
  }
  return next as T;
}

export function normalizeFilterSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-PT').trim();
}

@Directive({ selector: 'ng-template[autoFilterField]' })
export class AutoFilterField {
  readonly template = inject(TemplateRef<unknown>);
  @Input({ required: true }) autoFilterField!: string;
  @Input({ required: true }) fieldLabel!: string;
  @Input({ required: true }) fieldGroup!: string;
  @Input() fieldKeys: readonly string[] = [];
  @Input() available = true;
  @Input() quick = false;
  @Input() fieldOptions: readonly { value: string; label: string }[] = [];
  @Input() valueSuffix = '';
  get keys(): readonly string[] { return this.fieldKeys.length ? this.fieldKeys : [this.autoFilterField]; }
}

@Component({
  selector: 'app-auto-filter-editor',
  imports: [CommonModule, FormsModule],
  templateUrl: './auto-filter-editor.html',
  styleUrl: './auto-filter-editor.scss',
})
export class AutoFilterEditor implements OnChanges {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly fields = contentChildren(AutoFilterField);
  @Input({ required: true }) applied!: object;
  @Input({ required: true }) draft!: object;
  @Input({ required: true }) empty!: object;
  @Input() open = false;
  @Input() disabled = false;
  @Input() showToggle = true;
  @Input() label = 'Filtros';
  @Input() subtitle = '';
  @Input() context = '';
  @Output() openRequested = new EventEmitter<void>();
  @Output() cancelRequested = new EventEmitter<void>();
  @Output() applyRequested = new EventEmitter<void>();
  @Output() clearRequested = new EventEmitter<void>();
  @Output() removeRequested = new EventEmitter<readonly string[]>();

  pickerOpen = false;
  search = '';
  readonly expanded = new Set<string>();
  private readonly added = new Set<string>();
  private readonly removed = new Set<string>();

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['open'] || changes['context'] || changes['applied']) {
      this.added.clear();
      this.removed.clear();
      this.closePicker();
    }
  }
  get activeFields(): readonly AutoFilterField[] {
    return this.fields().filter(field => isFilterFieldActive(this.applied, this.empty, field.keys));
  }
  get selectedFields(): readonly AutoFilterField[] {
    return this.fields().filter(field => this.selected(field));
  }
  selected(field: AutoFilterField): boolean {
    return this.added.has(field.autoFilterField) || isFilterFieldActive(this.draft, this.empty, field.keys) ||
      (!this.removed.has(field.autoFilterField) && isFilterFieldActive(this.applied, this.empty, field.keys));
  }
  get quickFields(): readonly AutoFilterField[] {
    return this.fields().filter(field => field.quick && field.available);
  }
  get availableFields(): readonly AutoFilterField[] {
    return this.fields().filter(field => field.available && !this.selected(field));
  }
  get groups(): { name: string; fields: AutoFilterField[] }[] {
    const groups = new Map<string, AutoFilterField[]>();
    const term = normalizeFilterSearch(this.search);
    for (const field of this.availableFields) {
      if (!normalizeFilterSearch(`${field.fieldLabel} ${field.fieldGroup}`).includes(term)) continue;
      if (!groups.has(field.fieldGroup)) groups.set(field.fieldGroup, []);
      groups.get(field.fieldGroup)!.push(field);
    }
    return Array.from(groups, ([name, fields]) => ({ name, fields }));
  }
  get dirty(): boolean { return JSON.stringify(this.draft) !== JSON.stringify(this.applied); }
  togglePanel(): void {
    if (this.disabled) return;
    if (this.open) this.cancel(); else this.openRequested.emit();
  }
  cancel(): void {
    if (this.disabled) return;
    this.cancelRequested.emit();
    this.focus('[data-filter-toggle]');
  }
  togglePicker(): void {
    if (this.disabled) return;
    if (this.pickerOpen) { this.closePicker(); this.focus('[data-add-filter]'); }
    else { this.pickerOpen = true; this.focus('[data-filter-search]'); }
  }
  closePicker(): void { this.pickerOpen = false; this.search = ''; this.expanded.clear(); }
  trackGroup(_: number, group: { name: string }): string { return group.name; }
  trackField(_: number, field: AutoFilterField): string { return field.autoFilterField; }
  groupOpen(name: string): boolean { return !!normalizeFilterSearch(this.search) || this.expanded.has(name); }
  toggleGroup(name: string): void {
    if (this.expanded.has(name)) this.expanded.delete(name); else this.expanded.add(name);
  }
  add(field: AutoFilterField): void {
    if (this.disabled || !field.available || this.selected(field)) return;
    this.added.add(field.autoFilterField);
    this.closePicker();
    this.focusField(field);
  }
  edit(field?: AutoFilterField): void {
    if (this.disabled) return;
    if (!this.open) this.openRequested.emit();
    // Opening restores the applied values. When already open, retain the draft.
    if (this.open && field && !this.selected(field)) this.added.add(field.autoFilterField);
    if (field) this.focusField(field); else this.focus('[data-add-filter]');
  }
  remove(field: AutoFilterField): void {
    if (this.disabled) return;
    this.added.delete(field.autoFilterField);
    this.removed.add(field.autoFilterField);
    this.removeRequested.emit(field.keys);
    this.focus('[data-add-filter]');
  }
  clear(): void {
    if (this.disabled) return;
    this.added.clear();
    for (const field of this.fields()) this.removed.add(field.autoFilterField);
    this.clearRequested.emit();
    this.closePicker();
  }
  onEscape(event: Event): void {
    if (this.disabled) return;
    const target = event.target as HTMLElement | null;
    const details = target?.closest('details[open]') as HTMLDetailsElement | null;
    if (details) { details.open = false; details.querySelector('summary')?.focus(); }
    else if (this.pickerOpen) { this.closePicker(); this.focus('[data-add-filter]'); }
    else this.cancel();
    event.stopPropagation();
    event.preventDefault();
  }
  summary(field: AutoFilterField): string {
    const format = (value: unknown): string => {
      if (filterValue(this.empty, field.keys[0]) === 'all') {
        if (value === 'yes') return 'Sim';
        if (value === 'no') return 'Não';
      }
      const raw = String(value);
      const label = field.fieldOptions.find(option => option.value === raw)?.label ?? raw;
      return field.keys.length === 2 && /^\d{4}-\d{2}-\d{2}$/.test(label) ? label.split('-').reverse().join('/') : label + field.valueSuffix;
    };
    if (field.keys.length === 2) {
      const [from, to] = field.keys.map(key => isFilterFieldActive(this.applied, this.empty, [key]) ? format(filterValue(this.applied, key)) : '');
      return from && to ? `${from} – ${to}` : from ? `Desde ${from}` : `Até ${to}`;
    }
    const value = filterValue(this.applied, field.keys[0]);
    return Array.isArray(value) ? value.map(format).join(', ') : format(value);
  }
  private focusField(field: AutoFilterField): void {
    setTimeout(() => {
      const card = this.host.nativeElement.querySelector<HTMLElement>(`[data-auto-field="${field.autoFilterField}"]`);
      (card?.querySelector<HTMLElement>('input:not([type="checkbox"]), select, summary, input[type="checkbox"]') ?? card?.querySelector<HTMLElement>('button'))?.focus();
    }, 0);
  }
  private focus(selector: string): void {
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), 0);
  }
}
