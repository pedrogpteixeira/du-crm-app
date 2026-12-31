import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { IndividualPaymentLedger } from './individual-commission-payments';
import { environment } from '../../../environments/environment';

export const individualAutoProviders = [
  {key:'portulogos-b2b',name:'Portulogos B2B'},{key:'edp',name:'EDP'},
  {key:'ezu-b2b',name:'Ezu B2B'},{key:'nossa-energia-b2b',name:'Nossa Energia B2B'},
  {key:'audax-b2b',name:'Audax B2B'},{key:'plenitude-b2b',name:'Plenitude B2B'},{key:'endesa-b2b',name:'Endesa B2B'}
] as const;
export type IndividualAutoProvider=typeof individualAutoProviders[number]['key'];
export interface IndividualAutoFilters {teamId:string;provider:IndividualAutoProvider;periodStart:string;periodEnd:string}
export interface IndividualAutoItem {
  contractId:string;clientName?:string;productType?:string;state?:string;activationDate:string;
  consumption?:string;go?:string;method?:'consumption-go'|'portulogos-condominium'|'portulogos-vantagem';segment?:string;power?:string;referenceRateBps?:number;partnerRateBps?:number;memberUserId:string;memberName:string;adminUserId:string;adminName:string;
  ownContract:boolean;memberRateBps:number;adminRateBps:number;totalCents:number;memberCents:number;adminCents:number;
}
export interface IndividualAutoSummary extends IndividualAutoFilters {
  paidCents?:number;outstandingCents?:number;
  canDelete?:boolean;deleteBlockedReason?:"permission"|"payments"|"unverified";
  id:string;teamName:string;createdBy:string;createdByName:string;createdAt:string;
  templateRevision:number;formulaVersion:number;itemCount:number;totalCents:number;memberCents:number;adminCents:number;
}
export interface IndividualAutoDetail extends IndividualAutoSummary {items:IndividualAutoItem[];paymentLedger?:IndividualPaymentLedger|null;paymentLedgerError?:string}
export interface IndividualAutoPreview extends Omit<IndividualAutoDetail,'id'|'createdAt'> {
  emptyReason?:string;canEmit?:true;fingerprint:string;issues:{contractId:string;clientName?:string;status:string;message:string}[];
}
export interface IndividualPartnerDraftItem {
  contractId:string; clientName?:string; memberName?:string; memberUserId:string|null; activationDate?:string;
  productType?:string; segment?:string; method:'consumption-go'|'portulogos-condominium'|'portulogos-vantagem';
  consumption?:string; consumptionUnit?:'kWh'; go?:string; power?:string;
  referenceRateBps?:number; partnerRateBps?:number; partnerCents:number;
}
export interface IndividualPartnerPreview extends IndividualAutoFilters {
  teamName:string; formulaVersion:number; canEmit:false; partnerCents:number; fingerprint:string;
  pendingPartnerItems:IndividualPartnerDraftItem[];
  issues:{contractId:string;clientName?:string;status:string;message:string}[];
}
export interface IndividualAutoAudit {
  autoId:string;checkedAt:string;status:'ok'|'failed';
  checks:{code:string;label:string;status:'ok'|'failed';detail:string}[];
  issues:{scope:string;reference:string;message:string}[];
  note:string;
}
@Injectable({providedIn:'root'})
export class IndividualCommissionAutosService {
  private readonly http=inject(HttpClient);
  private readonly url=environment.apiUrl+'/api/individual-commissions/autos';
  preview(filters:IndividualAutoFilters){return this.http.post<IndividualAutoPreview|IndividualPartnerPreview>(this.url+'/preview',filters);}
  generate(filters:IndividualAutoFilters,fingerprint:string){return this.http.post<IndividualAutoDetail>(this.url,{...filters,fingerprint});}
  list(teamId:string,after?:string){
    return this.http.get<{items:IndividualAutoSummary[];nextAfter:string|null}>(this.url+'/teams/'+encodeURIComponent(teamId),{params:after?{after}:{}});
  }
  private autoUrl(teamId:string,id:string){return this.url+'/teams/'+encodeURIComponent(teamId)+'/'+encodeURIComponent(id);}
  delete(teamId:string,id:string){return this.http.delete<{id:string}>(this.autoUrl(teamId,id));}
  audit(teamId:string,id:string){return this.http.get<IndividualAutoAudit>(this.autoUrl(teamId,id)+'/audit');}
  export(teamId:string,id:string){return this.http.get(this.autoUrl(teamId,id)+'/export',{responseType:'blob'});}
  detail(teamId:string,id:string){return this.http.get<IndividualAutoDetail>(this.autoUrl(teamId,id),{params:{includePayments:'1'}});}
}
