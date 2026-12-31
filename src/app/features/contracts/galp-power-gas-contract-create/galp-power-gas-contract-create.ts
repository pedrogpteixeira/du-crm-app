import { canViewSupplyDates } from '../../../core/utils/contract-supply-dates';
import { canChooseContractCreationState, resolveContractCreationState, contractCreationStateError, contractCreationStateFields, cancellationReasonsFor, isContractCancellationState } from '../../../core/utils/contract-creation-state';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton/loading-skeleton';
import { getEnergyActivationDateValidation, getDataAtivacaoBackendMessage, isDataAtivacaoRequiredError } from '../../../core/config/contract-data-ativacao';
import { getTerminationDateValidation } from '../../../core/config/contract-data-baixa';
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
import { Router, RouterLink } from '@angular/router';
import { EMPTY, catchError, finalize, map, of, switchMap, tap } from 'rxjs';

import { environment } from '../../../../environments/environment';
import {
  ANTIGA_COMERCIALIZADORA_SUGGESTIONS,
  DEFAULT_CPE_PREFIX,
  DEFAULT_CUI_PREFIX,
} from '../../../core/constants/contract-energy-options';

import { getContractEnergyValidationError } from '../../../core/utils/contract-energy-validation';
import { getContractFormValidationError } from '../../../core/utils/contract-field-formatting';

import { Client, ClientService } from '../../../core/services/client';

import { Campaign, CampaignService } from '../../../core/services/campaign';

import {
  buildContractPreflightRequest,
  ContractPreflightError,
  getNewSupplyPointReentryWarnings,
  ContractPreflightService,
  SupplyPointReentryWarning,
} from '../../../core/services/contract-preflight';

import {
  GALP_POWER_GAS_STATUSES,
  CreateGalpPowerGasContractRequest,
  GalpPowerGasContractDetail,
  GalpPowerGasContractService,
  GalpPowerGasContractStatus,
  GalpPowerGasContractTeamVisibility,
} from '../../../core/services/galp-power-gas-contract';

import { Auth } from '../../../core/services/auth';

import { ProfileUser, UserService } from '../../../core/services/user';

import { ContractLayout, PreferencesService } from '../../../core/services/preferences';

import { ELECTRICITY_POWERS, GAS_LEVELS } from '../../../core/constants/energy';

type TipoSegmento = 'Residencial' | 'Empresarial' | 'Condomínios';

type TipoProduto = 'Luz' | 'Luz + Gás' | 'Gás';

type Contratacao = 'Contratação Papel' | 'Contratação Digital';

type TipoContratacao =
  'Mudança de Comercializadora' | 'Mudança de Comercializadora & AT' | 'Entrada Direta';

type MoradaFaturacaoSelecao = 'Igual à de Instalação' | 'Outra';

type ContractPowerSelection = string;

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

import { EditableSelectCombobox } from '../../../shared/components/editable-select-combobox/editable-select-combobox';
import { EnterActionDirective } from '../../../shared/directives/enter-action.directive';
import { ContractFieldMaskDirective } from '../../../shared/directives/contract-field-mask.directive';
import { FileDropzone } from '../../../shared/components/file-dropzone/file-dropzone';
import { ContractPreflightModal } from '../../../shared/components/contract-preflight-modal/contract-preflight-modal';
import { canAccessInternalObservations as hasInternalObservationsAccess } from '../../../core/utils/internal-observations-access';

@Component({
  selector: 'app-galp-power-gas-contract-create',
  imports: [
    LoadingSkeleton,
    EditableSelectCombobox,
    CommonModule,
    FormsModule,
    ContractFieldMaskDirective,
    EnterActionDirective,
    RouterLink,
    FileDropzone,
    ContractPreflightModal,
  ],
  templateUrl: './galp-power-gas-contract-create.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './galp-power-gas-contract-create.scss',
})
export class GalpPowerGasContractCreate implements OnInit {
  get canViewSupplyDates(): boolean {
    const user = this.auth.getCurrentUser();
    return canViewSupplyDates(user?.role, user?.id);
  }

