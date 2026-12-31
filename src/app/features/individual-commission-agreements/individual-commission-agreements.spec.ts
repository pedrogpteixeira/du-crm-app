import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Auth } from '../../core/services/auth';
import { ToastService } from '../../core/services/toast';
import { AgreementMember, IndividualCommissionAgreementsService } from '../../core/services/individual-commission-agreements';
import { IndividualCommissionAgreements } from './individual-commission-agreements';

describe('Individual commission agreement for the Auto emitter', () => {
  const base = {revision:0,referenceRateBps:null,rateBps:null,changedBy:null,changedAt:null};
  const own:AgreementMember={...base,userId:'usr_admin',membershipId:'tus_admin',name:'Responsible',position:'Admin',
    agreementEditable:true,revision:1,rateBps:2500};
  const member:AgreementMember={...base,userId:'usr_partner',membershipId:'tus_partner',name:'Partner',position:'Parceiro',
    agreementEditable:true};
  const peer:AgreementMember={...base,userId:'usr_peer',membershipId:'tus_peer',name:'Other leader',position:'Admin',
    agreementEditable:true,referenceRateBps:4000,rateBps:3000};
  let members:AgreementMember[];
  let writes:string[];
  let viewerId:string;
  beforeEach(()=>{
    members=[own,member,peer];
    writes=[];
    viewerId='usr_admin';
    TestBed.configureTestingModule({
      imports:[IndividualCommissionAgreements],
      providers:[
        {provide:Auth,useValue:{getCurrentUser:()=>({id:viewerId})}},
        {provide:ToastService,useValue:{success:()=>0,error:()=>0}},
        {provide:IndividualCommissionAgreementsService,useValue:{
          teams:()=>of([{id:'tea_A',name:'A'}]),
          members:(teamId:string,provider:string)=>of({teamId,teamName:'A',provider,members}),
          save:(_team:unknown,_provider:unknown,row:AgreementMember,rateBps:number|null,referenceRateBps:number|null)=>{
            writes.push(row.userId);
            return of({revision:row.revision+1,rateBps,referenceRateBps,changedBy:viewerId,changedAt:null});
          }
        }}
      ]
    });
  });
  function mount(){
    const f=TestBed.createComponent(IndividualCommissionAgreements);
    f.detectChanges();
    return f;
  }
  it('uses the same two inputs and save operation for all members',()=>{
    const f=mount(),c=f.componentInstance;
    expect(c.editableCount()).toBe(3);
    expect(f.nativeElement.querySelectorAll('tbody input').length).toBe(6);
    for(const member of members){
      const row=()=>c.rows().find(r=>r.userId===member.userId)!;
      c.editReference(row(),'60');
      c.edit(row(),'85');
      c.save(row());
      expect(row().rateBps).toBe(8500);
      expect(row().referenceRateBps).toBe(6000);
    }
    expect(writes).toEqual(members.map(m=>m.userId));
  });
});
