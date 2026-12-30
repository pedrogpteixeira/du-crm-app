import { canChooseContractCreationState, resolveContractCreationState, contractCreationStateError, contractCreationStateFields, cancellationReasonsFor, isContractCancellationState } from '../../../core/utils/contract-creation-state';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton/loading-skeleton';
import { applyContractDuplicateDraft } from '../../../core/utils/contract-duplicate';
import { ToastService } from '../../../core/services/toast';

import {
  canManageQualityControl as canManageQualityControlRole,
  QUALITY_CONTROL_BACKOFFICE_OPTIONS,
} from '../../../core/config/quality-control';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { EMPTY, catchError, finalize, map, of, switchMap, tap } from 'rxjs';

import { environment } from '../../../../environments/environment';

import { Client, ClientService } from '../../../core/services/client';

import { getContractFormValidationError } from '../../../core/utils/contract-field-formatting';
import { Campaign, CampaignService } from '../../../core/services/campaign';

import {
  CreateWallboxContractRequest,
  WALLBOX_CONTRACT_STATUSES,
  WallboxContractCreateResponse,
  WallboxContractService,
  WallboxContractStatus,
} from '../../../core/services/wallbox-contract';

import { Auth } from '../../../core/services/auth';

import { ProfileUser, UserService } from '../../../core/services/user';

import { ContractLayout, PreferencesService } from '../../../core/services/preferences';

const WALLBOX_COMPANY_ID = 'cmp_StOnumtpT5' as const;

type WallboxTipoSegmento = 'Residencial' | 'Empresarial';

type WallboxTipoProduto = 'Luz' | 'Luz + Gás' | 'Gás';

type WallboxNivelTensao = 'Manter' | 'Monofásico' | 'Trifásico';

type WallboxTipoLocalInstalacao =
  'Moradia' | 'Condomínio Ligação a QE comum' | 'Condomínio Ligação a QE cliente';

type WallboxMetodoPagamento = 'Pronto Pagamento' | 'Pagamento em Prestações';

type WallboxMoradaFaturacaoSelecao = 'Igual à de Instalação' | 'Outra';

interface WallboxContractTeamVisibility {
  teamId: string;
  minimumPositionIndex: number;
}

interface AssignableContractTeam {
  id: string;
  name: string;
  registrationNumber: number | null;
  positionIndex: number;
  position: string;
  active?: boolean;
}

interface ProfileUserWithTeamPositions extends ProfileUser {
  teams: AssignableContractTeam[];
  defaultTeam: AssignableContractTeam | null;
}

interface SegmentOption {
  value: WallboxTipoSegmento;
  label: string;
}

import { EditableSelectCombobox } from '../../../shared/components/editable-select-combobox/editable-select-combobox';
import { EnterActionDirective } from '../../../shared/directives/enter-action.directive';
import { ContractFieldMaskDirective } from '../../../shared/directives/contract-field-mask.directive';
import { FileDropzone } from '../../../shared/components/file-dropzone/file-dropzone';
import { canAccessInternalObservations as hasInternalObservationsAccess } from '../../../core/utils/internal-observations-access';

@Component({
  selector: 'app-wallbox-contract-create',
  imports: [
    LoadingSkeleton,
    EditableSelectCombobox,
    CommonModule,
    FormsModule,
    ContractFieldMaskDirective,
    EnterActionDirective,
    FileDropzone,
  ],
  templateUrl: './wallbox-contract-create.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './wallbox-contract-create.scss',
})
export class WallboxContractCreate implements OnInit {
  readonly qualityControlBackofficeOptions = QUALITY_CONTROL_BACKOFFICE_OPTIONS;
  private readonly clientService = inject(ClientService);

  private readonly campaignService = inject(CampaignService);

  private readonly wallboxContractService = inject(WallboxContractService);

  private readonly preferencesService = inject(PreferencesService);

  private readonly userService = inject(UserService);

  private readonly destroyRef = inject(DestroyRef);

  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

  readonly wallboxCompanyId = WALLBOX_COMPANY_ID;

  contractLayout: ContractLayout = 'light';

  nif: number | null = null;
  clientName = '';
  client: Client | null = null;

