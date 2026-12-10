import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import type { ContractFilterStateService, ContractFilterState } from '../../../core/services/contract-filter-state';
import type { ContractFilterOption } from '../../../core/utils/contract-list-filters';
import { appliedFilterChips } from '../../../core/utils/contract-filter-presentation';

@Component({
  selector: 'app-contract-filter-summary', standalone: true, imports: [CommonModule],
  templateUrl: './contract-filter-summary.html', styleUrl: './contract-filter-summary.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContractFilterSummaryComponent {
  @Input({ required: true }) state!: ContractFilterStateService;
  @Input() entityOptions: Readonly<Record<string, readonly ContractFilterOption[]>> = {};
  @Output() readonly editRequested = new EventEmitter<string>();
  readonly visibleLimit = 3;
  chips(s: ContractFilterState) { return appliedFilterChips(s, this.entityOptions); }
}
