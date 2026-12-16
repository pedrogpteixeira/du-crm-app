import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { isRepsolBrokerAdminRole } from '../config/repsol-broker-access';
import { Auth } from '../services/auth';

export const repsolBrokerAccessGuard: CanActivateFn = () => {
  const auth = inject(Auth);
  const router = inject(Router);
  const user = auth.getCurrentUser();
  return user?.id && isRepsolBrokerAdminRole(user.role)
    ? true
    : router.createUrlTree(['/error']);
};
