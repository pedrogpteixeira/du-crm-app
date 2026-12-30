import { individualAutoProviders, IndividualAutoProvider } from '../../core/services/individual-commission-autos';
import { DatePipe } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { AgreementMember, AgreementTeam, AgreementTeamDetail, AgreementVersion, IndividualCommissionAgreementsService } from '../../core/services/individual-commission-agreements';
import { Auth } from '../../core/services/auth';
import { ToastService } from '../../core/services/toast';
import { LoadingSkeleton } from '../../shared/components/loading-skeleton/loading-skeleton';

interface Row extends AgreementMember { draft: string; referenceDraft: string; ownDraft: string; conflict: boolean }
function valueText(value:number|null|undefined) { return value==null?'':String(value/100).replace('.',','); }
export function parseRate(value:string):number|null|undefined {
  const text=value.trim();
  if(!text)return null;
  if(!/^\d{1,3}(?:[.,]\d{1,2})?$/.test(text))return undefined;
  const [whole,fraction='']=text.split(/[.,]/);
  const bps=Number(whole)*100+Number(fraction.padEnd(2,'0'));
  return bps<=10000?bps:undefined;
}

@Component({
  selector:'app-individual-commission-agreements',
  imports:[DatePipe,FormsModule,LoadingSkeleton],
  templateUrl:'./individual-commission-agreements.html',
  styleUrls: ['../individual-commission-autos/individual-commission-common.scss', './individual-commission-agreements.scss']
})
export class IndividualCommissionAgreements {
  private readonly api=inject(IndividualCommissionAgreementsService);
  private readonly auth=inject(Auth);
  private readonly destroy=inject(DestroyRef);
  private readonly toast=inject(ToastService);
  readonly teams=signal<AgreementTeam[]>([]);
  readonly teamId=signal('');
  readonly providers=individualAutoProviders;
  readonly provider=signal<IndividualAutoProvider>(individualAutoProviders[0].key);
  readonly providerName=computed(()=>this.providers.find(p=>p.key===this.provider())?.name??this.provider());
  readonly rows=signal<Row[]>([]);
  readonly search=signal('');
  readonly loading=signal(false);
  readonly saving=signal<string|null>(null);
  readonly error=signal('');
  readonly historyError=signal('');
  readonly historyFor=signal<Row|null>(null);
  readonly history=signal<AgreementVersion[]|null>(null);
  readonly historyOwn=signal(false);
  readonly historyBusy=signal(false);
  readonly draftCount=computed(()=>this.rows().reduce((count,row)=>count+Number(this.dirty(row,false))+Number(this.dirty(row,true)),0));
  readonly editableCount=computed(()=>this.rows().filter(m=>this.canEdit(m)).length);
  readonly count=computed(()=>this.rows().filter(m=>this.canEdit(m)&&m.rateBps!==null&&m.referenceRateBps!=null).length);
  readonly visible=computed(()=>{
    const norm=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt');
    const q=norm(this.search().trim());
    return this.rows().filter(m=>norm(m.name+' '+m.position).includes(q));
  });
  private requestId=0;
  private historyId=0;
  ngOnInit(){this.refresh();}
  refresh(){
    if(this.saving()||this.loading()||this.draftCount())return;
    this.loading.set(true); this.error.set(''); this.closeHistory();
    this.api.teams().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:teams=>{
        this.teams.set(teams);
        const team=teams.find(t=>t.id===this.teamId())??teams[0];
        this.loading.set(false);
        this.selectTeam(team?.id??'');
      },
      error:e=>{this.loading.set(false);this.teams.set([]);this.rows.set([]);this.teamId.set('');this.error.set(e.error?.message??'Não foi possível carregar as equipas.');}
    });
  }
  selectProvider(provider:IndividualAutoProvider){
    if(this.saving()||this.loading()||this.draftCount()||!this.providers.some(p=>p.key===provider))return;
    this.provider.set(provider);
    this.selectTeam(this.teamId());
  }
  selectTeam(id:string){
    if(this.saving()||this.draftCount())return;
    const requestId=++this.requestId;
    this.teamId.set(id); this.rows.set([]);this.search.set('');this.error.set('');this.closeHistory();
    if(!id){this.loading.set(false);return;}
    this.loading.set(true);
    this.api.members(id,this.provider()).pipe(takeUntilDestroyed(this.destroy),finalize(()=>{
      if(requestId===this.requestId)this.loading.set(false);
    })).subscribe({
      next:(detail:AgreementTeamDetail)=>{
        if(requestId!==this.requestId)return;
        if(detail.teamId!==id||detail.provider!==this.provider()){this.error.set("A resposta não corresponde à equipa e comercializadora selecionadas.");return;}
        this.rows.set(detail.members.map(m=>({...m,draft:valueText(m.rateBps),referenceDraft:valueText(m.referenceRateBps),ownDraft:valueText(m.ownReferenceRateBps),conflict:false})));
      },
      error:e=>{if(requestId===this.requestId)this.error.set(e.error?.message??'Não foi possível carregar os membros.');}
    });
  }
  discardDrafts(){
    if(this.saving()||this.loading())return;
    this.rows.update(rows=>rows.map(row=>({...row,draft:valueText(row.rateBps),referenceDraft:valueText(row.referenceRateBps),ownDraft:valueText(row.ownReferenceRateBps)})));
  }
  edit(row:Row,draft:string){
    if(!this.canEdit(row))return;
    this.rows.update(rows=>rows.map(m=>m.membershipId===row.membershipId?{...m,draft}:m));
  }
  editReference(row:Row,referenceDraft:string){
    if(!this.canEdit(row))return;
    this.rows.update(rows=>rows.map(m=>m.membershipId===row.membershipId?{...m,referenceDraft}:m));
  }
  canEdit(row:AgreementMember){return row.agreementEditable!==false&&row.userId!==this.auth.getCurrentUser()?.id;}
  // The backend grants this flag to the responsible member and Super Admins.
  canEditOwn(row:AgreementMember){return row.ownAgreementEditable===true;}
  agreementKinds(row:AgreementMember): ('own'|'partner'|'readonly')[] {
    const kinds: ('own'|'partner'|'readonly')[]=[];
    if(this.canEditOwn(row))kinds.push('own');
    if(this.canEdit(row))kinds.push('partner');
    return kinds.length?kinds:['readonly'];
  }
  editOwn(row:Row,ownDraft:string){
    if(!this.canEditOwn(row))return;
    this.rows.update(rows=>rows.map(m=>m.membershipId===row.membershipId?{...m,ownDraft}:m));
  }
  invalid(row:Row,own=this.canEditOwn(row)&&!this.canEdit(row)){
    if(own)return this.canEditOwn(row)&&parseRate(row.ownDraft)===undefined;
    const partner=parseRate(row.draft),reference=parseRate(row.referenceDraft);
    return this.canEdit(row)&&(partner===undefined||reference===undefined||((partner===null)!==(reference===null)));
  }
  dirty(row:Row,own=this.canEditOwn(row)&&!this.canEdit(row)){if(own)return this.canEditOwn(row)&&parseRate(row.ownDraft)!==(row.ownReferenceRateBps??null);return this.canEdit(row)&&(parseRate(row.draft)!==row.rateBps||parseRate(row.referenceDraft)!==(row.referenceRateBps??null));}
  format(rate:number|null|undefined){return rate==null?'Por definir':valueText(rate)+'%';}
  save(row:Row,own=this.canEditOwn(row)&&!this.canEdit(row)){
    if(own?!this.canEditOwn(row):!this.canEdit(row))return;
    const value=parseRate(row.draft),reference=parseRate(row.referenceDraft),ownReference=parseRate(row.ownDraft);
    if(this.invalid(row,own)||!this.dirty(row,own)||row.conflict||this.saving()||this.loading())return;
    if(own ? ownReference===undefined : value===undefined||reference===undefined)return;
    this.saving.set(row.membershipId+(own?":own":":partner"));this.closeHistory();
    const request=own?this.api.saveOwn(this.teamId(),this.provider(),row,ownReference!):this.api.save(this.teamId(),this.provider(),row,value!,reference!);
    request.pipe(takeUntilDestroyed(this.destroy),finalize(()=>this.saving.set(null))).subscribe({
      next:version=>{
        this.rows.update(rows=>rows.map(m=>m.membershipId===row.membershipId?{...m,...version,
          // Both configurations share a revision. Keep any unsaved draft of the other kind.
          draft:own?m.draft:valueText(version.rateBps),
          referenceDraft:own?m.referenceDraft:valueText(version.referenceRateBps),
          ownDraft:own?valueText(version.ownReferenceRateBps):m.ownDraft,
          conflict:false}:m));
        this.toast.success('Acordo guardado.');
      },
      error:e=>{
        if(e.status===409||e.status===403||e.status===404)this.rows.update(rows=>rows.map(m=>m.membershipId===row.membershipId?{...m,conflict:true}:m));
        this.toast.error(e.error?.message??'Não foi possível guardar o acordo.');
      }
    });
  }
  closeHistory(){this.historyId++;this.historyFor.set(null);this.history.set(null);this.historyBusy.set(false);this.historyError.set('');}
  showHistory(row:Row,own=this.canEditOwn(row)&&!this.canEdit(row)){
    this.closeHistory();
    const id=this.historyId;
    this.historyFor.set(row);this.historyOwn.set(own);this.historyBusy.set(true);
    this.api.history(this.teamId(),this.provider(),row.userId).pipe(takeUntilDestroyed(this.destroy),finalize(()=>{
      if(id===this.historyId)this.historyBusy.set(false);
    })).subscribe({
      next:result=>{
        if(id!==this.historyId)return;
        if(result.membershipId!==row.membershipId||result.provider!==this.provider()){this.historyError.set('A associação mudou. Atualiza a equipa.');return;}
        this.history.set(result.history);
      },
      error:e=>{if(id===this.historyId)this.historyError.set(e.error?.message??'Não foi possível carregar o histórico.');}
    });
  }
}
