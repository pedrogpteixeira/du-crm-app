import { canViewSupplyPointReentry } from '../../../core/guards/supply-point-reentry.guard';
import { isCommissionSuperAdmin } from '../../../core/guards/individual-commission-scope.guard';
import { catchError, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { IndividualCommissionAccessService } from '../../../core/services/individual-commission-access';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  Output,
  inject,
  signal,
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { environment } from '../../../../environments/environment';

import { Auth } from '../../../core/services/auth';
import { isRepsolBrokerAdminRole } from '../../../core/config/repsol-broker-access';
import { AuthUser } from '../../../core/models/auth-user';
import { canAccessPortulogosB2B as hasPortulogosB2BAccess } from '../../../core/config/portulogos-b2b-access';
import { canAccessEdp as hasEdpAccess } from '../../../core/config/edp-access';
import { canAccessWallbox as hasWallboxAccess } from '../../../core/config/wallbox-access';

@Component({
  selector: 'app-sidebar',
  imports: [CommonModule, RouterLink, RouterLinkActive],
  templateUrl: './sidebar.html',
  styleUrl: './sidebar.scss',
  changeDetection: ChangeDetectionStrategy.Default,
})
export class Sidebar {
  private readonly auth = inject(Auth);
  private readonly commissionAccess = inject(IndividualCommissionAccessService);
  readonly hasCommissionAccess = signal(false);
  private readonly destroyRef = inject(DestroyRef);

  @Input() collapsed = false;

  @Output() toggle = new EventEmitter<void>();

  user: AuthUser | null = this.auth.getCurrentUser();

  b2cContractsOpen = true;
  b2bContractsOpen = true;

  constructor() {
    this.auth.currentUser$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((user) => {
      this.user = user;
    });
    this.auth.currentUser$.pipe(
      map(user => user ? {id:user.id,role:user.role} : null),
      distinctUntilChanged((a,b)=>a?.id===b?.id && a?.role===b?.role),
      switchMap(user=>{
        this.hasCommissionAccess.set(false);
        if(!user)return of(false);
        if(isCommissionSuperAdmin(user.role))return of(true);
        return this.commissionAccess.scope().pipe(map(scope=>scope.canAccess),catchError(()=>of(false)));
      }),
      takeUntilDestroyed(this.destroyRef)
    ).subscribe(allowed=>this.hasCommissionAccess.set(allowed));
  }

  get userInitial(): string {
    if (!this.user?.name) {
      return '?';
    }

    return this.user.name.charAt(0).toUpperCase();
  }

  get profilePictureUrl(): string | null {
    if (!this.user?.profilePicture || !this.user?.id) {
      return null;
    }

    return `${environment.apiUrl}/api/users/${this.user.id}/profile-picture`;
  }

  get brandRoute(): string {
    return this.canAccessRoles('Super Admin', 'DU') ? '/home/dashboard' : '/home/my-dashboard';
  }

  canAccessPortulogosB2B(): boolean {
    return hasPortulogosB2BAccess(this.user);
  }

  canAccessEdp(): boolean {
    return hasEdpAccess(this.user);
  }

  canAccessWallbox(): boolean {
    return hasWallboxAccess(this.user);
  }

  canAccessB2BContracts(): boolean {
    return this.canAccessPortulogosB2B() || this.canAccessEdp();
  }

  canAccessB2CContracts(): boolean {
    return (
      this.canAccessRoles('Super Admin', 'DU', 'Portulogos') ||
      this.canAccessRoles('Super Admin', 'DU', 'Repsol') ||
      this.canAccessRoles('Super Admin', 'DU', 'Galp') ||
      this.canAccessRoles('Super Admin', 'DU', 'Yes Energy') ||
      this.canAccessRoles('Super Admin', 'DU', 'Iberdrola') ||
      this.canAccessRoles('Super Admin', 'DU', 'Vodafone') ||
      this.canAccessRoles('Super Admin', 'DU', 'Meo Energia')
    );
  }

  toggleB2CContracts(): void {
    this.b2cContractsOpen = !this.b2cContractsOpen;
  }

  toggleB2BContracts(): void {
    this.b2bContractsOpen = !this.b2bContractsOpen;
  }

  commissionAutosLink(): string {
    return isCommissionSuperAdmin(this.user?.role) ? "/home/autos" : "/home/autos/individual";
  }

  canAccessSupplyPointReentry(): boolean {
    return canViewSupplyPointReentry(this.user?.role);
  }

  canAccessIntegrations(): boolean {
    return !!this.user?.id && isRepsolBrokerAdminRole(this.user.role);
  }

  canAccessRoles(...allowedRoles: string[]): boolean {
    const role = this.user?.role?.trim() ?? '';

    if (!role) {
      return false;
    }

    const normalizedRole = role.toLowerCase();

    return allowedRoles.some((allowedRole) => normalizedRole.includes(allowedRole.toLowerCase()));
  }
}
