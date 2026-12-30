import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { Auth } from '../services/auth';
import { IndividualCommissionAccessService } from '../services/individual-commission-access';

export const individualCommissionScopeGuard: CanActivateFn = () => {
  const router=inject(Router);
  return inject(IndividualCommissionAccessService).scope().pipe(
    map(scope=>scope.canAccess ? true : router.createUrlTree(['/error'])),
    catchError(()=>of(router.createUrlTree(['/error'])))
  );
};

export function isCommissionSuperAdmin(role: string | null | undefined): boolean {
  return (role ?? '').split(/\s+-\s+/).some(part => part.trim().toLowerCase() === 'super admin');
}

export const autosLandingGuard: CanActivateFn = () => {
  const router = inject(Router);
  if (isCommissionSuperAdmin(inject(Auth).getCurrentUser()?.role)) return true;
  return inject(IndividualCommissionAccessService).scope().pipe(
    map(scope => router.createUrlTree([scope.canAccess ? '/home/autos/individual' : '/error'])),
    catchError(() => of(router.createUrlTree(['/error'])))
  );
};
export const individualCommissionAdminGuard: CanActivateFn = () =>
  isCommissionSuperAdmin(inject(Auth).getCurrentUser()?.role) || inject(Router).createUrlTree(['/error']);
