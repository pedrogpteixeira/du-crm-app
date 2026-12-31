import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth } from '../services/auth';

/** Runs after the home authentication guard has resolved the session. */
export const dashboardLandingGuard: CanActivateFn = () => {
  const auth = inject(Auth);
  const router = inject(Router);

  return router.createUrlTree([
    auth.roleIncludes(['Super Admin', 'DU'])
      ? '/home/dashboard'
      : '/home/my-dashboard',
  ]);
};
