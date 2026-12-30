import { TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { IndividualCommissionAutos } from './individual-commission-autos';
import { IndividualCommissionAutosService, IndividualAutoSummary } from '../../core/services/individual-commission-autos';
import { IndividualCommissionAgreementsService } from '../../core/services/individual-commission-agreements';
import { ToastService } from '../../core/services/toast';

describe('Individual Auto deletion',()=>{
 const base:IndividualAutoSummary={id:'iau_A',teamId:'tea_A',teamName:'Equipa A',provider:'edp',periodStart:'2026-12-01',periodEnd:'2027-01-01',createdBy:'usr_admin',createdByName:'Admin',createdAt:'2026-12-29',templateRevision:0,formulaVersion:3,itemCount:2,totalCents:48160,memberCents:48160,adminCents:0,paidCents:0,outstandingCents:48160,canDelete:true};
 const paid:IndividualAutoSummary={...base,id:'iau_P',paidCents:17200,outstandingCents:30960,canDelete:false,deleteBlockedReason:'payments'};
 const denied:IndividualAutoSummary={...base,id:'iau_D',canDelete:false,deleteBlockedReason:'permission'};

 function setup(){
   let rows=[base,paid,denied];
   const remove=jasmine.createSpy('delete').and.callFake((_team:string,id:string)=>{rows=rows.filter(r=>r.id!==id);return of({id});});
   const error=jasmine.createSpy('error');
   TestBed.configureTestingModule({imports:[IndividualCommissionAutos],providers:[
     {provide:IndividualCommissionAutosService,useValue:{list:()=>of({items:rows,nextAfter:null}),delete:remove}},
     {provide:IndividualCommissionAgreementsService,useValue:{teams:()=>of([{id:'tea_A',name:'Equipa A'}])}},
     {provide:ToastService,useValue:{success:()=>0,error}}
   ]});
   const fixture=TestBed.createComponent(IndividualCommissionAutos);fixture.detectChanges();
   const c=fixture.componentInstance;c.setMode('history');fixture.detectChanges();
   const el=fixture.nativeElement as HTMLElement, dialog=el.querySelector('dialog')!;
   spyOn(dialog,'showModal').and.callFake(()=>dialog.setAttribute('open',''));
   spyOn(dialog,'close').and.callFake(()=>dialog.removeAttribute('open'));
   return {fixture,c,el,dialog,remove,error};
 }
 it('shows delete only where authorised, blocks paid Autos, and asks for confirmation',()=>{
   const {fixture,c,el,dialog,remove}=setup();
   const buttons=el.querySelectorAll<HTMLButtonElement>('.delete-auto');
   expect(buttons.length).toBe(2);expect(buttons[0].disabled).toBeFalse();expect(buttons[1].disabled).toBeTrue();
   c.beginDelete(denied);c.beginDelete(paid);expect(c.deleteTarget()).toBeNull();
   buttons[0].click();fixture.detectChanges();expect(dialog.open).toBeTrue();
   expect(remove).not.toHaveBeenCalled();c.cancelDelete();expect(dialog.open).toBeFalse();
   c.beginDelete(base);c.confirmDelete();fixture.detectChanges();
   expect(remove).toHaveBeenCalledOnceWith('tea_A','iau_A');expect(c.history().map(r=>r.id)).toEqual(['iau_P','iau_D']);expect(dialog.open).toBeFalse();
 });
 it('prevents a second delete while the first is running and reconciles a server rejection',()=>{
   const {fixture,c,dialog,remove,error}=setup();
   const pending=new Subject<{id:string}>();remove.and.returnValue(pending);
   c.beginDelete(base);c.confirmDelete();c.confirmDelete();c.cancelDelete();fixture.detectChanges();
   expect(remove).toHaveBeenCalledTimes(1);expect(dialog.open).toBeTrue();expect(c.deleting()).toBeTrue();
   pending.error({status:409,error:{message:'Auto com pagamentos registados.'}});fixture.detectChanges();
   expect(error).toHaveBeenCalledWith('Auto com pagamentos registados.');expect(c.history().some(row=>row.id===base.id)).toBeTrue();expect(c.deleting()).toBeFalse();expect(dialog.open).toBeFalse();
 });
});
