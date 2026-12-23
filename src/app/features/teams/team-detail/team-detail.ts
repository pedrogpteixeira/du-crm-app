import { LoadingSkeleton } from '../../../shared/components/loading-skeleton/loading-skeleton';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormArray,
  FormBuilder,
  FormControl,
  FormGroup,
  FormsModule,
  ReactiveFormsModule,
  Validators,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, filter, finalize, forkJoin, map, merge, of, tap } from 'rxjs';

import { ToastService } from '../../../core/services/toast';

import { environment } from '../../../../environments/environment';
import { normalizePositionList, normalizePositionName } from '../../../core/utils/position-normalization';

import { Auth } from '../../../core/services/auth';
import { SocketService } from '../../../core/services/socket';

import { AddUserToTeamRequest, Team, TeamService, TeamUser } from '../../../core/services/team';

import { ProfileUser, UserService } from '../../../core/services/user';

import {
  BulkTeamCommissionRequest,
  BulkTeamCommissionResult,
  CreateTeamCommissionRequest,
  SolarCommissionConfig,
  supportsSolarCommission,
  supportsIndexedCommission,
  isIndexedCommission,
  teamCommissionIdentity,
  TeamCommission,
  TeamCommissionCoverage,
  TeamCommissionField,
  TeamCommissionProfile,
  TeamCommissionSegment,
  TeamCommissionService,
  UpdateTeamCommissionRequest,
} from '../../../core/services/team-commission';
import { MAX_SOLAR_TIERS, sameSolarCommission, validateSolarCommission } from './solar-commission-editor.utils';

interface AddUserResult {
  userId: string;
  success: boolean;
  status?: number;
  code?: string;
  message?: string;
  teamUser?: TeamUser;
}

const MONETARY_FIELDS = [
  'electricityCommission', 'gasCommission', 'directDebitCommission',
  'electronicInvoiceCommission', 'SVACommission', 'PELCommission',
  'PELPlusCommission', 'PGICommission', 'MGICommission',
] as const satisfies readonly TeamCommissionField[];
type MonetaryField = (typeof MONETARY_FIELDS)[number];
const ALL_COMMISSION_FIELDS: TeamCommissionField[] = [
  'electricityCommission', 'electricityPowerCommissions', ...MONETARY_FIELDS.slice(1),
];
const ALL_SEGMENTS: TeamCommissionSegment[] = ['residential', 'business', 'condominium'];

interface CommissionCompanyGroup {
  companyId: string;
  name: string;
  commissions: TeamCommission[];
}

interface PowerCommissionFormValue {
  powerKva: number | null;
  commission: number | null;
}

@Component({
  selector: 'app-team-detail',
  imports: [LoadingSkeleton, CommonModule, RouterLink, FormsModule, ReactiveFormsModule],
  templateUrl: './team-detail.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './team-detail.scss',
})
export class TeamDetail implements OnInit {
  private readonly route = inject(ActivatedRoute);

  private readonly router = inject(Router);

  private readonly teamService = inject(TeamService);

  private readonly userService = inject(UserService);

  private readonly socketService = inject(SocketService);

  private readonly teamCommissionService = inject(TeamCommissionService);

  private readonly fb = inject(FormBuilder);

  private readonly auth = inject(Auth);

  private readonly cdr = inject(ChangeDetectorRef);

  private readonly destroyRef = inject(DestroyRef);

  private readonly locallyHandledMemberships = new Map<string, number>();

  teamId: string | null = null;

  team: Team | null = null;
  users: TeamUser[] = [];

  availableUsers: ProfileUser[] = [];
  filteredAvailableUsers: ProfileUser[] = [];

  teamCommissions: TeamCommission[] = [];
  commissionProfiles: TeamCommissionProfile[] = [];
  profilesLoaded = false;
  profilesError = '';
  showAdditionalCommissionFields = false;
  commissionCoverage: TeamCommissionCoverage | null = null;
  isLoadingCoverage = false;
  coverageError = '';
  coverageCommissionId = '';
  private coverageReloadPending = false;
  private commissionContextVersion = 0;

  commissionsExpanded = false;
  commissionsLoaded = false;

  isLoadingCommissions = false;
  isLoadingCompanies = false;
  isSavingCommission = false;
  deletingCommissionId = '';

  commissionsError = '';
  commissionFormError = '';

  showCommissionModal = false;
  editingCommission: TeamCommission | null = null;
  isBulkCommission = false;
  selectedCommissionTeamIds: string[] = [];
  commissionTeamSearch = '';
  commissionSearch = '';
  bulkOverwriteExisting = false;
  bulkCommissionResult: BulkTeamCommissionResult | null = null;
  isLoadingBulkTeams = false;
  bulkTeamsError = '';
  private bulkTeamsLoaded = false;
  private bulkTeamsRequestVersion = 0;
  private commissionReloadPending = false;

  selectedUserIds: string[] = [];

  selectedUserPositions: Record<string, number | null> = {};

  userSearch = '';

  isLoading = false;
  isLoadingUsers = false;
  isAddingUser = false;
  removingUserId = '';

  showAddUserModal = false;
  isUpdatingTeamActive = false;
  showDeactivateTeamConfirmation = false;

  isEditingTeam = false;
  isEditingPositions = false;
  isSavingPositions = false;
  editablePositionList: string[] = [];
  private originalPositionList: string[] = [];
  pendingRemovePositionIndex: number | null = null;
  positionsErrorMessage = '';

  private readonly toast = inject(ToastService);

  private _errorMessage = '';
  get errorMessage(): string {
    return this._errorMessage;
  }
  set errorMessage(message: string) {
    this._errorMessage = message ?? '';

    if (this._errorMessage) {
      this.toast.error(this._errorMessage);
    }
  }

  private _successMessage = '';
  get successMessage(): string {
    return this._successMessage;
  }
  set successMessage(message: string) {
    this._successMessage = message ?? '';

    if (this._successMessage) {
      this.toast.success(this._successMessage);
    }
  }

  addUserErrorMessage = '';

  readonly commissionForm = this.fb.group({
    companyId: this.fb.nonNullable.control('', Validators.required),

    segment: this.fb.control<TeamCommissionSegment | null>(null, Validators.required),
    indexed: this.fb.nonNullable.control(false),

    electricityCommission: this.fb.nonNullable.control(0, [Validators.required, Validators.min(0)]),

    electricityPowerCommissions: this.fb.array([]),

    gasCommission: this.fb.nonNullable.control(0, [Validators.required, Validators.min(0)]),

    directDebitCommission: this.fb.nonNullable.control(0, [Validators.required, Validators.min(0)]),

    electronicInvoiceCommission: this.fb.nonNullable.control(0, [
      Validators.required,
      Validators.min(0),
    ]),

    SVACommission: this.fb.nonNullable.control(0, [Validators.required, Validators.min(0)]),

    PELCommission: this.fb.nonNullable.control(0, [Validators.required, Validators.min(0)]),

    PGICommission: this.fb.nonNullable.control(0, [Validators.required, Validators.min(0)]),

    MGICommission: this.fb.nonNullable.control(0, [Validators.required, Validators.min(0)]),

    PELPlusCommission: this.fb.nonNullable.control(0, [Validators.required, Validators.min(0)]),

    active: this.fb.nonNullable.control(true),
  });

  readonly maxSolarTiers = MAX_SOLAR_TIERS;
  readonly solarForm = this.fb.group({
    enabled: this.fb.nonNullable.control(false),
    panelTiers: this.fb.array<FormGroup<{
      minPanels: FormControl<number | null>;
      maxPanels: FormControl<number | null>;
      commission: FormControl<number | null>;
    }>>([]),
    batteryCommission: this.fb.control<number | null>(null),
  });

  get solarTiers() { return this.solarForm.controls.panelTiers; }
  get selectedSupportsSolar(): boolean { return supportsSolarCommission(this.selectedCommissionProfile); }
  get solarEditorActive(): boolean { return this.selectedSupportsSolar; }
  isSolarCommission(commission: TeamCommission): boolean {
    return supportsSolarCommission(this.getCommissionProfile(commission.companyId)) || commission.solarCommission != null;
  }
  get solarValidation() {
    const raw = this.solarForm.getRawValue();
    return validateSolarCommission(raw.enabled, raw.panelTiers, raw.batteryCommission);
  }
  get commissionSaveBlocked(): boolean {
    if (!this.solarEditorActive) return this.commissionForm.invalid;
    return this.commissionForm.controls.companyId.invalid || this.commissionForm.controls.segment.invalid || !this.solarValidation.valid;
  }
  private resetSolarForm(config?: SolarCommissionConfig | null, enabled = config != null): void {
    this.solarTiers.clear();
    this.solarForm.reset({ enabled, batteryCommission: config?.batteryCommission ?? null });
    for (const tier of config?.panelTiers ?? []) this.solarTiers.push(this.createSolarTier(tier));
    this.solarForm.markAsPristine();
    this.solarForm.markAsUntouched();
  }
  private createSolarTier(tier?: SolarCommissionConfig['panelTiers'][number]) {
    return this.fb.group({
      minPanels: this.fb.control<number | null>(tier?.minPanels ?? null),
      maxPanels: this.fb.control<number | null>(tier?.maxPanels ?? null),
      commission: this.fb.control<number | null>(tier?.commission ?? null),
    });
  }
  addSolarTier(): void {
    if (!this.solarEditorActive || !this.solarForm.controls.enabled.value || this.isSavingCommission || this.solarTiers.length >= MAX_SOLAR_TIERS) return;
    this.solarTiers.push(this.createSolarTier());
  }
  removeSolarTier(index: number): void {
    if (!this.solarEditorActive || this.isSavingCommission || index < 0 || index >= this.solarTiers.length) return;
    this.solarTiers.removeAt(index);
  }

