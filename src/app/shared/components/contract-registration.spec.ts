import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { of } from 'rxjs';
import { TeamService } from '../../core/services/team';
import { Auth } from '../../core/services/auth';
import { ToastService } from '../../core/services/toast';
import { ContractRegistration } from './contract-registration';

describe('Contract CE registration',()=>{
  function mount(role:string){
    const patch=jasmine.createSpy('patch').and.returnValue(of({}));
    TestBed.configureTestingModule({imports:[ContractRegistration],providers:[
      {provide:TeamService,useValue:{getTeams:()=>of([
        {name:'Norte',registrationNumber:12,active:true},
        {name:'Sul',registrationNumber:6,active:true},
        {name:'Inativa',registrationNumber:7,active:false}
      ])}},
      {provide:Auth,useValue:{getCurrentUser:()=>({role})}},
      {provide:ToastService,useValue:{success:()=>undefined}},
      {provide:HttpClient,useValue:{patch}}
    ]});
    const fixture=TestBed.createComponent(ContractRegistration);
    const original={codigoRegistoCE:'12',nomeRegistoCE:'Norte'},draft={...original};
    for(const [key,value] of Object.entries({contract:{id:'con_A',...original},provider:'edp',draft,editing:true,canEdit:true}))
      fixture.componentRef.setInput(key,value);
    fixture.detectChanges();
    const element=fixture.nativeElement as HTMLElement;
    const select=(input:HTMLSelectElement,value:string)=>{
      input.value=value;input.dispatchEvent(new Event('change'));fixture.detectChanges();
    };
    return {element,fixture,original,draft,select,patch};
  }

  it('updates both draft fields from either list, with active teams only',()=>{
    const {element,draft,original,select,patch}=mount('Super Admin');
    const [code,name]=Array.from(element.querySelectorAll('select'));
    expect(name.options.length).toBe(2);
    select(name,'6');
    expect(code.value).toBe('6');
    expect(draft).toEqual({codigoRegistoCE:'6',nomeRegistoCE:'Sul'});
    select(code,'12');
    expect(name.selectedOptions[0].textContent).toBe('Norte');
    expect(draft).toEqual(original);
    expect(patch).not.toHaveBeenCalled();
  });

  it('sends only the pair when general editing is locked',()=>{
    const {fixture,element,select,patch}=mount('Manutenção CRM - Super Admin');
    fixture.componentRef.setInput('editing',false);
    fixture.componentRef.setInput('canEdit',false);
    fixture.detectChanges();
    element.querySelector('button')!.click();fixture.detectChanges();
    select(element.querySelector('select')!,'6');
    element.querySelector('button')!.click();
    expect(patch.calls.mostRecent().args[1]).toEqual({codigoRegistoCE:'6',nomeRegistoCE:'Sul'});
  });

  it('keeps the registration read-only for DU',()=>{
    expect(mount('DU - Backoffice').element.querySelector('button,select')).toBeNull();
  });
});
