import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { IndividualCommissionAgreementsService, AgreementMember } from './individual-commission-agreements';

describe('Provider-specific individual commission agreements',()=>{
  let service: IndividualCommissionAgreementsService;
  let http: HttpTestingController;
  const member:AgreementMember={userId:'usr_A',membershipId:'tus_A',name:'A',position:'Comercial',revision:2,rateBps:3000,changedBy:null,changedAt:null};
  beforeEach(()=>{
    TestBed.configureTestingModule({providers:[provideHttpClient(),provideHttpClientTesting()]});
    service=TestBed.inject(IndividualCommissionAgreementsService);
    http=TestBed.inject(HttpTestingController);
  });
  afterEach(()=>http.verify());
  it('scopes each member list and history to the selected provider',()=>{
    service.members('tea_A','edp').subscribe();
    http.expectOne(r=>r.method==='GET'&&r.url.endsWith('/teams/tea_A')&&r.params.get('provider')==='edp').flush({teamId:'tea_A',provider:'edp',teamName:'A',members:[member]});
    service.history('tea_A','endesa-b2b','usr_A').subscribe();
    http.expectOne(r=>r.method==='GET'&&r.url.endsWith('/usr_A/history')&&r.params.get('provider')==='endesa-b2b').flush({membershipId:'tus_A',provider:'endesa-b2b',history:[]});
  });
  it('writes only the selected provider with optimistic revision',()=>{
    service.save('tea_A','audax-b2b',member,4500,4000).subscribe();
    const req=http.expectOne(r=>r.method==='PUT'&&r.url.endsWith('/usr_A')&&r.params.get('provider')==='audax-b2b');
    expect(req.request.body).toEqual({membershipId:'tus_A',revision:2,rateBps:4500,referenceRateBps:4000});
    req.flush({...member,revision:3,rateBps:4500});
  });
  it('updates another leader own reference using their membership and the selected provider',()=>{
    const leader={...member,userId:'usr_leader',membershipId:'tus_leader',ownAgreementEditable:true};
    service.saveOwn('tea_A','audax-b2b',leader,4750).subscribe();
    const req=http.expectOne(r=>r.method==='PUT'&&r.url.endsWith('/usr_leader/own')&&r.params.get('provider')==='audax-b2b');
    expect(req.request.body).toEqual({membershipId:'tus_leader',revision:2,ownReferenceRateBps:4750});
    req.flush({...leader,revision:3,ownReferenceRateBps:4750});
  });

});
