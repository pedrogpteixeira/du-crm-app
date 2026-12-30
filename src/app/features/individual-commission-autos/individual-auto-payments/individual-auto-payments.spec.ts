import {TestBed} from '@angular/core/testing';
import {of, Subject} from 'rxjs';
import {IndividualAutoPayments} from './individual-auto-payments';
import {IndividualAutoDetail} from '../../../core/services/individual-commission-autos';
import {IndividualCommissionPaymentsService,IndividualPaymentLedger,IndividualPayment} from '../../../core/services/individual-commission-payments';
import {ToastService} from '../../../core/services/toast';

const auto:IndividualAutoDetail={
 id:'iau_A',teamId:'tea_A',teamName:'A',provider:'edp',periodStart:'2026-12-01',periodEnd:'2027-01-01',
 createdBy:'usr_admin',createdByName:'Admin',createdAt:'2026-12-20T12:00:00Z',templateRevision:1,formulaVersion:1,
 itemCount:2,totalCents:2163,memberCents:619,adminCents:1544,items:[]
};
const payment=(id:string,name:string,cents:number):IndividualPayment=>({
 id:'iup_'+id,autoId:auto.id,beneficiaryId:id,beneficiaryName:name,amountCents:cents,
 paymentMethod:'MB Way',createdBy:'usr_admin',createdByName:'Admin',paidAt:'2026-12-21T12:00:00Z',
 attachments:[{id:'proof_'+id,originalName:'proof.pdf',mimetype:'application/pdf',size:10}]
});
const pending:IndividualPaymentLedger={
 autoId:auto.id,totalCents:2163,paidCents:0,outstandingCents:2163,beneficiaries:[
 {id:'usr_member',name:'Member',totalCents:619,paidCents:0,outstandingCents:619,status:'pending',payment:null},
 {id:'usr_admin',name:'Admin',totalCents:1544,paidCents:0,outstandingCents:1544,status:'pending',payment:null}
 ]};
const settled:IndividualPaymentLedger={...pending,paidCents:2163,outstandingCents:0,beneficiaries:pending.beneficiaries.map(b=>({...b,paidCents:b.totalCents,outstandingCents:0,status:'paid',payment:payment(b.id,b.name,b.totalCents)}))};

describe('IndividualAutoPayments integration with Auto detail',()=>{
 let reads:number,writes:number,serverLedger:IndividualPaymentLedger,payResult:Subject<IndividualPayment>;
 beforeEach(()=>{
   reads=0;writes=0;serverLedger=pending;payResult=new Subject();
   TestBed.configureTestingModule({imports:[IndividualAutoPayments],providers:[
     {provide:IndividualCommissionPaymentsService,useValue:{
       ledger:()=>{reads++;return of(serverLedger);},pay:()=>{writes++;return payResult.asObservable();}
     }},{provide:ToastService,useValue:{success:()=>0}}
   ]});
 });
 async function mount(detail:IndividualAutoDetail){
   const fixture=TestBed.createComponent(IndividualAutoPayments);
   fixture.componentRef.setInput('auto',detail);fixture.detectChanges();
   await Promise.resolve();fixture.detectChanges();
   return fixture;
 }
 it('reuses the initial server ledger without a redundant GET',async()=>{
   const fixture=await mount({...auto,paymentLedger:pending});
   expect(reads).toBe(0);
   expect(fixture.componentInstance.ledger()?.outstandingCents).toBe(2163);
 });
 it('falls back to a GET when opening an old API response or newly issued Auto',async()=>{
   const fixture=await mount(auto);
   expect(reads).toBe(1);
   expect(fixture.componentInstance.ledger()?.totalCents).toBe(2163);
 });
 it('shows an inconsistent ledger without retrying automatically',async()=>{
   const fixture=await mount({...auto,paymentLedger:null,paymentLedgerError:'Saldo inconsistente'});
   expect(reads).toBe(0);
   expect(fixture.componentInstance.error()).toBe('Saldo inconsistente');
   expect(fixture.componentInstance.ledger()).toBeNull();
 });
 it('reconciles successful payments and prevents duplicate or concurrent UI submissions',async()=>{
   const fixture=await mount({...auto,paymentLedger:pending});
   const c=fixture.componentInstance;
   fixture.componentRef.setInput('parentBusy',true);fixture.detectChanges();
   c.begin(pending.beneficiaries[0]);expect(c.selected()).toBeNull();
   fixture.componentRef.setInput('parentBusy',false);fixture.detectChanges();
   c.begin(pending.beneficiaries[0]);c.method.set('MB Way');c.files.set([new File(['test'],'proof.pdf',{type:'application/pdf'})]);
   c.register();c.register();expect(writes).toBe(1);
   serverLedger=settled; // A second administrator paid the other beneficiary meanwhile.
   payResult.next(payment('usr_member','Member',619));payResult.complete();
   expect(reads).toBe(1);expect(c.ledger()?.paidCents).toBe(2163);expect(c.ledger()?.outstandingCents).toBe(0);
   expect(c.selected()).toBeNull();
 });
});
