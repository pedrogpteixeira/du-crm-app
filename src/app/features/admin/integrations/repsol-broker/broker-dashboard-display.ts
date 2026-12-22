import type { BrokerCalendarKind, BrokerCalendarSettings } from '../../../../core/models/repsol-broker-settings.model';
import type { BrokerActivityDay, BrokerQueuePacing, BrokerDashboardRun, BrokerDashboardSchedule, BrokerRunState, BrokerScheduleOccurrence } from '../../../../core/models/repsol-broker.model';

export const runLabels: Record<BrokerRunState, string> = {
  pending: 'Pendente', running: 'Em processamento', waiting_auth: 'Aguarda autenticação',
  completed: 'Concluída', failed: 'Falhada', cancelled: 'Cancelada', partial: 'Parcial', unknown: 'Desconhecido',
};
export const calendarKindLabels: Record<BrokerCalendarKind,string> = { daily: 'Diária', weekly: 'Semanal', monthly: 'Mensal' };
export function runKindLabel(run: Pick<BrokerDashboardRun,'kind'|'calendarKind'> & {manualScope?: BrokerDashboardRun['manualScope']}): string {
  if (run.calendarKind) return calendarKindLabels[run.calendarKind] ?? 'Desconhecido';
  if (run.kind === 'regular') return 'Regular';
  if (run.kind === 'full') return 'Integral';
  if (run.kind === 'manual') {
    if (run.manualScope === 'regular') return 'Manual · Regular';
    if (run.manualScope === 'full') return 'Manual · Integral';
    return 'Manual · Períodos';
  }
  return 'Desconhecido';
}
export function modeLabel(mode: string): string {
  // Dashboard does not expose publicationPolicy per run: do not relabel old apply as recommendation-only.
  return ({ 'export-only': 'Exportação sem publicação', preview: 'Pré-visualização (histórico)', apply: 'Publicação / histórico' } as Record<string, string>)[mode] ?? 'Desconhecido';
}
export function durationLabel(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms) || ms < 0) return '—';
  if (ms < 60_000) return `${(ms / 1000).toLocaleString('pt-PT', { maximumFractionDigits: 1 })} s`;
  const seconds = Math.floor(ms / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return `${hours ? `${hours} h ` : ''}${minutes} min ${seconds % 60} s`;
}
export function activityTotals(days: readonly BrokerActivityDay[]) {
  return days.reduce((total, day) => ({ completed: total.completed + day.completed, failed: total.failed + day.failed,
    cancelled: total.cancelled + day.cancelled, rows: total.rows + day.rows, matched: total.matched + day.matched,
    recommended: total.recommended + day.recommended }), { completed: 0, failed: 0, cancelled: 0, rows: 0, matched: 0, recommended: 0 });
}
export function activityScale(days: readonly BrokerActivityDay[]): number {
  return Math.max(1, ...days.map(day => day.completed + day.failed + day.cancelled));
}
export function scheduleLabel(status: BrokerScheduleOccurrence['status']): string {
  return ({ disabled: 'Desativado', 'scheduler-disabled': 'Scheduler desativado', 'publication-disabled': 'Publicação agendada desativada', 'history-unconfigured': 'Histórico por configurar',
    'history-invalid': 'Histórico inválido', 'missing-anchor': 'Sem referência de agendamento',
    'calendar-forecast': 'Previsão de calendário', 'invalid-schedule': 'Agendamento inválido' })[status] ?? 'Desconhecido';
}
export function fullFrequencyLabel(full: BrokerDashboardSchedule['fullSync']): string {
  const weekdays = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  return full.frequency === 'weekly' ? `Semanal · ${weekdays[full.dayOfWeek] ?? '—'}, ${full.time}` : `Mensal · dia ${full.dayOfMonth}, ${full.time}`;
}

export function calendarRuleLabel(kind: BrokerCalendarKind, schedule: BrokerCalendarSettings): string {
  switch(kind) {
    case 'daily': return `Últimos 30 dias · ${schedule.daily.time}`;
    case 'weekly': return `Últimos 90 dias · ${['domingo','segunda-feira','terça-feira','quarta-feira','quinta-feira','sexta-feira','sábado'][schedule.weekly.dayOfWeek] ?? '—'}, ${schedule.weekly.time}`;
    case 'monthly': return `Histórico integral · dia ${schedule.monthly.dayOfMonth}, ${schedule.monthly.time}`;
  }
}
export function pacingLabel(status: BrokerQueuePacing['status']): string {
  return ({uninitialized:'Sem libertação registada',cooldown:'A aguardar intervalo mínimo','eligible-by-time':'Intervalo mínimo cumprido'})[status] ?? 'Desconhecido';
}
