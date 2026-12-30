import {DatePipe} from '@angular/common';
import {Component,computed,DestroyRef,inject,input,output,signal} from '@angular/core';
import {FormsModule} from '@angular/forms';
import {takeUntilDestroyed} from '@angular/core/rxjs-interop';
import {finalize} from 'rxjs';
import {IndividualAutoDetail} from '../../../core/services/individual-commission-autos';
import {IndividualCommissionPaymentsService,IndividualPaymentLedger,IndividualPaymentBeneficiary,IndividualPayment,IndividualPaymentAttachment,IndividualPaymentMethod,individualPaymentMethods,individualPaymentMimeTypes,maxPaymentFiles,maxPaymentBytes} from '../../../core/services/individual-commission-payments';
import {ToastService} from '../../../core/services/toast';
import {LoadingSkeleton} from '../../../shared/components/loading-skeleton/loading-skeleton';

@Component({
 selector:'app-individual-auto-payments',imports:[DatePipe,FormsModule,LoadingSkeleton],
 templateUrl:'./individual-auto-payments.html',styleUrls: ['../individual-commission-common.scss', './individual-auto-payments.scss']
})
export class IndividualAutoPayments {
 readonly auto=input.required<IndividualAutoDetail>();
 readonly parentBusy=input(false);
 readonly operationBusy=output<boolean>();
 readonly summary=output<{id:string;paidCents:number;outstandingCents:number}>();
 private readonly api=inject(IndividualCommissionPaymentsService);
 private readonly destroy=inject(DestroyRef);
 private readonly toast=inject(ToastService);
 private readonly currency=new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR'});
 readonly ledger=signal<IndividualPaymentLedger|null>(null);
 readonly loading=signal(false);
 readonly saving=signal(false);
 readonly downloading=signal('');
 readonly error=signal('');
 readonly formError=signal('');
 readonly selected=signal<IndividualPaymentBeneficiary|null>(null);
 readonly viewed=signal<IndividualPayment|null>(null);
 readonly method=signal<IndividualPaymentMethod|''>('');
 readonly other=signal('');
 readonly files=signal<File[]>([]);
 readonly methods=individualPaymentMethods;
 readonly accept=individualPaymentMimeTypes.join(',');
 readonly busy=computed(()=>this.loading()||this.saving()||!!this.downloading());
 readonly blocked=computed(()=>this.busy()||this.parentBusy());
 readonly valid=computed(()=>!!this.selected()&&!!this.method()&&(this.method()!=='Outro'||!!this.other().trim()&&this.other().trim().length<=100)&&this.files().length>0&&!this.formError());
 ngOnInit(){queueMicrotask(()=>{
   if(this.destroy.destroyed)return;
   const auto=this.auto();
   if(auto.paymentLedger){this.publish(auto.paymentLedger);return;}
   if(auto.paymentLedger===null&&auto.paymentLedgerError){this.error.set(auto.paymentLedgerError);return;}
   this.refresh();
 });}
 money(cents:number){return this.currency.format(cents/100);}
 status(row:IndividualPaymentBeneficiary){return row.status==='paid'?'Pago':row.status==='pending'?'Por pagar':'Sem valor a pagar';}
 private publish(ledger:IndividualPaymentLedger){
   this.ledger.set(ledger);this.summary.emit({id:ledger.autoId,paidCents:ledger.paidCents,outstandingCents:ledger.outstandingCents});
 }
 refresh(preserveError=false){
   if(this.busy())return;
   if(!preserveError)this.error.set('');
   this.loading.set(true);this.operationBusy.emit(true);
   const auto=this.auto();
   this.api.ledger(auto.teamId,auto.id).pipe(takeUntilDestroyed(this.destroy),finalize(()=>{this.loading.set(false);this.operationBusy.emit(false);})).subscribe({
     next:ledger=>{
       this.publish(ledger);
       const selected=this.selected();
       if(selected&&!ledger.beneficiaries.some(b=>b.id===selected.id&&b.status==='pending'))this.cancel();
     },
     error:e=>{this.ledger.set(null);this.viewed.set(null);this.cancel();this.error.set(e.error?.message??'Não foi possível consultar os pagamentos.');}
   });
 }
 begin(row:IndividualPaymentBeneficiary){
   if(this.blocked()||row.status!=='pending')return;
   this.cancel();this.viewed.set(null);this.error.set('');this.selected.set(row);
 }
 cancel(){
   if(this.saving())return;
   this.selected.set(null);this.method.set('');this.other.set('');this.files.set([]);this.formError.set('');
 }
 setFiles(event:Event){
   const el=event.target as HTMLInputElement;
   const files=Array.from(el.files??[]);
   if(files.length>maxPaymentFiles||files.some(f=>!individualPaymentMimeTypes.includes(f.type)||f.size<=0||f.size>maxPaymentBytes)){
      this.files.set([]);el.value='';this.formError.set('Seleciona até 3 comprovativos válidos, com máximo de 10 MB por ficheiro.');return;
   }
   this.files.set(files);this.formError.set('');
 }
 register(){
   const row=this.selected(),method=this.method(),ledger=this.ledger(),auto=this.auto();
   if(!row||!method||!ledger||!this.valid()||this.blocked())return;
   this.saving.set(true);this.operationBusy.emit(true);this.error.set('');
   let reconcile=false;
   this.api.pay(auto.teamId,auto.id,row.id,method,this.other(),this.files()).pipe(takeUntilDestroyed(this.destroy),finalize(()=>{
     this.saving.set(false);this.operationBusy.emit(false);
     if(reconcile&&!this.destroy.destroyed)this.refresh(true);
   })).subscribe({
     next:payment=>{
       if(payment.beneficiaryId!==row.id||payment.amountCents!==row.totalCents){
         this.error.set('O registo precisa de ser confirmado. A atualizar os pagamentos.');reconcile=true;return;
       }
       const paidCents=ledger.paidCents+payment.amountCents;
       this.publish({...ledger,paidCents,outstandingCents:ledger.totalCents-paidCents,beneficiaries:ledger.beneficiaries.map(b=>b.id===row.id?{...b,status:'paid',paidCents:payment.amountCents,outstandingCents:0,payment}:b)});
       this.selected.set(null);this.method.set('');this.other.set('');this.files.set([]);this.formError.set('');
       this.viewed.set(payment);this.toast.success('Pagamento registado.');
       // Reconcile against the server after a successful write too: another
       // administrator may have settled a different beneficiary meanwhile.
       reconcile=true;
     },
     error:e=>{
       this.error.set(e.error?.message??'Não foi possível confirmar o pagamento. Atualiza antes de repetir.');
       // On conflict, lost connection or uncertain outcome, refresh before allowing a retry.
       reconcile=e.status===0||e.status===409||e.status===403||e.status===404||e.status>=500;
     }
   });
 }
 view(payment:IndividualPayment){
   if(this.blocked())return;this.cancel();this.viewed.set(payment);
 }
 download(payment:IndividualPayment,attachment:IndividualPaymentAttachment){
   if(this.blocked())return;
   const auto=this.auto();this.downloading.set(attachment.id);this.operationBusy.emit(true);this.error.set('');
   this.api.download(auto.teamId,auto.id,payment.id,attachment.id).pipe(takeUntilDestroyed(this.destroy),finalize(()=>{this.downloading.set('');this.operationBusy.emit(false);})).subscribe({
     next:blob=>{
       const url=URL.createObjectURL(blob);
       const link=document.createElement('a');link.href=url;link.download=attachment.originalName;link.click();
       setTimeout(()=>URL.revokeObjectURL(url),2000);
     },
     error:()=>this.error.set('Não foi possível descarregar o comprovativo.')
   });
 }
}