  campaigns: Campaign[] = [];

  currentUser: ProfileUser | null = null;
  assignableUsers: ProfileUser[] = [];
  availableTeams: AssignableContractTeam[] = [];

  assignedUserId = '';
  selectedTeamIds: string[] = [];
  teamToAddId = '';

  selectedRegistrationTeamId = '';

  isLoadingAssignment = false;
  assignmentErrorMessage = '';


  selectedFiles: File[] = [];

  isCheckingClient = false;
  isCreatingClient = false;
  isCreatingContract = false;
  isUploadingDocuments = false;

  clientChecked = false;
  clientNotFound = false;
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

  campaignSelectionMode: 'existing' | 'other' = 'existing';

  customCampaign = '';

  readonly tipoSegmentoOptions: SegmentOption[] = [
    {
      value: 'Residencial',
      label: 'Residencial',
    },
    {
      value: 'Empresarial',
      label: 'Empresarial',
    },
  ];

  readonly tipoProdutoOptions: WallboxTipoProduto[] = ['Luz', 'Luz + Gás', 'Gás'];

  readonly estadoOptions: readonly WallboxContractStatus[] = WALLBOX_CONTRACT_STATUSES;

  readonly creationCancellationReasons = cancellationReasonsFor('wallbox');
  creationCancellationReason = '';
  creationCancellationDetail = '';

  get canChooseCreationState(): boolean {
    return canChooseContractCreationState(this.currentUser);
  }

  get creationState() {
    return resolveContractCreationState(this.estadoOptions, this.contractForm.estado, this.currentUser);
  }

  get hasCustomCreationState(): boolean {
    return this.creationState !== this.estadoOptions[0];
  }

  get isCreationCancellation(): boolean {
    return this.hasCustomCreationState && isContractCancellationState(this.creationState);
  }

  get creationStateValidationError(): string | null {
    return this.hasCustomCreationState
      ? contractCreationStateError('wallbox', this.creationState, this.contractForm, this.creationCancellationReason, this.creationCancellationDetail)
      : null;
  }


  readonly nivelTensaoOptions: WallboxNivelTensao[] = ['Manter', 'Monofásico', 'Trifásico'];

  readonly tipoLocalInstalacaoOptions: WallboxTipoLocalInstalacao[] = [
    'Moradia',
    'Condomínio Ligação a QE comum',
    'Condomínio Ligação a QE cliente',
  ];

  readonly metodoPagamentoOptions: WallboxMetodoPagamento[] = [
    'Pronto Pagamento',
    'Pagamento em Prestações',
  ];

  readonly moradaFaturacaoOptions: WallboxMoradaFaturacaoSelecao[] = [
    'Igual à de Instalação',
    'Outra',
  ];

  contractForm = {
    companyId: WALLBOX_COMPANY_ID,

    tipoSegmento: 'Residencial' as WallboxTipoSegmento,

    tipoProduto: 'Luz' as WallboxTipoProduto,

    estado: 'Pedido de Chamada' as WallboxContractStatus,

    controleQualidade: '',
    codigoRegistoCE: '',
    nomeRegistoCE: '',

    agendamento: '',
    dataAssinatura: '',
    dataContrato: '',
    dataRegisto: '',
    dataInstalacao: '',
    dataAtivacao: '',
    dataBaixa: '',

    numeroLead: '',
    offer: '',

    telefone: null as number | null,
    email: '',

    moradaFaturacaoSelecao: 'Igual à de Instalação' as WallboxMoradaFaturacaoSelecao,

    moradaInstalacaoRua: '',
    moradaInstalacaoCidade: '',
    moradaInstalacaoDistrito: '',
    moradaInstalacaoCodigoPostal: '',
    moradaInstalacaoPais: 'Portugal',

    moradaFaturacaoRua: '',
    moradaFaturacaoCidade: '',
    moradaFaturacaoDistrito: '',
    moradaFaturacaoCodigoPostal: '',
    moradaFaturacaoPais: 'Portugal',

    campanha: '',

    nivelTensao: '' as WallboxNivelTensao | '',

    tipoLocalInstalacao: '' as WallboxTipoLocalInstalacao | '',

    metodoPagamento: '' as WallboxMetodoPagamento | '',

    comDeslocacao: false,
    balanceamentoPotencia: false,

    observacoes: '',
    observacoesInternas: '',
  };

