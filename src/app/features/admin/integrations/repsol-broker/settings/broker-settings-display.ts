import type { BrokerCalendarKind, BrokerCalendarPatch, BrokerManualRequest, BrokerSettings, BrokerSettingsCapabilities, BrokerSettingsPatch, BrokerSettingsValues } from '../../../../../core/models/repsol-broker-settings.model';

export interface SettingsDraft {
  dailyEnabled: boolean; dailyTime: string;
  weeklyEnabled: boolean; weeklyTime: string; dayOfWeek: number;
  monthlyEnabled: boolean; monthlyTime: string; dayOfMonth: number | null;
  minimumExportIntervalSeconds: number | null;
}
export interface ManualDraft { scope: BrokerManualRequest['scope']; months: string[]; }
export function settingsDraft(s: BrokerSettings): SettingsDraft | null {
  const v=s.scheduleV2;
  if (!v) return null;
  return {dailyEnabled:v.daily.enabled,dailyTime:v.daily.time,weeklyEnabled:v.weekly.enabled,weeklyTime:v.weekly.time,dayOfWeek:v.weekly.dayOfWeek,monthlyEnabled:v.monthly.enabled,monthlyTime:v.monthly.time,dayOfMonth:v.monthly.dayOfMonth,minimumExportIntervalSeconds:v.minimumExportIntervalSeconds};
}
export const manualDraft = (): ManualDraft => ({scope:'regular',months:['']});
export const canPublish = (c: BrokerSettingsCapabilities): boolean => c.manualApplySupported === true && c.contractWritesSupported === false && c.manualApplyPurpose === 'publish-recommendations' && c.manualPublicationAllScopes === true;
export const supportsCalendar = (c: BrokerSettingsCapabilities): boolean => c.calendarV2Supported === true;
export const canSchedule = (c: BrokerSettingsCapabilities, full = false): boolean => supportsCalendar(c) && c.calendarExecutionReady === true && canPublish(c) && c.scheduledPublicationSupported === true && (!full || c.fullHistoryConfigured === true);
function integer(v: number | null, min: number, max: number, message: string): number {
  if (v === null || !Number.isSafeInteger(v) || v < min || v > max) throw new Error(message);
  return v;
}
function time(v: string): string {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v)) throw new Error('Indique uma hora válida (HH:mm) em cada agendamento.');
  return v;
}
export function intervalLabel(value: number | null): string {
  if (value === null || !Number.isSafeInteger(value) || value < 0) return '—';
  const h=Math.floor(value/3600), m=Math.floor(value/60)%60, s=value%60;
  return [h ? h+' h' : '', m ? m+' min' : '', s || !value ? s+' s' : ''].filter(Boolean).join(' ');
}
export function buildSettingsPatch(s: BrokerSettings, c: BrokerSettingsCapabilities, d: SettingsDraft): BrokerSettingsPatch | null {
  const v=s.scheduleV2;
  if (!v || !supportsCalendar(c)) throw new Error('Atualize a API para configurar os novos calendários.');
  const min=c.minimumExportIntervalSeconds ?? 1800, max=c.maximumExportIntervalSeconds ?? 86400;
  const interval=integer(d.minimumExportIntervalSeconds,min,max,`Intervalo: valor inteiro entre ${min} e ${max} segundos.`);
  const dailyTime=time(d.dailyTime), weeklyTime=time(d.weeklyTime), monthlyTime=time(d.monthlyTime);
  const dayOfWeek=integer(d.dayOfWeek,0,6,'Dia da semana inválido.');
  const dayOfMonth=integer(d.dayOfMonth,1,28,'Dia do mês: entre 1 e 28.');
  const scheduleV2: BrokerCalendarPatch={};
  const days: Record<BrokerCalendarKind,{enabled:boolean;time:string}> = {
    daily:{enabled:d.dailyEnabled,time:dailyTime},weekly:{enabled:d.weeklyEnabled,time:weeklyTime},monthly:{enabled:d.monthlyEnabled,time:monthlyTime},
  };
  for (const kind of ['daily','weekly','monthly'] as const) {
    const next=days[kind], previous=v[kind];
    const changed: {enabled?:boolean;time?:string;dayOfWeek?:number;dayOfMonth?:number}={};
    if (next.enabled !== previous.enabled) {
      if (next.enabled && !canSchedule(c,kind==='monthly')) throw new Error(kind==='monthly'?'A sincronização mensal requer calendário ativo e histórico configurado.':'A publicação agendada está desativada no backend.');
      changed.enabled=next.enabled;
    }
    if (next.time !== previous.time) changed.time=next.time;
    if (kind==='weekly' && dayOfWeek!==v.weekly.dayOfWeek) changed.dayOfWeek=dayOfWeek;
    if (kind==='monthly' && dayOfMonth!==v.monthly.dayOfMonth) changed.dayOfMonth=dayOfMonth;
    if (Object.keys(changed).length) scheduleV2[kind]=changed;
  }
  if (interval!==v.minimumExportIntervalSeconds) scheduleV2.minimumExportIntervalSeconds=interval;
  return Object.keys(scheduleV2).length ? {revision:s.revision,scheduleV2} : null;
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
  const v=s.scheduleV2;
  if (v) {
    const active=(enabled:boolean)=>enabled?'ativo':'inativo';
    const weekday=['domingo','segunda-feira','terça-feira','quarta-feira','quinta-feira','sexta-feira','sábado'][v.weekly.dayOfWeek];
    return `Diário: ${active(v.daily.enabled)}, ${v.daily.time} · Semanal: ${active(v.weekly.enabled)}, ${weekday}, ${v.weekly.time} · Mensal: ${active(v.monthly.enabled)}, dia ${v.monthly.dayOfMonth}, ${v.monthly.time} · Intervalo mínimo: ${intervalLabel(v.minimumExportIntervalSeconds)}`;
  }
  const day=s.fullSync.frequency==='weekly'?['domingo','segunda-feira','terça-feira','quarta-feira','quinta-feira','sexta-feira','sábado'][s.fullSync.dayOfWeek]:`dia ${s.fullSync.dayOfMonth}`;
  return `Regular: ${s.regularSync.enabled?'ativo':'inativo'}, ${s.regularSync.intervalMinutes} min · Integral: ${s.fullSync.enabled?'ativo':'inativo'}, ${s.fullSync.frequency==='weekly'?'semanal':'mensal'}, ${day} às ${s.fullSync.time}`;
}
