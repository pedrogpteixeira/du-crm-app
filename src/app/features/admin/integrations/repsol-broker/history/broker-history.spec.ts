import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { HttpErrorResponse } from '@angular/common/http';
import type { BrokerRunSummary, BrokerRunMetrics, BrokerJobDetail } from '../../../../../core/models/repsol-broker-history.model';
import { RepsolBrokerService } from '../../../../../core/services/repsol-broker';
import { BrokerHistory } from './broker-history';
import { civilDate, coveredMetric, emptyDraft, historyFilters, publicationLabel, simulationLabel } from './broker-history-display';

const sample: BrokerRunSummary = {run:{id:'run_47909bf8-d4f4-4c59-ac36-589178d490be',provider:'repsol',kind:'manual',mode:'apply',periods:[{year:2026,month:12}],createdAt:'2026-12-15T17:00:43.685Z',updatedAt:'2026-12-15T17:00:52.074Z'}, counts:{pending:0,running:0,waiting_auth:0,completed:1,failed:0,cancelled:0},status:'completed',totalJobs:1};
const metrics:BrokerRunMetrics={basis:'completed-report-observations-not-unique-contracts',coverage:{completed:1,export:1,normalization:0,matching:0,recommendation:0,publication:0,recommendationOnly:0,legacyApply:0},totals:{rows:483,bytes:65018,rowsWithWarnings:0,matched:0,unmatched:0,duplicate:0,matchedWithWarnings:0,recommended:0,sameState:0,differentState:0,reviewRequired:0,rowsWithDateWarnings:0,latestSaved:0,datesProposed:0,legacyDatesUpdated:0}};
describe('Broker history display',()=>{
  it('creates UTC inclusive day filters with exclusive next day and preserves report month',()=>{
    expect(historyFilters({...emptyDraft(),period:'2026-12',from:'2026-12-15',to:'2026-12-15'})).toEqual({limit:20,period:'2026-12',from:'2026-12-15T00:00:00.000Z',until:'2026-12-16T00:00:00.000Z'});
  });
  it('rejects invalid month, non-calendar day and inverted intervals',()=>{
    expect(()=>historyFilters({...emptyDraft(),period:'2026-13'})).toThrow();
    expect(()=>historyFilters({...emptyDraft(),from:'2026-02-30'})).toThrow();
    expect(()=>historyFilters({...emptyDraft(),from:'2026-12-16',to:'2026-12-15'})).toThrow();
  });
  it('distinguishes unmeasured stages from measured zero',()=>{
    expect(coveredMetric(metrics,'matching','matched')).toBeNull();
    expect(coveredMetric({...metrics,coverage:{...metrics.coverage,matching:1}},'matching','matched')).toBe(0);
  });
  it('distinguishes legacy writes, publications and expired details',()=>{
    expect(publicationLabel('legacy-apply')).toContain('escrita');expect(publicationLabel('recommendation-only')).toBe('Só recomendações');expect(simulationLabel('expired')).toBe('Expirada');expect(civilDate('2026-11-25T00:00:00.000Z')).toBe('25/11/2026');
  });
});
describe('Broker history page',()=>{
  let api: jasmine.SpyObj<RepsolBrokerService>;
  beforeEach(()=>{
    api=jasmine.createSpyObj<RepsolBrokerService>('broker',['getRuns','getRunDetail','getJobDetail','getJobRecommendations','getRecommendationAudit']);
    api.getRuns.and.returnValue(of({items:[sample],nextBefore:'cursor-1'}));
    TestBed.configureTestingModule({imports:[BrokerHistory],providers:[provideRouter([]),{provide:RepsolBrokerService,useValue:api}]});
  });
  it('uses the applied filters, not pending input, when paging and resets after filter application',()=>{
    const fixture=TestBed.createComponent(BrokerHistory);fixture.detectChanges();const c=fixture.componentInstance;
    c.draft.period='2026-12';c.applyFilters();c.draft.period='2026-11';c.next();
    expect(api.getRuns.calls.mostRecent().args[0]).toEqual({limit:20,period:'2026-12',before:'cursor-1'});
    expect(c.page()).toBe(2);c.previous();expect(c.page()).toBe(1);
    c.applyFilters();expect(api.getRuns.calls.mostRecent().args[0]).toEqual({limit:20,period:'2026-11'});
  });
  it('does not advance cursor on a failed request and clears data on forbidden access',()=>{
    const fixture=TestBed.createComponent(BrokerHistory);fixture.detectChanges();const c=fixture.componentInstance;
    api.getRuns.and.returnValue(throwError(()=>new HttpErrorResponse({status:500})));c.next();expect(c.page()).toBe(1);expect(c.rows().length).toBe(1);
    api.getRuns.and.returnValue(throwError(()=>new HttpErrorResponse({status:403})));c.refreshPage();expect(c.rows().length).toBe(0);expect(c.error()).toContain('permissão');
  });

  it('clears temporary recommendations if the API reports expiry during consultation',()=>{
    const fixture=TestBed.createComponent(BrokerHistory);fixture.detectChanges();const c=fixture.componentInstance;
    c.job.set({job:{id:'job_test'},simulation:{availability:'available',count:1,expiresAt:'2026-12-22T17:00:00.000Z'}} as BrokerJobDetail);
    c.simulations.set([]);c.simulationNext.set('cursor');api.getJobRecommendations.and.returnValue(throwError(()=>new HttpErrorResponse({status:410})));
    c.loadSimulations(true);expect(c.job()?.simulation.availability).toBe('expired');expect(c.simulations()).toBeNull();expect(c.simulationNext()).toBeNull();
  });
});

describe('Broker report comparison filter',()=>{
  it('defaults to attention, resets cursor on view changes and preserves the filter while paging',()=>{
    const api=jasmine.createSpyObj<RepsolBrokerService>('broker',['getRuns','getJobRecommendations']);
    api.getRuns.and.returnValue(of({items:[],nextBefore:null}));
    api.getJobRecommendations.and.returnValue(of({availability:'available',items:[],nextAfter:'cursor'}));
    TestBed.configureTestingModule({imports:[BrokerHistory],providers:[provideRouter([]),{provide:RepsolBrokerService,useValue:api}]});
    const fixture=TestBed.createComponent(BrokerHistory);fixture.detectChanges();const c=fixture.componentInstance;
    c.job.set({job:{id:'job_test'},simulation:{availability:'available',count:1}} as BrokerJobDetail);
    c.loadSimulations();expect(api.getJobRecommendations.calls.mostRecent().args).toEqual(['job_test',undefined,'attention']);
    c.changeComparisonView('all');expect(api.getJobRecommendations.calls.mostRecent().args).toEqual(['job_test',undefined,'all']);
    c.loadSimulations(true);expect(api.getJobRecommendations.calls.mostRecent().args).toEqual(['job_test','cursor','all']);
    c.changeComparisonView('attention');expect(api.getJobRecommendations.calls.mostRecent().args).toEqual(['job_test',undefined,'attention']);
  });
});