  get canAccessInternalObservations(): boolean {
    return hasInternalObservationsAccess(this.auth.getCurrentUser());
  }

  ngOnInit(): void {
    this.loadContractLayout();
    this.applyDuplicateContractDraft();
    this.loadCampaigns();
    this.loadAssignmentData();
  }

  private applyDuplicateContractDraft(): void {
    const duplicate = applyContractDuplicateDraft('wallbox', this.contractForm);

    if (!duplicate) {
      return;
    }

    this.nif = duplicate.nif;
    this.clientName = duplicate.clientName;
    this.client = duplicate.client;

    if (duplicate.assignedUserId) {
      this.assignedUserId = duplicate.assignedUserId;
    }

    if (duplicate.selectedTeamIds.length) {
      this.selectedTeamIds = duplicate.selectedTeamIds;
    }

    if ('selectedRegistrationTeamId' in this && duplicate.selectedRegistrationTeamId) {
      (this as unknown as { selectedRegistrationTeamId: string }).selectedRegistrationTeamId =
        duplicate.selectedRegistrationTeamId;
    }
  }

  isLightLayout(): boolean {
    return this.contractLayout === 'light';
  }

  isProLayout(): boolean {
    return this.contractLayout === 'pro';
  }

  shouldShowBillingAddress(): boolean {
    return this.contractForm.moradaFaturacaoSelecao === 'Outra';
  }

  canManageQualityControl(): boolean {
    return canManageQualityControlRole(this.currentUser?.role);
  }
  canAssignOtherUsers(): boolean {
    return this.assignableUsers.length > 1;
  }

  get selectedTeams(): AssignableContractTeam[] {
    return this.selectedTeamIds
      .map((teamId) => this.availableTeams.find((team) => team.id === teamId))
      .filter((team): team is AssignableContractTeam => Boolean(team));
  }

  get teamsAvailableToAdd(): AssignableContractTeam[] {
    return this.availableTeams.filter((team) => !this.selectedTeamIds.includes(team.id));
  }

  onAssignedUserChange(): void {
    if (!this.canAssignOtherUsers() || !this.assignedUserId) {
      return;
    }

    this.loadAssignedUserTeams(this.assignedUserId);
  }

  addSelectedTeam(): void {
    if (!this.teamToAddId) {
      return;
    }

    this.selectedTeamIds = [this.teamToAddId];
    this.onRegistrationTeamChange(this.teamToAddId);

    this.teamToAddId = '';
  }

  removeSelectedTeam(teamId: string): void {
    if (!this.selectedTeamIds.includes(teamId)) {
      return;
    }

    this.selectedTeamIds = [];
    this.clearRegistrationFields();
  }

  isRequiredTeam(teamId: string): boolean {
    return this.getRequiredTeamIds().includes(teamId);
  }

  checkClientByNif(): void {
    if (this.isCheckingClient || this.isCreatingClient || this.client) return;

    if (!this.nif) {
      this.errorMessage = 'O NIF é obrigatório.';

      return;
    }

    if (String(this.nif).length !== 9) {
      this.errorMessage = 'O NIF deve ter exatamente 9 dígitos.';

      return;
    }

    this.isCheckingClient = true;
    this.errorMessage = '';
    this.successMessage = '';
    this.client = null;
    this.clientChecked = false;
    this.clientNotFound = false;

    this.clientService
      .getClientByNif(this.nif)
      .pipe(
        finalize(() => {
          this.isCheckingClient = false;
        }),
      )
      .subscribe({
        next: (client) => {
          this.client = client;
          this.clientName = client.name;
          this.clientChecked = true;
          this.clientNotFound = false;

          /*
          this.successMessage =
            'Cliente encontrado.';
            */
        },
        error: (error) => {
          this.clientChecked = true;

          if (error?.status === 404) {
            this.clientNotFound = true;
            this.client = null;
            this.clientName = '';

            return;
          }

          this.errorMessage = 'Não foi possível verificar o cliente.';
        },
      });
  }

