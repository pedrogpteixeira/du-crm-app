import { LoadingSkeleton } from '../loading-skeleton/loading-skeleton';
import { AsyncPipe } from '@angular/common';
import { AfterViewInit, Component, DestroyRef, ElementRef, EventEmitter, HostListener, Input, OnInit, Output, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import type { ContractTableField } from '../../../core/models/contract-table.model';
import { ContractTableStateService, type ContractTableReadyState } from '../../../core/services/contract-table-state';
import type { ClientContractProvider } from '../../../core/services/client';

export function filterTableFields(fields: readonly ContractTableField[], search: string): ContractTableField[] {
  const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt');
  const terms = normalize(search).trim().split(/\s+/).filter(Boolean);
  return fields.filter(field => terms.every(term => normalize(field.label).includes(term)));
}
export function moveTableColumn(columns: readonly string[], key: string, target: string): string[] {
  const from = columns.indexOf(key), to = columns.indexOf(target);
  if (from < 0 || to < 0 || from === to) return [...columns];
  const next = [...columns];
  next.splice(from, 1);
  next.splice(to, 0, key);
  return next;
}

@Component({
  selector: 'app-contract-table-customization-modal',
  imports: [LoadingSkeleton, AsyncPipe, FormsModule],
  templateUrl: './contract-table-customization-modal.html',
  styleUrl: './contract-table-customization-modal.scss',
})
export class ContractTableCustomizationModal implements OnInit, AfterViewInit {
  @Input({ required: true }) provider!: ClientContractProvider;
  @Input({ required: true }) supplierLabel = '';
  @Output() readonly close = new EventEmitter<void>();
  readonly store = inject(ContractTableStateService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  search = '';
  draggedKey: string | null = null;
  dropTarget: string | null = null;
  private previousFocus?: HTMLElement;
  private closing = false;

  ngOnInit(): void {
    // The parent normally loads on entry to table mode; standalone opening can load too.
    const state = this.store.snapshot;
    if (state.status === 'idle' || (state.provider !== this.provider)) this.store.load(this.provider);
    this.store.state$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(current => {
      if (current.status === 'idle' || current.provider !== this.provider) this.close.emit();
      else if (this.closing && current.status === 'ready' && current.persistence === 'saved') this.close.emit();
      else if (current.status === 'loading' || current.status === 'error' || (current.status === 'ready' && current.persistence === 'error')) this.closing = false;
    });
  }
  ngAfterViewInit(): void {
    this.previousFocus = this.host.nativeElement.ownerDocument.activeElement as HTMLElement | undefined;
    this.host.nativeElement.querySelector<HTMLElement>('.dialog')?.focus();
    this.destroyRef.onDestroy(() => this.previousFocus?.focus());
  }
  groups(state: ContractTableReadyState): { label: string; fields: ContractTableField[] }[] {
    const groups = new Map<string, ContractTableField[]>();
    for (const field of filterTableFields(state.catalogue.fields, this.search)) {
      const fields = groups.get(field.group) ?? [];
      fields.push(field); groups.set(field.group, fields);
    }
    return [...groups].map(([label, fields]) => ({ label, fields }));
  }
  label(state: ContractTableReadyState, key: string): string {
    return state.catalogue.fields.find(field => field.key === key)?.label ?? key;
  }
  toggle(state: ContractTableReadyState, key: string): void {
    if (state.columns.includes(key)) this.remove(state, key);
    else this.store.setColumns([...state.columns, key]);
  }
  remove(state: ContractTableReadyState, key: string): void {
    if (state.columns.length > 1) this.store.setColumns(state.columns.filter(column => column !== key));
  }
  selectAll(state: ContractTableReadyState): void {
    this.store.setColumns([...state.columns, ...state.catalogue.fields.map(field => field.key).filter(key => !state.columns.includes(key))]);
  }
  groupSelected(state: ContractTableReadyState, group: string): boolean {
    return state.catalogue.fields.filter(field => field.group === group).every(field => state.columns.includes(field.key));
  }
  toggleGroup(state: ContractTableReadyState, group: string): void {
    const keys = state.catalogue.fields.filter(field => field.group === group).map(field => field.key);
    if (this.groupSelected(state, group)) {
      const remaining = state.columns.filter(key => !keys.includes(key));
      this.store.setColumns(remaining.length ? remaining : state.columns.slice(0, 1));
    } else this.store.setColumns([...state.columns, ...keys.filter(key => !state.columns.includes(key))]);
  }
  move(state: ContractTableReadyState, key: string, target: string): void {
    this.store.setColumns(moveTableColumn(state.columns, key, target));
  }
  dragStart(event: DragEvent, key: string): void {
    if (!event.dataTransfer) return;
    this.draggedKey = key;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', key);
  }
  dragOver(event: DragEvent, target: string): void {
    if (!this.draggedKey) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
    this.dropTarget = target;
  }
  drop(event: DragEvent, state: ContractTableReadyState, target: string): void {
    event.preventDefault();
    if (this.draggedKey) this.move(state, this.draggedKey, target);
    this.dragEnd();
  }
  dragEnd(): void { this.draggedKey = this.dropTarget = null; }
  closeModal(): void {
    const state = this.store.snapshot;
    if (state.status === 'ready' && (state.persistence === 'pending' || state.persistence === 'saving')) {
      this.closing = true;
      this.store.flush();
    } else this.close.emit();
  }
  backdrop(event: MouseEvent): void { if (event.target === event.currentTarget) this.closeModal(); }
  @HostListener('document:keydown', ['$event'])
  keydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') { event.preventDefault(); this.closeModal(); return; }
    if (event.key !== 'Tab') return;
    const dialog = this.host.nativeElement.querySelector<HTMLElement>('.dialog');
    if (!dialog) return;
    const nodes = Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), [tabindex="0"]'))
      .filter(el => el.getClientRects().length > 0);
    if (!nodes.length) { event.preventDefault(); dialog.focus(); return; }
    const current = dialog.ownerDocument.activeElement;
    if (event.shiftKey && (current === nodes[0] || !nodes.includes(current as HTMLElement))) {
      event.preventDefault(); nodes[nodes.length - 1].focus();
    } else if (!event.shiftKey && (current === nodes[nodes.length - 1] || !nodes.includes(current as HTMLElement))) {
      event.preventDefault(); nodes[0].focus();
    }
  }
}
