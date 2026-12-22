import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import type { BrokerManualRequest, BrokerManualResponse, BrokerSettingsResponse, BrokerSettingsAudit } from '../../../../../core/models/repsol-broker-settings.model';
import { RepsolBrokerService } from '../../../../../core/services/repsol-broker';
import { LoadingSkeleton } from '../../../../../shared/components/loading-skeleton/loading-skeleton';
import { buildManualRequest, buildSettingsPatch, canPublish, canSchedule, currentLisbonMonth, manualDraft, settingsChangeLabel, settingsDraft, supportsCalendar, intervalLabel, type SettingsDraft } from './broker-settings-display';

@Component({selector:'app-broker-settings',standalone:true,imports:[FormsModule,RouterLink,LoadingSkeleton],templateUrl:'./broker-settings.html',styleUrl:'./broker-settings.scss',changeDetection:ChangeDetectionStrategy.OnPush})
export class BrokerSettingsPage implements OnInit {
  private readonly broker=inject(RepsolBrokerService);
  private readonly destroyRef=inject(DestroyRef);
  readonly data=signal<BrokerSettingsResponse|null>(null);
  readonly busy=signal(false);
  readonly error=signal('');
  readonly settingsError=signal('');
  readonly settingsNotice=signal('');
  readonly conflict=signal(false);
  readonly manualError=signal('');
  readonly pending=signal<BrokerManualRequest|null>(null);
  readonly attempted=signal(false);
  readonly submitted=signal<BrokerManualResponse|null>(null);
  readonly history=signal<BrokerSettingsAudit[]|null>(null);
  readonly historyNext=signal<number|null>(null);
  readonly historyError=signal('');
  readonly historyBusy=signal(false);
  readonly canPublish=canPublish;
  readonly canSchedule=canSchedule;
  readonly supportsCalendar=supportsCalendar;
  readonly intervalLabel=intervalLabel;
  readonly settingsChangeLabel=settingsChangeLabel;
  readonly weekdays=['Domingo','Segunda-feira','Terça-feira','Quarta-feira','Quinta-feira','Sexta-feira','Sábado'];
  readonly maxMonth=currentLisbonMonth();
  draft:SettingsDraft|null=null;
  manual=manualDraft();
  private readonly df=new Intl.DateTimeFormat('pt-PT',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Lisbon'});
  formatDate(value:string|null):string {const date=new Date(value??'');return Number.isFinite(+date)?this.df.format(date):'—';}
  ngOnInit():void {this.reload();}
  private install(data:BrokerSettingsResponse):void {this.data.set(data);this.draft=supportsCalendar(data.capabilities)?settingsDraft(data.settings):null;this.conflict.set(false);}
  private forbidden(e:HttpErrorResponse):boolean {if(e.status===401||e.status===403){this.data.set(null);this.draft=null;this.history.set(null);this.historyNext.set(null);this.submitted.set(null);this.error.set('Não tem permissão para gerir esta integração.');return true;}return false;}
  reload():void {
    if(this.busy()||this.historyBusy())return;
    this.busy.set(true);this.error.set('');this.settingsError.set('');this.settingsNotice.set('');
    this.broker.getSettings().pipe(takeUntilDestroyed(this.destroyRef),finalize(()=>this.busy.set(false))).subscribe({next:r=>this.install(r),error:(e:HttpErrorResponse)=>{this.data.set(null);this.draft=null;if(!this.forbidden(e))this.error.set('Não foi possível consultar as configurações. Tente novamente.');}});
  }
  save():void {
    const data=this.data(),draft=this.draft;if(this.busy()||this.historyBusy()||this.pending()||this.conflict()||!data||!draft)return;
    this.settingsError.set('');this.settingsNotice.set('');
    let patch;try{patch=buildSettingsPatch(data.settings,data.capabilities,draft);}catch(e){this.settingsError.set(e instanceof Error?e.message:'Configuração inválida.');return;}
    if(!patch){this.settingsNotice.set('Não existem alterações por guardar.');return;}
    this.busy.set(true);
    this.broker.updateSettings(patch).pipe(takeUntilDestroyed(this.destroyRef),finalize(()=>this.busy.set(false))).subscribe({next:r=>{this.install(r);this.history.set(null);this.historyNext.set(null);this.settingsNotice.set(r.changed?'Configurações guardadas.':'Não existem alterações por guardar.');},error:(e:HttpErrorResponse)=>{if(this.forbidden(e))return;if(e.status===409){this.conflict.set(true);this.settingsError.set('As configurações foram alteradas por outro pedido. Recarregue antes de guardar.');}else if(e.status===400)this.settingsError.set(e.error?.message || 'Configuração inválida.');else this.settingsError.set('Não foi possível confirmar a gravação. Recarregue para verificar a configuração atual.');}});
  }
  changeScope(scope: typeof this.manual.scope):void {this.manual.scope=scope;this.manualError.set('');}
  addMonth():void {if(!this.pending()&&this.manual.months.length<600)this.manual.months.push('');}
  removeMonth(index:number):void {if(!this.pending()&&this.manual.months.length>1)this.manual.months.splice(index,1);}
  prepare():void {
    if(this.busy()||this.historyBusy()||this.pending()||!this.data())return;
    this.manualError.set('');this.submitted.set(null);
    try{const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');this.pending.set(buildManualRequest(this.manual,this.data()!.capabilities,id,currentLisbonMonth()));this.attempted.set(false);}catch(e){this.manualError.set(e instanceof Error?e.message:'Pedido inválido.');}
  }
  discard():void {if(this.busy()||this.attempted())return;this.pending.set(null);this.manualError.set('');}
  /** Unknown outcome: retain the exact payload/key for retries. Never silently create another run. */
  submit():void {
    const request=this.pending(),data=this.data();if(this.busy()||this.historyBusy()||!request||!data)return;
    if(request.mode==='apply'&&!canPublish(data.capabilities)){this.manualError.set('A publicação deixou de estar autorizada. Consulte o histórico antes de iniciar outro pedido.');return;}
    const retry=this.attempted();this.attempted.set(true);this.busy.set(true);this.manualError.set('');
    this.broker.createRun(request).pipe(takeUntilDestroyed(this.destroyRef),finalize(()=>this.busy.set(false))).subscribe({next:r=>{this.submitted.set(r);this.pending.set(null);this.attempted.set(false);},error:(e:HttpErrorResponse)=>{
      if(this.forbidden(e))return;
      const code=e.error?.code;
      if(!retry&&(e.status===400||e.status===415||(e.status===409&&code==='BROKER_HISTORY_UNAVAILABLE'))){this.pending.set(null);this.attempted.set(false);this.manualError.set(code==='BROKER_HISTORY_UNAVAILABLE'?'Histórico não configurado ou inválido no backend.':e.status===400?'Pedido rejeitado: verifique os meses permitidos e a autorização de publicação.':'Formato de pedido rejeitado.');}
      else this.manualError.set('Não foi possível confirmar a criação. Tente novamente com o mesmo identificador ou consulte o histórico antes de sair da página.');
    }});
  }
  loadHistory(more=false):void {
    if(this.busy()||this.historyBusy()||!this.data()||(more&&this.historyNext()===null))return;
    const cursor=more?this.historyNext()??undefined:undefined;this.historyBusy.set(true);this.historyError.set('');
    this.broker.getSettingsHistory(cursor).pipe(takeUntilDestroyed(this.destroyRef),finalize(()=>this.historyBusy.set(false))).subscribe({next:r=>{if(!this.data())return;this.history.set(more?[...(this.history()??[]),...r.items]:r.items);this.historyNext.set(r.nextBeforeRevision);},error:(e:HttpErrorResponse)=>{if(!this.forbidden(e))this.historyError.set('Não foi possível consultar o histórico de configurações.');}});
  }
}
