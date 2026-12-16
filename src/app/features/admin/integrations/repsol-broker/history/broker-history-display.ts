import type { BrokerHistoryFilters, BrokerPublicationPolicy, BrokerRunMetrics, BrokerSimulationAvailability } from '../../../../../core/models/repsol-broker-history.model';

export interface HistoryDraft { kind: string; mode: string; status: string; period: string; from: string; to: string; }
export const emptyDraft = (): HistoryDraft => ({ kind: '', mode: '', status: '', period: '', from: '', to: '' });
function day(value: string): Date {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(+date) || date.toISOString().slice(0, 10) !== value) throw new Error('Data de execução inválida.');
  return date;
}
export function historyFilters(draft: HistoryDraft): BrokerHistoryFilters {
  if (draft.period && (!/^\d{4}-(0[1-9]|1[0-2])$/.test(draft.period) || +draft.period.slice(0, 4) < 1900)) throw new Error('Indique o mês do relatório no formato AAAA-MM.');
  const from = draft.from ? day(draft.from) : null;
  const until = draft.to ? day(draft.to) : null;
  if (until) until.setUTCDate(until.getUTCDate() + 1);
  if (from && until && from >= until) throw new Error('A data inicial não pode ser posterior à data final.');
  if (until && until.toISOString().length !== 24) throw new Error('Data final inválida.');
  return { limit: 20, ...(draft.kind ? {kind: draft.kind as BrokerHistoryFilters['kind']} : {}), ...(draft.mode ? {mode: draft.mode as BrokerHistoryFilters['mode']} : {}), ...(draft.status ? {status: draft.status as BrokerHistoryFilters['status']} : {}), ...(draft.period ? {period: draft.period} : {}), ...(from ? {from: from.toISOString()} : {}), ...(until ? {until: until.toISOString()} : {}) };
}
export function publicationLabel(value: BrokerPublicationPolicy): string {
  return ({ 'not-published': 'Sem publicação', 'not-recorded': 'Política não registada', 'legacy-apply': 'Apply histórico (escrita)', 'recommendation-only': 'Só recomendações' })[value] ?? 'Desconhecida';
}
export function simulationLabel(value: BrokerSimulationAvailability['availability']): string {
  return ({ 'not-ready': 'Ainda não disponível', 'not-generated': 'Não gerada', available: 'Disponível', expired: 'Expirada' })[value] ?? 'Desconhecida';
}
export function coveredMetric(metrics: BrokerRunMetrics, stage: keyof BrokerRunMetrics['coverage'], key: keyof BrokerRunMetrics['totals']): number | null {
  return metrics.coverage[stage] > 0 ? metrics.totals[key] : null;
}
export function auditLabel(kind: string): string {
  return ({ initial: 'Primeira recomendação', baseline: 'Início da auditoria', changed: 'Recomendação alterada', 'policy-change': 'Alteração de política' } as Record<string, string>)[kind] ?? kind;
}
export function dateFieldLabel(field: string): string {
  return ({dataAssinatura: 'Assinatura', dataAtivacaoCPE: 'Ativação Luz', dataAtivacaoCUI: 'Ativação Gás', dataBaixaCPE: 'Baixa Luz', dataBaixaCUI: 'Baixa Gás'} as Record<string,string>)[field] ?? field;
}
export function civilDate(value: string | null): string {
  if (!value) return '—';
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? `${value.slice(8,10)}/${value.slice(5,7)}/${value.slice(0,4)}` : value;
}
