import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RouterOutlet, provideRouter, Routes } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { routes } from '../../app.routes';
import { Auth } from '../../core/services/auth';
import { IndividualCommissionAccessService } from '../../core/services/individual-commission-access';
import { IndividualCommissionShell } from './individual-commission-shell';

@Component({template:'<router-outlet />', imports:[RouterOutlet]})
class HomeFixture {}
@Component({template:'<p>Section content</p>'})
class SectionFixture {}

describe('Individual commissions workspace navigation',()=>{
  let role:string;
  let authorized:boolean;
  const home = routes.find(route=>route.path==='home')!;
  const individual = home.children!.find(route=>route.path==='autos/individual')!;
  beforeEach(()=>{
    role='Manutenção CRM - Super Admin';
    authorized=true;
    // Keep the actual nested route paths and guards, replace only data-driven
    // screens so the regression test does not require the CRM API.
    const fixtureRoutes:Routes=[
      {path:'home', component:HomeFixture, children:[
        {...individual, loadComponent:undefined, component:IndividualCommissionShell, children:individual.children!.map(child=>({
          ...child, loadComponent:undefined, component:SectionFixture
        }))},
        {path:'autos',pathMatch:'full',component:SectionFixture}
      ]},
      {path:'error', component:SectionFixture}
    ];
    TestBed.configureTestingModule({providers:[
      provideRouter(fixtureRoutes),
      {provide:Auth,useValue:{getCurrentUser:()=>({role})}},
      {provide:IndividualCommissionAccessService,useValue:{scope:()=>of({canAccess:authorized})}}
    ]});
  });

  it('keeps the same header and navigation DOM across all three URLs',async()=>{
    const harness=await RouterTestingHarness.create('/home/autos/individual');
    const root=harness.fixture.nativeElement as HTMLElement;
    const nav=root.querySelector('app-individual-commission-nav nav');
    const header=root.querySelector('.workspace-header');
    expect(nav).not.toBeNull(); expect(header).not.toBeNull();
    expect(nav!.querySelector('a[aria-current="page"]')?.textContent).toContain('Autos individuais');
    await harness.navigateByUrl('/home/autos/individual/agreements');
    harness.detectChanges();
    expect(root.querySelector('app-individual-commission-nav nav')).toBe(nav);
    expect(root.querySelector('.workspace-header')).toBe(header);
    expect(nav!.querySelector('a[aria-current="page"]')?.textContent).toContain('Percentagens');
    await harness.navigateByUrl('/home/autos/individual/access');
    harness.detectChanges();
    expect(root.querySelector('app-individual-commission-nav nav')).toBe(nav);
    expect(root.querySelector('.workspace-header')).toBe(header);
    expect(nav!.querySelector('a[aria-current="page"]')?.textContent).toContain('Gerir acessos');
  });

  it('keeps the access-management tab unavailable to delegated administrators',async()=>{
    role='Admin';
    const harness=await RouterTestingHarness.create('/home/autos/individual');
    const root=harness.fixture.nativeElement as HTMLElement;
    expect(root.querySelector('a[href="/home/autos/individual/access"]')).toBeNull();
    expect(root.querySelector('a[href="/home/autos"]')).toBeNull();
    await harness.navigateByUrl('/home/autos/individual/agreements');
    expect(root.querySelector('app-individual-commission-shell')).not.toBeNull();
    await harness.navigateByUrl('/home/autos/individual/access');
    expect(root.querySelector('app-individual-commission-shell')).toBeNull();
  });

  it('retains the grant check on every child route',async()=>{
    const harness=await RouterTestingHarness.create('/home/autos/individual');
    const root=harness.fixture.nativeElement as HTMLElement;
    authorized=false;
    await harness.navigateByUrl('/home/autos/individual/agreements');
    expect(root.querySelector('app-individual-commission-shell')).toBeNull();
  });
});