  readonly qualityControlBackofficeOptions = QUALITY_CONTROL_BACKOFFICE_OPTIONS;
  private readonly clientService = inject(ClientService);

  private readonly campaignService = inject(CampaignService);

  private readonly galpPowerGasContractService = inject(GalpPowerGasContractService);

  private readonly contractPreflightService = inject(ContractPreflightService);

  private readonly preferencesService = inject(PreferencesService);

  private readonly userService = inject(UserService);

  private readonly destroyRef = inject(DestroyRef);

  private readonly auth = inject(Auth);
  private readonly router = inject(Router);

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
  isPreflightLoading = false;
  isPreflightModalOpen = false;
  isPostCreateWarningModalOpen = false;
  preflightCanProceed = true;
  preflightWarnings: SupplyPointReentryWarning[] = [];
  preflightErrors: ContractPreflightError[] = [];
  postCreateWarnings: SupplyPointReentryWarning[] = [];

  private pendingCreatePayload: CreateGalpPowerGasContractRequest | null = null;
  private pendingCreatedContractId: string | null = null;
  private navigateAfterPostCreateWarning = false;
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

  readonly availablePowers = ELECTRICITY_POWERS;

  readonly availableGasLevels = GAS_LEVELS;

  campaignSelectionMode: 'existing' | 'other' = 'existing';

  customCampaign = '';

  tipoSegmentoOptions: TipoSegmento[] = ['Residencial', 'Empresarial', 'Condomínios'];

  tipoProdutoOptions: TipoProduto[] = ['Luz', 'Luz + Gás', 'Gás'];

  contratacaoOptions: Contratacao[] = ['Contratação Papel', 'Contratação Digital'];

  tipoContratacaoOptions: TipoContratacao[] = [
    'Mudança de Comercializadora',
    'Mudança de Comercializadora & AT',
    'Entrada Direta',
  ];

  estadoOptions: readonly GalpPowerGasContractStatus[] = GALP_POWER_GAS_STATUSES;

