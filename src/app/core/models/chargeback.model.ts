/** Values are intentionally typed: false, 0 and strings are not interchangeable. */
export type ChargebackFieldValue = string | number | boolean;

export interface ChargebackRule {
  field: string;
  value: ChargebackFieldValue;
  chargebackDays: number | null;
}

export interface ChargebackFieldDefinition {
  field: string;
  label: string;
  type: 'string' | 'number' | 'boolean';
  options?: ChargebackFieldValue[];
}

export interface CompanyChargebackConfig {
  companyId: string;
  provider: string;
  configurable: boolean;
  /** Whether chargeback applies in Autos, not whether the provider supports Autos. */
  autosSupported: boolean;
  chargebackDays: number | null;
  /** Ordered by priority, first rule first. */
  chargebackRules: ChargebackRule[];
  fields: ChargebackFieldDefinition[];
}

export interface UpdateCompanyChargebackRequest {
  /** Omit to preserve; null clears; 0 is a valid period. */
  chargebackDays?: number | null;
  /** Omit to preserve; [] clears; otherwise replaces the entire ordered list. */
  chargebackRules?: ChargebackRule[];
}

export type ChargebackSource =
  | 'contract-rule'
  | 'campaign'
  | 'company'
  | 'none'
  | 'not-applicable';

/** Backend calculation metadata; optional for historical records. */
export interface ChargebackInformation {
  chargebackDays?: number | null;
  chargebackSource?: ChargebackSource;
  chargebackRule?: Pick<ChargebackRule, 'field' | 'value'>;
  chargebackCampaignId?: string;
}

/** Calculation metadata supplied by the backend; monetary amounts are positive. */
export interface ChargebackProration {
  termMonths: number;
  completedMonths: number;
  remainingMonths: number;
  baseCommission: number;
  targetRefund: number;
  previouslyRefunded: number;
  refundAmount: number;
}

export interface ChargebackItemInformation extends ChargebackInformation {
  chargebackProration?: ChargebackProration;
}
