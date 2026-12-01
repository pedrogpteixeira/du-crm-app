import type { ChargebackInformation, ChargebackItemInformation, ChargebackSource } from '../../core/models/chargeback.model';

const SOURCE_LABELS: Record<ChargebackSource, string> = {
  'contract-rule': 'Regra específica',
  campaign: 'Campanha',
  company: 'Comercializadora',
  none: 'Não configurado',
  'not-applicable': 'Não aplicável',
};

// Display aliases only; unknown fields retain the exact identifier returned by the API.
const FIELD_LABELS = new Map<string, string>([
  ['tipoSegmento', 'Tipo Segmento'],
  ['tipoProduto', 'Tipo Produto'],
  ['debitoDireto', 'Débito Direto'],
  ['faturaEletronica', 'Fatura Eletrónica'],
]);

export const CHARGEBACK_RULE_UNAVAILABLE_LABEL =
  'Não foi encontrada uma regra de chargeback configurada. O resultado financeiro é o devolvido pelo backend.';

export function hasChargebackInformation(info: ChargebackItemInformation): boolean {
  return info.chargebackDays !== undefined || info.chargebackSource !== undefined ||
    info.chargebackRule != null || info.chargebackCampaignId != null || info.chargebackProration != null;
}

export function chargebackSourceLabel(source: ChargebackSource | undefined): string {
  return source && Object.hasOwn(SOURCE_LABELS, source) ? SOURCE_LABELS[source] : 'Origem não registada';
}

export function chargebackPeriodLabel(info: ChargebackInformation): string {
  if (info.chargebackDays != null) {
    return `${info.chargebackDays} ${info.chargebackDays === 1 ? 'dia' : 'dias'}`;
  }
  if (info.chargebackSource === 'not-applicable') return 'Não aplicável';
  if (info.chargebackDays === null || info.chargebackSource === 'none') return 'Não definido';
  return '—';
}

export function chargebackRuleLabel(info: ChargebackInformation): string | null {
  if (info.chargebackSource !== 'contract-rule' || !info.chargebackRule) return null;
  const { field, value } = info.chargebackRule;
  const label = FIELD_LABELS.get(field) ?? field;
  const formatted = typeof value === 'boolean' ? (value ? 'Sim' : 'Não') : String(value);
  return `${label} = ${formatted}`;
}

export function chargebackTooltip(info: ChargebackItemInformation): string {
  const rule = chargebackRuleLabel(info);
  return [`Chargeback: ${chargebackPeriodLabel(info)}`, `Origem: ${chargebackSourceLabel(info.chargebackSource)}`,
    ...(rule !== null ? [`Regra: ${rule}`] : []),
    ...(info.chargebackProration ? ['Método: Chargeback proporcional'] : [])].join('\n');
}

/** Page responses may omit metadata. Preserve omitted fields, including explicit null and zero. */
export function providedChargebackInformation(info: ChargebackInformation): ChargebackInformation {
  return {
    ...(info.chargebackDays !== undefined ? { chargebackDays: info.chargebackDays } : {}),
    ...(info.chargebackSource !== undefined ? { chargebackSource: info.chargebackSource } : {}),
    ...(info.chargebackRule !== undefined ? { chargebackRule: info.chargebackRule } : {}),
    ...(info.chargebackCampaignId !== undefined ? { chargebackCampaignId: info.chargebackCampaignId } : {}),
  };
}