  createClient(): void {
    if (this.isCheckingClient || this.isCreatingClient || this.client || !this.clientNotFound) return;

    if (!this.nif || !this.clientName.trim()) {
      this.errorMessage = 'O NIF e o nome do cliente são obrigatórios.';

      return;
    }

    if (String(this.nif).length !== 9) {
      this.errorMessage = 'O NIF deve ter exatamente 9 dígitos.';

      return;
    }

    if (this.isCreatingClient) {
      return;
    }

    this.isCreatingClient = true;
    this.errorMessage = '';
    this.successMessage = '';

    this.clientService
      .createClient({
        name: this.clientName.trim(),
        nif: this.nif,
      })
      .pipe(
        finalize(() => {
          this.isCreatingClient = false;
        }),
      )
      .subscribe({
        next: (client) => {
          this.client = client;
          this.clientName = client.name;
          this.clientNotFound = false;
          this.clientChecked = true;

          this.successMessage = 'Cliente criado com sucesso.';
        },
        error: () => {
          this.errorMessage = 'Não foi possível criar o cliente.';
        },
      });
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;

    const files = input.files ? Array.from(input.files) : [];

    if (!files.length) {
      return;
    }

    const existingFileKeys = new Set(this.selectedFiles.map((file) => this.getFileKey(file)));

    const newFiles = files.filter((file) => !existingFileKeys.has(this.getFileKey(file)));

    this.selectedFiles = [...this.selectedFiles, ...newFiles];

    input.value = '';
  }

  removeSelectedFile(index: number): void {
    this.selectedFiles = this.selectedFiles.filter((_, fileIndex) => fileIndex !== index);
  }

  clearSelectedFiles(): void {
    this.selectedFiles = [];
  }

  formatFileSize(size: number): string {
    if (size < 1024) {
      return `${size} B`;
    }

    if (size < 1024 * 1024) {
      return `${(size / 1024).toFixed(1)} KB`;
    }

    return `${(size / (1024 * 1024)).toFixed(1)} MB`;
  }

  cancel(): void {
    if (this.isCreatingContract) {
      return;
    }

    this.router.navigate(['/home/contracts/wallbox']);
  }

  createContract(): void {
    if (!this.canChooseCreationState) this.contractForm.estado = this.estadoOptions[0];

    if (this.isCreatingContract) {
      return;
    }

    if (!this.client) {
      this.errorMessage = 'É necessário identificar ou criar o cliente.';

      return;
    }

    if (!this.currentUser?.id) {
      this.errorMessage = 'Não foi possível identificar o utilizador autenticado.';

      return;
    }

    this.contractForm.estado = this.creationState;
    if (this.creationStateValidationError) {
      this.errorMessage = this.creationStateValidationError;
      return;
    }


    if (!this.assignedUserId) {
      this.errorMessage = 'É obrigatório selecionar o utilizador atribuído.';

      return;
    }

    if (!this.contractForm.tipoSegmento) {
      this.errorMessage = 'O tipo de segmento é obrigatório.';

      return;
    }

    if (!this.contractForm.tipoProduto) {
      this.errorMessage = 'O tipo de produto é obrigatório.';

      return;
    }

    if (!this.contractForm.telefone) {
      this.errorMessage = 'O telefone é obrigatório.';

      return;
    }

    if (this.contractForm.email.trim() && !this.isValidEmail(this.contractForm.email)) {
      this.errorMessage = 'Indica um email válido.';

      return;
    }

    const campaignIsMissing =
      this.campaignSelectionMode === 'existing'
        ? !this.contractForm.campanha
        : !this.customCampaign.trim();

    if (campaignIsMissing) {
      this.errorMessage = 'É obrigatório selecionar ou indicar uma campanha.';

      return;
    }

    const teamValidationError = this.validateSelectedTeams();

    if (teamValidationError) {
      this.errorMessage = teamValidationError;

      return;
    }

    if (this.isLightLayout()) {
      if (!this.canChooseCreationState) this.contractForm.estado = this.estadoOptions[0];
    }

    const fieldValidationError = getContractFormValidationError(
      this.contractForm as unknown as Record<string, unknown>,
    );

    if (fieldValidationError) {
      this.errorMessage = fieldValidationError;
      return;
    }

    const payload = this.buildContractPayload();

    this.isCreatingContract = true;
    this.isUploadingDocuments = false;
    this.errorMessage = '';
    this.successMessage = '';

    let createdContractId: string | null = null;

    this.wallboxContractService
      .createWallboxContract(payload)
      .pipe(
        tap((contract: WallboxContractCreateResponse) => {
          createdContractId = contract.id;
        }),
        switchMap((contract: WallboxContractCreateResponse) => {
          if (!this.selectedFiles.length) {
            return of(contract);
          }

          this.isUploadingDocuments = true;

          return this.wallboxContractService
            .uploadAttachments(contract.id, this.selectedFiles)
            .pipe(
              map(() => contract),
              tap(() => {
                this.isUploadingDocuments = false;
              }),
              catchError((error: HttpErrorResponse) => {
                this.isUploadingDocuments = false;

                this.errorMessage =
                  error?.error?.message ||
                  'O contrato foi criado, mas não foi possível carregar os documentos.';

                return EMPTY;
              }),
            );
        }),
        finalize(() => {
          this.isCreatingContract = false;
          this.isUploadingDocuments = false;
        }),
      )
      .subscribe({
        next: (contract: WallboxContractCreateResponse) => {
          this.successMessage = this.selectedFiles.length
            ? 'Contrato e documentos criados com sucesso.'
            : 'Contrato criado com sucesso.';

          this.router.navigate(['/home/contracts/wallbox', contract.id]);
        },
        error: (error: HttpErrorResponse) => {
          this.errorMessage =
            error?.error?.details?.join(' ') ||
            error?.error?.message ||
            'Não foi possível criar o contrato Wallbox.';
        },
        complete: () => {
          if (createdContractId && this.errorMessage.includes('O contrato foi criado')) {
            this.successMessage = `Contrato ${createdContractId} criado com sucesso.`;
          }
        },
      });
  }