  ngOnInit(): void {
    this.commissionForm.controls.companyId.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.onCommissionCompanyChanged());
    this.observeTeamsCache();
    this.observeMembershipChanges();
    this.observeUserChanges();
    merge(
      this.socketService.listenTeamsInvalidated().pipe(filter(event => event.reason === 'directory-scope')),
      this.socketService.listenConnected(),
    ).pipe(
      filter(() => !this.auth.roleIncludes('Super Admin')),
      tap(() => { this.team = null; this.users = []; this.teamAccessGeneration++; }),
      debounceTime(300),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => { if (this.teamId) this.loadTeam(this.teamId); });

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const teamId = params.get('id');

      if (!teamId) {
        void this.router.navigateByUrl('/error');

        return;
      }

      this.teamId = teamId;

      this.validateTeamAccess(teamId);
    });
  }

  get canManageTeamUsers(): boolean {
    return this.auth.roleIncludes('Super Admin');
  }

  get canAddTeamUsers(): boolean {
    return this.canManageTeamUsers && this.team?.active === true;
  }

  get canManageTeamActive(): boolean {
    return this.auth.roleIncludes('Super Admin');
  }

  get canManageTeamPositions(): boolean {
    return this.auth.roleIncludes('Super Admin');
  }

  get canEditTeam(): boolean {
    return this.auth.roleIncludes('Super Admin');
  }

  startTeamEditing(): void {
    if (!this.canEditTeam || !this.team) {
      return;
    }

    this.isEditingTeam = true;
    this.startPositionEditing();
  }

  cancelTeamEditing(): void {
    if (this.isSavingPositions || this.isUpdatingTeamActive) {
      return;
    }

    this.cancelPositionEditing();
    this.showDeactivateTeamConfirmation = false;
    this.isEditingTeam = false;
  }

  get hasPositionChanges(): boolean {
    if (!this.isEditingPositions) {
      return false;
    }

    const current = this.editablePositionList.map((position) => position.trim());

    return (
      current.length !== this.originalPositionList.length ||
      current.some((position, index) => position !== this.originalPositionList[index])
    );
  }

  startPositionEditing(): void {
    if (!this.canManageTeamPositions || !this.team) {
      return;
    }

    this.originalPositionList = [...this.team.positionList];
    this.editablePositionList = [...this.team.positionList];
    this.isEditingPositions = true;
    this.positionsErrorMessage = '';
    this.pendingRemovePositionIndex = null;
  }

  cancelPositionEditing(): void {
    if (this.isSavingPositions) {
      return;
    }

    this.editablePositionList = [...this.originalPositionList];
    this.isEditingPositions = false;
    this.positionsErrorMessage = '';
    this.pendingRemovePositionIndex = null;
  }

  trackPositionByIndex(index: number): number {
    return index;
  }

  updatePositionName(index: number, value: string): void {
    if (!this.isEditingPositions || this.isSavingPositions) {
      return;
    }

    const next = [...this.editablePositionList];
    next[index] = value;
    this.editablePositionList = next;
    this.positionsErrorMessage = '';
  }

  addPositionAt(index: number): void {
    if (!this.isEditingPositions || this.isSavingPositions) {
      return;
    }

    const next = [...this.editablePositionList];
    const safeIndex = Math.max(0, Math.min(index, next.length));
    next.splice(safeIndex, 0, '');
    this.editablePositionList = next;
    this.positionsErrorMessage = '';
    this.pendingRemovePositionIndex = null;
  }

  movePosition(index: number, direction: -1 | 1): void {
    if (!this.isEditingPositions || this.isSavingPositions) {
      return;
    }

    const targetIndex = index + direction;

    if (targetIndex < 0 || targetIndex >= this.editablePositionList.length) {
      return;
    }

    const next = [...this.editablePositionList];
    [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
    this.editablePositionList = next;
    this.positionsErrorMessage = '';
  }

  requestRemovePosition(index: number): void {
    if (
      !this.isEditingPositions ||
      this.isSavingPositions ||
      index < 0 ||
      index >= this.editablePositionList.length
    ) {
      return;
    }

    this.pendingRemovePositionIndex = index;
  }

  cancelRemovePosition(): void {
    if (this.isSavingPositions) {
      return;
    }

    this.pendingRemovePositionIndex = null;
  }

  confirmRemovePosition(): void {
    const index = this.pendingRemovePositionIndex;

    if (
      index === null ||
      this.isSavingPositions ||
      index < 0 ||
      index >= this.editablePositionList.length
    ) {
      return;
    }

    const next = [...this.editablePositionList];
    next.splice(index, 1);
    this.editablePositionList = next;
    this.pendingRemovePositionIndex = null;
    this.positionsErrorMessage = '';
  }

  saveTeamPositions(): void {
    const team = this.team;

    if (
      !this.canManageTeamPositions ||
      !team ||
      !this.isEditingPositions ||
      this.isSavingPositions ||
      !this.hasPositionChanges
    ) {
      return;
    }

    const normalizedPositions = normalizePositionList(this.editablePositionList);

    if (!normalizedPositions.length) {
      this.positionsErrorMessage = 'A hierarquia deve ter pelo menos um cargo.';
      return;
    }

    if (normalizedPositions.some((position) => !position)) {
      this.positionsErrorMessage = 'Todos os cargos devem ter um nome válido.';
      return;
    }

    const normalizedKeys = normalizedPositions.map((position) => this.normalizeText(position));

    if (new Set(normalizedKeys).size !== normalizedKeys.length) {
      this.positionsErrorMessage =
        'Não podem existir cargos duplicados, mesmo com diferenças de maiúsculas ou espaços.';
      return;
    }

    this.isSavingPositions = true;
    this.positionsErrorMessage = '';

    this.teamService
      .updateTeamPositions(team.id, normalizedPositions)
      .pipe(
        finalize(() => {
          this.isSavingPositions = false;
          this.cdr.detectChanges();
        }),
      )
      .subscribe({
        next: (updatedTeam) => {
          this.team = {
            ...team,
            ...updatedTeam,
            positionList: normalizedPositions,
          };

          this.userService.applyTeamSnapshot(this.team);

          this.originalPositionList = [...normalizedPositions];
          this.editablePositionList = [...normalizedPositions];
          this.isEditingPositions = false;
          this.isEditingTeam = false;
          this.pendingRemovePositionIndex = null;

          this.toast.success('A hierarquia de cargos foi atualizada com sucesso.');
        },
        error: (error) => {
          const apiCode = typeof error?.error?.code === 'string' ? error.error.code : '';
          const apiMessage =
            typeof error?.error?.message === 'string' ? error.error.message.trim() : '';

          if (error?.status === 409 && apiCode === 'POSITION_IN_USE') {
            this.positionsErrorMessage =
              `${apiMessage ? `${apiMessage} ` : ''}` +
              'Reatribui os utilizadores associados a esse cargo antes de o remover.';

            this.toast.error(this.positionsErrorMessage);
            return;
          }

          this.positionsErrorMessage =
            apiMessage || 'Não foi possível atualizar a hierarquia de cargos.';
          this.toast.error(this.positionsErrorMessage);
        },
      });
  }

  requestTeamActiveChange(): void {
    if (!this.canManageTeamActive || !this.team || this.isUpdatingTeamActive) {
      return;
    }

    if (this.team.active === true) {
      this.showDeactivateTeamConfirmation = true;
      return;
    }

    this.updateTeamActive(true);
  }

  cancelTeamDeactivation(): void {
    if (this.isUpdatingTeamActive) {
      return;
    }

    this.showDeactivateTeamConfirmation = false;
  }

  confirmTeamDeactivation(): void {
    if (!this.team || this.isUpdatingTeamActive) {
      return;
    }

    this.updateTeamActive(false);
  }

  private updateTeamActive(active: boolean): void {
    const team = this.team;

    if (!this.canManageTeamActive || !team || this.isUpdatingTeamActive) {
      return;
    }

    this.isUpdatingTeamActive = true;

    this.teamService
      .setTeamActive(team.id, active)
      .pipe(
        finalize(() => {
          this.isUpdatingTeamActive = false;
          this.cdr.detectChanges();
        }),
      )
      .subscribe({
        next: (updatedTeam) => {
          this.showDeactivateTeamConfirmation = false;
          this.team = {
            ...team,
            ...updatedTeam,
            active,
          };

          this.userService.applyTeamSnapshot(this.team);

          if (!active && this.showAddUserModal && !this.isAddingUser) {
            this.closeAddUserModal();
          }

          this.toast.success(
            active
              ? `A equipa ${team.name} foi reativada.`
              : `A equipa ${team.name} foi desativada.`,
          );
        },
        error: (error) => {
          const apiMessage =
            typeof error?.error?.message === 'string' ? error.error.message.trim() : '';

          this.toast.error(
            apiMessage ||
              (active
                ? 'Não foi possível reativar a equipa.'
                : 'Não foi possível desativar a equipa.'),
          );
        },
      });
  }

  get canManageCommissions(): boolean {
    return this.auth.roleIncludes('Super Admin');
  }

  get canViewWalletBalance(): boolean {
    return this.auth.roleIncludes('Super Admin');
  }

  get powerCommissions(): FormArray {
    return this.commissionForm.controls.electricityPowerCommissions;
  }

  get selectedUsersCount(): number {
    return this.selectedUserIds.length;
  }

  get canSubmitSelectedUsers(): boolean {
    return (
      this.selectedUserIds.length > 0 &&
      this.selectedUserIds.every((userId) => this.hasValidSelectedPosition(userId))
    );
  }

  private teamAccessGeneration = 0;

  private validateTeamAccess(teamId: string): void {
    this.team = null;
    this.users = [];
    this.initializeTeam(teamId);
  }

  private initializeTeam(teamId: string): void {
    this.resetCommissionsLazyState();

    // Join the globally shared cache request if it is still warming.
    this.teamService.ensureTeamsLoaded().subscribe({
      error: () => undefined,
    });

    // TeamUsers remain a dedicated endpoint because the global /teams cache
    // intentionally stores Team entities, not the membership list.
    this.loadTeam(teamId);
  }

  private observeTeamsCache(): void {
    this.teamService.teamsState$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
      this.syncTeamFromCache();
    });
  }

  private syncTeamFromCache(): void {
    if (!this.teamId || !this.team || this.team.id !== this.teamId) {
      return;
    }

    const cachedTeam = this.teamService.getTeamsSnapshot().find((team) => team.id === this.teamId);

    if (!cachedTeam) {
      return;
    }

    this.team = this.team
      ? {
          ...this.team,
          ...cachedTeam,
        }
      : cachedTeam;

    if (this.team.active !== true && this.showAddUserModal && !this.isAddingUser) {
      this.closeAddUserModal();
    }

    this.cdr.detectChanges();
  }

  private observeMembershipChanges(): void {
    this.socketService
      .listenTeamMembershipChanged()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        if (!this.teamId || event.teamId !== this.teamId) {
          return;
        }

        if (this.wasMembershipHandledLocally(event.teamId, event.userId)) {
          return;
        }

        // The incremental membership event intentionally carries only ids.
        // When this team is open, reconcile just its member endpoint instead
        // of reloading every team/user in the application.
        this.loadTeam(event.teamId);
      });
  }

  private observeUserChanges(): void {
    this.socketService
      .listenUsersChanged()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        if (!this.teamId || !event?.userId) {
          return;
        }

        if (event.action === 'delete' || event.changes?.active === false) {
          this.users = this.users.filter((user) => user.id !== event.userId);
          this.cdr.detectChanges();
          return;
        }

        const existingIndex = this.users.findIndex((user) => user.id === event.userId);

        if (existingIndex >= 0 && event.changes) {
          const users = [...this.users];
          users[existingIndex] = {
            ...users[existingIndex],
            ...(event.changes.name !== undefined ? { name: event.changes.name } : {}),
            ...(event.changes.role !== undefined ? { role: event.changes.role } : {}),
            ...(event.changes.profilePicture !== undefined
              ? { profilePicture: event.changes.profilePicture }
              : {}),
          };
          this.users = users;
          this.cdr.detectChanges();
        }

        if (event.changes?.active === true && existingIndex < 0) {
          // Reactivation may make an existing membership visible again, but
          // users:changed does not carry team membership data. Reconcile only
          // the team currently open.
          this.loadTeam(this.teamId);
        }
      });
  }

  private markMembershipHandled(teamId: string, userId: string): void {
    this.locallyHandledMemberships.set(`${teamId}:${userId}`, Date.now());
  }

  private wasMembershipHandledLocally(teamId: string, userId: string): boolean {
    const key = `${teamId}:${userId}`;
    const handledAt = this.locallyHandledMemberships.get(key);
    if (!handledAt) {
      return false;
    }

    if (Date.now() - handledAt > 2500) {
      this.locallyHandledMemberships.delete(key);
      return false;
    }

    this.locallyHandledMemberships.delete(key);
    return true;
  }

  toggleCommissions(): void {
    if (!this.canManageCommissions) {
      return;
    }

    this.commissionsExpanded = !this.commissionsExpanded;

    if (this.commissionsExpanded) {
      this.loadCommissionData();
    }
  }

  retryLoadCommissions(): void {
    if (!this.canManageCommissions) {
      return;
    }

    const reloadCommissions = !!this.commissionsError;
    this.commissionsError = '';
    this.loadCommissionData();
    if (reloadCommissions && this.commissionsLoaded) this.loadTeamCommissions(true);
  }

  private loadCommissionData(): void {
    if (!this.canManageCommissions) {
      return;
    }

    this.loadCommissionProfiles();
    if (!this.commissionCoverage && !this.isLoadingCoverage) this.loadCommissionCoverage();

    if (!this.commissionsLoaded) {
      this.loadTeamCommissions();
    }
  }

  private resetCommissionsLazyState(): void {
    this.commissionContextVersion++;
    this.commissionCoverage = null;
    this.isLoadingCoverage = false;
    this.coverageError = '';
    this.coverageCommissionId = '';
    this.coverageReloadPending = false;
    this.isLoadingCommissions = false;
    this.commissionReloadPending = false;
    this.resetBulkCommissionState();
    this.isSavingCommission = false;
    this.deletingCommissionId = '';
    this.showCommissionModal = false;
    this.editingCommission = null;
    this.commissionFormError = '';
    this.resetCommissionForm();
    this.commissionsExpanded = false;
    this.commissionsLoaded = false;
    this.teamCommissions = [];
    this.commissionSearch = '';
    this.commissionsError = '';
  }

  loadTeam(teamId: string): void {
    const generation = ++this.teamAccessGeneration;
    this.isLoading = true;
    this.errorMessage = '';

    this.teamService
      .getTeamUsers(teamId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (generation !== this.teamAccessGeneration) return;
          this.isLoading = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (response) => {
          if (generation !== this.teamAccessGeneration || this.teamId !== teamId) return;
          this.team = response.team;
          this.originalPositionList = [...response.team.positionList];

          if (!this.isEditingPositions) {
            this.editablePositionList = [...response.team.positionList];
          }

          this.users = [...(response.users || [])].sort(
            (firstUser, secondUser) => firstUser.positionIndex - secondUser.positionIndex,
          );

          // If the global cache refreshed while this request was in flight,
          // keep the most recent Team entity (for example walletBalance).
          this.syncTeamFromCache();
        },

        error: (error) => {
          if (generation !== this.teamAccessGeneration) return;
          this.team = null;
          this.users = [];
          if ([403, 404].includes(error?.status)) { void this.router.navigateByUrl('/home/teams'); return; }
          this.errorMessage = 'Não foi possível carregar a equipa.';
        },
      });
  }

  private loadCommissionProfiles(): void {
    if (!this.canManageCommissions || this.isLoadingCompanies || this.profilesLoaded) return;
    this.isLoadingCompanies = true;
    this.profilesError = '';
    this.teamCommissionService.getProfiles()
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
        this.isLoadingCompanies = false;
        this.cdr.markForCheck();
      }))
      .subscribe({
        next: profiles => {
          this.commissionProfiles = [...profiles].sort((a, b) => a.name.localeCompare(b.name, 'pt'));
          this.profilesLoaded = true;
          this.sortTeamCommissions();
        },
        error: error => {
          this.profilesError = error?.error?.message || 'Não foi possível carregar os perfis das comercializadoras.';
        },
      });
  }

  get fixedCommissionProfiles(): TeamCommissionProfile[] {
    return this.commissionProfiles.filter(profile => profile.commissionSource === 'contract-fixed');
  }
  get selectableCommissionProfiles(): TeamCommissionProfile[] {
    return this.commissionProfiles.filter(profile => profile.companyExists && (profile.commissionSource !== 'contract-fixed' || profile.companyId === this.editingCommission?.companyId));
  }

  getCommissionProfile(companyId: string): TeamCommissionProfile | undefined {
    return this.commissionProfiles.find(profile => profile.companyId === companyId);
  }

  get selectedCommissionProfile(): TeamCommissionProfile | undefined {
    return this.getCommissionProfile(this.commissionForm.controls.companyId.value);
  }

  get selectedSupportsIndexed(): boolean {
    return supportsIndexedCommission(this.selectedCommissionProfile);
  }

  showCommissionModality(commission: TeamCommission): boolean {
    return isIndexedCommission(commission) || supportsIndexedCommission(this.getCommissionProfile(commission.companyId));
  }

  commissionModalityLabel(commission: { indexed?: boolean }): string {
    return isIndexedCommission(commission) ? 'Indexado' : 'Fixo';
  }

  private creationCommissionSegments(profile?: TeamCommissionProfile): TeamCommissionSegment[] {
    if (!profile) return [];
    const allowed = profile.availableSegments.filter(segment => ALL_SEGMENTS.includes(segment));
    // Preserve the existing fallback for providers without normalized contract segments.
    return profile.contractSegments.length
      ? allowed.filter(segment => profile.contractSegments.includes(segment))
      : allowed;
  }

  get selectableCommissionSegments(): TeamCommissionSegment[] {
    const historical = this.editingCommission?.segment;
    const visible = this.creationCommissionSegments(this.selectedCommissionProfile);
    return historical && !visible.includes(historical) ? [...visible, historical] : visible;
  }

  isOutOfProfileSegment(segment: TeamCommissionSegment): boolean {
    const profile = this.selectedCommissionProfile;
    return !!profile && !profile.contractSegments.includes(segment);
  }

  get suggestedCommissionFields(): TeamCommissionField[] {
    const profile = this.selectedCommissionProfile;
    if (!profile) return this.editingCommission ? [...ALL_COMMISSION_FIELDS] : [];
    return ALL_COMMISSION_FIELDS.filter(field => profile.suggestedFields.includes(field));
  }

  get additionalCommissionFields(): TeamCommissionField[] {
    const profile = this.selectedCommissionProfile;
    if (!profile) return [];
    // Every persisted field remains available, even for an incomplete or legacy profile.
    const additional = ALL_COMMISSION_FIELDS.filter(field => profile.additionalFields.includes(field));
    return [...new Set([...additional, ...ALL_COMMISSION_FIELDS])]
      .filter(field => !this.suggestedCommissionFields.includes(field));
  }

  monetaryFields(fields: TeamCommissionField[]): MonetaryField[] {
    return fields.filter((field): field is MonetaryField => MONETARY_FIELDS.some(monetary => monetary === field));
  }

  commissionFieldLabel(field: TeamCommissionField, companyId = this.commissionForm.controls.companyId.value): string {
    if (field === 'electricityCommission') return this.getCommissionProfile(companyId)?.electricityLabel || 'Comissão de Luz';
    const labels: Record<Exclude<TeamCommissionField, 'electricityCommission'>, string> = {
      electricityPowerCommissions: 'Comissões específicas por potência',
      solarCommission: 'Comissão solar',
      gasCommission: 'Comissão de Gás', directDebitCommission: 'Débito Direto',
      electronicInvoiceCommission: 'Fatura Eletrónica', SVACommission: 'SVA',
      PELCommission: 'PEL', PELPlusCommission: 'PEL Plus', PGICommission: 'PGI', MGICommission: 'MGI',
    };
    return labels[field];
  }

  private onCommissionCompanyChanged(): void {
    if (this.editingCommission) return;
    this.commissionForm.controls.indexed.reset(false, { emitEvent: false });
    this.showAdditionalCommissionFields = this.isBulkCommission && this.bulkOverwriteExisting;
    for (const field of MONETARY_FIELDS) this.commissionForm.controls[field].reset(0, { emitEvent: false });
    this.powerCommissions.clear();
    this.resetSolarForm(null, this.solarEditorActive);
    const segment = this.commissionForm.controls.segment;
    if (segment.value && !this.selectableCommissionSegments.includes(segment.value)) segment.setValue(null);
    this.commissionFormError = '';
  }

  private loadTeamCommissions(force = false): void {
    if (!this.canManageCommissions || !this.teamId) return;
    if (this.isLoadingCommissions) {
      if (force) this.commissionReloadPending = true;
      return;
    }
    const context = this.commissionContextVersion;
    this.isLoadingCommissions = true;
    this.commissionsError = '';
    this.teamCommissionService.getByTeamId(this.teamId)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
        if (context !== this.commissionContextVersion || this.destroyRef.destroyed) return;
        this.isLoadingCommissions = false;
        if (this.commissionReloadPending) {
          this.commissionReloadPending = false;
          this.loadTeamCommissions();
        }
        this.cdr.markForCheck();
      }))
      .subscribe({
        next: commissions => {
          if (context !== this.commissionContextVersion) return;
          this.teamCommissions = [...(commissions || [])];
          this.commissionsLoaded = true;
          this.sortTeamCommissions();
        },
        error: error => {
          if (context !== this.commissionContextVersion) return;
          this.commissionsError = error?.error?.message || 'Não foi possível carregar as comissões da equipa.';
        },
      });
  }

  loadCommissionCoverage(force = false): void {
    if (!this.canManageCommissions || !this.teamId) return;
    if (this.isLoadingCoverage) {
      if (force) this.coverageReloadPending = true;
      return;
    }
    const context = this.commissionContextVersion;
    this.isLoadingCoverage = true;
    this.coverageError = '';
    this.teamCommissionService.getCoverage(this.teamId)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
        if (context !== this.commissionContextVersion || this.destroyRef.destroyed) return;
        this.isLoadingCoverage = false;
        if (this.coverageReloadPending) {
          this.coverageReloadPending = false;
          this.loadCommissionCoverage();
        }
        this.cdr.markForCheck();
      }))
      .subscribe({
        next: coverage => {
          if (context !== this.commissionContextVersion) return;
          this.commissionCoverage = coverage;
        },
        error: error => {
          if (context !== this.commissionContextVersion) return;
          this.coverageError = error?.error?.message || 'Não foi possível carregar a cobertura de comissões.';
        },
      });
  }

  get companiesWithoutAutosCount(): number {
    return this.commissionCoverage?.entries.filter(entry => entry.companyExists && !entry.autosSupported).length ?? 0;
  }

  canCreateCoverageCommission(companyId: string, segment: TeamCommissionSegment, indexed = false): boolean {
    const profile = this.getCommissionProfile(companyId);
    return this.canManageCommissions && this.commissionsLoaded && !this.isLoadingCommissions &&
      !this.isSavingCommission && !this.deletingCommissionId && !this.showCommissionModal && !!profile?.companyExists &&
      profile.commissionSource !== 'contract-fixed' && this.creationCommissionSegments(profile).includes(segment) &&
      (!indexed || supportsIndexedCommission(profile)) &&
      !this.teamCommissions.some(commission => commission.companyId === companyId && commission.segment === segment && isIndexedCommission(commission) === indexed);
  }

  openCoverageCreate(companyId: string, segment: TeamCommissionSegment, indexed = false): void {
    if (!this.canCreateCoverageCommission(companyId, segment, indexed)) return;
    this.openCreateCommissionModal();
    if (!this.showCommissionModal || this.editingCommission) return;
    this.commissionForm.controls.companyId.setValue(companyId);
    this.commissionForm.controls.segment.setValue(segment);
    this.commissionForm.controls.indexed.setValue(indexed);
  }

  openCoverageCommission(commissionId: string | null): void {
    if (!commissionId || !this.canManageCommissions || this.isSavingCommission || this.deletingCommissionId || this.coverageCommissionId || this.showCommissionModal) return;
    const existing = this.teamCommissions.find(commission => commission.id === commissionId);
    if (existing) {
      this.openEditCommissionModal(existing);
      return;
    }
    const context = this.commissionContextVersion;
    this.coverageCommissionId = commissionId;
    this.teamCommissionService.getById(commissionId)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
        if (context !== this.commissionContextVersion) return;
        this.coverageCommissionId = '';
        this.cdr.markForCheck();
      }))
      .subscribe({
        next: commission => {
          if (context !== this.commissionContextVersion || commission.teamId !== this.teamId || this.showCommissionModal) return;
          this.upsertTeamCommission(commission);
          this.openEditCommissionModal(commission);
        },
        error: error => {
          if (context !== this.commissionContextVersion) return;
          this.coverageError = error?.error?.message || 'Não foi possível consultar esta configuração.';
        },
      });
  }

  get solarUnconfiguredCoverageCount(): number {
    return this.commissionCoverage?.entries.reduce((count, entry) =>
      count + entry.segments.filter(segment => segment.solarConfigured === false).length, 0) ?? 0;
  }

  coverageStatusLabel(status: 'active' | 'inactive' | 'missing'): string {
    return status === 'active' ? 'Ativa' : status === 'inactive' ? 'Inativa' : 'Em falta';
  }

  openCreateCommissionModal(): void {
    if (!this.canManageCommissions || !this.teamId || this.isSavingCommission || this.deletingCommissionId || !this.profilesLoaded || !this.selectableCommissionProfiles.length || this.showCommissionModal) {
      return;
    }

    this.resetBulkCommissionState();
    this.editingCommission = null;
    this.commissionFormError = '';

    this.resetCommissionForm();

    this.showCommissionModal = true;
  }

  openBulkCommissionModal(): void {
    if (!this.canManageCommissions || !this.teamId || this.isSavingCommission || this.deletingCommissionId ||
        !this.profilesLoaded || !this.selectableCommissionProfiles.length || this.showCommissionModal) return;
    this.resetBulkCommissionState();
    this.editingCommission = null;
    this.commissionFormError = '';
    this.resetCommissionForm();
    this.isBulkCommission = true;
    this.showCommissionModal = true;
    this.loadBulkCommissionTeams();
  }

  private resetBulkCommissionState(): void {
    this.bulkTeamsRequestVersion++;
    this.isBulkCommission = false;
    this.selectedCommissionTeamIds = [];
    this.commissionTeamSearch = '';
    this.bulkOverwriteExisting = false;
    this.bulkCommissionResult = null;
    this.isLoadingBulkTeams = false;
    this.bulkTeamsError = '';
    this.bulkTeamsLoaded = false;
  }

  loadBulkCommissionTeams(): void {
    if (!this.canManageCommissions || !this.isBulkCommission || this.isLoadingBulkTeams) return;
    this.isLoadingBulkTeams = true;
    this.bulkTeamsError = '';
    const context = this.commissionContextVersion;
    const requestVersion = ++this.bulkTeamsRequestVersion;
    this.teamService.ensureTeamsLoaded()
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
        if (context !== this.commissionContextVersion || requestVersion !== this.bulkTeamsRequestVersion || this.destroyRef.destroyed || !this.isBulkCommission) return;
        this.isLoadingBulkTeams = false;
        this.cdr.markForCheck();
      }))
      .subscribe({
        next: () => {
          if (context !== this.commissionContextVersion || requestVersion !== this.bulkTeamsRequestVersion || !this.isBulkCommission) return;
          this.bulkTeamsLoaded = true;
        },
        error: error => {
          if (context !== this.commissionContextVersion || requestVersion !== this.bulkTeamsRequestVersion || !this.isBulkCommission) return;
          this.bulkTeamsError = error?.error?.message || 'Não foi possível carregar as equipas ativas.';
        },
      });
  }

  get activeCommissionTeams(): Team[] {
    return this.bulkTeamsLoaded
      ? this.teamService.getTeamsSnapshot().filter(team => team.active === true).sort((a, b) => a.name.localeCompare(b.name, 'pt'))
      : [];
  }

  get filteredCommissionTeams(): Team[] {
    const terms = this.normalizeText(this.commissionTeamSearch).split(/\s+/).filter(Boolean);
    return this.activeCommissionTeams.filter(team => {
      const name = this.normalizeText(team.name);
      return terms.every(term => name.includes(term));
    });
  }

  get allCommissionTeamsSelected(): boolean {
    const teams = this.filteredCommissionTeams;
    return teams.length > 0 && teams.every(team => this.selectedCommissionTeamIds.includes(team.id));
  }

  get someCommissionTeamsSelected(): boolean {
    return this.filteredCommissionTeams.some(team => this.selectedCommissionTeamIds.includes(team.id))
      && !this.allCommissionTeamsSelected;
  }

  trackCommissionTeamById(_index: number, team: Team): string { return team.id; }

  toggleAllCommissionTeams(checked: boolean): void {
    if (!this.isBulkCommission || this.isSavingCommission || !this.bulkTeamsLoaded) return;
    if (!this.commissionTeamSearch.trim()) {
      this.selectedCommissionTeamIds = checked ? this.activeCommissionTeams.map(team => team.id) : [];
      return;
    }
    const visibleIds = new Set(this.filteredCommissionTeams.map(team => team.id));
    this.selectedCommissionTeamIds = checked
      ? [...new Set([...this.selectedCommissionTeamIds, ...visibleIds])]
      : this.selectedCommissionTeamIds.filter(id => !visibleIds.has(id));
  }

  toggleCommissionTeam(teamId: string, checked: boolean): void {
    if (!this.isBulkCommission || this.isSavingCommission || !this.activeCommissionTeams.some(team => team.id === teamId)) return;
    this.selectedCommissionTeamIds = checked
      ? [...new Set([...this.selectedCommissionTeamIds, teamId])]
      : this.selectedCommissionTeamIds.filter(id => id !== teamId);
  }

  setBulkOverwriteExisting(checked: boolean): void {
    if (!this.isBulkCommission || this.isSavingCommission) return;
    this.bulkOverwriteExisting = checked;
    if (checked) this.showAdditionalCommissionFields = true;
  }

  private saveBulkCommission(payload: CreateTeamCommissionRequest, active: boolean): void {
    if (!this.canManageCommissions || !this.isBulkCommission || this.isSavingCommission || this.bulkCommissionResult ||
        !this.bulkTeamsLoaded || this.isLoadingBulkTeams) return;
    const teamIds = [...new Set(this.selectedCommissionTeamIds)];
    const activeIds = new Set(this.activeCommissionTeams.map(team => team.id));
    if (!teamIds.length || teamIds.some(id => !activeIds.has(id))) {
      this.commissionFormError = 'Seleciona pelo menos uma equipa ativa. Revê a seleção se alguma equipa entretanto ficou inativa.';
      return;
    }
    const overwriteExisting = this.bulkOverwriteExisting;
    const replacementNotice = this.selectedSupportsSolar
      ? `${payload.solarCommission === null ? 'A configuração solar existente será removida.' : 'Os escalões e a comissão adicional com bateria serão substituídos integralmente.'} Os campos numéricos tradicionais serão enviados a zero, as potências como lista vazia e o estado ativo/inativo será substituído.`
      : 'Todos os valores, incluindo zeros, potências e o estado ativo/inativo, serão substituídos.';
    const modality = this.selectedSupportsIndexed ? ` · ${this.commissionModalityLabel(payload)}` : '';
    const modalityNotice = this.selectedSupportsIndexed ? ' Apenas a modalidade selecionada será substituída; a outra modalidade não será alterada.' : '';
    if (overwriteExisting && !window.confirm(
      `Substituir as configurações existentes de ${this.getCompanyName(payload.companyId)} - ${this.getSegmentLabel(payload.segment)}${modality} em ${teamIds.length} equipa(s)? ${replacementNotice}${modalityNotice}`
    )) return;
    const { teamId: _teamId, ...configuration } = payload;
    const request: BulkTeamCommissionRequest = { ...configuration, teamIds, overwriteExisting, active };
    const context = this.commissionContextVersion;
    const affectsCurrentTeam = !!this.teamId && teamIds.includes(this.teamId);
    this.isSavingCommission = true;
    this.teamCommissionService.bulkAllTeams(request)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => {
        if (context !== this.commissionContextVersion || this.destroyRef.destroyed) return;
        this.isSavingCommission = false;
        this.cdr.markForCheck();
      }))
      .subscribe({
        next: result => {
          if (context !== this.commissionContextVersion) return;
          this.bulkCommissionResult = result;
          this.successMessage = 'Configuração de comissões em lote concluída.';
          if (affectsCurrentTeam) {
            this.loadTeamCommissions(true);
            this.loadCommissionCoverage(true);
          }
        },
        error: error => {
          if (context !== this.commissionContextVersion) return;
          this.commissionFormError = (error?.error?.message || 'Não foi possível concluir a operação em lote.') +
            ' Podem existir alterações parcialmente aplicadas. Confirma as configurações antes de repetir a operação.';
          if (affectsCurrentTeam) {
            this.loadTeamCommissions(true);
            this.loadCommissionCoverage(true);
          }
        },
      });
  }

  openEditCommissionModal(commission: TeamCommission): void {
    if (!this.canManageCommissions || this.isSavingCommission || this.deletingCommissionId || this.showCommissionModal || commission.teamId !== this.teamId) {
      return;
    }

    this.resetBulkCommissionState();
    this.editingCommission = commission;
    this.commissionForm.controls.companyId.disable({ emitEvent: false });
    this.commissionForm.controls.segment.disable({ emitEvent: false });
    this.commissionForm.controls.indexed.disable({ emitEvent: false });
    this.showAdditionalCommissionFields = false;

    this.commissionFormError = '';

    this.powerCommissions.clear();

    this.commissionForm.reset(
      {
        companyId: commission.companyId,

        segment: commission.segment,
        indexed: isIndexedCommission(commission),

        electricityCommission: commission.electricityCommission ?? 0,

        gasCommission: commission.gasCommission ?? 0,

        directDebitCommission: commission.directDebitCommission ?? 0,

        electronicInvoiceCommission: commission.electronicInvoiceCommission ?? 0,

        SVACommission: commission.SVACommission ?? 0,

        PELCommission: commission.PELCommission ?? 0,

        PGICommission: commission.PGICommission ?? 0,

        MGICommission: commission.MGICommission ?? 0,

        PELPlusCommission: commission.PELPlusCommission ?? 0,

        active: commission.active,
      },
      {
        emitEvent: false,
      },
    );

    (commission.electricityPowerCommissions ?? []).forEach((powerCommission) => {
      this.powerCommissions.push(
        this.createPowerCommissionGroup(
          Number(powerCommission.powerKva),
          Number(powerCommission.commission),
        ),
      );
    });

    this.resetSolarForm(commission.solarCommission);
    this.commissionForm.markAsPristine();
    this.commissionForm.markAsUntouched();

    this.showCommissionModal = true;
  }

  closeCommissionModal(): void {
    if (this.isSavingCommission) {
      return;
    }

    this.showCommissionModal = false;
    this.resetBulkCommissionState();
    this.editingCommission = null;
    this.commissionFormError = '';

    this.resetCommissionForm();
  }

  addPowerCommission(): void {
    if (this.isSavingCommission) {
      return;
    }

    this.powerCommissions.push(this.createPowerCommissionGroup());
  }

  removePowerCommission(index: number): void {
    if (this.isSavingCommission) {
      return;
    }

    this.powerCommissions.removeAt(index);

    this.commissionFormError = '';
  }

  saveCommission(): void {
    if (!this.canManageCommissions || !this.teamId || !this.showCommissionModal || this.isSavingCommission || this.bulkCommissionResult) {
      return;
    }

    this.commissionFormError = '';

    const solarMode = this.solarEditorActive;
    const solar = this.solarValidation;
    if (solarMode && !solar.valid) {
      this.solarForm.markAllAsTouched();
      this.commissionFormError = solar.error;
      return;
    }
    if (this.commissionSaveBlocked) {
      this.commissionForm.markAllAsTouched();

      this.commissionFormError = 'Preenche corretamente todos os campos obrigatórios.';

      return;
    }

    if (!this.editingCommission && this.selectedCommissionProfile?.commissionSource === 'contract-fixed') {
      this.commissionFormError = 'A comissão é definida individualmente no contrato. Não necessita de configuração por equipa.';
      return;
    }
    if (!this.editingCommission && (!this.selectedCommissionProfile?.companyExists ||
      !this.selectableCommissionSegments.includes(this.commissionForm.controls.segment.value!))) {
      this.commissionFormError = 'Seleciona uma comercializadora e um segmento disponíveis.';
      return;
    }

    const rawValue = this.commissionForm.getRawValue();
    // Never send an indexed configuration for an unsupported profile.
    if (!this.editingCommission && rawValue.indexed !== false &&
      (rawValue.indexed !== true || !this.selectedSupportsIndexed)) {
      this.commissionFormError = 'A modalidade tarifária selecionada não está disponível nesta configuração.';
      return;
    }
    const indexed = this.editingCommission ? isIndexedCommission(this.editingCommission) : rawValue.indexed;
    const rawPower = rawValue.electricityPowerCommissions as PowerCommissionFormValue[];
    const validMoney = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
    if (!solarMode && (MONETARY_FIELDS.some(field => !validMoney(rawValue[field])) ||
        rawPower.some(item => !validMoney(item.commission) || !validMoney(item.powerKva) || item.powerKva < 0.01))) {
      this.commissionFormError = 'Introduz valores monetários válidos e potências iguais ou superiores a 0,01 kVA.';
      return;
    }
    const powerChanged = !solarMode && (!this.editingCommission || !this.samePowerCommissions(rawPower, this.editingCommission.electricityPowerCommissions ?? []));
    if (powerChanged && this.hasDuplicatePowerCommissions()) {
      this.commissionFormError = 'Já existe uma comissão definida para esta potência (duas casas decimais).';
      return;
    }
    const powerCommissions = solarMode ? [] : rawPower.map(item => ({
      powerKva: this.normalizeCommissionPower(item.powerKva!),
      commission: item.commission!,
    }));

    const identity = teamCommissionIdentity({ teamId: this.teamId, companyId: rawValue.companyId,
      segment: rawValue.segment!, indexed });
    const duplicateConfiguration = this.teamCommissions.some(
      commission => commission.id !== this.editingCommission?.id && teamCommissionIdentity(commission) === identity,
    );

    if (!this.isBulkCommission && duplicateConfiguration) {
      this.commissionFormError =
        'Já existe uma configuração de comissões para esta comercializadora, segmento e modalidade tarifária.';

      return;
    }

    const context = this.commissionContextVersion;

    if (this.editingCommission) {
      this.isSavingCommission = true;
      const payload: UpdateTeamCommissionRequest = {};
      if (!solarMode) {
        for (const field of MONETARY_FIELDS) {
          if (rawValue[field] !== (this.editingCommission[field] ?? 0)) payload[field] = rawValue[field];
        }
      } else if (solar.valid && !sameSolarCommission(solar.config, this.editingCommission.solarCommission)) {
        payload.solarCommission = solar.config;
      }
      if (powerChanged) payload.electricityPowerCommissions = powerCommissions;
      if (rawValue.active !== this.editingCommission.active) payload.active = rawValue.active;
      if (Object.keys(payload).length === 0) {
        this.isSavingCommission = false;
        this.finishCommissionSave();
        return;
      }

      this.teamCommissionService
        .update(this.editingCommission.id, payload)
        .pipe(
          takeUntilDestroyed(this.destroyRef),
          finalize(() => {
            if (context !== this.commissionContextVersion || this.destroyRef.destroyed) return;
            this.isSavingCommission = false;

            this.cdr.detectChanges();
          }),
        )
        .subscribe({
          next: (updatedCommission) => {
            if (context !== this.commissionContextVersion) return;
            this.finishCommissionSave();

            this.successMessage = 'Configuração de comissões atualizada com sucesso.';

            this.upsertTeamCommission(updatedCommission);
            this.loadCommissionCoverage(true);

            this.clearSuccessMessageLater();
          },

          error: (error) => {
            if (context !== this.commissionContextVersion) return;
            this.handleCommissionSaveError(error);
          },
        });

      return;
    }

    const payload: CreateTeamCommissionRequest = {
      teamId: this.teamId,

      companyId: rawValue.companyId,

      segment: rawValue.segment!,
      indexed,

      electricityCommission: solarMode ? 0 : Number(rawValue.electricityCommission),

      electricityPowerCommissions: powerCommissions,

      gasCommission: solarMode ? 0 : Number(rawValue.gasCommission),

      directDebitCommission: solarMode ? 0 : Number(rawValue.directDebitCommission),

      electronicInvoiceCommission: solarMode ? 0 : Number(rawValue.electronicInvoiceCommission),

      SVACommission: solarMode ? 0 : Number(rawValue.SVACommission),

      PELCommission: solarMode ? 0 : Number(rawValue.PELCommission),

      PGICommission: solarMode ? 0 : Number(rawValue.PGICommission),

      MGICommission: solarMode ? 0 : Number(rawValue.MGICommission),

      PELPlusCommission: solarMode ? 0 : Number(rawValue.PELPlusCommission),
    };

    if (solarMode && solar.valid) payload.solarCommission = solar.config;

    if (this.isBulkCommission) {
      this.saveBulkCommission(payload, rawValue.active);
      return;
    }

    this.isSavingCommission = true;
    this.teamCommissionService
      .create(payload)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (context !== this.commissionContextVersion || this.destroyRef.destroyed) return;
          this.isSavingCommission = false;
          this.cdr.detectChanges();
        }),
      )
      .subscribe({
        next: (createdCommission) => {
          if (context !== this.commissionContextVersion) return;
          this.finishCommissionSave();

          this.successMessage = 'Configuração de comissões criada com sucesso.';

          this.upsertTeamCommission(createdCommission);
          this.loadCommissionCoverage(true);

          this.clearSuccessMessageLater();
        },

        error: (error) => {
          if (context !== this.commissionContextVersion) return;
          this.handleCommissionSaveError(error);
        },
      });
  }

  deleteCommission(commission: TeamCommission): void {
    if (!this.canManageCommissions || this.deletingCommissionId || this.isSavingCommission) {
      return;
    }

    const confirmed = window.confirm(
      `Eliminar configuração de comissões de ${this.getCompanyName(
        commission.companyId,
      )} - ${this.getSegmentLabel(commission.segment)}${this.showCommissionModality(commission) ? ` - ${this.commissionModalityLabel(commission)}` : ''}?`,
    );

    if (!confirmed) {
      return;
    }

    const context = this.commissionContextVersion;
    this.deletingCommissionId = commission.id;

    this.commissionsError = '';

    this.teamCommissionService
      .delete(commission.id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (context !== this.commissionContextVersion || this.destroyRef.destroyed) return;
          this.deletingCommissionId = '';
          this.cdr.detectChanges();
        }),
      )
      .subscribe({
        next: () => {
          if (context !== this.commissionContextVersion) return;
          this.teamCommissions = this.teamCommissions.filter((item) => item.id !== commission.id);
          this.loadCommissionCoverage(true);

          this.successMessage = 'Configuração de comissões eliminada com sucesso.';

          this.clearSuccessMessageLater();
        },

        error: (error) => {
          if (context !== this.commissionContextVersion) return;
          this.commissionsError =
            error?.error?.message || 'Não foi possível eliminar a configuração de comissões.';
        },
      });
  }

  toggleCommissionActive(commission: TeamCommission): void {
    if (!this.canManageCommissions || this.isSavingCommission || this.deletingCommissionId) {
      return;
    }

    const context = this.commissionContextVersion;
    this.isSavingCommission = true;

    this.teamCommissionService
      .update(commission.id, {
        active: !commission.active,
      })
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          if (context !== this.commissionContextVersion || this.destroyRef.destroyed) return;
          this.isSavingCommission = false;
          this.cdr.detectChanges();
        }),
      )
      .subscribe({
        next: () => {
          if (context !== this.commissionContextVersion) return;
          this.loadTeamCommissions(true);
          this.loadCommissionCoverage(true);

          this.successMessage = 'Estado da configuração atualizado com sucesso.';

          this.clearSuccessMessageLater();
        },

        error: (error) => {
          if (context !== this.commissionContextVersion) return;
          this.commissionsError =
            error?.error?.message || 'Não foi possível atualizar o estado da configuração.';
        },
      });
  }

  get filteredTeamCommissions(): TeamCommission[] {
    const terms = this.normalizeText(this.commissionSearch).split(/\s+/).filter(Boolean);
    if (!terms.length) return this.teamCommissions;
    return this.teamCommissions.filter(commission => {
      const searchable = this.normalizeText([
        this.getCompanyName(commission.companyId), this.getSegmentLabel(commission.segment),
        this.showCommissionModality(commission) ? this.commissionModalityLabel(commission) : '',
      ].join(' '));
      return terms.every(term => searchable.includes(term));
    });
  }

  get commissionCompanyGroups(): CommissionCompanyGroup[] {
    const groups = new Map<string, CommissionCompanyGroup>();
    for (const commission of this.filteredTeamCommissions) {
      let group = groups.get(commission.companyId);
      if (!group) {
        group = {
          companyId: commission.companyId,
          name: this.getCompanyName(commission.companyId),
          commissions: [],
        };
        groups.set(commission.companyId, group);
      }
      group.commissions.push(commission);
    }
    return [...groups.values()].sort((a, b) =>
      a.name.localeCompare(b.name, 'pt') || a.companyId.localeCompare(b.companyId),
    );
  }

  trackCommissionCompanyById(_index: number, group: CommissionCompanyGroup): string {
    return group.companyId;
  }

  getCompanyName(companyId: string): string {
    return this.getCommissionProfile(companyId)?.name ?? companyId;
  }

  getSegmentLabel(segment: TeamCommissionSegment): string {
    const labels: Record<TeamCommissionSegment, string> = {
      residential: 'Residencial',
      business: 'Empresarial',
      condominium: 'Condomínio',
    };

    return labels[segment];
  }

  cardCommissionFields(commission: TeamCommission, additional = false): TeamCommissionField[] {
    const profile = this.getCommissionProfile(commission.companyId);
    if (!profile) return additional ? [] : [...ALL_COMMISSION_FIELDS];
    return ALL_COMMISSION_FIELDS.filter(field => profile.suggestedFields.includes(field) !== additional);
  }

  hasHistoricalCommissionValues(commission: TeamCommission): boolean {
    return this.cardCommissionFields(commission, true).some(field => field === 'electricityPowerCommissions'
      ? !!commission.electricityPowerCommissions?.length : !!commission[field]);
  }

  formatCommission(value: number | null | undefined): string {
    return new Intl.NumberFormat('pt-PT', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
    }).format(Number(value ?? 0));
  }

  formatPower(value: number): string {
    return `${Number(value).toFixed(2)} kVA`;
  }

  trackCommissionById(_index: number, commission: TeamCommission): string {
    return commission.id;
  }

  trackPowerByIndex(index: number): number {
    return index;
  }

  private createPowerCommissionGroup(
    powerKva: number | null = null,
    commission: number | null = null,
  ) {
    return this.fb.group({
      powerKva: this.fb.control<number | null>(powerKva, [
        Validators.required,
        Validators.min(0.01),
      ]),

      commission: this.fb.control<number | null>(commission, [
        Validators.required,
        Validators.min(0),
      ]),
    });
  }

  private resetCommissionForm(): void {
    this.resetSolarForm();
    this.commissionForm.controls.companyId.enable({ emitEvent: false });
    this.commissionForm.controls.segment.enable({ emitEvent: false });
    this.commissionForm.controls.indexed.enable({ emitEvent: false });
    this.powerCommissions.clear();
    this.showAdditionalCommissionFields = false;

    this.commissionForm.reset(
      {
        companyId: '',
        segment: null,
        indexed: false,

        electricityCommission: 0,
        gasCommission: 0,

        directDebitCommission: 0,
        electronicInvoiceCommission: 0,

        SVACommission: 0,

        PELCommission: 0,
        PGICommission: 0,
        MGICommission: 0,
        PELPlusCommission: 0,

        active: true,
      },
      {
        emitEvent: false,
      },
    );

    this.commissionForm.markAsPristine();
    this.commissionForm.markAsUntouched();
  }

  private normalizeCommissionPower(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }

  private samePowerCommissions(first: PowerCommissionFormValue[], second: PowerCommissionFormValue[]): boolean {
    return first.length === second.length && first.every((item, index) =>
      item.powerKva === second[index].powerKva && item.commission === second[index].commission);
  }

  private hasDuplicatePowerCommissions(): boolean {
    const values = (this.powerCommissions.getRawValue() as PowerCommissionFormValue[])
      .filter(item => typeof item.powerKva === 'number' && Number.isFinite(item.powerKva))
      .map(item => this.normalizeCommissionPower(item.powerKva!));
    return new Set(values).size !== values.length;
  }

  private sortTeamCommissions(): void {
    this.teamCommissions.sort((first, second) => {
      const companyComparison = this.getCompanyName(first.companyId).localeCompare(
        this.getCompanyName(second.companyId),
        'pt',
      );

      if (companyComparison !== 0) {
        return companyComparison;
      }

      return this.getSegmentLabel(first.segment).localeCompare(
        this.getSegmentLabel(second.segment),
        'pt',
      ) || Number(isIndexedCommission(first)) - Number(isIndexedCommission(second)) || first.id.localeCompare(second.id);
    });
  }

  private upsertTeamCommission(commission: TeamCommission): void {
    const existingIndex = this.teamCommissions.findIndex((item) => item.id === commission.id);

    if (existingIndex === -1) {
      this.teamCommissions = [...this.teamCommissions, commission];
    } else {
      this.teamCommissions = this.teamCommissions.map((item, index) =>
        index === existingIndex ? commission : item,
      );
    }

    this.sortTeamCommissions();
  }

  private finishCommissionSave(): void {
    this.showCommissionModal = false;
    this.editingCommission = null;
    this.commissionFormError = '';
    this.resetCommissionForm();
  }

  private handleCommissionSaveError(error: {
    status?: number;
    error?: {
      message?: string;
    };
  }): void {
    if (error?.status === 409) {
      this.commissionFormError =
        'Já existe uma configuração de comissões para esta comercializadora, segmento e modalidade tarifária.';

      return;
    }

    this.commissionFormError =
      error?.error?.message || 'Não foi possível guardar a configuração de comissões.';
  }

  private clearSuccessMessageLater(): void {
    window.setTimeout(() => {
      if (this.destroyRef.destroyed) return;
      this.successMessage = '';
      this.cdr.detectChanges();
    }, 5000);
  }

  openAddUserModal(): void {
    if (!this.canAddTeamUsers || !this.teamId || this.isLoadingUsers) {
      return;
    }

    this.resetUserSelection();

    this.userSearch = '';
    this.addUserErrorMessage = '';

    this.availableUsers = [];
    this.filteredAvailableUsers = [];

    this.showAddUserModal = true;

    this.loadAvailableUsers();
  }

  closeAddUserModal(): void {
    if (this.isAddingUser) {
      return;
    }

    this.showAddUserModal = false;

    this.resetUserSelection();

    this.userSearch = '';

    this.availableUsers = [];
    this.filteredAvailableUsers = [];

    this.addUserErrorMessage = '';
  }

  loadAvailableUsers(): void {
    if (!this.canAddTeamUsers) {
      return;
    }

    this.isLoadingUsers = true;
    this.addUserErrorMessage = '';

    this.userService
      .getUsers()
      .pipe(
        finalize(() => {
          this.isLoadingUsers = false;
          this.cdr.detectChanges();
        }),
      )
      .subscribe({
        next: (users) => {
          const existingUserIds = new Set(this.users.map((user) => user.id));

          this.availableUsers = users.filter(
            (user) => user.active && !existingUserIds.has(user.id),
          );

          this.applyUserSearch();
        },

        error: () => {
          this.addUserErrorMessage = 'Não foi possível carregar os utilizadores disponíveis.';
        },
      });
  }

  applyUserSearch(): void {
    const searchedValue = this.normalizeText(this.userSearch);

    this.filteredAvailableUsers = this.availableUsers.filter((user) => {
      if (!searchedValue) {
        return true;
      }

      const searchableText = this.normalizeText(
        [user.name, user.email, user.role].filter(Boolean).join(' '),
      );

      return searchableText.includes(searchedValue);
    });
  }

  toggleUserSelection(userId: string): void {
    if (!this.canManageTeamUsers || this.isAddingUser) {
      return;
    }

    if (this.selectedUserIds.includes(userId)) {
      this.selectedUserIds = this.selectedUserIds.filter((selectedId) => selectedId !== userId);

      this.removeSelectedUserPosition(userId);

      return;
    }

    this.selectedUserIds = [...this.selectedUserIds, userId];

    this.selectedUserPositions = {
      ...this.selectedUserPositions,
      [userId]: null,
    };

    this.addUserErrorMessage = '';
  }

  isUserSelected(userId: string): boolean {
    return this.selectedUserIds.includes(userId);
  }

  setSelectedUserPosition(userId: string, positionIndex: number | null): void {
    if (!this.isUserSelected(userId) || this.isAddingUser) {
      return;
    }

    this.selectedUserPositions = {
      ...this.selectedUserPositions,
      [userId]: positionIndex,
    };

    this.addUserErrorMessage = '';
  }

  getSelectedUserPosition(userId: string): number | null {
    return this.selectedUserPositions[userId] ?? null;
  }

  hasValidSelectedPosition(userId: string): boolean {
    const positionIndex = this.getSelectedUserPosition(userId);

    return Boolean(
      this.team &&
      Number.isInteger(positionIndex) &&
      positionIndex !== null &&
      positionIndex >= 0 &&
      positionIndex < this.team.positionList.length,
    );
  }

  clearSelectedUsers(): void {
    if (this.isAddingUser) {
      return;
    }

    this.resetUserSelection();
  }

  selectAllVisibleUsers(): void {
    if (this.isAddingUser || !this.filteredAvailableUsers.length) {
      return;
    }

    const visibleUserIds = this.filteredAvailableUsers.map((user) => user.id);

    this.selectedUserIds = Array.from(new Set([...this.selectedUserIds, ...visibleUserIds]));

    const nextPositions = {
      ...this.selectedUserPositions,
    };

    visibleUserIds.forEach((userId) => {
      if (nextPositions[userId] === undefined) {
        nextPositions[userId] = null;
      }
    });

    this.selectedUserPositions = nextPositions;

    this.addUserErrorMessage = '';
  }

  areAllVisibleUsersSelected(): boolean {
    return (
      this.filteredAvailableUsers.length > 0 &&
      this.filteredAvailableUsers.every((user) => this.selectedUserIds.includes(user.id))
    );
  }

  toggleAllVisibleUsers(): void {
    if (this.isAddingUser || !this.filteredAvailableUsers.length) {
      return;
    }

    if (this.areAllVisibleUsersSelected()) {
      const visibleUserIds = new Set(this.filteredAvailableUsers.map((user) => user.id));

      this.selectedUserIds = this.selectedUserIds.filter((userId) => !visibleUserIds.has(userId));

      const nextPositions = {
        ...this.selectedUserPositions,
      };

      visibleUserIds.forEach((userId) => {
        delete nextPositions[userId];
      });

      this.selectedUserPositions = nextPositions;

      return;
    }

    this.selectAllVisibleUsers();
  }

  addSelectedUsers(): void {
    if (
      !this.canAddTeamUsers ||
      !this.teamId ||
      !this.selectedUserIds.length ||
      this.isAddingUser
    ) {
      if (this.canAddTeamUsers && !this.selectedUserIds.length) {
        this.addUserErrorMessage = 'Seleciona pelo menos um utilizador.';
      }

      return;
    }

    if (!this.canSubmitSelectedUsers) {
      this.addUserErrorMessage = 'Seleciona uma posição para todos os utilizadores escolhidos.';

      return;
    }

    const teamId = this.teamId;

    const uniqueUserIds = Array.from(new Set(this.selectedUserIds));

    this.isAddingUser = true;
    this.addUserErrorMessage = '';

    const requests = uniqueUserIds.map((userId) => {
      const payload: AddUserToTeamRequest = {
        teamId,
        userId,
        positionIndex: this.selectedUserPositions[userId] as number,
      };

      return this.teamService.addUserToTeam(payload).pipe(
        map((teamUser): AddUserResult => ({
          userId,
          success: true,
          teamUser,
        })),

        catchError((error) => {
          const result: AddUserResult = {
            userId,
            success: false,
            status: error?.status,
            code: typeof error?.error?.code === 'string' ? error.error.code : undefined,
            message: typeof error?.error?.message === 'string' ? error.error.message : undefined,
          };

          return of(result);
        }),
      );
    });

    forkJoin(requests)
      .pipe(
        finalize(() => {
          this.isAddingUser = false;
          this.cdr.detectChanges();
        }),
      )
      .subscribe({
        next: (results) => {
          const successfulResults = results.filter((result) => result.success);

          const failedResults = results.filter((result) => !result.success);

          if (successfulResults.length) {
            const currentIds = new Set(this.users.map((user) => user.id));
            const addedUsers = successfulResults
              .map((result) => result.teamUser)
              .filter((teamUser): teamUser is TeamUser => Boolean(teamUser))
              .filter((teamUser) => !currentIds.has(teamUser.id));

            if (addedUsers.length) {
              this.users = [...this.users, ...addedUsers].sort(
                (firstUser, secondUser) => firstUser.positionIndex - secondUser.positionIndex,
              );
            }

            successfulResults.forEach((result) => {
              this.markMembershipHandled(teamId, result.userId);
            });
          }

          if (!failedResults.length) {
            this.closeModalAfterSuccess();
            return;
          }

          const inactiveTeamFailure = failedResults.find(
            (result) => result.status === 409 && result.code === 'TEAM_INACTIVE',
          );

          if (inactiveTeamFailure) {
            this.addUserErrorMessage =
              inactiveTeamFailure.message ||
              'Esta equipa está inativa e não pode receber novos utilizadores.';

            this.loadTeam(teamId);

            return;
          }

          const duplicatedUsers = failedResults.filter((result) => result.status === 409);

          const otherFailures = failedResults.filter((result) => result.status !== 409);

          const failedUserIds = new Set(failedResults.map((result) => result.userId));

          this.selectedUserIds = this.selectedUserIds.filter((userId) => failedUserIds.has(userId));

          this.selectedUserPositions = Object.fromEntries(
            Object.entries(this.selectedUserPositions).filter(([userId]) =>
              failedUserIds.has(userId),
            ),
          );

          if (duplicatedUsers.length && !otherFailures.length) {
            this.addUserErrorMessage =
              duplicatedUsers.length === 1
                ? 'Um dos utilizadores selecionados já pertence à equipa.'
                : `${duplicatedUsers.length} dos utilizadores selecionados já pertencem à equipa.`;

            return;
          }

          if (successfulResults.length) {
            this.addUserErrorMessage = `${successfulResults.length} utilizador${
              successfulResults.length === 1 ? '' : 'es'
            } adicionado${
              successfulResults.length === 1 ? '' : 's'
            }, mas não foi possível adicionar ${failedResults.length}.`;

            return;
          }

          this.addUserErrorMessage =
            failedResults[0]?.message || 'Não foi possível adicionar os utilizadores à equipa.';
        },
      });
  }

  removeUserFromTeam(user: TeamUser): void {
    if (!this.canManageTeamUsers || !this.teamId || this.removingUserId) {
      return;
    }

    const confirmed = window.confirm(
      `Tens a certeza que pretendes remover ${user.name} desta equipa?`,
    );

    if (!confirmed) {
      return;
    }

    const previousUsers = [...this.users];

    this.removingUserId = user.id;

    this.errorMessage = '';
    this.successMessage = '';

    this.users = this.users.filter((teamUser) => teamUser.id !== user.id);

    this.teamService
      .removeUserFromTeam(this.teamId, user.id)
      .pipe(
        finalize(() => {
          this.removingUserId = '';
          this.cdr.detectChanges();
        }),
      )
      .subscribe({
        next: () => {
          this.markMembershipHandled(this.teamId!, user.id);
          this.successMessage = `${user.name} foi removido da equipa com sucesso.`;

          window.setTimeout(() => {
            this.successMessage = '';
            this.cdr.detectChanges();
          }, 5000);
        },

        error: (error) => {
          this.users = previousUsers;

          this.errorMessage =
            error?.error?.message || 'Não foi possível remover o utilizador da equipa.';
        },
      });
  }

  isRemovingUser(userId: string): boolean {
    return this.removingUserId === userId;
  }

  getTeamUserPositionLabel(user: TeamUser): string {
    const position =
      normalizePositionName(user.position) ||
      normalizePositionName(this.team?.positionList[user.positionIndex]) ||
      'Sem posição selecionada';

    const teamRole = this.team?.role?.trim();

    return teamRole ? `${teamRole} - ${position}` : position;
  }

  getAddUsersButtonText(): string {
    if (this.isAddingUser) {
      return 'A adicionar...';
    }

    if (this.selectedUsersCount === 1) {
      return 'Adicionar 1 utilizador';
    }

    if (this.selectedUsersCount > 1) {
      return `Adicionar ${this.selectedUsersCount} utilizadores`;
    }

    return 'Adicionar à equipa';
  }

  getProfilePictureUrl(user: TeamUser | ProfileUser): string | null {
    if (!user.profilePicture) {
      return null;
    }

    return `${environment.apiUrl}/api/users/${user.id}/profile-picture`;
  }

  getInitial(name: string): string {
    return name?.charAt(0).toUpperCase() || '?';
  }

  trackUserById(_index: number, user: ProfileUser): string {
    return user.id;
  }

  trackTeamUserById(_index: number, user: TeamUser): string {
    return user.id;
  }

  private resetUserSelection(): void {
    this.selectedUserIds = [];
    this.selectedUserPositions = {};
  }

  private removeSelectedUserPosition(userId: string): void {
    const nextPositions = {
      ...this.selectedUserPositions,
    };

    delete nextPositions[userId];

    this.selectedUserPositions = nextPositions;
  }

  private closeModalAfterSuccess(): void {
    this.showAddUserModal = false;

    this.resetUserSelection();

    this.userSearch = '';

    this.availableUsers = [];
    this.filteredAvailableUsers = [];

    this.addUserErrorMessage = '';
  }

  private normalizeText(value: string | null | undefined): string {
    return (value || '')
      .trim()
      .toLocaleLowerCase('pt-PT')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  isFirstUserOfPosition(index: number, user: TeamUser): boolean {
    if (index === 0) {
      return true;
    }

    return this.users[index - 1]?.positionIndex !== user.positionIndex;
  }

  getPositionGroupLabel(user: TeamUser): string {
    return (
      normalizePositionName(user.position) ||
      normalizePositionName(this.team?.positionList[user.positionIndex]) ||
      'Sem posição definida'
    );
  }

  onCommissionBackdropPointerDown(event: PointerEvent): void {
    if (event.target !== event.currentTarget) {
      return;
    }

    this.closeCommissionModal();
  }
}
