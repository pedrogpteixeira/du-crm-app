import { contractComparisonKey, calendarDay, dateLabel, dateComparisons, identityMatches, productMatches, stateComparison, type ComparisonContract } from './broker-contract-display';
import type { BrokerContractRecommendationResponse } from '../../../../core/models/repsol-broker-contract.model';

const contract: ComparisonContract = {id:'rct_test',idRegisto:'386436',tipoProduto:'Luz',estado:'Pedido de Chamada',dataAssinatura:'2026-11-25T00:00:00.000Z',dataAtivacaoCPE:'2026-12-01T00:00:00.000Z'};
const result = (): BrokerContractRecommendationResponse => ({currentState:'Pedido de Chamada',recommendation:{provider:'repsol',contractId:'rct_test',idRegisto:'386436',observedAt:'2026-12-15T17:00:48Z',sourceStateAt:'2026-12-01T11:36:47',publicationMode:'recommendation-only',outcome:'unchanged',appliedDates:[],detail:{jobId:'job_test',runId:'run_test',createdAt:'2026-12-15T17:00:52Z',idRegisto:'386436',contractId:'rct_test',status:'different-state',ruleId:'E-01',currentState:'Pedido de Chamada',recommendedState:'Ativo',matrixVersion:'2026-12-15-rev1',broker:{product:{value:'E'},estado:{value:'eSwitch'},electricity:{value:'Contrato Activado não Factur.'},gas:{value:null},dataEstado:'2026-12-01T11:36:47'},cancellation:null,dates:[{field:'dataAssinatura',current:'2026-11-25T00:00:00.000Z',sourceDate:'2026-11-25',sourceLocalDateTime:'2026-11-25T11:32:52',sourceKind:'valid',action:'unchanged',reason:'SAME_CALENDAR_DAY'},{field:'dataAtivacaoCPE',current:'2026-12-01T00:00:00.000Z',sourceDate:'2026-12-01',sourceLocalDateTime:null,sourceKind:'valid',action:'unchanged',reason:'SAME_CALENDAR_DAY'},{field:'dataAtivacaoCUI',current:null,sourceDate:null,sourceLocalDateTime:null,sourceKind:'not-applicable',action:'not-applicable',reason:'SUPPLY_NOT_APPLICABLE'},{field:'dataBaixaCPE',current:null,sourceDate:null,sourceLocalDateTime:null,sourceKind:'missing',action:'preserve',reason:'SOURCE_MISSING'},{field:'dataBaixaCUI',current:null,sourceDate:null,sourceLocalDateTime:null,sourceKind:'not-applicable',action:'not-applicable',reason:'SUPPLY_NOT_APPLICABLE'}],matchingWarnings:[],normalizationWarnings:[],reviewReasons:[],dateWarnings:[],hasDateChanges:false,hasDateReview:false}}});
describe('Broker contract comparison',()=>{
  it('compares the current state and not the historical snapshot',()=>{
    expect(stateComparison(contract,result())).toBe('different');
    expect(stateComparison({...contract,estado:'Ativo'},result())).toBe('same');
  });
  it('compares UTC calendar days without inferring the Broker timezone',()=>{
    expect(calendarDay('2026-11-25T18:32:52Z')).toBe('2026-11-25');
    expect(calendarDay('2026-02-30')).toBeNull();
    expect(dateLabel('2026-12-01')).toBe('01/12/2026');
  });
  it('shows matching dates, hides gas fields and preserves missing source dates',()=>{
    expect(dateComparisons(contract,result()).map(row=>[row.field,row.status])).toEqual([['dataAssinatura','same'],['dataAtivacaoCPE','same'],['dataBaixaCPE','missing']]);
    expect(dateComparisons({...contract,dataBaixaCPE:'2026-12-02'},result())[2].current).toBe('2026-12-02');
  });
  it('recomputes missing and changed current values even if publication marked them unchanged',()=>{
    const rows=dateComparisons({...contract,dataAssinatura:undefined,dataAtivacaoCPE:'2026-12-02'},result());
    expect(rows[0].status).toBe('different'); expect(rows[0].current).toBeNull(); expect(rows[1].status).toBe('different');
  });
  it('does not silently clear an existing CRM date or ignore a review flag',()=>{
    const response=result(); response.recommendation.detail.dates[1].action='review';
    expect(dateComparisons(contract,response)[1].status).toBe('review');
    expect(dateComparisons({...contract,dataAssinatura:'invalid'},result())[0].status).toBe('review');
  });
  it('flags mismatched registration, product and blocked recommendation',()=>{
    expect(identityMatches({...contract,idRegisto:'different'},result())).toBe(false);
    expect(productMatches({...contract,tipoProduto:'Gás'},result())).toBe(false);
    expect(stateComparison({...contract,tipoProduto:'Gás'},result())).toBe('review');
    const response=result(); response.recommendation.detail.reviewReasons=['RULE_PENDING_CONFIRMATION'];
    expect(stateComparison(contract,response)).toBe('review');
    expect(dateComparisons(contract,response)[0].status).toBe('review');
  });
});

describe('Broker confirmation version',()=>{
  it('changes when a partial socket event changes a compared field without changing updatedAt',()=>{
    const original={...contract,updatedAt:'2026-12-15T17:00:00.000Z',cpe:'PT-TEST'};
    for(const delta of [{estado:'Eswich'},{dataAssinatura:null},{dataAtivacaoCPE:'2026-12-02'},{dataAtivacaoCUI:'2026-12-02'},{dataBaixaCPE:'2026-12-02'},{dataBaixaCUI:'2026-12-02'},{cpe:'PT-OTHER'},{cui:'GAS-TEST'},{updatedAt:'2026-12-15T17:01:00.000Z'}])
      expect(contractComparisonKey({...original,...delta} as typeof original)).not.toBe(contractComparisonKey(original));
    expect(contractComparisonKey({...original})).toBe(contractComparisonKey(original));
  });
});