  private loadContractLayout(): void {
    this.contractLayout = this.preferencesService.getContractLayout();

    if (this.isLightLayout()) {
      if (!this.canChooseCreationState) this.contractForm.estado = this.estadoOptions[0];
    }
  }

  private loadCampaigns(): void {
    this.campaignService
      .getCampaignsByCompanyId(WALLBOX_COMPANY_ID)
      .pipe(map((campaigns) => campaigns.filter((campaign) => campaign.active)))
      .subscribe({
        next: (campaigns) => {
          this.campaigns = campaigns;
        },
        error: () => {
          this.errorMessage = 'Não foi possível carregar as campanhas.';
        },
      });
  }
  private loadAssignmentData(): void {
    const authenticatedUser = this.auth.getCurrentUser() as Partial<ProfileUser> | null;

    if (!authenticatedUser?.id) {
      this.assignmentErrorMessage = 'Não foi possível identificar o utilizador autenticado.';
      return;
    }

    this.userService.assignableUsersState$
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((state) => {
        this.isLoadingAssignment = state.loading && !state.loaded;

        if (state.loading) {
          return;
        }

        if (!state.loaded) {
          if (state.error) {
            this.assignmentErrorMessage =
              'Não foi possível carregar os dados de atribuição do contrato.';
          }
          return;
        }

        this.assignmentErrorMessage = '';
        this.assignableUsers = state.users;

        const currentUser = state.users.find((user) => user.id === authenticatedUser.id) ?? null;

        if (!currentUser) {
          this.currentUser = null;
          this.assignmentErrorMessage =
            'Não foi possível localizar o utilizador autenticado entre os utilizadores atribuíveis.';
          return;
        }

        this.currentUser = currentUser;
        this.resolveInternalObservationsAccess(currentUser);

        if (!this.assignedUserId) {
          this.initializeAssignment(currentUser);
          return;
        }

        const selectedUser = state.users.find((user) => user.id === this.assignedUserId) ?? null;

        if (!selectedUser) {
          this.assignmentErrorMessage =
            'O responsável selecionado deixou de estar disponível. Foi reposto o utilizador atual.';
          this.initializeAssignment(currentUser);
          return;
        }

        this.refreshAssignmentFromCache(selectedUser);
      });
  }

