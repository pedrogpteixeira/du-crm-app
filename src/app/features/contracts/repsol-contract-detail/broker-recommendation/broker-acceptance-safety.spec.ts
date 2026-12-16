import { Injector, SimpleChange } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { Auth } from '../../../../core/services/auth';
import { RepsolBrokerService } from '../../../../core/services/repsol-broker';
import type { RepsolContractDetail as Contract } from '../../../../core/services/repsol-contract';
import type { BrokerContractRecommendationResponse } from '../../../../core/models/repsol-broker-contract.model';
import { BrokerContractRecommendation } from './broker-contract-recommendation';
import { RepsolContractDetail } from '../repsol-contract-detail';

const initial = (): Contract => ({id:'rct_test',idRegisto:'386436',tipoProduto:'Luz',estado:'Pedido de Chamada',updatedAt:'2026-12-15T17:00:00.000Z'} as Contract);
function observation(): BrokerContractRecommendationResponse {
  return {currentState:'Pedido de Chamada',acceptanceReady:true,recommendation:{provider:'repsol',contractId:'rct_test',idRegisto:'386436',observedAt:'2026-12-15T17:00:00.000Z',sourceStateAt:null,publicationMode:'recommendation-only',outcome:'unchanged',appliedDates:[],detail:{jobId:'job_test',runId:'run_test',createdAt:'2026-12-15T17:00:00.000Z',contractId:'rct_test',idRegisto:'386436',status:'different-state',currentState:'Pedido de Chamada',recommendedState:'Ativo',ruleId:'E-01',matrixVersion:'test',broker:{product:{value:'E'},estado:{value:'eSwitch'},electricity:{value:'Contrato Activado não Factur.'},gas:{value:null},dataEstado:null},matchingWarnings:[],reviewReasons:[],dateWarnings:[],normalizationWarnings:[],dates:[],hasDateReview:false,hasDateChanges:false,cancellation:null}}};
}
function harness() {
  const api=jasmine.createSpyObj<RepsolBrokerService>('broker',['getContractRecommendation','acceptContractRecommendation']);
  api.getContractRecommendation.and.callFake(()=>of(observation()));
  const injector=Injector.create({providers:[BrokerContractRecommendation,{provide:RepsolBrokerService,useValue:api},{provide:Auth,useValue:{getCurrentUser:()=>({id:'usr_test',role:'Super Admin'})}}]});
  const component=injector.get(BrokerContractRecommendation);
  component.contract=initial();component.canAccept=true;
  component.ngOnChanges({contract:new SimpleChange(undefined,component.contract,true)});
  function update(contract:Contract){const before=component.contract;component.contract=contract;component.ngOnChanges({contract:new SimpleChange(before,contract,false)});}
  function review(){component.toggleField('estado',true);component.reviewSelection();}
  return {component,api,update,review,destroy:()=>injector.destroy()};
}
describe('Broker acceptance safety (no DOM)',()=>{
  it('allows selecting one proposed date directly without selecting the state or another date',()=>{
    const h=harness();try {
      const value=observation();
      value.recommendation.detail.dates=[
        {field:'dataAssinatura',current:null,sourceDate:'2026-11-25',sourceLocalDateTime:null,sourceKind:'valid',action:'propose',reason:'MISSING_CRM_DATE'},
        {field:'dataAtivacaoCPE',current:null,sourceDate:'2026-12-01',sourceLocalDateTime:null,sourceKind:'valid',action:'propose',reason:'MISSING_CRM_DATE'},
        {field:'dataBaixaCPE',current:null,sourceDate:null,sourceLocalDateTime:null,sourceKind:'missing',action:'preserve',reason:'SOURCE_MISSING'},
      ];
      h.api.getContractRecommendation.and.returnValue(of(value));h.component.refresh();
      expect(h.component.isEligible('estado')).toBeTrue();
      expect(h.component.isEligible('dataAssinatura')).toBeTrue();
      expect(h.component.isEligible('dataAtivacaoCPE')).toBeTrue();
      expect(h.component.isEligible('dataBaixaCPE')).toBeFalse();
      h.component.toggleField('dataAssinatura',true);h.component.toggleField('dataBaixaCPE',true);
      expect(h.component.selected()).toEqual(['dataAssinatura']);
      h.component.reviewSelection();expect(h.api.acceptContractRecommendation).not.toHaveBeenCalled();
      h.component.toggleField('estado',true);expect(h.component.selected()).toEqual(['dataAssinatura']);
      h.api.acceptContractRecommendation.and.returnValue(of({accepted:true}));h.component.confirmSelection();
      expect(h.api.acceptContractRecommendation).toHaveBeenCalledOnceWith('rct_test',{jobId:'job_test',observedAt:'2026-12-15T17:00:00.000Z',updatedAt:'2026-12-15T17:00:00.000Z',fields:['dataAssinatura'],confirmed:true});
    }finally{h.destroy();}
  });
  it('invalidates an existing review after a partial external change',()=>{
    const h=harness();try{h.review();expect(h.component.reviewing()).toBeTrue();h.update({...h.component.contract,dataAssinatura:'2026-11-25'});h.component.confirmSelection();expect(h.api.acceptContractRecommendation).not.toHaveBeenCalled();expect(h.component.selected()).toEqual([]);}finally{h.destroy();}
  });
  it('compares the reviewed values again even if an object was mutated in place',()=>{
    const h=harness();try{h.review();h.component.contract.dataAssinatura='2026-11-25';h.component.confirmSelection();expect(h.api.acceptContractRecommendation).not.toHaveBeenCalled();expect(h.component.error()).toContain('valores mudaram');}finally{h.destroy();}
  });
  it('prevents a second POST and blocks competing actions in the parent during the first POST',()=>{
    const h=harness();try{const result=new Subject<{accepted:true}>();h.api.acceptContractRecommendation.and.returnValue(result);h.review();h.component.confirmSelection();h.component.confirmSelection();expect(h.api.acceptContractRecommendation).toHaveBeenCalledTimes(1);expect(h.component.submitting()).toBeTrue();
      const parent=Object.create(RepsolContractDetail.prototype) as RepsolContractDetail;
      Object.assign(parent,{brokerRecommendation:h.component});
      expect(parent.brokerAcceptanceBusy).toBeTrue();expect(()=>parent.startEditing()).not.toThrow();expect(()=>parent.requestDeleteContract()).not.toThrow();expect(()=>parent.confirmDeleteContract()).not.toThrow();expect(()=>parent.duplicateContract()).not.toThrow();
      result.next({accepted:true});expect(parent.brokerAcceptanceBusy).toBeFalse();
    }finally{h.destroy();}
  });
  it('requires fresh contract data before retrying an uncertain response',()=>{
    const h=harness();try{h.api.acceptContractRecommendation.and.returnValue(throwError(()=>new HttpErrorResponse({status:0})));h.review();h.component.confirmSelection();expect(h.component.reloadRequired()).toBeTrue();expect(h.component.eligible).toEqual([]);
      const reload=spyOn(h.component.reloadRequested,'emit');h.component.refresh();expect(reload).toHaveBeenCalled();expect(h.api.getContractRecommendation).toHaveBeenCalledTimes(1);
      h.component.canAccept=false;h.component.ngOnChanges({canAccept:new SimpleChange(true,false,false)});h.component.canAccept=true;h.component.ngOnChanges({canAccept:new SimpleChange(false,true,false)});expect(h.component.reloadRequired()).toBeTrue();
      h.update({...h.component.contract});expect(h.component.reloadRequired()).toBeFalse();expect(h.component.selected()).toEqual([]);
    }finally{h.destroy();}
  });
  it('does not notify the parent of success for a contract that has since been replaced',()=>{
    const h=harness();try{const result=new Subject<{accepted:true}>();h.api.acceptContractRecommendation.and.returnValue(result);const accepted=spyOn(h.component.accepted,'emit');h.review();h.component.confirmSelection();h.update({...h.component.contract,id:'rct_other'});result.next({accepted:true});expect(accepted).not.toHaveBeenCalled();expect(h.api.getContractRecommendation.calls.mostRecent().args).toEqual(['rct_other']);expect(h.component.status()).toBe('empty');}finally{h.destroy();}
  });
});
