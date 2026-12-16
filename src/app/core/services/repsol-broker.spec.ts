import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../environments/environment';
import { RepsolBrokerService } from './repsol-broker';

describe('RepsolBrokerService', () => {
  it('reads the dashboard using GET and the existing authentication interceptor', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    TestBed.inject(RepsolBrokerService).getDashboard().subscribe();
    const request = http.expectOne(`${environment.apiUrl}/api/integrations/repsol-broker/dashboard`);
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.has('Authorization')).toBe(false);
    request.flush({ version: 1 });
    http.verify();
  });
  it('uses the administrative status GET without machine credentials', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const http = TestBed.inject(HttpTestingController);
    TestBed.inject(RepsolBrokerService).getStatus().subscribe();
    const request = http.expectOne(`${environment.apiUrl}/api/integrations/repsol-broker/status`);
    expect(request.request.method).toBe('GET');
    expect(request.request.headers.has('Authorization')).toBe(false); // Existing interceptor is responsible in the real app.
    request.flush({ connectivity: 'offline' });
    http.verify();
  });
});

describe('RepsolBrokerService history', () => {
  it('passes filter and cursor values without manual double encoding', () => {
    TestBed.configureTestingModule({providers:[provideHttpClient(),provideHttpClientTesting()]});
    const http=TestBed.inject(HttpTestingController);const cursor='2026-12-15T16:25:02.848Z|run_6b5a393c-ad42-4bb0-b69b-202d982fa71f';
    TestBed.inject(RepsolBrokerService).getRuns({period:'2026-12',kind:'manual',limit:20,before:cursor}).subscribe();
    const request=http.expectOne(r=>r.url.endsWith('/repsol-broker/runs'));
    expect(request.request.method).toBe('GET');expect(request.request.params.get('before')).toBe(cursor);expect(request.request.params.get('period')).toBe('2026-12');request.flush({items:[],nextBefore:null});http.verify();
  });
  it('scopes audit to the selected run and job',()=>{
    TestBed.configureTestingModule({providers:[provideHttpClient(),provideHttpClientTesting()]});const http=TestBed.inject(HttpTestingController);
    TestBed.inject(RepsolBrokerService).getRecommendationAudit('run-1','job-1','cursor').subscribe();
    const request=http.expectOne(r=>r.url.endsWith('/audit/recommendations'));expect(request.request.params.get('runId')).toBe('run-1');expect(request.request.params.get('jobId')).toBe('job-1');expect(request.request.params.get('before')).toBe('cursor');request.flush({items:[],nextBefore:null});http.verify();
  });
});

describe('RepsolBrokerService settings and manual requests',()=>{
  it('uses the revision patch, never a contract mutation',()=>{
    TestBed.configureTestingModule({providers:[provideHttpClient(),provideHttpClientTesting()]});const http=TestBed.inject(HttpTestingController);
    const patch={revision:3,regularSync:{intervalMinutes:45}};TestBed.inject(RepsolBrokerService).updateSettings(patch).subscribe();const req=http.expectOne(`${environment.apiUrl}/api/integrations/repsol-broker/settings`);expect(req.request.method).toBe('PATCH');expect(req.request.body).toEqual(patch);req.flush({changed:true});http.verify();
  });
  it('creates a manual run preserving the provided request ID',()=>{
    TestBed.configureTestingModule({providers:[provideHttpClient(),provideHttpClientTesting()]});const http=TestBed.inject(HttpTestingController);
    const payload={requestId:'fixed-key',scope:'periods' as const,mode:'apply' as const,periods:[{year:2026,month:12}]};TestBed.inject(RepsolBrokerService).createRun(payload).subscribe();const req=http.expectOne(`${environment.apiUrl}/api/integrations/repsol-broker/runs`);expect(req.request.method).toBe('POST');expect(req.request.body).toEqual(payload);req.flush({created:true});http.verify();
  });
});

describe('RepsolBrokerService contract recommendation',()=>{
  it('only reads the selected contract recommendation',()=>{
    TestBed.configureTestingModule({providers:[provideHttpClient(),provideHttpClientTesting()]});
    const http=TestBed.inject(HttpTestingController);
    TestBed.inject(RepsolBrokerService).getContractRecommendation('rct_test').subscribe();
    const req=http.expectOne(`${environment.apiUrl}/api/integrations/repsol-broker/contracts/rct_test/recommendation`);
    expect(req.request.method).toBe('GET');expect(req.request.body).toBeNull();req.flush({currentState:'Ativo'});http.verify();
  });
});

describe('Explicit acceptance of recommendations',()=>{
  it('posts only selected field names and the reviewed version, never proposed values',()=>{
    TestBed.configureTestingModule({providers:[provideHttpClient(),provideHttpClientTesting()]});
    const http=TestBed.inject(HttpTestingController);
    const body={jobId:'job_test',observedAt:'2026-12-15T17:00:00.000Z',updatedAt:'2026-12-15T17:00:00.000Z',fields:['dataAssinatura' as const],confirmed:true as const};
    TestBed.inject(RepsolBrokerService).acceptContractRecommendation('rct_test',body).subscribe();
    const request=http.expectOne(`${environment.apiUrl}/api/integrations/repsol-broker/contracts/rct_test/recommendation/accept`);
    expect(request.request.method).toBe('POST');expect(request.request.body).toEqual(body);request.flush({accepted:true});http.verify();
  });
});
