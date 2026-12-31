import { Auth } from '../../core/services/auth';
import { canViewSupplyDates } from '../../core/utils/contract-supply-dates';
import { DatePipe } from '@angular/common';
import { Component, DestroyRef, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { getContractDetailRouteByProvider } from '../../core/config/contract-detail-route';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { IndividualCommissionAgreementsService, AgreementTeam } from '../../core/services/individual-commission-agreements';
import { IndividualCommissionAutosService, IndividualAutoFilters, IndividualAutoAudit, IndividualAutoDetail, IndividualAutoSummary, IndividualAutoPreview, IndividualPartnerPreview, IndividualAutoItem, IndividualAutoProvider, individualAutoProviders } from '../../core/services/individual-commission-autos';
import { LoadingSkeleton } from '../../shared/components/loading-skeleton/loading-skeleton';
import { IndividualAutoPayments } from './individual-auto-payments/individual-auto-payments';
import { ToastService } from '../../core/services/toast';

function localDate(date:Date){
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
export function nextDay(date:string):string|null{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
  const d=new Date(date+'T00:00:00Z');
  if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==date)return null;
  d.setUTCDate(d.getUTCDate()+1);return d.toISOString().slice(0,10);
}
export function beneficiaryTotals(items:IndividualAutoItem[], formulaVersion=1){
  const rows=new Map<string,{name:string;count:number;cents:number}>();
  for(const item of items){
    const add=(id:string,name:string,cents:number)=>{
      const row=rows.get(id)??{name,count:0,cents:0};row.count++;row.cents+=cents;rows.set(id,row);
    };
    if(formulaVersion>=3){add(item.memberUserId,item.memberName,item.memberCents);continue;}
    if(!item.ownContract)add(item.memberUserId,item.memberName,item.memberCents);
    add(item.adminUserId,item.adminName,item.adminCents);
  }
  return [...rows.entries()].map(([id,row])=>({id,...row})).sort((a,b)=>a.name.localeCompare(b.name,'pt'));
}
@Component({
  selector:'app-individual-commission-autos',imports:[DatePipe,FormsModule,RouterLink,LoadingSkeleton,IndividualAutoPayments],
  templateUrl:'./individual-commission-autos.html',styleUrls: ['./individual-commission-common.scss', './individual-commission-autos.scss']
})
export class IndividualCommissionAutos {
  private readonly auth = inject(Auth);
  get showActivation(): boolean {
    const user = this.auth.getCurrentUser();
    return canViewSupplyDates(user?.role, user?.id);
  }
  private readonly api=inject(IndividualCommissionAutosService);
  private readonly agreements=inject(IndividualCommissionAgreementsService);
  private readonly destroy=inject(DestroyRef);
  private readonly toast=inject(ToastService);
  private readonly currency=new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'});
  readonly providers=individualAutoProviders;
  readonly teams=signal<AgreementTeam[]>([]);
  readonly teamId=signal('');
  readonly provider=signal<IndividualAutoProvider>('portulogos-b2b');
  readonly start=signal(localDate(new Date(new Date().getFullYear(),new Date().getMonth(),1)));
  readonly end=signal(localDate(new Date()));
  readonly teamsBusy=signal(false);
  readonly previewBusy=signal(false);
  readonly generating=signal(false);
  readonly historyBusy=signal(false);
  readonly detailBusy=signal(false);
  readonly paymentsBusy=signal(false);
  readonly exportId=signal<string|null>(null);
  readonly auditBusy=signal(false);
  readonly deleting=signal(false);
  readonly deleteTarget=signal<IndividualAutoSummary|null>(null);
  private readonly deleteDialog=viewChild<ElementRef<HTMLDialogElement>>('deleteDialog');
  readonly audit=signal<IndividualAutoAudit|null>(null);
  readonly auditError=signal('');
  readonly busy=computed(()=>this.teamsBusy()||this.previewBusy()||this.generating()||this.historyBusy()||this.detailBusy()||this.paymentsBusy()||this.auditBusy()||this.deleting()||!!this.exportId());
  readonly preview=signal<IndividualAutoPreview|null>(null);
  readonly partnerPreview=signal<IndividualPartnerPreview|null>(null);
  readonly partnerTotals=computed(()=>{
    const totals=new Map<string,{name:string;count:number;cents:number}>();
    for(const item of this.partnerPreview()?.pendingPartnerItems??[]){
      const id=item.memberUserId??item.contractId;
      const row=totals.get(id)??{name:item.memberName??id,count:0,cents:0};
      row.count++;row.cents+=item.partnerCents;totals.set(id,row);
    }
    return [...totals.entries()].map(([id,row])=>({id,...row})).sort((a,b)=>a.name.localeCompare(b.name,'pt'));
  });
  readonly detail=signal<IndividualAutoDetail|null>(null);
  readonly history=signal<IndividualAutoSummary[]>([]);
  readonly nextAfter=signal<string|null>(null);
  readonly error=signal('');
  readonly historyError=signal('');
  readonly confirming=signal(false);
  readonly mode=signal<'create'|'history'>('create');
  readonly displayed=computed(()=>this.detail()??this.preview());
  readonly beneficiaries=computed(()=>beneficiaryTotals(this.displayed()?.items??[],this.displayed()?.formulaVersion??1));
  private readonly filters=computed<IndividualAutoFilters|null>(()=>{
    const end=nextDay(this.end());
    if(!this.teamId()||!nextDay(this.start())||!end||this.start()>=end)return null;
    return {teamId:this.teamId(),provider:this.provider(),periodStart:this.start(),periodEnd:end};
  });
  readonly valid=computed(()=>!!this.filters());
  ngOnInit(){
    this.teamsBusy.set(true);
    this.agreements.teams().pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.teamsBusy.set(false))).subscribe({
      next:teams=>{this.teams.set(teams);this.teamId.set(teams[0]?.id??'');},
      error:e=>this.error.set(e.error?.message??'Não foi possível carregar as equipas.')
    });
  }
  money(cents:number){return this.currency.format(cents/100);}
  contractRoute(provider:IndividualAutoProvider, contractId:string){
    return getContractDetailRouteByProvider(provider,contractId);
  }
  providerName(provider:string){return this.providers.find(p=>p.key===provider)?.name??provider;}
  inclusiveEnd(value:string){const d=new Date(value+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-1);return d.toISOString().slice(0,10);}
  resetPreview(){this.preview.set(null);this.partnerPreview.set(null);this.closeDetail();this.confirming.set(false);this.error.set('');}
  selectTeam(id:string){
    if(this.busy())return;
    this.teamId.set(id);this.resetPreview();this.history.set([]);this.nextAfter.set(null);this.historyError.set('');
    if(this.mode()==='history')this.loadHistory();
  }
  setMode(mode:'create'|'history'){
    if(this.busy()||this.mode()===mode)return;
    this.mode.set(mode);this.resetPreview();
    if(mode==='history')this.loadHistory();
  }
  calculate(){
    const filters=this.filters();if(!filters||this.busy())return;
    this.resetPreview();this.previewBusy.set(true);
    this.api.preview(filters).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.previewBusy.set(false))).subscribe({
      next:result=>{if("canEmit" in result && result.canEmit===false)this.partnerPreview.set(result);else this.preview.set(result as IndividualAutoPreview);},
      error:e=>this.error.set(e.error?.message??'Não foi possível calcular as comissões.')
    });
  }
  generate(){
    const preview=this.preview(),filters=this.filters();
    if(this.partnerPreview()||!this.confirming()||!preview?.itemCount||!filters||this.busy())return;
    this.generating.set(true);this.error.set('');
    this.api.generate(filters,preview.fingerprint).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.generating.set(false))).subscribe({
      next:detail=>{
        this.preview.set(null);this.confirming.set(false);this.mode.set('history');this.detail.set(detail);
        this.toast.success('Auto individual emitido.');
        this.loadHistory();
      },
      error:e=>{
        this.error.set(e.error?.message??'Não foi possível emitir o Auto. Podes tentar novamente.');
        if(e.status===409||e.status===403){this.preview.set(null);this.confirming.set(false);}
      }
    });
  }
  loadHistory(more=false){
    if(!this.teamId()||this.historyBusy()||more&&!this.nextAfter())return;
    if(!more){this.history.set([]);this.nextAfter.set(null);}
    this.historyError.set('');this.historyBusy.set(true);
    this.api.list(this.teamId(),more?this.nextAfter()??undefined:undefined).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.historyBusy.set(false))).subscribe({
      next:result=>{this.history.update(rows=>more?[...rows,...result.items]:result.items);this.nextAfter.set(result.nextAfter);},
      error:e=>this.historyError.set(e.error?.message??'Não foi possível carregar o histórico.')
    });
  }
  updatePaymentSummary(summary:{id:string;paidCents:number;outstandingCents:number}){
    if(this.audit()?.autoId===summary.id){this.audit.set(null);this.auditError.set('');}
    const update=<T extends IndividualAutoSummary>(row:T):T=>({...row,paidCents:summary.paidCents,outstandingCents:summary.outstandingCents,
      ...(summary.paidCents>0?{canDelete:false,deleteBlockedReason:row.deleteBlockedReason==='permission'?'permission' as const:'payments' as const}:{})});
    this.history.update(rows=>rows.map(row=>row.id===summary.id?update(row):row));
    this.detail.update(row=>row?.id===summary.id?update(row):row);
  }
  deletionState(row:IndividualAutoSummary){
    // A just-issued detail may not yet have the eligibility flag; in that case
    // use the authoritative history row once loaded. Never override a denial.
    if(row.canDelete===false || (row.paidCents??0)>0)return row;
    const listed=this.history().find(r=>r.id===row.id);
    if(listed?.canDelete===false||(listed?.paidCents??0)>0)return listed!;
    return row.canDelete===true?row:listed??row;
  }
  showDelete(row:IndividualAutoSummary){
    const state=this.deletionState(row);
    return state.canDelete===true||state.deleteBlockedReason==='payments'||state.deleteBlockedReason==='unverified';
  }
  canDelete(row:IndividualAutoSummary){
    const state=this.deletionState(row);
    return state.canDelete===true&&(row.paidCents??0)===0&&(state.paidCents??0)===0;
  }
  deleteTitle(row:IndividualAutoSummary){
    if(this.canDelete(row))return 'Eliminar Auto';
    return this.deletionState(row).deleteBlockedReason==='payments'||(row.paidCents??0)>0?'Não é possível eliminar um Auto com pagamentos registados.':'Não foi possível confirmar a elegibilidade para eliminação.';
  }
  beginDelete(row:IndividualAutoSummary){
    if(this.busy()||this.deleteTarget()||row.teamId!==this.teamId()||!this.canDelete(row))return;
    const dialog=this.deleteDialog()?.nativeElement;
    if(!dialog)return;
    this.deleteTarget.set(row);dialog.showModal();
  }
  cancelDelete(event?:Event){
    event?.preventDefault();
    if(this.deleting())return;
    this.dismissDelete();
  }
  private dismissDelete(){
    this.deleteDialog()?.nativeElement.close();
    this.deleteTarget.set(null);
  }
  confirmDelete(){
    const row=this.deleteTarget();
    if(!row||this.busy()||row.teamId!==this.teamId())return;
    this.deleting.set(true);
    this.api.delete(row.teamId,row.id).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.deleting.set(false))).subscribe({
      next:()=>{
        this.dismissDelete();
        this.history.update(rows=>rows.filter(r=>r.id!==row.id));
        if(this.detail()?.id===row.id)this.closeDetail();
        this.toast.success('Auto individual eliminado.');
        this.loadHistory();
      },
      error:e=>{
        this.dismissDelete();
        if(this.detail()?.id===row.id)this.closeDetail();
        this.toast.error(e.error?.message??'Não foi possível confirmar a eliminação. Atualiza o histórico.');
        this.loadHistory();
      }
    });
  }
  closeDetail(){this.detail.set(null);this.audit.set(null);this.auditError.set('');}
  validateAudit(){
    const detail=this.detail();if(!detail||this.busy())return;
    this.audit.set(null);this.auditError.set('');this.auditBusy.set(true);
    this.api.audit(detail.teamId,detail.id).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.auditBusy.set(false))).subscribe({
      next:result=>this.audit.set(result),
      error:e=>this.auditError.set(e.error?.message??'Não foi possível validar a auditoria.')
    });
  }
  exportAuto(row:IndividualAutoSummary){
    if(this.busy())return;
    this.exportId.set(row.id);this.historyError.set('');
    this.api.export(row.teamId,row.id).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.exportId.set(null))).subscribe({
      next:blob=>{
        const url=URL.createObjectURL(blob),link=document.createElement('a');
        link.href=url;link.download='auto-individual-'+row.provider+'-'+row.id+'.xlsx';
        document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
        this.toast.success('Excel do Auto individual exportado.');
      },
      error:async e=>{
        let message='Não foi possível exportar o Auto. Consulta a auditoria.';
        if(e.error instanceof Blob){try{const result=JSON.parse(await e.error.text());if(typeof result.message==='string')message=result.message;}catch{/* fallback */}}
        else if(typeof e.error?.message==='string')message=e.error.message;
        this.toast.error(message);
      }
    });
  }
  open(row:IndividualAutoSummary){
    if(this.busy())return;
    this.closeDetail();this.historyError.set('');this.detailBusy.set(true);
    this.api.detail(this.teamId(),row.id).pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.detailBusy.set(false))).subscribe({
      next:detail=>this.detail.set(detail),
      error:e=>this.historyError.set(e.error?.message??'Não foi possível abrir o Auto.')
    });
  }
}
