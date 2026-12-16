import type { BrokerManualRequest, BrokerSettings, BrokerSettingsCapabilities, BrokerSettingsPatch, BrokerSettingsValues } from '../../../../../core/models/repsol-broker-settings.model';

export interface SettingsDraft {
  regularEnabled: boolean; interval: number | null;
  fullEnabled: boolean; frequency: 'weekly' | 'monthly'; dayOfWeek: number; dayOfMonth: number | null; time: string;
}
export interface ManualDraft { scope: BrokerManualRequest['scope']; months: string[]; }
export function settingsDraft(s: BrokerSettings): SettingsDraft {
  return {regularEnabled:s.regularSync.enabled,interval:s.regularSync.intervalMinutes,fullEnabled:s.fullSync.enabled,frequency:s.fullSync.frequency,dayOfWeek:s.fullSync.dayOfWeek,dayOfMonth:s.fullSync.dayOfMonth,time:s.fullSync.time};
}
export const manualDraft = (): ManualDraft => ({scope:'regular',months:['']});
export const canPublish = (c: BrokerSettingsCapabilities): boolean => c.manualApplySupported === true && c.contractWritesSupported === false && c.manualApplyPurpose === 'publish-recommendations' && c.manualPublicationAllScopes === true;
export const canSchedule = (c: BrokerSettingsCapabilities, full = false): boolean => canPublish(c) && c.scheduledPublicationSupported === true && (!full || c.fullHistoryConfigured === true);
function integer(v: number | null, min: number, max: number, message: string): number {
  if (v === null || !Number.isSafeInteger(v) || v < min || v > max) throw new Error(message);
  return v;
}
export function buildSettingsPatch(s: BrokerSettings, c: BrokerSettingsCapabilities, d: SettingsDraft): BrokerSettingsPatch | null {
  if (!s.regularSync.enabled && d.regularEnabled && !canSchedule(c)) throw new Error('A publicação agendada está desativada no backend.');
  if (!s.fullSync.enabled && d.fullEnabled && !canSchedule(c,true)) throw new Error('A publicação integral requer scheduler ativo e histórico configurado.');
  const intervalMinutes=integer(d.interval,c.minIntervalMinutes,c.maxIntervalMinutes,`Intervalo: valor inteiro entre ${c.minIntervalMinutes} e ${c.maxIntervalMinutes} minutos.`);
  if (d.frequency !== 'weekly' && d.frequency !== 'monthly') throw new Error('Frequência inválida.');
  const dayOfWeek=integer(d.dayOfWeek,0,6,'Dia da semana inválido.');
  const dayOfMonth=integer(d.dayOfMonth,1,28,'Dia do mês: entre 1 e 28.');
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(d.time)) throw new Error('Indique uma hora no formato HH:mm.');
  const regularSync: NonNullable<BrokerSettingsPatch['regularSync']> = {};
  const fullSync: NonNullable<BrokerSettingsPatch['fullSync']> = {};
  if (d.regularEnabled !== s.regularSync.enabled) regularSync.enabled=d.regularEnabled;
  if (intervalMinutes !== s.regularSync.intervalMinutes) regularSync.intervalMinutes=intervalMinutes;
  if (d.fullEnabled !== s.fullSync.enabled) fullSync.enabled=d.fullEnabled;
  if (d.frequency !== s.fullSync.frequency) fullSync.frequency=d.frequency;
  if (dayOfWeek !== s.fullSync.dayOfWeek) fullSync.dayOfWeek=dayOfWeek;
  if (dayOfMonth !== s.fullSync.dayOfMonth) fullSync.dayOfMonth=dayOfMonth;
  if (d.time !== s.fullSync.time) fullSync.time=d.time;
  const regular=Object.keys(regularSync).length>0, full=Object.keys(fullSync).length>0;
  return regular||full ? {revision:s.revision,...(regular?{regularSync}:{}),...(full?{fullSync}:{})} : null;
}
export function currentLisbonMonth(reference = new Date()): string {
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit'}).formatToParts(reference);
  return `${parts.find(p=>p.type==='year')?.value}-${parts.find(p=>p.type==='month')?.value}`;
}
export function buildManualRequest(d: ManualDraft,c: BrokerSettingsCapabilities,requestId: string,maxMonth: string): BrokerManualRequest {
  if (!['regular','full','periods'].includes(d.scope)) throw new Error('Pedido inválido.');
  if (!canPublish(c)) throw new Error('A publicação de recomendações não está autorizada pela API.');
  const base={requestId,scope:d.scope,mode:'apply' as const};
  if (d.scope!=='periods') return base;
  if (d.months.length<1||d.months.length>600) throw new Error('Selecione entre 1 e 600 meses.');
  const unique=new Set<string>();
  for(const month of d.months){
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||+month.slice(0,4)<1900||month>maxMonth) throw new Error('Selecione meses válidos, não posteriores ao mês atual.');
    if(unique.has(month)) throw new Error('Existem meses repetidos.');
    unique.add(month);
  }
  return {...base,periods:[...unique].sort().map(m=>({year:+m.slice(0,4),month:+m.slice(5,7)}))};
}
export function settingsChangeLabel(s: BrokerSettingsValues): string {
  const day=s.fullSync.frequency==='weekly'?['domingo','segunda-feira','terça-feira','quarta-feira','quinta-feira','sexta-feira','sábado'][s.fullSync.dayOfWeek]:`dia ${s.fullSync.dayOfMonth}`;
  return `Regular: ${s.regularSync.enabled?'ativo':'inativo'}, ${s.regularSync.intervalMinutes} min · Integral: ${s.fullSync.enabled?'ativo':'inativo'}, ${s.fullSync.frequency==='weekly'?'semanal':'mensal'}, ${day} às ${s.fullSync.time}`;
}
