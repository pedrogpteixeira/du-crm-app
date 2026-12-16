import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { Auth } from '../../../../core/services/auth';
import { RepsolBrokerService } from '../../../../core/services/repsol-broker';
import type { RepsolContractDetail } from '../../../../core/services/repsol-contract';
import type { BrokerContractRecommendationResponse } from '../../../../core/models/repsol-broker-contract.model';
import { BrokerContractRecommendation } from './broker-contract-recommendation';

const readyResult=()=>({currentState:'Pedido de Chamada',acceptanceReady:true,recommendation:{provider:'repsol',contractId:'rct_test',idRegisto:'386436',observedAt:'2026-12-15T17:00:00.000Z',publicationMode:'recommendation-only',detail:{jobId:'job_test',contractId:'rct_test',idRegisto:'386436',status:'different-state',recommendedState:'Ativo',broker:{product:{value:'E'},estado:{value:'eSwitch'},electricity:{value:'Contrato Activado não Factur.'},gas:{value:null},dataEstado:null},matchingWarnings:[],reviewReasons:[],dateWarnings:[],normalizationWarnings:[],dates:[],hasDateReview:false}}} as unknown as BrokerContractRecommendationResponse);

describe('Broker contract recommendation component',()=>{
  let api:jasmine.SpyObj<RepsolBrokerService>;let role:string;
  const contract={id:'rct_test',idRegisto:'386436',tipoProduto:'Luz',estado:'Pedido de Chamada',updatedAt:'2026-12-15T17:00:00.000Z'} as RepsolContractDetail;
  beforeEach(()=>{
    role='Super Admin';api=jasmine.createSpyObj<RepsolBrokerService>('broker',['getContractRecommendation','acceptContractRecommendation']);
    api.getContractRecommendation.and.returnValue(throwError(()=>new HttpErrorResponse({status:404,error:{code:'BROKER_RECOMMENDATION_NOT_FOUND'}})));
    TestBed.configureTestingModule({imports:[BrokerContractRecommendation],providers:[{provide:RepsolBrokerService,useValue:api},{provide:Auth,useValue:{getCurrentUser:()=>({id:'usr_test',role})}}]});
  });
  it('does not request the admin endpoint for a non-admin or for a missing ID',()=>{
    const fixture=TestBed.createComponent(BrokerContractRecommendation);role='DU - Backoffice';fixture.componentRef.setInput('contract',contract);fixture.detectChanges();expect(api.getContractRecommendation).not.toHaveBeenCalled();
    role='Super Admin';fixture.componentRef.setInput('contract',{...contract,idRegisto:undefined});fixture.detectChanges();expect(api.getContractRecommendation).not.toHaveBeenCalled();expect(fixture.componentInstance.status()).toBe('no-id');
  });
  it('distinguishes no recommendation from an unexpected server error',()=>{
    const fixture=TestBed.createComponent(BrokerContractRecommendation);fixture.componentRef.setInput('contract',contract);fixture.detectChanges();expect(fixture.componentInstance.status()).toBe('empty');
    api.getContractRecommendation.and.returnValue(throwError(()=>new HttpErrorResponse({status:500})));fixture.componentInstance.refresh();expect(fixture.componentInstance.status()).toBe('error');
  });
  it('requires explicit selection and review before posting, then requests the parent refresh',()=>{
    const result=readyResult();
    api.getContractRecommendation.and.returnValue(of(result));api.acceptContractRecommendation.and.returnValue(of({accepted:true}));
    const fixture=TestBed.createComponent(BrokerContractRecommendation);fixture.componentRef.setInput('contract',contract);fixture.componentRef.setInput('canAccept',true);fixture.detectChanges();const c=fixture.componentInstance;
    const done=spyOn(c.accepted,'emit');c.confirmSelection();expect(api.acceptContractRecommendation).not.toHaveBeenCalled();c.toggleField('estado',true);c.confirmSelection();expect(api.acceptContractRecommendation).not.toHaveBeenCalled();c.reviewSelection();expect(api.acceptContractRecommendation).not.toHaveBeenCalled();c.confirmSelection();expect(api.acceptContractRecommendation).toHaveBeenCalledOnceWith('rct_test',{jobId:'job_test',observedAt:'2026-12-15T17:00:00.000Z',updatedAt:contract.updatedAt,fields:['estado'],confirmed:true});expect(done).toHaveBeenCalled();
  });
  it('shows selection in the comparison and only opens review when applying selected fields',()=>{
    const result=readyResult();result.recommendation.detail.dates=[{field:'dataAssinatura',current:null,sourceDate:'2026-11-25',sourceLocalDateTime:null,sourceKind:'valid',action:'propose',reason:'MISSING_CRM_DATE'}];
    api.getContractRecommendation.and.returnValue(of(result));
    const fixture=TestBed.createComponent(BrokerContractRecommendation);fixture.componentRef.setInput('contract',contract);fixture.componentRef.setInput('canAccept',true);fixture.detectChanges();
    const host=fixture.nativeElement as HTMLElement;const choice=host.querySelector<HTMLInputElement>('input[aria-label="Aplicar Assinatura"]')!;
    const apply=host.querySelector<HTMLButtonElement>('.accept-button')!;
    expect(choice).toBeTruthy();expect(apply.disabled).toBeTrue();expect(host.querySelectorAll('input[type="checkbox"]').length).toBe(2);
    choice.click();fixture.detectChanges();expect(apply.disabled).toBeFalse();apply.click();fixture.detectChanges();
    expect(fixture.componentInstance.reviewing()).toBeTrue();expect(fixture.componentInstance.selected()).toEqual(['dataAssinatura']);expect(api.acceptContractRecommendation).not.toHaveBeenCalled();
  });
  it('cancels the previous request when the contract identity changes and on destruction',()=>{
    const first=new Subject<BrokerContractRecommendationResponse>();const second=new Subject<BrokerContractRecommendationResponse>();api.getContractRecommendation.and.returnValues(first,second);
    const fixture=TestBed.createComponent(BrokerContractRecommendation);fixture.componentRef.setInput('contract',contract);fixture.detectChanges();expect(first.observed).toBeTrue();
    fixture.componentRef.setInput('contract',{...contract,id:'rct_other'});fixture.detectChanges();expect(first.observed).toBeFalse();expect(second.observed).toBeTrue();fixture.destroy();expect(second.observed).toBeFalse();
  });

  it('invalidates a reviewed selection when values change without a new updatedAt',()=>{
    api.getContractRecommendation.and.returnValue(of(readyResult()));
    const fixture=TestBed.createComponent(BrokerContractRecommendation);fixture.componentRef.setInput('contract',contract);fixture.componentRef.setInput('canAccept',true);fixture.detectChanges();const c=fixture.componentInstance;
    c.toggleField('estado',true);c.reviewSelection();expect(c.reviewing()).toBeTrue();
    fixture.componentRef.setInput('contract',{...contract,dataAssinatura:'2026-11-25'});fixture.detectChanges();
    expect(c.reviewing()).toBeFalse();expect(c.selected()).toEqual([]);c.confirmSelection();expect(api.acceptContractRecommendation).not.toHaveBeenCalled();
  });
  it('requires a contract reload after an uncertain acceptance and cannot immediately resubmit',()=>{
    api.getContractRecommendation.and.returnValue(of(readyResult()));api.acceptContractRecommendation.and.returnValue(throwError(()=>new HttpErrorResponse({status:0})));
    const fixture=TestBed.createComponent(BrokerContractRecommendation);fixture.componentRef.setInput('contract',contract);fixture.componentRef.setInput('canAccept',true);fixture.detectChanges();const c=fixture.componentInstance;
    c.toggleField('estado',true);c.reviewSelection();c.confirmSelection();expect(c.reloadRequired()).toBeTrue();expect(c.eligible).toEqual([]);
    const reload=spyOn(c.reloadRequested,'emit');c.refresh();expect(reload).toHaveBeenCalled();expect(api.getContractRecommendation).toHaveBeenCalledTimes(1);
    fixture.componentRef.setInput('canAccept',false);fixture.detectChanges();fixture.componentRef.setInput('canAccept',true);fixture.detectChanges();expect(c.reloadRequired()).toBeTrue();
    fixture.componentRef.setInput('contract',{...contract});fixture.detectChanges();expect(c.reloadRequired()).toBeFalse();expect(c.selected()).toEqual([]);
  });
  it('selects and deselects all without applying anything',()=>{
    api.getContractRecommendation.and.returnValue(of(readyResult()));const fixture=TestBed.createComponent(BrokerContractRecommendation);fixture.componentRef.setInput('contract',contract);fixture.componentRef.setInput('canAccept',true);fixture.detectChanges();const c=fixture.componentInstance;
    c.selectAll();expect(c.selected()).toEqual(['estado']);c.selectAll();expect(c.selected()).toEqual([]);expect(api.acceptContractRecommendation).not.toHaveBeenCalled();
  });
});
