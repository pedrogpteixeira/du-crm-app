import {HttpClient} from '@angular/common/http';
import {Injectable,inject} from '@angular/core';
import {environment} from '../../../environments/environment';

export const individualPaymentMethods=['Transferência Bancária','MB Way','Numerário','Outro'] as const;
export type IndividualPaymentMethod=typeof individualPaymentMethods[number];
export const individualPaymentMimeTypes=['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','image/png','image/jpeg','image/webp'];
export const maxPaymentFiles=3;
export const maxPaymentBytes=10*1024*1024;
export interface IndividualPaymentAttachment {id:string;originalName:string;mimetype:string;size:number}
export interface IndividualPayment {
  id:string;autoId:string;beneficiaryId:string;beneficiaryName:string;amountCents:number;
  paymentMethod:IndividualPaymentMethod;paymentMethodOther?:string;createdBy:string;createdByName:string;paidAt:string;
  attachments:IndividualPaymentAttachment[];
}
export interface IndividualPaymentBeneficiary {
  id:string;name:string;totalCents:number;paidCents:number;outstandingCents:number;
  status:'paid'|'pending'|'not-payable';payment:IndividualPayment|null;
}
export interface IndividualPaymentLedger {
  autoId:string;totalCents:number;paidCents:number;outstandingCents:number;beneficiaries:IndividualPaymentBeneficiary[];
}
@Injectable({providedIn:'root'})
export class IndividualCommissionPaymentsService {
  private readonly http=inject(HttpClient);
  private readonly url=environment.apiUrl+'/api/individual-commissions/autos/teams/';
  private root(teamId:string,autoId:string){return this.url+encodeURIComponent(teamId)+'/'+encodeURIComponent(autoId)+'/payments';}
  ledger(teamId:string,autoId:string){return this.http.get<IndividualPaymentLedger>(this.root(teamId,autoId));}
  pay(teamId:string,autoId:string,beneficiaryId:string,method:IndividualPaymentMethod,other:string,files:readonly File[]){
    const data=new FormData();data.append('paymentMethod',method);
    if(method==='Outro')data.append('paymentMethodOther',other.trim());
    for(const file of files)data.append('files',file,file.name);
    return this.http.post<IndividualPayment>(this.root(teamId,autoId)+'/beneficiaries/'+encodeURIComponent(beneficiaryId),data);
  }
  download(teamId:string,autoId:string,paymentId:string,attachmentId:string){
    return this.http.get(this.root(teamId,autoId)+'/'+encodeURIComponent(paymentId)+'/attachments/'+encodeURIComponent(attachmentId),{responseType:'blob'});
  }
}
