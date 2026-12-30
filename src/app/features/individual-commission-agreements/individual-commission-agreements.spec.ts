import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Auth } from '../../core/services/auth';
import { ToastService } from '../../core/services/toast';
import { AgreementMember, IndividualCommissionAgreementsService } from '../../core/services/individual-commission-agreements';
import { IndividualCommissionAgreements } from './individual-commission-agreements';

describe('Individual commission agreement for the Auto emitter', () => {
  const base = {revision:0,referenceRateBps:null,rateBps:null,changedBy:null,changedAt:null};
  const own:AgreementMember={...base,userId:'usr_admin',membershipId:'tus_admin',name:'Responsible',position:'Admin',
    agreementEditable:false,revision:1,rateBps:2500};
  const member:AgreementMember={...base,userId:'usr_partner',membershipId:'tus_partner',name:'Partner',position:'Parceiro',
    agreementEditable:true};
  const peer:AgreementMember={...base,userId:'usr_peer',membershipId:'tus_peer',name:'Other leader',position:'Admin',
    agreementEditable:true,referenceRateBps:4000,rateBps:3000};
  let members:AgreementMember[];
  let writes:string[];
  beforeEach(()=>{
    members=[own,member,peer];
    writes=[];
    TestBed.configureTestingModule({
      imports:[IndividualCommissionAgreements],
      providers:[
        {provide:Auth,useValue:{getCurrentUser:()=>({id:'usr_admin'})}},
        {provide:ToastService,useValue:{success:()=>0,error:()=>0}},
        {provide:IndividualCommissionAgreementsService,useValue:{
          teams:()=>of([{id:'tea_A',name:'A'}]),
          members:(teamId:string,provider:string)=>of({teamId,teamName:'A',provider,members}),
          saveOwn:(_team:unknown,_provider:unknown,row:AgreementMember,ownReferenceRateBps:number|null)=>{
            writes.push('own:'+row.userId);
            return of({...row,revision:row.revision+1,ownReferenceRateBps,changedBy:'usr_admin',changedAt:null});
          },
          save:(_team:unknown,_provider:unknown,row:AgreementMember,rateBps:number|null,referenceRateBps:number|null)=>{
            writes.push(row.userId);
            return of({revision:row.revision+1,rateBps,referenceRateBps,changedBy:'usr_admin',changedAt:null});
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
  it('displays the own rate as automatic and counts only editable partners',()=>{
    const f=mount(), c=f.componentInstance;
    const table=f.nativeElement as HTMLElement;
    expect(table.querySelectorAll('tbody input').length).toBe(4);
    expect(table.querySelector('.automatic-rate')?.textContent).toContain('Contrato próprio');
    expect(table.querySelector('.summary')?.textContent).toContain('1 / 2');
    const self=c.rows().find(r=>r.userId===own.userId)!;
    c.edit(self,'80');
    c.save({...self,draft:'80'});
    expect(writes).toEqual([]);
    expect(c.draftCount()).toBe(0);
    const partner=c.rows().find(r=>r.userId===member.userId)!;
    c.edit(partner,'90');
    c.save(c.rows().find(r=>r.userId===member.userId)!);
    expect(writes).toEqual([]);
    c.editReference(partner,'40');
    c.save(c.rows().find(r=>r.userId===member.userId)!);
    expect(writes).toEqual([member.userId]);
    expect(c.count()).toBe(2);
    const saved=c.rows().find(r=>r.userId===member.userId)!;
    expect(saved.referenceRateBps).toBe(4000);
    expect(saved.rateBps).toBe(9000);
  });
  it('configures only the first own factor with a fixed 50% payment factor',()=>{
    members=[{...own,ownAgreementEditable:true},member];
    const f=mount(), c=f.componentInstance;
    const self=c.rows().find(r=>r.userId===own.userId)!;
    expect(c.canEdit(self)).toBeFalse();
    expect(c.canEditOwn(self)).toBeTrue();
    c.editOwn(self,'40');
    f.detectChanges();
    c.save(c.rows().find(r=>r.userId===own.userId)!);
    expect(writes).toEqual(['own:'+own.userId]);
    expect(c.rows().find(r=>r.userId===own.userId)?.ownReferenceRateBps).toBe(4000);
    expect((f.nativeElement as HTMLElement).querySelector('tbody')?.textContent).toContain('50%');
  });
  it('also prevents own edits if the backend has not yet started returning the flag',()=>{
    members=[{...own,agreementEditable:undefined},member];
    const f=mount(),c=f.componentInstance;
    expect(c.editableCount()).toBe(1);
    expect((f.nativeElement as HTMLElement).querySelectorAll('tbody input').length).toBe(2);
    c.save({...c.rows()[0],draft:'100'});
    expect(writes).toEqual([]);
  });
});
