import type {
  ChargebackFieldDefinition,
  ChargebackFieldValue,
  ChargebackRule,
  CompanyChargebackConfig,
  UpdateCompanyChargebackRequest,
} from '../../../../core/models/chargeback.model';

export const MAX_CHARGEBACK_RULES = 100;

export interface EditableChargebackRule {
  field: string;
  value: ChargebackFieldValue | null;
  chargebackDays: number | null;
}

export function validChargebackDays(days: number | null): boolean {
  return days === null || (Number.isInteger(days) && days >= 0);
}

export function validateChargebackRule(
  rule: EditableChargebackRule,
  fields: readonly ChargebackFieldDefinition[],
  others: readonly ChargebackRule[],
): string | null {
  const definition = fields.find((field) => field.field === rule.field);
  if (!definition) return 'Seleciona um campo disponível.';
  const value = rule.value;
  if (
    value === null ||
    typeof value !== definition.type ||
    (typeof value === 'number' && !Number.isFinite(value)) ||
    (typeof value === 'string' && !value.trim() && !definition.options)
  )
    return 'Introduz um valor válido para o campo selecionado.';
  if (definition.options && !definition.options.includes(value)) {
    return 'Seleciona um dos valores disponibilizados.';
  }
  if (!validChargebackDays(rule.chargebackDays)) {
    return 'Introduz um número inteiro de dias não negativo ou deixa vazio.';
  }
  if (others.some((other) => other.field === rule.field && other.value === value)) {
    return 'Já existe uma regra para esta combinação de campo e valor.';
  }
  return null;
}

export function chargebackRulesEqual(
  left: readonly ChargebackRule[],
  right: readonly ChargebackRule[],
): boolean {
  return (
    left.length === right.length &&
    left.every((rule, index) => {
      const other = right[index];
      return (
        rule.field === other.field &&
        rule.value === other.value &&
        rule.chargebackDays === other.chargebackDays
      );
    })
  );
}

export function chargebackPatch(
  original: CompanyChargebackConfig,
  days: number | null,
  rules: ChargebackRule[],
): UpdateCompanyChargebackRequest {
  const patch: UpdateCompanyChargebackRequest = {};
  if (days !== original.chargebackDays) patch.chargebackDays = days;
  if (!chargebackRulesEqual(rules, original.chargebackRules)) {
    patch.chargebackRules = rules.map((rule) => ({ ...rule }));
  }
  return patch;
}
