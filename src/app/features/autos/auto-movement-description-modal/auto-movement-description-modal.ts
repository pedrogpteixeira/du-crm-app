import { CommonModule } from '@angular/common';
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
  ViewChild,
} from '@angular/core';

import type { ChargebackItemInformation } from '../../../core/models/chargeback.model';
import { AutoChargebackSummary } from '../auto-chargeback-summary/auto-chargeback-summary';

import { solarTierLabel, solarMoneyLabel, solarBatteryLabel } from '../auto-solar-info';
import { AutoMovementType, SolarCommissionBreakdown } from '../../../core/services/auto';

@Component({
  selector: 'app-auto-movement-description-modal',
  imports: [CommonModule, AutoChargebackSummary],
  templateUrl: './auto-movement-description-modal.html',
  styleUrl: './auto-movement-description-modal.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutoMovementDescriptionModal implements AfterViewInit {
  @Input({ required: true }) description = '';
  @Input() movementType?: AutoMovementType;
  @Input() amount?: number | null;
  @Input() refundOutsideChargeback = false;
  @Input() chargebackInfo: ChargebackItemInformation | null = null;
  @Input() diagnostic: string | null = null;
  @Input() solarInfo: SolarCommissionBreakdown | null = null;
  @Input() solarHasBattery: boolean | null = null;
  readonly solarBatteryLabel = solarBatteryLabel;
  readonly solarTierLabel = solarTierLabel;
  readonly solarMoneyLabel = solarMoneyLabel;

  @Output() closed = new EventEmitter<void>();

  @ViewChild('closeButton') private closeButton?: ElementRef<HTMLButtonElement>;

  ngAfterViewInit(): void {
    this.closeButton?.nativeElement.focus();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.close();
  }

  close(): void {
    this.closed.emit();
  }

  movementLabel(): string {
    if (this.movementType === 'payment') {
      return 'Pagamento';
    }

    if (this.movementType === 'refund') {
      return 'Reembolso';
    }

    return 'Sem movimento';
  }

  movementIcon(): string {
    if (this.movementType === 'payment') {
      return 'add_circle';
    }

    if (this.movementType === 'refund') {
      return 'undo';
    }

    return 'remove_circle';
  }

  formatAmount(): string {
    const numericValue = Number(this.amount ?? 0);
    const formatted = new Intl.NumberFormat('pt-PT', {
      style: 'currency',
      currency: 'EUR',
    }).format(numericValue);

    return numericValue > 0 ? `+${formatted}` : formatted;
  }
}
