import { DatePipe } from '@angular/common';
import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { CommissionAccessGrant, CommissionAccessOverview } from '../../../core/models/individual-commission-access.model';
import { IndividualCommissionAccessService } from '../../../core/services/individual-commission-access';
import { ToastService } from '../../../core/services/toast';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton/loading-skeleton';

@Component({
  selector: 'app-individual-commission-access',
  standalone: true,
  imports: [ DatePipe, FormsModule, LoadingSkeleton],
  templateUrl: './individual-commission-access.html',
  styleUrls: ['../../individual-commission-autos/individual-commission-common.scss', './individual-commission-access.scss'],
})
export class IndividualCommissionAccess implements OnInit {
  private readonly api = inject(IndividualCommissionAccessService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly toast = inject(ToastService);

  readonly data = signal<CommissionAccessOverview | null>(null);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly teamId = signal('');
  readonly userId = signal('');
  readonly search = signal('');
  readonly confirmRevoke = signal<CommissionAccessGrant | null>(null);
  readonly candidates = computed(() => this.data()?.candidates ?? []);
  readonly members = computed(() => this.candidates().find(t => t.teamId === this.teamId())?.users ?? []);
  readonly grants = computed(() => this.data()?.grants ?? []);
  readonly filteredGrants = computed(() => {
    const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt');
    const query = normalize(this.search().trim());
    return this.grants().filter(g => !query || normalize(`${g.userName} ${g.teamName}`).includes(query));
  });
  readonly activeCount = computed(() => this.grants().filter(g => g.status === 'active').length);

  ngOnInit() { this.refresh(); }

  refresh() {
    if (this.loading() || this.saving()) return;
    this.loading.set(true);
    this.error.set('');
    this.confirmRevoke.set(null);
    this.api.overview().pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loading.set(false)),
    ).subscribe({
      next: data => {
        this.data.set(data);
        if (!this.candidates().some(t => t.teamId === this.teamId())) this.selectTeam('');
        if (!this.members().some(m => m.userId === this.userId())) this.userId.set('');
      },
      error: () => this.error.set('Não foi possível carregar as permissões. Tente novamente.'),
    });
  }

  selectTeam(id: string) {
    this.teamId.set(id);
    this.userId.set('');
  }

  add() {
    if (this.loading() || this.saving() || this.error() || !this.members().some(m => m.userId === this.userId())) return;
    this.saving.set(true);
    this.api.grant(this.userId(), this.teamId()).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.saving.set(false)),
    ).subscribe({
      next: grant => {
        this.data.update(current => current ? {
          grants: [grant, ...current.grants],
          candidates: current.candidates.map(t => t.teamId === grant.teamId
            ? { ...t, users: t.users.filter(m => m.userId !== grant.userId) } : t).filter(t => t.users.length),
        } : current);
        this.userId.set('');
        if (!this.candidates().some(t => t.teamId === this.teamId())) this.selectTeam('');
        this.toast.success('Acesso concedido.');
      },
      error: error => this.toast.error(error?.error?.message || 'Não foi possível conceder o acesso.'),
    });
  }

  revoke() {
    const grant = this.confirmRevoke();
    if (!grant || this.saving() || this.loading()) return;
    this.saving.set(true);
    this.api.revoke(grant.id).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.saving.set(false)),
    ).subscribe({
      next: () => {
        this.confirmRevoke.set(null);
        this.data.update(current => current ? {
          ...current, grants: current.grants.filter(g => g.id !== grant.id),
        } : current);
        this.toast.success('Acesso revogado.');
        // Re-read eligibility rather than assuming a revoked user can still be granted access.
        this.saving.set(false);
        this.refresh();
      },
      error: error => this.toast.error(error?.error?.message || 'Não foi possível revogar o acesso.'),
    });
  }
}
