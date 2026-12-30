import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot, provideRouter } from '@angular/router';
import { firstValueFrom, isObservable, of, throwError } from 'rxjs';
import { Auth } from '../services/auth';
import { IndividualCommissionAccessService } from '../services/individual-commission-access';
import { autosLandingGuard, individualCommissionAdminGuard, individualCommissionScopeGuard, isCommissionSuperAdmin } from './individual-commission-scope.guard';

describe('Autos landing and scoped individual commissions', () => {
  let role: string;
  let authorized: boolean;
  let failed: boolean;
  let calls: number;
  beforeEach(() => {
    role = 'Admin'; authorized = true; failed = false; calls = 0;
    TestBed.configureTestingModule({providers:[
      provideRouter([]),
      {provide:Auth,useValue:{getCurrentUser:()=>({role})}},
      {provide:IndividualCommissionAccessService,useValue:{scope:()=>{
        calls++;
        return failed ? throwError(()=>new Error('Unavailable')) : of({canAccess:authorized});
      }}}
    ]});
  });
  async function result(guard:typeof autosLandingGuard) {
    const value = TestBed.runInInjectionContext(()=>guard({} as ActivatedRouteSnapshot,{} as RouterStateSnapshot));
    const resolved = isObservable(value) ? await firstValueFrom(value) : await value;
    return typeof resolved==='boolean' ? resolved : TestBed.inject(Router).serializeUrl(resolved as ReturnType<Router['createUrlTree']>);
  }
  it('keeps global admins on normal Autos without requesting delegated scope',async()=>{
    role='Manutenção CRM - Super Admin';
    expect(await result(autosLandingGuard)).toBe(true);
    expect(await result(individualCommissionAdminGuard)).toBe(true);
    expect(calls).toBe(0);
  });
  it('redirects an authorized team admin and protects access management',async()=>{
    expect(await result(autosLandingGuard)).toBe('/home/autos/individual');
    expect(await result(individualCommissionScopeGuard)).toBe(true);
    expect(await result(individualCommissionAdminGuard)).toBe('/error');
  });
  it('denies access on missing grant, failed scope and misleading role',async()=>{
    authorized=false;role='Not Super Admin';
    expect(isCommissionSuperAdmin(role)).toBe(false);
    expect(await result(autosLandingGuard)).toBe('/error');
    expect(await result(individualCommissionScopeGuard)).toBe('/error');
    expect(await result(individualCommissionAdminGuard)).toBe('/error');
    failed=true;
    expect(await result(autosLandingGuard)).toBe('/error');
  });
});
