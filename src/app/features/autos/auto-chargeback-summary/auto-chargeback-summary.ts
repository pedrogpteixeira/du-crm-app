import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import type { ChargebackItemInformation } from '../../../core/models/chargeback.model';
import { chargebackPeriodLabel, chargebackRuleLabel, chargebackSourceLabel } from '../auto-chargeback-info';

@Component({
  selector: 'app-auto-chargeback-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="chargeback-summary" aria-label="Informação de chargeback">
      <div class="summary-heading">
        <span class="material-symbols-rounded" aria-hidden="true">schedule</span>
        <strong>Período de chargeback</strong>
      </div>
      <dl>
        <div><dt>Chargeback</dt><dd>{{ periodLabel(info) }}</dd></div>
        <div><dt>Origem</dt><dd>{{ sourceLabel(info.chargebackSource) }}</dd></div>
        @if (ruleLabel(info); as rule) {
          <div><dt>Regra</dt><dd>{{ rule }}</dd></div>
        }
      </dl>
      <p>Período informado pelo backend, distinto do valor financeiro do movimento.</p>
      @if (info.chargebackProration; as proration) {
        <div class="proration">
          <div class="summary-heading">
            <span class="material-symbols-rounded" aria-hidden="true">timelapse</span>
            <strong>Método: Chargeback proporcional</strong>
          </div>
          <div class="month-progress">
            <span>{{ proration.completedMonths }} / {{ proration.termMonths }} meses completos</span>
            @if (proration.termMonths > 0) {
              <progress [value]="proration.completedMonths" [max]="proration.termMonths"
                [attr.aria-label]="proration.completedMonths + ' de ' + proration.termMonths + ' meses completos de atividade'"></progress>
            }
          </div>
          <dl class="proration-values">
            <div><dt>Comissão base</dt><dd>{{ formatAmount(proration.baseCommission) }}</dd></div>
            <div><dt>Meses completos de atividade</dt><dd>{{ proration.completedMonths }}</dd></div>
            <div><dt>Meses por cumprir</dt><dd>{{ proration.remainingMonths }}</dd></div>
            <div><dt>Estorno total calculado (acumulado)</dt><dd>{{ formatAmount(proration.targetRefund) }}</dd></div>
            <div><dt>Montante anteriormente estornado</dt><dd>{{ formatAmount(proration.previouslyRefunded) }}</dd></div>
            <div class="applied-refund"><dt>Estorno aplicado neste Auto</dt><dd>{{ formatAmount(proration.refundAmount) }}</dd></div>
          </dl>
          <p>Montantes positivos informados pelo backend. O movimento financeiro efetivo mantém o sinal apresentado no cabeçalho.</p>
        </div>
      }
    </section>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .chargeback-summary { padding: 10px 12px; border: 1px solid var(--app-border); border-radius: 10px; background: var(--app-surface-muted); color: var(--app-text); font-size: 11px; }
    .summary-heading { display: flex; align-items: center; gap: 6px; color: var(--app-text-strong); }
    .summary-heading .material-symbols-rounded { font-size: 17px; }
    dl { display: flex; flex-wrap: wrap; gap: 8px 20px; margin: 8px 0 0; }
    dl > div { min-width: 0; }
    dt { color: var(--app-text-muted); }
    dd { margin: 2px 0 0; font-weight: 700; overflow-wrap: anywhere; }
    p { margin: 8px 0 0; color: var(--app-text-muted); line-height: 1.4; }
    .proration { margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--app-border); }
    .month-progress { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; color: var(--app-text-muted); }
    progress { display: block; width: 100%; height: 6px; border: 0; border-radius: 99px; overflow: hidden; accent-color: var(--app-text-strong); background: var(--app-border); }
    progress::-webkit-progress-bar { background: var(--app-border); border-radius: 99px; }
    progress::-webkit-progress-value { background: var(--app-text-strong); border-radius: 99px; }
    progress::-moz-progress-bar { background: var(--app-text-strong); border-radius: 99px; }
    .proration-values { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(145px, 100%), 1fr)); gap: 8px 12px; }
    .applied-refund { color: var(--app-text-strong); }
    .applied-refund dd { font-size: 13px; }
  `],
})
export class AutoChargebackSummary {
  @Input({ required: true }) info!: ChargebackItemInformation;
  readonly periodLabel = chargebackPeriodLabel;
  readonly sourceLabel = chargebackSourceLabel;
  readonly ruleLabel = chargebackRuleLabel;
  private readonly currency = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });

  formatAmount(value: number): string {
    return this.currency.format(value);
  }
}