  private refreshAssignmentFromCache(user: ProfileUser): void {
    const previousSelectedTeamIds = [...this.selectedTeamIds];
    const previousRegistrationTeamId = this.selectedRegistrationTeamId;

    this.availableTeams = this.resolveAssignableTeams(user);

    const availableTeamIds = new Set(this.availableTeams.map((team) => team.id));
    this.selectedTeamIds = previousSelectedTeamIds
      .filter((teamId) => availableTeamIds.has(teamId))
      .slice(0, 1);

    if (!this.selectedTeamIds.length) {
      this.selectedTeamIds = this.resolveInitialTeamIds(user);
    }

    if (previousRegistrationTeamId && availableTeamIds.has(previousRegistrationTeamId)) {
      this.onRegistrationTeamChange(previousRegistrationTeamId);
    } else {
      this.syncRegistrationFields(user);
    }

    if (this.teamToAddId && !availableTeamIds.has(this.teamToAddId)) {
      this.teamToAddId = '';
    }
  }

  private resolveInternalObservationsAccess(user: ProfileUser): void {
    if (!this.canAccessInternalObservations) {
      this.contractForm.observacoesInternas = '';
    }
  }
  private loadAssignedUserTeams(userId: string): void {
    this.assignmentErrorMessage = '';
    this.availableTeams = [];
    this.selectedTeamIds = [];
    this.teamToAddId = '';
    this.selectedRegistrationTeamId = '';
    this.clearRegistrationFields();

    const selectedUser = this.assignableUsers.find((user) => user.id === userId) ?? null;

    if (!selectedUser) {
      this.assignmentErrorMessage =
        'O utilizador selecionado já não está disponível para atribuição.';
      return;
    }

    this.initializeAssignment(selectedUser, false);
  }

  private initializeAssignment(user: ProfileUser, updateAssignedUser = true): void {
    if (updateAssignedUser) {
      this.assignedUserId = user.id;
    }

    this.availableTeams = this.resolveAssignableTeams(user);

    this.selectedTeamIds = this.resolveInitialTeamIds(user);

    this.syncRegistrationFields(user);

    this.teamToAddId = '';
  }

  onRegistrationTeamChange(teamId: string): void {
    this.selectedRegistrationTeamId = teamId;

    const team = this.availableTeams.find((availableTeam) => availableTeam.id === teamId);

    if (!team) {
      this.clearRegistrationFields();
      return;
    }

    this.contractForm.codigoRegistoCE =
      team.registrationNumber !== null && team.registrationNumber !== undefined
        ? String(team.registrationNumber)
        : '';

    this.contractForm.nomeRegistoCE = team.name?.trim() ?? '';
  }

  private syncRegistrationFields(user: ProfileUser): void {
    const userWithTeams = user as ProfileUserWithTeamPositions;

    const defaultTeamId = userWithTeams.defaultTeam?.id;

    const initialTeamId =
      defaultTeamId && this.availableTeams.some((team) => team.id === defaultTeamId)
        ? defaultTeamId
        : (this.availableTeams[0]?.id ?? '');

    if (!initialTeamId) {
      this.clearRegistrationFields();
      return;
    }

    this.onRegistrationTeamChange(initialTeamId);
  }

  private clearRegistrationFields(): void {
    this.selectedRegistrationTeamId = '';

    this.contractForm.codigoRegistoCE = '';

    this.contractForm.nomeRegistoCE = '';
  }

  private resolveAssignableTeams(user: ProfileUser): AssignableContractTeam[] {
    const rawTeams = this.userService.getAssignableContractTeams(user);

    return rawTeams
      .filter((team) => {
        return (
          Boolean(team?.id) &&
          Number.isInteger(team.positionIndex) &&
          Number(team.positionIndex) >= 0
        );
      })
      .map((team) => ({
        id: team.id,
        name: team.name,
        registrationNumber:
          team.registrationNumber !== null &&
          team.registrationNumber !== undefined &&
          String(team.registrationNumber).trim() !== '' &&
          Number.isFinite(Number(team.registrationNumber))
            ? Number(team.registrationNumber)
            : null,
        positionIndex: Number(team.positionIndex),
        position: team.position?.trim() || `Posição ${team.positionIndex}`,
        active: team.active,
      }));
  }

