import type { BrokerContractRecommendationResponse } from '../../../../core/models/repsol-broker-contract.model';
import type { RepsolContractDetail } from '../../../../core/services/repsol-contract';

export const DATE_FIELDS = ['dataAssinatura','dataAtivacaoCPE','dataAtivacaoCUI','dataBaixaCPE','dataBaixaCUI'] as const;
export type DateField = typeof DATE_FIELDS[number];
export type ComparisonContract = Pick<RepsolContractDetail, 'id' | 'idRegisto' | 'tipoProduto' | 'estado' | DateField>;
const labels: Record<DateField,string> = {dataAssinatura:'Assinatura',dataAtivacaoCPE:'Ativação Luz',dataAtivacaoCUI:'Ativação Gás',dataBaixaCPE:'Baixa Luz',dataBaixaCUI:'Baixa Gás'};
export type ComparisonStatus = 'same' | 'different' | 'review' | 'missing';
export interface ComparisonRow { field: DateField; label: string; current: string | null; proposed: string | null; status: ComparisonStatus; explanation: string; }
export function calendarDay(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z)?$/.test(value)) return null;
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString().slice(0,10) === value.slice(0,10) ? value.slice(0,10) : null;
}
export function dateLabel(value: string | null | undefined): string {
  if (!value) return '—';
  const day = calendarDay(value);
  return day ? `${day.slice(8,10)}/${day.slice(5,7)}/${day.slice(0,4)}` : 'Data inválida';
}
export function identityMatches(contract: ComparisonContract, response: BrokerContractRecommendationResponse): boolean {
  const latest = response.recommendation;
  return Boolean(contract.idRegisto && latest.provider === 'repsol' && latest.contractId === contract.id && latest.detail.contractId === contract.id && latest.idRegisto === contract.idRegisto && latest.detail.idRegisto === contract.idRegisto);
}
export function productMatches(contract: ComparisonContract, response: BrokerContractRecommendationResponse): boolean {
  const product = response.recommendation.detail.broker.product.value;
  return ({E:'Luz',G:'Gás',D:'Luz + Gás'} as Record<string,string>)[product ?? ''] === contract.tipoProduto;
}
export function stateComparison(contract: ComparisonContract, response: BrokerContractRecommendationResponse): ComparisonStatus {
  const detail = response.recommendation.detail;
  if (!identityMatches(contract,response) || !productMatches(contract,response) || !detail.recommendedState || !['same-state','different-state'].includes(detail.status) || detail.matchingWarnings.length || detail.reviewReasons.length) return 'review';
  return contract.estado === detail.recommendedState ? 'same' : 'different';
}
export function dateComparisons(contract: ComparisonContract, response: BrokerContractRecommendationResponse): ComparisonRow[] {
  const detail = response.recommendation.detail;
  const blocked = stateComparison(contract,response) === 'review';
  return DATE_FIELDS.flatMap<ComparisonRow>(field => {
    const source = detail.dates.find(d => d.field === field);
    if (!source || (source.action === 'not-applicable' && productMatches(contract,response))) return [];
    const current = contract[field] ?? null;
    const proposed = source.sourceDate;
    const row = {field,label:labels[field],current,proposed};
    if (blocked || source.action === 'review' || (current && !calendarDay(current))) return [{...row,status:'review' as const,explanation: source.action === 'review' ? reasonLabel(source.reason) : 'A correspondência ou os valores necessitam de revisão.'}];
    if (source.action === 'preserve' && !proposed) return [{...row,status:'missing' as const,explanation:'Sem data no Broker. Manter o valor do CRM.'}];
    if (!['propose','unchanged'].includes(source.action) || (source.sourceKind && source.sourceKind !== 'valid') || !calendarDay(proposed)) return [{...row,status:'review' as const,explanation:'Data da origem não validada.'}];
    const same = calendarDay(current) === calendarDay(proposed);
    return [{...row,status:same?'same' as const:'different' as const,explanation:same?'Datas coincidentes.':current?'Data diferente da registada no CRM.':'Data em falta no CRM.'}];
  });
}
const reasons: Record<string,string> = {
  MATCHING_WARNINGS:'Divergência de identificação', UNKNOWN_COMBINATION:'Combinação de estados desconhecida', RULE_PENDING_CONFIRMATION:'Regra ainda por confirmar', UNKNOWN_CRM_STATE:'Estado CRM desconhecido', UNEXPECTED_SUPPLY_DATA:'Dados de fornecimento inesperados', INVALID_SOURCE_DATE:'Data inválida no Broker', INVALID_CRM_DATE:'Data inválida no CRM', RECOMMENDATION_REVIEW:'Recomendação em revisão', SUPPLY_DATE_UNVERIFIABLE:'Datas do fornecimento por verificar', TERMINATION_BEFORE_ACTIVATION:'Baixa anterior à ativação', ACTIVE_WITH_TERMINATION_DATE:'Fornecimento ativo com data de baixa', PARTIAL_TERMINATION_CONFLICT:'Conflito nas datas de baixa parcial', CRM_PARTIAL_TERMINATION_CONFLICT:'Conflito com a baixa parcial do CRM', MISSING_REQUIRED_DATE:'Data obrigatória em falta', PARTIAL_BOTH_TERMINATIONS:'Ambos os fornecimentos com baixa', PARTIAL_WRONG_TERMINATION:'Baixa no fornecimento incorreto', SOURCE_DATE_INCONSISTENCY:'Datas incoerentes na origem', PRODUCT_MISMATCH:'Produto divergente', PRODUCT_UNDETERMINED:'Produto indeterminado', CPE_MISMATCH:'CPE divergente', CUI_MISMATCH:'CUI divergente', CPE_MISSING_BROKER:'CPE em falta no Broker', CPE_MISSING_CRM:'CPE em falta no CRM', CUI_MISSING_BROKER:'CUI em falta no Broker', CUI_MISSING_CRM:'CUI em falta no CRM', UNKNOWN_GENERAL_STATE:'Estado geral desconhecido', UNKNOWN_UCLOUD_STATE:'Estado Ucloud desconhecido', INVALID_DATE:'Data inválida', MISSING_SIGNATURE_DATE:'Assinatura em falta', MISSING_ACTIVATION_DATE:'Ativação em falta', MISSING_TERMINATION_DATE:'Baixa em falta', MISSING_SOURCE_STATE_DATE:'Data do estado em falta', INVALID_SUPPLY_IDENTIFIER:'Identificador de fornecimento inválido'
};
export function reasonLabel(code: string): string { return reasons[code] ?? code; }

/** Include relevant values even when a partial socket event does not update updatedAt. */
export function contractComparisonKey(contract: ComparisonContract & Partial<Pick<RepsolContractDetail,'updatedAt'|'cpe'|'cui'>>): string {
  return JSON.stringify([contract.id,contract.idRegisto,contract.tipoProduto,contract.cpe,contract.cui,
    contract.updatedAt,contract.estado,...DATE_FIELDS.map(field=>contract[field]??null)]);
}