  readonly creationCancellationReasons = cancellationReasonsFor('galp-power-gas');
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
      ? contractCreationStateError('galp-power-gas', this.creationState, this.contractForm, this.creationCancellationReason, this.creationCancellationDetail)
      : null;
  }


  cicloHorarioOptions = [
    'Simples',
    'Bi-Horário Diário',
    'Bi-Horário Semanal',
    'Tri-Horário Diário',
    'Tri-Horário Semanal',
    'Tetra-Horário',
  ];

  nivelTensaoOptions = ['Monofásico', 'Trifásico'];

  moradaFaturacaoOptions: MoradaFaturacaoSelecao[] = ['Igual à de Instalação', 'Outra'];

  readonly antigaComercializadoraSuggestions = ANTIGA_COMERCIALIZADORA_SUGGESTIONS;

  contractForm = {
    companyId: environment.GALP_POWER_GAS_COMPANY_ID,

    tipoSegmento: 'Empresarial' as TipoSegmento,

    tipoProduto: 'Luz + Gás' as TipoProduto,
    indexed: false,

    contratacao: 'Contratação Digital' as Contratacao,

    tipoContratacaoLuz: 'Mudança de Comercializadora' as TipoContratacao,

    tipoContratacaoGas: 'Mudança de Comercializadora' as TipoContratacao,

    controleQualidade: '',
    codigoRegistoCE: '',
    nomeRegistoCE: '',

    estado: 'Pedido de Chamada' as GalpPowerGasContractStatus,

    agendamento: '',
    dataAssinatura: '',
    dataContrato: '',
    dataRegisto: '',
    dataAtivacaoCPE: '',
    dataBaixaCPE: '',
    dataAtivacaoCUI: '',
    dataBaixaCUI: '',

    telefone: null as number | null,
    email: '',
    cae: '',
    crc: '',

    moradaFaturacaoSelecao: 'Igual à de Instalação' as MoradaFaturacaoSelecao,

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

    faturaEletronica: null as boolean | null,
    emailFaturaEletronica: '',
    sva: null as boolean | null,
    debitoDireto: null as boolean | null,
    iban: '',

    campanha: '',
    cartaoContinente: '',
    antigaComercializadora: '',
    cpe: DEFAULT_CPE_PREFIX,
    cui: DEFAULT_CUI_PREFIX,

    potencia: '' as ContractPowerSelection,

    escalao: null as number | null,

    cicloHorario: '',
    nivelTensao: '',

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
    const duplicate = applyContractDuplicateDraft('galp-power-gas', this.contractForm);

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

  get isTerminationState(): boolean {
    return this.contractForm.estado === 'Baixa' || this.contractForm.estado === 'Parcialmente Baixa';
  }

  get activationDateValidation() {
    const form = this.contractForm;
    return getEnergyActivationDateValidation(
      form.estado, form.tipoProduto, form.dataAtivacaoCPE, form.dataAtivacaoCUI,
      form.dataBaixaCPE, form.dataBaixaCUI,
    );
  }

  get terminationDateValidation() {
    const form = this.contractForm;
    return getTerminationDateValidation(
      'galp-power-gas', form.estado, form.tipoProduto, form.dataBaixaCPE, form.dataBaixaCUI,
    );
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

    this.clearRegistrationFields();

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

  private loadContractLayout(): void {
    this.contractLayout = this.preferencesService.getContractLayout();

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

  isRequiredTeam(teamId: string): boolean {
    return this.getRequiredTeamIds().includes(teamId);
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

  private resolveContractTeams(): GalpPowerGasContractTeamVisibility[] {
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

  private loadCampaigns(): void {
    this.campaignService
      .getCampaignsByCompanyId(environment.GALP_POWER_GAS_COMPANY_ID)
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

  createContract(): void {
    if (this.isPreflightLoading || this.isCreatingContract) {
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

    if (!this.contractForm.telefone) {
      this.errorMessage = 'O telefone é obrigatório.';

      return;
    }

    if (this.isProLayout()) {
      const energyValidationError = getContractEnergyValidationError({
        requiresElectricity: this.shouldShowLuzFields(),
        requiresGas: this.shouldShowGasFields(),
        cpe: this.contractForm.cpe,
        cui: this.contractForm.cui,
        potencia: this.getContractPowerValue(),
        escalao: this.contractForm.escalao,
        cicloHorario: this.contractForm.cicloHorario,
      });

      if (energyValidationError) {
        this.errorMessage = energyValidationError;
        return;
      }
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

    const fieldValidationError = getContractFormValidationError(
      this.contractForm as unknown as Record<string, unknown>,
      {
        requireCommercialChoices: true,
        validateCpe: this.isProLayout() && this.shouldShowLuzFields(),
        validateCui: this.isProLayout() && this.shouldShowGasFields(),
        ibanMode: 'international',
      },
    );

    if (fieldValidationError) {
      this.errorMessage = fieldValidationError;
      return;
    }

    if (this.canViewSupplyDates && this.isTerminationState) {
      const activation = this.activationDateValidation;
      const termination = this.terminationDateValidation;
      if (!activation.valid || !termination.valid) {
        this.errorMessage = activation.message || termination.message || 'Preencha as datas obrigatórias.';
        return;
      }
    }

    const payload = this.buildContractPayload();

    this.runPreflight(payload);
  }

  private runPreflight(payload: CreateGalpPowerGasContractRequest): void {
    const preflightPayload = buildContractPreflightRequest({
      companyId: this.contractForm.companyId,
      tipoProduto: this.contractForm.tipoProduto,
      cpe: this.contractForm.cpe,
      cui: this.contractForm.cui,
    });

    this.isPreflightLoading = true;
    this.errorMessage = '';
    this.successMessage = '';

    this.contractPreflightService
      .preflightContract('galp-power-gas', preflightPayload)
      .pipe(
        finalize(() => {
          this.isPreflightLoading = false;
        }),
      )
      .subscribe({
        next: (result) => {
          const canProceed = result.canProceed && result.errors.length === 0;

          if (!canProceed || result.warnings.length > 0 || result.errors.length > 0) {
            this.preflightCanProceed = canProceed;
            this.preflightWarnings = result.warnings;
            this.preflightErrors = result.errors;
            this.pendingCreatePayload = canProceed ? payload : null;
            this.isPreflightModalOpen = true;
            return;
          }

          this.createContractAfterPreflight(payload, []);
        },
        error: () => {
          this.errorMessage = 'Não foi possível validar o CPE/CUI neste momento. Tente novamente.';
        },
      });
  }

  closePreflightModal(): void {
    this.isPreflightModalOpen = false;
    this.preflightCanProceed = true;
    this.preflightWarnings = [];
    this.preflightErrors = [];
    this.pendingCreatePayload = null;
  }

  confirmPreflightCreation(): void {
    if (!this.preflightCanProceed || !this.pendingCreatePayload) {
      return;
    }

    const payload = this.pendingCreatePayload;
    const acceptedWarnings = [...this.preflightWarnings];

    this.closePreflightModal();
    this.createContractAfterPreflight(payload, acceptedWarnings);
  }

  acknowledgePostCreateWarnings(): void {
    const contractId = this.pendingCreatedContractId;
    const shouldNavigate = this.navigateAfterPostCreateWarning;

    this.isPostCreateWarningModalOpen = false;
    this.postCreateWarnings = [];
    this.pendingCreatedContractId = null;
    this.navigateAfterPostCreateWarning = false;

    if (contractId && shouldNavigate) {
      this.router.navigate(['/home/contracts/galp-power-gas', contractId]);
    }
  }

  private openPostCreateWarningModal(
    contractId: string,
    warnings: SupplyPointReentryWarning[],
    navigateAfterClose: boolean,
  ): void {
    this.pendingCreatedContractId = contractId;
    this.postCreateWarnings = warnings;
    this.navigateAfterPostCreateWarning = navigateAfterClose;
    this.isPostCreateWarningModalOpen = true;
  }

  private createContractAfterPreflight(
    payload: CreateGalpPowerGasContractRequest,
    preflightWarnings: SupplyPointReentryWarning[],
  ): void {
    this.isCreatingContract = true;
    this.isUploadingDocuments = false;
    this.errorMessage = '';
    this.successMessage = '';

    let createdContract: GalpPowerGasContractDetail | null = null;
    let creationWarnings: SupplyPointReentryWarning[] = [];

    this.galpPowerGasContractService
      .createGalpPowerGasContract(payload)
      .pipe(
        tap((contract) => {
          createdContract = contract;
          creationWarnings = getNewSupplyPointReentryWarnings(
            contract.warnings ?? [],
            preflightWarnings,
          );
        }),

        switchMap((contract) => {
          if (!this.selectedFiles.length) {
            return of(contract);
          }

          this.isUploadingDocuments = true;

          return this.galpPowerGasContractService
            .uploadAttachments(contract.id, this.selectedFiles)
            .pipe(
              tap(() => {
                this.isUploadingDocuments = false;
              }),

              catchError((error) => {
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
        next: (contract) => {
          this.successMessage = this.selectedFiles.length
            ? 'Contrato e documentos criados com sucesso.'
            : 'Contrato criado com sucesso.';

          if (creationWarnings.length) {
            this.openPostCreateWarningModal(contract.id, creationWarnings, true);
            return;
          }

          this.router.navigate(['/home/contracts/galp-power-gas', contract.id]);
        },

        error: (error) => {
          this.errorMessage =
            (isDataAtivacaoRequiredError(error) ? getDataAtivacaoBackendMessage(error) : null) ||
            error?.error?.details?.join(' ') ||
            error?.error?.message ||
            'Não foi possível criar o contrato Galp Power & Gás.';
        },

        complete: () => {
          if (createdContract && this.errorMessage.includes('O contrato foi criado')) {
            this.successMessage = `Contrato ${createdContract.id} criado com sucesso.`;

            if (creationWarnings.length) {
              this.openPostCreateWarningModal(createdContract.id, creationWarnings, false);
            }
          }
        },
      });
  }

  onTipoProdutoChange(): void {
    if (this.shouldShowLuzFields()) {
      if (!this.contractForm.cpe.trim()) {
        this.contractForm.cpe = DEFAULT_CPE_PREFIX;
      }
    } else {
      this.contractForm.cpe = '';
      this.contractForm.potencia = '';
      this.contractForm.cicloHorario = '';
      this.contractForm.nivelTensao = '';
    }

    if (this.shouldShowGasFields()) {
      if (!this.contractForm.cui.trim()) {
        this.contractForm.cui = DEFAULT_CUI_PREFIX;
      }
    } else {
      this.contractForm.cui = '';
      this.contractForm.escalao = null;
    }
  }

  shouldShowLuzFields(): boolean {
    return this.contractForm.tipoProduto === 'Luz' || this.contractForm.tipoProduto === 'Luz + Gás';
  }

  shouldShowGasFields(): boolean {
    return this.contractForm.tipoProduto === 'Gás' || this.contractForm.tipoProduto === 'Luz + Gás';
  }

  shouldShowBillingAddress(): boolean {
    return this.contractForm.moradaFaturacaoSelecao === 'Outra';
  }

  onCartaoContinenteInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const digits = input.value.replace(/\D/g, '').slice(0, 32);

    input.value = digits;
    this.contractForm.cartaoContinente = digits;
  }

  private buildContractPayload(): CreateGalpPowerGasContractRequest {
    if (!this.client) {
      throw new Error('Cliente não identificado.');
    }

    const estado: GalpPowerGasContractStatus = this.creationState;

    const payload: CreateGalpPowerGasContractRequest = {
      indexed: this.contractForm.indexed === true,
      clientId: this.client.id,
      companyId: this.contractForm.companyId,

      nomeClienteEmpresa: this.client.name,

      nif: this.client.nif,

      userId: this.assignedUserId,

      teams: this.resolveContractTeams(),

      estado,
    };

    this.addSharedFields(payload);
    this.addIfFilled(payload, 'antigaComercializadora', this.contractForm.antigaComercializadora.trim());

    if (this.isLightLayout()) {
      this.addLightRegistrationFields(payload);
    } else {
      this.addProFields(payload);
    }

    payload.estado = this.creationState;
    if (this.hasCustomCreationState) {
      Object.assign(payload, contractCreationStateFields('galp-power-gas', this.creationState, this.contractForm,
        this.creationCancellationReason, this.creationCancellationDetail));
    }

    return payload;
  }

  private addLightRegistrationFields(payload: CreateGalpPowerGasContractRequest): void {
    payload.codigoRegistoCE = this.contractForm.codigoRegistoCE.trim();
    payload.nomeRegistoCE = this.contractForm.nomeRegistoCE.trim();

    if (this.isTerminationState) {
      if (this.shouldShowLuzFields()) {
        if (this.canViewSupplyDates) this.addIfFilled(payload, 'dataAtivacaoCPE', this.contractForm.dataAtivacaoCPE);
        if (this.canViewSupplyDates) this.addIfFilled(payload, 'dataBaixaCPE', this.contractForm.dataBaixaCPE);
      }
      if (this.shouldShowGasFields()) {
        if (this.canViewSupplyDates) this.addIfFilled(payload, 'dataAtivacaoCUI', this.contractForm.dataAtivacaoCUI);
        if (this.canViewSupplyDates) this.addIfFilled(payload, 'dataBaixaCUI', this.contractForm.dataBaixaCUI);
      }
    }

  }

  private addSharedFields(payload: CreateGalpPowerGasContractRequest): void {
    this.addIfFilled(payload, 'tipoSegmento', this.contractForm.tipoSegmento);

    this.addIfFilled(payload, 'tipoProduto', this.contractForm.tipoProduto);

    this.addIfFilled(payload, 'contratacao', this.contractForm.contratacao);

    this.addIfFilled(payload, 'agendamento', this.contractForm.agendamento);

    this.addIfFilled(payload, 'dataAssinatura', this.contractForm.dataAssinatura);

    this.addIfFilled(payload, 'telefone', this.contractForm.telefone);

    this.addBoolean(payload, 'faturaEletronica', this.contractForm.faturaEletronica);
    payload.emailFaturaEletronica = this.contractForm.faturaEletronica
      ? this.contractForm.emailFaturaEletronica.trim()
      : '';

    this.addBoolean(payload, 'sva', this.contractForm.sva);

    this.addBoolean(payload, 'debitoDireto', this.contractForm.debitoDireto);

    this.addIfFilled(payload, 'iban', this.contractForm.iban.trim());

    const campaign =
      this.campaignSelectionMode === 'other'
        ? this.customCampaign.trim()
        : this.contractForm.campanha;

    this.addIfFilled(payload, 'campanha', campaign);

    this.addIfFilled(payload, 'cartaoContinente', this.contractForm.cartaoContinente);

    this.addIfFilled(payload, 'observacoes', this.buildInitialObservation());

    if (this.canAccessInternalObservations) {
      this.addIfFilled(payload, 'observacoesInternas', this.buildInitialInternalObservation());
    }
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

  private addProFields(payload: CreateGalpPowerGasContractRequest): void {
    if (this.shouldShowLuzFields()) {
      this.addIfFilled(payload, 'tipoContratacaoLuz', this.contractForm.tipoContratacaoLuz);
    }

    if (this.shouldShowGasFields()) {
      this.addIfFilled(payload, 'tipoContratacaoGas', this.contractForm.tipoContratacaoGas);
    }

    if (this.canManageQualityControl()) {
      this.addIfFilled(payload, 'controleQualidade', this.contractForm.controleQualidade);
    }

    this.addIfFilled(payload, 'codigoRegistoCE', this.contractForm.codigoRegistoCE);

    this.addIfFilled(payload, 'nomeRegistoCE', this.contractForm.nomeRegistoCE);

    this.addIfFilled(payload, 'dataContrato', this.contractForm.dataContrato);

    this.addIfFilled(payload, 'dataRegisto', this.contractForm.dataRegisto);

    if (this.canViewSupplyDates) this.addIfFilled(payload, 'dataAtivacaoCPE', this.contractForm.dataAtivacaoCPE);

    if (this.canViewSupplyDates) this.addIfFilled(payload, 'dataBaixaCPE', this.contractForm.dataBaixaCPE);

    if (this.canViewSupplyDates) this.addIfFilled(payload, 'dataAtivacaoCUI', this.contractForm.dataAtivacaoCUI);

    if (this.canViewSupplyDates) this.addIfFilled(payload, 'dataBaixaCUI', this.contractForm.dataBaixaCUI);

    this.addIfFilled(payload, 'email', this.contractForm.email);

    this.addIfFilled(payload, 'cae', this.contractForm.cae);

    this.addIfFilled(payload, 'crc', this.contractForm.crc);

    this.addIfFilled(payload, 'moradaInstalacao', this.getMoradaInstalacao());

    this.addIfFilled(payload, 'moradaFaturacao', this.getMoradaFaturacao());


    this.addIfFilled(payload, 'cpe', this.contractForm.cpe);

    this.addIfFilled(payload, 'cui', this.contractForm.cui);

    this.addIfFilled(payload, 'potencia', this.getContractPowerValue());

    this.addIfFilled(payload, 'escalao', this.contractForm.escalao);

    this.addIfFilled(payload, 'cicloHorario', this.contractForm.cicloHorario);

    this.addIfFilled(payload, 'nivelTensao', this.contractForm.nivelTensao);
  }

  private getContractPowerValue(): string | number | null {
    const value = this.contractForm.potencia.trim();

    return value ? value.replace(',', '.') : null;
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

  private addIfFilled<T extends object>(payload: T, key: keyof T, value: unknown): void {
    if (value === null || value === undefined || value === '') {
      return;
    }

    (payload as Record<string, unknown>)[key as string] = value;
  }

  private addBoolean<T extends object>(payload: T, key: keyof T, value: boolean | null): void {
    if (typeof value !== 'boolean') return;
    (payload as Record<string, unknown>)[key as string] = value;
  }

  private getFileKey(file: File): string {
    return [file.name, file.size, file.lastModified].join('-');
  }
}
