import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, Input, Output, EventEmitter, OnChanges, OnDestroy, SimpleChanges, inject, signal } from '@angular/core';
import { Subscription } from 'rxjs';
import { Auth } from '../../../../core/services/auth';
import { isRepsolBrokerAdminRole } from '../../../../core/config/repsol-broker-access';
import { RepsolBrokerService } from '../../../../core/services/repsol-broker';
import type { RepsolContractDetail } from '../../../../core/services/repsol-contract';
import type { BrokerContractRecommendationResponse, BrokerAcceptanceField } from '../../../../core/models/repsol-broker-contract.model';
import { contractComparisonKey, dateComparisons, dateLabel, identityMatches, productMatches, reasonLabel, stateComparison } from './broker-contract-display';

@Component({selector:'app-broker-contract-recommendation', standalone:true, templateUrl:'./broker-contract-recommendation.html', styleUrl:'./broker-contract-recommendation.scss', changeDetection:ChangeDetectionStrategy.OnPush})
export class BrokerContractRecommendation implements OnChanges, OnDestroy {
  @Input({required:true}) contract!: RepsolContractDetail;
  @Input() canAccept = false;
  @Output() accepted = new EventEmitter<void>();
  @Output() reloadRequested = new EventEmitter<void>();
  readonly reloadRequired = signal(false);
  private reviewKey: string | null = null;
  private readonly broker = inject(RepsolBrokerService);
  private readonly auth = inject(Auth);
  private request?: Subscription;
  private acceptanceRequest?: Subscription;
  readonly selected = signal<BrokerAcceptanceField[]>([]);
  readonly reviewing = signal(false);
  readonly submitting = signal(false);
  readonly acceptanceMessage = signal('');
  readonly acceptanceFailed = signal(false);
  private key = '';
  readonly response = signal<BrokerContractRecommendationResponse | null>(null);
  readonly status = signal<'loading'|'ready'|'empty'|'error'|'no-id'|'accepted'>('loading');
  readonly error = signal('');
  readonly expanded = signal(true);
  readonly dateLabel = dateLabel;
  readonly reasonLabel = reasonLabel;
  get allowed(): boolean { const user = this.auth.getCurrentUser(); return Boolean(user?.id && isRepsolBrokerAdminRole(user.role)); }
  ngOnChanges(changes: SimpleChanges): void {
    // Invalidate observations if the identity changes, including a change to the supply IDs.
    const key = JSON.stringify([contractComparisonKey(this.contract),this.allowed]);
    if (this.submitting()) return;
    if (!this.canAccept) this.resetSelection();
    if (key !== this.key || (this.reloadRequired() && Boolean(changes['contract']))) { this.key = key; this.reloadRequired.set(false); this.refresh(); }
  }
  ngOnDestroy(): void { this.request?.unsubscribe(); this.acceptanceRequest?.unsubscribe(); }
  refresh(): void {
    if(this.submitting()) return;
    if(this.reloadRequired()) { this.reloadRequested.emit(); return; }
    this.request?.unsubscribe(); this.response.set(null); this.error.set(''); this.resetSelection(); this.acceptanceMessage.set('');
    if (!this.allowed) { this.status.set('error'); return; }
    if (!this.contract.idRegisto) { this.status.set('no-id'); return; }
    this.status.set('loading');
    this.request = this.broker.getContractRecommendation(this.contract.id).subscribe({
      next: value => {
        if (!this.allowed || !identityMatches(this.contract,value)) { this.status.set('empty'); return; }
        this.response.set(value); this.status.set('ready');
      },
      error: (error: HttpErrorResponse) => {
        if (error.status === 404 && error.error?.code === 'BROKER_RECOMMENDATION_NOT_FOUND') { this.status.set('empty'); return; }
        this.error.set(error.status === 403 ? 'Não tem permissão para consultar esta recomendação.' : 'Não foi possível consultar a recomendação. Tente novamente.'); this.status.set('error');
      }
    });
  }
  get rows() { const value = this.response(); return value ? dateComparisons(this.contract,value) : []; }
  get stateStatus() { const value = this.response(); return value ? stateComparison(this.contract,value) : 'review'; }
  get productChanged() { const value = this.response(); return value ? !productMatches(this.contract,value) : false; }
  get differences() { return Number(this.stateStatus === 'different') + this.rows.filter(row=>row.status==='different').length; }
  get needsReview() { const detail = this.response()?.recommendation.detail; return Boolean(this.response()?.matrixOutdated) || this.stateStatus==='review' || this.rows.some(row=>row.status==='review') || Boolean(detail?.dateWarnings.length || detail?.normalizationWarnings.length); }
  get eligible(): {field:BrokerAcceptanceField;label:string;current:string;proposed:string}[] {
    const result=this.response();const detail=result?.recommendation.detail;
    if(!this.allowed||!this.canAccept||this.reloadRequired()||!result?.acceptanceReady||!detail||result.recommendation.publicationMode!=='recommendation-only'||detail.hasDateReview||this.needsReview||!this.contract.updatedAt||!Number.isFinite(Date.parse(this.contract.updatedAt)))return [];
    const items:{field:BrokerAcceptanceField;label:string;current:string;proposed:string}[]=[];
    if(this.stateStatus==='different'&&detail.recommendedState&&!['Cancelado','Anulado'].includes(detail.recommendedState))items.push({field:'estado',label:'Estado',current:this.contract.estado,proposed:detail.recommendedState});
    for(const row of this.rows)if(row.status==='different')items.push({field:row.field,label:row.label,current:dateLabel(row.current),proposed:dateLabel(row.proposed)});
    return items;
  }
  isEligible(field: BrokerAcceptanceField): boolean { return this.eligible.some(item => item.field === field); }
  get selectedItems(){return this.eligible.filter(item=>this.selected().includes(item.field));}
  resetSelection(){this.selected.set([]);this.reviewing.set(false);this.reviewKey=null;}
  toggleField(field:BrokerAcceptanceField,checked:boolean){if(this.reviewing()||this.submitting()||!this.eligible.some(item=>item.field===field))return;this.selected.update(old=>checked?[...new Set([...old,field])]:old.filter(f=>f!==field));}
  selectAll(){if(!this.reviewing()&&!this.submitting())this.selected.set(this.selectedItems.length===this.eligible.length?[]:this.eligible.map(item=>item.field));}
  private confirmationKey(): string {
    const latest=this.response()?.recommendation;
    return JSON.stringify([contractComparisonKey(this.contract),latest?.detail.jobId,latest?.observedAt,this.selectedItems]);
  }
  reviewSelection(){if(this.selectedItems.length&&this.selectedItems.length===this.selected().length){this.reviewKey=this.confirmationKey();this.reviewing.set(true);this.acceptanceMessage.set('');}}
  confirmSelection(){
    const latest=this.response()?.recommendation;
    if(!latest||!this.reviewing()||this.submitting()||!this.selectedItems.length||this.selectedItems.length!==this.selected().length)return;
    if(this.reviewKey!==this.confirmationKey()){this.resetSelection();this.error.set('Os valores mudaram desde a confirmação. Consulte novamente as recomendações.');this.response.set(null);this.status.set('error');return;}
    if(!Number.isFinite(Date.parse(latest.observedAt))) {this.resetSelection();this.error.set('A publicação não tem uma data de observação válida.');this.response.set(null);this.status.set('error');return;}
    const contractId=this.contract.id;
    const updatedAt=new Date(this.contract.updatedAt).toISOString(),observedAt=new Date(latest.observedAt).toISOString();
    this.submitting.set(true);this.acceptanceMessage.set('');this.acceptanceFailed.set(false);
    this.acceptanceRequest=this.broker.acceptContractRecommendation(contractId,{jobId:latest.detail.jobId,observedAt,updatedAt,fields:[...this.selected()],confirmed:true}).subscribe({
      next:()=>{this.submitting.set(false);this.resetSelection();this.response.set(null);this.key='';if(this.contract.id!==contractId){this.refresh();return;}this.status.set('accepted');this.accepted.emit();},
      error:(error:HttpErrorResponse)=>{this.submitting.set(false);if(this.contract.id!==contractId){this.key='';this.refresh();return;}this.reloadRequired.set(true);this.reviewing.set(false);this.acceptanceFailed.set(true);this.acceptanceMessage.set(error.error?.message||'Não foi possível confirmar a operação. Atualize o contrato antes de tentar novamente.');this.resetSelection();this.response.set(null);this.status.set('error');this.error.set(this.acceptanceMessage()+' Recarregue o contrato antes de tentar novamente.');}
    });
  }
  formatObserved(value: string): string { const date = new Date(value); return Number.isFinite(+date) ? new Intl.DateTimeFormat('pt-PT',{dateStyle:'short',timeStyle:'short',timeZone:'Europe/Lisbon'}).format(date) : '—'; }
  statusLabel(status: string): string { return ({same:'Coincidente',different:'Divergente',review:'Revisão necessária',missing:'Sem data na origem'} as Record<string,string>)[status] ?? status; }
}