  private resolveInitialTeamIds(user: ProfileUser): string[] {
    const defaultTeamId = (user as ProfileUserWithTeamPositions).defaultTeam?.id;

    if (defaultTeamId && this.availableTeams.some((team) => team.id === defaultTeamId)) {
      return [defaultTeamId];
    }

    return this.availableTeams[0]?.id ? [this.availableTeams[0].id] : [];
  }

  private getRequiredTeamIds(): string[] {
    return [environment.EQUIPA_CRM_ID, environment.EQUIPA_DU_ID].filter(
      (teamId): teamId is string => Boolean(teamId),
    );
  }

  private validateSelectedTeams(): string | null {
    if (this.selectedTeamIds.length !== 1) {
      return 'Selecione exatamente uma equipa do utilizador atribuído para o contrato.';
    }

    const invalidTeamId = this.selectedTeamIds.find((teamId) => {
      const team = this.availableTeams.find((availableTeam) => availableTeam.id === teamId);

      return !team || !Number.isInteger(team.positionIndex) || team.positionIndex < 0;
    });

    if (invalidTeamId) {
      return 'Uma das equipas selecionadas não possui uma posição hierárquica válida para o utilizador atribuído.';
    }

    return null;
  }

  private resolveContractTeams(): WallboxContractTeamVisibility[] {
    const userTeams = this.selectedTeamIds
      .map((teamId) => this.availableTeams.find((team) => team.id === teamId))
      .filter((team): team is AssignableContractTeam => {
        if (!team) {
          return false;
        }

        return Number.isInteger(team.positionIndex) && team.positionIndex >= 0;
      })
      .map((team) => ({
        teamId: team.id,
        minimumPositionIndex: team.positionIndex,
      }));

    const existingTeamIds = new Set(userTeams.map((team) => team.teamId));

    const requiredTeams = this.getRequiredTeamIds()
      .filter((teamId) => !existingTeamIds.has(teamId))
      .map((teamId) => ({
        teamId,
        minimumPositionIndex: 0,
      }));

    return [...userTeams, ...requiredTeams];
  }

  private buildContractPayload(): CreateWallboxContractRequest {
    if (!this.client) {
      throw new Error('Cliente não identificado.');
    }

    if (!this.contractForm.telefone) {
      throw new Error('Telefone não preenchido.');
    }

    const campanha =
      this.campaignSelectionMode === 'other'
        ? this.customCampaign.trim()
        : this.contractForm.campanha;

    const estado: WallboxContractStatus = this.creationState;

    const payload: CreateWallboxContractRequest = {
      companyId: WALLBOX_COMPANY_ID,
      clientId: this.client.id,
      tipoSegmento: this.contractForm.tipoSegmento,
      tipoProduto: this.contractForm.tipoProduto,
      estado,
      nomeClienteEmpresa: this.client.name,
      nif: this.client.nif,
      telefone: this.contractForm.telefone,
      campanha,
      userId: this.assignedUserId,
      teams: this.resolveContractTeams(),
      comDeslocacao: this.contractForm.comDeslocacao,
      balanceamentoPotencia: this.contractForm.balanceamentoPotencia,
    };

    if (this.canManageQualityControl()) {
      this.addIfFilled(payload, 'controleQualidade', this.contractForm.controleQualidade);
    }

    this.addIfFilled(payload, 'agendamento', this.contractForm.agendamento);

    this.addIfFilled(payload, 'dataAssinatura', this.contractForm.dataAssinatura);

    this.addIfFilled(payload, 'dataContrato', this.contractForm.dataContrato);

    this.addIfFilled(payload, 'dataRegisto', this.contractForm.dataRegisto);

    this.addIfFilled(payload, 'dataInstalacao', this.contractForm.dataInstalacao);

    this.addIfFilled(payload, 'dataAtivacao', this.contractForm.dataAtivacao);

    this.addIfFilled(payload, 'dataBaixa', this.contractForm.dataBaixa);

    this.addIfFilled(payload, 'numeroLead', this.contractForm.numeroLead);

    this.addIfFilled(payload, 'offer', this.contractForm.offer);

    if (this.isLightLayout()) {
      payload.codigoRegistoCE = this.contractForm.codigoRegistoCE.trim();
      payload.nomeRegistoCE = this.contractForm.nomeRegistoCE.trim();
    } else {
      this.addIfFilled(payload, 'codigoRegistoCE', this.contractForm.codigoRegistoCE);
      this.addIfFilled(payload, 'nomeRegistoCE', this.contractForm.nomeRegistoCE);
    }

    this.addIfFilled(payload, 'email', this.contractForm.email.trim());

    this.addIfFilled(payload, 'moradaInstalacao', this.getMoradaInstalacao());

    this.addIfFilled(payload, 'moradaFaturacao', this.getMoradaFaturacao());

    this.addIfFilled(payload, 'nivelTensao', this.contractForm.nivelTensao);

    this.addIfFilled(payload, 'tipoLocalInstalacao', this.contractForm.tipoLocalInstalacao);

    this.addIfFilled(payload, 'metodoPagamento', this.contractForm.metodoPagamento);

    this.addIfFilled(payload, 'observacoes', this.buildInitialObservation());

    if (this.canAccessInternalObservations) {
      this.addIfFilled(payload, 'observacoesInternas', this.buildInitialInternalObservation());
    }

    payload.estado = this.creationState;
    if (this.hasCustomCreationState) {
      Object.assign(payload, contractCreationStateFields('wallbox', this.creationState, this.contractForm,
        this.creationCancellationReason, this.creationCancellationDetail));
    }

    return payload;
  }

