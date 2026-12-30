import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { Auth } from '../../core/services/auth';
import { isCommissionSuperAdmin } from '../../core/guards/individual-commission-scope.guard';

@Component({
  selector: 'app-individual-commission-nav',
  imports: [RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav aria-label="Comissões individuais">
      <a routerLink="/home/autos/individual" routerLinkActive="active" [routerLinkActiveOptions]="{exact:true}" ariaCurrentWhenActive="page">
        <span class="material-symbols-rounded" aria-hidden="true">receipt_long</span> Autos individuais
      </a>
      <a routerLink="/home/autos/individual/agreements" routerLinkActive="active" [routerLinkActiveOptions]="{exact:true}" ariaCurrentWhenActive="page">
        <span class="material-symbols-rounded" aria-hidden="true">percent</span> Percentagens
      </a>
      @if (superAdmin) {
        <a routerLink="/home/autos/individual/access" routerLinkActive="active" [routerLinkActiveOptions]="{exact:true}" ariaCurrentWhenActive="page">
          <span class="material-symbols-rounded" aria-hidden="true">manage_accounts</span> Gerir acessos
        </a>
      }
    </nav>
  `,
  styles: [`
    :host { display:block; min-width:0; }
    nav { display:flex; align-items:center; gap:4px; padding:5px; background:var(--app-surface); border:1px solid var(--app-border); border-radius:12px; overflow-x:auto; }
    a { display:inline-flex; align-items:center; justify-content:center; gap:7px; flex:0 0 auto; min-height:40px; padding:0 15px; border:1px solid transparent; border-radius:8px; color:var(--app-text-muted); font-size:13px; font-weight:700; text-decoration:none; white-space:nowrap; transition:background-color .15s,color .15s; }
    a:hover { background:var(--app-surface-hover); color:var(--app-text); }
    a.active { background:var(--app-accent-soft); color:var(--app-accent-strong); border-color:color-mix(in srgb,var(--app-accent) 24%,transparent); }
    a:focus-visible { outline:2px solid var(--app-accent); outline-offset:-2px; }
    .material-symbols-rounded { font-size:18px; }
    @media(max-width:600px) { a { min-height:40px; padding-inline:10px; font-size:12px; } }
    @media(prefers-reduced-motion:reduce) { a { transition:none; } }
  `]
})
export class IndividualCommissionNav {
  private readonly auth = inject(Auth);
  get superAdmin(): boolean { return isCommissionSuperAdmin(this.auth.getCurrentUser()?.role); }
}
