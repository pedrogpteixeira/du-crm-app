import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import type { ContractTableField, ContractTableRow } from '../../../core/models/contract-table.model';
import { formatContractTableCell } from '../../../core/utils/contract-table-projection';

/** A native span remains the grid item, so provider-specific badge styles still apply. */
@Component({
  selector: 'span[appContractTableCell]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '[class]': 'cellClass',
    '[attr.title]': 'value',
  },
  template: `
    @if (showHistoricalAssignment && row.unassignedHistoricalUser === true) {
      <span class="historical-user-indicator" title="Sem utilizador atribuído"
        role="img" aria-label="Sem utilizador atribuído">&#9432;</span>
    }
    @if (field.key === 'nomeClienteEmpresa') {
      <strong>{{ value }}</strong>
    } @else {
      {{ value }}
    }
  `,
  styles: [`
    :host { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    strong { font-size: 13.5px; font-weight: 800; line-height: 1.2; color: var(--app-text, inherit); }
    .historical-user-indicator { display: inline-block; margin-inline-end: 4px; font-size: .9em; line-height: 1; cursor: help; }
  `],
})
export class ContractTableCell {
  @Input({ required: true }) field!: ContractTableField;
  @Input({ required: true }) row!: ContractTableRow;
  @Input() statusClass = '';
  @Input() showHistoricalAssignment = false;

  get value(): string { return formatContractTableCell(this.field, this.row); }
  get cellClass(): string { return this.field.key === 'estado' ? `status-badge ${this.statusClass}` : ''; }
}
