import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Auth } from '../services/auth';

export function canViewSupplyPointReentry(role: string | null | undefined): boolean {
  return (role ?? '').split(/\s+-\s+/).some(part => part.trim().toLowerCase() === 'super admin');
}

export const supplyPointReentryGuard: CanActivateFn = () =>
  canViewSupplyPointReentry(inject(Auth).getCurrentUser()?.role) || inject(Router).createUrlTree(['/error']);
