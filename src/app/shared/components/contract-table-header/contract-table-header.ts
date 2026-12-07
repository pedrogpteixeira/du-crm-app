import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import type { ContractTableOrder } from '../../../core/utils/contract-table';

/** Retains the native span grid item and exposes a keyboard-accessible sort action. */
@Component({
  selector: 'span[appContractTableHeader]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.title]': 'label' },
  template: `
    @if (sortable) {
      <button type="button" class="sort-button" [class.is-sorted]="direction !== null"
        [attr.aria-label]="actionLabel" [title]="actionLabel" (click)="sortRequested.emit()">
        <span class="sort-label">{{ label }}</span>
        <span class="material-symbols-rounded sort-icon" aria-hidden="true">{{ icon }}</span>
      </button>
    } @else {
      {{ label }}
    }
  `,
  styles: [`
    :host { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .sort-button {
      display: inline-flex; align-items: center; gap: 3px; max-width: 100%; min-width: 0;
      border: 0; padding: 0; margin: 0; background: transparent; color: inherit;
      font: inherit; line-height: inherit; text-align: start; vertical-align: middle; cursor: pointer;
    }
    .sort-button:hover, .sort-button.is-sorted { color: var(--app-accent, #008db1); }
    .sort-button:focus-visible { outline: 1px solid currentColor; outline-offset: -1px; border-radius: 2px; }
    .sort-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sort-icon { flex: 0 0 13px; font-size: 13px; line-height: 1; opacity: .65; }
    .is-sorted .sort-icon { opacity: 1; }
  `],
})
export class ContractTableHeader {
  @Input({ required: true }) label = '';
  @Input() sortable = false;
  @Input() direction: ContractTableOrder | null = null;
  @Output() readonly sortRequested = new EventEmitter<void>();

  get icon(): string {
    return this.direction === 'desc' ? 'arrow_downward' : this.direction === 'asc' ? 'arrow_upward' : 'unfold_more';
  }
  get actionLabel(): string {
    const action = this.direction === 'desc' ? 'ordenar por ordem crescente' : this.direction === 'asc'
      ? 'restaurar ordenação original' : 'ordenar por ordem decrescente';
    const current = this.direction === 'desc' ? ' — ordem decrescente' : this.direction === 'asc' ? ' — ordem crescente' : '';
    return `${this.label}${current}: ${action}`;
  }
}