  private buildInitialObservation(): string {
    return this.buildFormattedObservation(this.contractForm.observacoes);
  }

  private buildInitialInternalObservation(): string {
    return this.buildFormattedObservation(this.contractForm.observacoesInternas);
  }

  private buildFormattedObservation(value: string): string {
    const message = value
      .replace(/\r\n?/g, '\n')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .join(' ')
      .replace(/\s{2,}/g, ' ')
      .trim();

    if (!message) {
      return '';
    }

    const userName = this.currentUser?.name?.trim() || 'Utilizador';

    const formattedDate = this.formatObservationDate(new Date());

    return `${userName} - ${formattedDate} - ${message}`;
  }

  private formatObservationDate(date: Date): string {
    const day = String(date.getDate()).padStart(2, '0');

    const month = String(date.getMonth() + 1).padStart(2, '0');

    const year = date.getFullYear();

    const hours = String(date.getHours()).padStart(2, '0');

    const minutes = String(date.getMinutes()).padStart(2, '0');

    return `${day}/${month}/${year} ${hours}:${minutes}`;
  }

  private addIfFilled<T extends object>(payload: T, key: keyof T, value: unknown): void {
    if (value === null || value === undefined || value === '') {
      return;
    }

    (payload as Record<string, unknown>)[key as string] = value;
  }

  private isValidEmail(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
  }

  private getFileKey(file: File): string {
    return [file.name, file.size, file.lastModified].join('-');
  }

  private buildAddress(
    rua: string,
    cidade: string,
    distrito: string,
    codigoPostal: string,
    pais: string,
  ): string {
    return [rua, cidade, distrito, codigoPostal, pais]
      .map((value) => value.trim())
      .filter(Boolean)
      .join(', ');
  }

  private getMoradaInstalacao(): string {
    return this.buildAddress(
      this.contractForm.moradaInstalacaoRua,
      this.contractForm.moradaInstalacaoCidade,
      this.contractForm.moradaInstalacaoDistrito,
      this.contractForm.moradaInstalacaoCodigoPostal,
      this.contractForm.moradaInstalacaoPais,
    );
  }

  private getMoradaFaturacao(): string {
    if (this.contractForm.moradaFaturacaoSelecao === 'Igual à de Instalação') {
      return this.getMoradaInstalacao();
    }

    return this.buildAddress(
      this.contractForm.moradaFaturacaoRua,
      this.contractForm.moradaFaturacaoCidade,
      this.contractForm.moradaFaturacaoDistrito,
      this.contractForm.moradaFaturacaoCodigoPostal,
      this.contractForm.moradaFaturacaoPais,
    );
  }
}
