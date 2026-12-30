import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { individualAutoProviders } from '../../core/services/individual-commission-autos';
import { of } from 'rxjs';
import { IndividualCommissionAutos } from './individual-commission-autos';
import { IndividualCommissionAutosService, IndividualPartnerPreview, IndividualAutoPreview } from '../../core/services/individual-commission-autos';
import { IndividualCommissionAgreementsService } from '../../core/services/individual-commission-agreements';
import { ToastService } from '../../core/services/toast';

describe('Partner-only commission preview', () => {
  it('shows known amounts without exposing an issuance or payment action',()=>{
    const result:IndividualPartnerPreview={
      teamId:'tea_A',teamName:'Equipa A',provider:'portulogos-b2b',periodStart:'2026-12-01',periodEnd:'2027-01-01',
      formulaVersion:2,canEmit:false,partnerCents:36960,fingerprint:'test',
      pendingPartnerItems:[
        {contractId:'con_A',clientName:'Cliente A',memberName:'Parceiro',memberUserId:'usr_A',activationDate:'2026-12-01',method:'consumption-go',consumption:'86000',go:'10',referenceRateBps:4000,partnerRateBps:9000,partnerCents:30960},
        {contractId:'con_B',clientName:'Cliente B',memberName:'Parceiro',memberUserId:'usr_A',activationDate:'2026-12-02',method:'portulogos-vantagem',power:'6.9',partnerCents:6000}
      ],
      issues:[{contractId:'con_C',status:'pending-own-commission',message:'Contrato próprio por confirmar.'}]
    };
    const generate=jasmine.createSpy('generate');
    TestBed.configureTestingModule({imports:[IndividualCommissionAutos],providers:[
      provideRouter([]),
      {provide:IndividualCommissionAutosService,useValue:{preview:()=>of(result),generate}},
      {provide:IndividualCommissionAgreementsService,useValue:{teams:()=>of([{id:'tea_A',name:'Equipa A'}])}},
      {provide:ToastService,useValue:{success:()=>0,error:()=>0}}
    ]});
    const fixture=TestBed.createComponent(IndividualCommissionAutos);
    fixture.detectChanges();
    const component=fixture.componentInstance;
    component.start.set('2026-12-01');component.end.set('2026-12-31');
    component.calculate();fixture.detectChanges();
    const element=fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Pré-visualização dos parceiros');
    expect(element.textContent).toContain('309,60');
    expect(element.textContent).toContain('Tabela Vantagem');
    expect(element.textContent).not.toContain('Emitir Auto');
    expect(element.querySelector('app-individual-auto-payments')).toBeNull();
    const links=Array.from(element.querySelectorAll<HTMLAnchorElement>('.contract-link'));
    expect(links.map(a=>a.getAttribute('href'))).toEqual(['con_A','con_B','con_C'].map(id=>'/home/contracts/portulogos-b2b/'+id));
    expect(links.every(a=>a.target==='_blank' && a.rel.includes('noopener'))).toBeTrue();
    expect(component.partnerTotals()).toEqual([{id:'usr_A',name:'Parceiro',count:2,cents:36960}]);
    component.confirming.set(true);component.generate();
    expect(generate).not.toHaveBeenCalled();
  });
});


describe('Payable-only commission v3 preview',()=>{
  it('shows only each beneficiary payable value and enables issuing',()=>{
    const result:IndividualAutoPreview={
      teamId:'tea_A',teamName:'Equipa A',provider:'portulogos-b2b',periodStart:'2026-12-01',periodEnd:'2027-01-01',
      createdBy:'usr_admin',createdByName:'Responsável',templateRevision:0,formulaVersion:3,canEmit:true,fingerprint:'test',itemCount:2,totalCents:48160,memberCents:48160,adminCents:0,issues:[],
      items:[
        {contractId:'con_A',clientName:'Cliente A',activationDate:'2026-12-01',method:'consumption-go',consumption:'86000',go:'10',memberUserId:'usr_A',memberName:'Parceiro',adminUserId:'usr_admin',adminName:'Responsável',ownContract:false,memberRateBps:9000,referenceRateBps:4000,partnerRateBps:9000,adminRateBps:0,totalCents:30960,memberCents:30960,adminCents:0},
        {contractId:'con_B',clientName:'Cliente B',activationDate:'2026-12-01',method:'consumption-go',consumption:'86000',go:'10',memberUserId:'usr_admin',memberName:'Responsável',adminUserId:'usr_admin',adminName:'Responsável',ownContract:true,memberRateBps:5000,referenceRateBps:4000,partnerRateBps:5000,adminRateBps:0,totalCents:17200,memberCents:17200,adminCents:0}
      ]
    };
    TestBed.configureTestingModule({imports:[IndividualCommissionAutos],providers:[
      provideRouter([]),
      {provide:IndividualCommissionAutosService,useValue:{preview:()=>of(result)}},
      {provide:IndividualCommissionAgreementsService,useValue:{teams:()=>of([{id:'tea_A',name:'Equipa A'}])}},
      {provide:ToastService,useValue:{success:()=>0,error:()=>0}}
    ]});
    const fixture=TestBed.createComponent(IndividualCommissionAutos);fixture.detectChanges();
    const c=fixture.componentInstance;c.start.set('2026-12-01');c.end.set('2026-12-31');c.calculate();fixture.detectChanges();
    const el=fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('309,60');expect(el.textContent).toContain('172,00');
    expect(el.textContent).toContain('Emitir Auto');expect(el.textContent).toContain('Total a pagar');
    expect(el.querySelector('.metrics')?.textContent).not.toContain('Administrador');
    expect(Array.from(el.querySelectorAll<HTMLAnchorElement>('.contract-link')).map(a=>a.getAttribute('href'))).toEqual(['/home/contracts/portulogos-b2b/con_A','/home/contracts/portulogos-b2b/con_B']);
    for(const provider of individualAutoProviders){
      expect(c.contractRoute(provider.key,'con_test')).toEqual(['/home/contracts',provider.key,'con_test']);
      expect(c.contractRoute(provider.key,'')).toBeNull();
    }
    expect(c.beneficiaries().map(b=>[b.id,b.cents])).toEqual([['usr_A',30960],['usr_admin',17200]]);
  });
});
