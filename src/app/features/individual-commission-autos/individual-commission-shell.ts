import { ViewportScroller } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { Auth } from '../../core/services/auth';
import { isCommissionSuperAdmin } from '../../core/guards/individual-commission-scope.guard';
import { IndividualCommissionNav } from './individual-commission-nav';

@Component({
  selector: 'app-individual-commission-shell',
  imports: [RouterLink, RouterOutlet, IndividualCommissionNav],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './individual-commission-shell.html',
  styleUrl: './individual-commission-shell.scss',
})
export class IndividualCommissionShell {
  private readonly auth = inject(Auth);
  private readonly viewport = inject(ViewportScroller);
  get superAdmin(): boolean { return isCommissionSuperAdmin(this.auth.getCurrentUser()?.role); }

  // Reset the document position when only the child view changes. The shared
  // header and navigation are not destroyed, preserving their position/focus.
  onSectionActivated(): void {
    this.viewport.scrollToPosition([0, 0]);
  }
}
