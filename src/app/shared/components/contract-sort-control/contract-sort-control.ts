import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, ViewChild, ElementRef, ChangeDetectorRef, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { ContractTableField } from '../../../core/models/contract-table.model';
import type { ContractTableSort } from '../../../core/utils/contract-table';
import { DEFAULT_CONTRACT_SORT, sameContractSort } from '../../../core/utils/contract-sort-preferences';

@Component({
  selector: 'app-contract-sort-control',
  standalone: true,
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './contract-sort-control.html',
  styleUrl: './contract-sort-control.scss',
})
export class ContractSortControl {
  @Input() defaultSort: Readonly<ContractTableSort> = DEFAULT_CONTRACT_SORT;
  @Input() title = 'Ordenar contratos';
  @Input() fields: readonly ContractTableField[] = [];
  @Input() value: ContractTableSort = { ...DEFAULT_CONTRACT_SORT };
  @Input() saved: ContractTableSort = { ...DEFAULT_CONTRACT_SORT };
  @Input() saving = false;
  @Input() error = '';
  @Output() readonly savedChange = new EventEmitter<ContractTableSort>();
  @ViewChild('dialog', { static: true }) private dialog!: ElementRef<HTMLDialogElement>;
  private readonly cdr = inject(ChangeDetectorRef);
  draft: ContractTableSort = { ...DEFAULT_CONTRACT_SORT };

  get canSave(): boolean {
    return !this.saving && this.fields.some(field => field.key === this.draft.orderBy) &&
      (this.error.length > 0 || !sameContractSort(this.draft, this.saved) || !sameContractSort(this.draft, this.value));
  }
  open(): void {
    if (!this.fields.length || this.saving) return;
    this.draft = { ...this.value };
    this.cdr.markForCheck();
    this.dialog.nativeElement.showModal();
  }
  reset(): void { this.draft = { ...this.defaultSort }; }
  close(): void { this.dialog.nativeElement.close(); }
  save(): void {
    if (!this.canSave) return;
    this.savedChange.emit({ ...this.draft });
    this.close();
  }
}
