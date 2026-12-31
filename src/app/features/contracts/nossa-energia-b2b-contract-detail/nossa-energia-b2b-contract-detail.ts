import { canViewSupplyDates } from '../../../core/utils/contract-supply-dates';
import {viewChild} from "@angular/core";
import {ContractRegistration} from "../../../shared/components/contract-registration";
import {ContractAssignee} from "../../../shared/components/contract-assignee";
import { AttachmentRenameButton } from '../../../shared/components/attachment-rename-button/attachment-rename-button';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton/loading-skeleton';
import { getContractCreateRouteByProvider } from '../../../core/config/contract-detail-route';
import {
  isContractDuplicateAllowed,
  storeContractDuplicateDraft,
} from '../../../core/utils/contract-duplicate';
import { ToastService } from '../../../core/services/toast';

import {
  DATA_REGISTO_REQUIRED_MESSAGE,
  hasDataRegistoValue,
  isDataRegistoRequiredError,
  requiresDataRegisto,
} from '../../../core/config/contract-data-registo';

import {
  getDataBaixaBackendMessage,
  getTerminationDateValidation,
  isDataBaixaRequiredError,
} from '../../../core/config/contract-data-baixa';

import {
  getDataAtivacaoBackendMessage,
  getEnergyActivationDateValidation,
  isDataAtivacaoRequiredError,
} from '../../../core/config/contract-data-ativacao';

import { assignChangedContractLifecycleDate } from '../../../core/config/contract-lifecycle-dates';

import {
  canManageQualityControl as canManageQualityControlRole,
  QUALITY_CONTROL_BACKOFFICE_OPTIONS,
} from '../../../core/config/quality-control';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, finalize, map, of, switchMap } from 'rxjs';

import { environment } from '../../../../environments/environment';

import { ELECTRICITY_POWERS, GAS_LEVELS } from '../../../core/constants/energy';
import { getContractEnergyValidationError } from '../../../core/utils/contract-energy-validation';
import { getContractFormValidationError } from '../../../core/utils/contract-field-formatting';
import { appendObservationHistory } from '../../../core/utils/observation-history';
import {
  canMutateContractByBusinessRule,
  hasScopedContractManagementAccess,
  isRequiredContractTeamMember,
} from '../../../core/utils/contract-mutation-access';

import {
  mergeContractActivitySocketPayload,
  mergeContractStateSocketPayload,
  preserveContractActivity,
  preserveContractAssignmentContext,
} from '../../../core/models/contract-activity';
import { Auth } from '../../../core/services/auth';
import { UserService } from '../../../core/services/user';
import { FileAccessService } from '../../../core/services/file-access';
import { DocumentPreviewService } from '../../../core/services/document-preview';
import type { Campaign } from '../../../core/services/campaign';
import {
  NOSSA_ENERGIA_B2B_CONTRACT_STATUSES,
  NOSSA_ENERGIA_B2B_LOYALTY_OPTIONS,
  NossaEnergiaB2BContractDetail as NossaEnergiaB2BContractDetailModel,
  NossaEnergiaB2BContractDocument,
  NossaEnergiaB2BContractService,
  NossaEnergiaB2BContractStatus,
  UpdateNossaEnergiaB2BContractRequest,
} from '../../../core/services/nossa-energia-b2b-contract';
import { PreferencesService } from '../../../core/services/preferences';
import { SocketService } from '../../../core/services/socket';

import {
  CONTRACT_CANCELLATION_REASONS,
  ContractCancellationReasonUpdate,
  isCancellationReasonEditRequired,
  isContractCancellationReason,
  isContractCancellationState,
  mergeCancellationReasonIntoEditState,
} from '../../../core/constants/contract-cancellation-reasons';

type CampaignSelectionMode = 'existing' | 'other';

interface EditableContractForm {
  nomeClienteEmpresa: string;
  nif: number | null;
  telefone: number | null;
  email: string;
  cae: string;
  crc: string;
  nomeGerente: string;
  nomeResponsavel: string;
  contactoResponsavel: number | null;

  tipoSegmento: string;
  tipoProduto: string;
  indexed: boolean;
  tipoTarifa: string;
  contratacao: string;
  tipoContratacaoLuz: string;
  tipoContratacaoGas: string;

  controleQualidade: string;
  codigoRegistoCE: string;
  nomeRegistoCE: string;
  estado: NossaEnergiaB2BContractStatus;
  motivoAnulacao: string;
  motivoAnulacaoOutras: string;

  agendamento: string;
  dataAssinatura: string;
  dataContrato: string;
  dataRegisto: string;
  dataAtivacaoCPE: string;
  dataBaixaCPE: string;
  dataAtivacaoCUI: string;
  dataBaixaCUI: string;

  moradaInstalacao: string;
  moradaFaturacao: string;

  faturaEletronica: boolean | null;
  emailFaturaEletronica: string;
  debitoDireto: boolean | null;
  iban: string;

  fidelizacao: string;
  go: string;
  consumo: string;
  antigaComercializadora: string;
  cpe: string;
  cui: string;
  potencia: string | number | null;
  escalao: number | null;
  cicloHorario: string;
  nivelTensao: string;

  campaignId: string;
  customCampaign: string;
}

interface AuthenticatedUserLike {
  id?: string;
  _id?: string;
  role?: string;
  name?: string;
  username?: string;
  teams?: Array<{ id?: string }>;
}

interface NossaEnergiaB2BContractApiShape extends NossaEnergiaB2BContractDetailModel {
  campanha?: string | null;
}
import {
  ANTIGA_COMERCIALIZADORA_SUGGESTIONS,
  DEFAULT_CPE_PREFIX,
  DEFAULT_CUI_PREFIX,
} from '../../../core/constants/contract-energy-options';
import { ContractActivityPanel } from '../../../shared/components/contract-activity-panel/contract-activity-panel';
import { ObservationsThread } from '../../../shared/components/observations-thread/observations-thread';

import { VisibleAttachmentsPipe } from '../../../shared/pipes/visible-attachments.pipe';
import { EditableSelectCombobox } from '../../../shared/components/editable-select-combobox/editable-select-combobox';
import { ContractFieldMaskDirective } from '../../../shared/directives/contract-field-mask.directive';
import { FileDropzone } from '../../../shared/components/file-dropzone/file-dropzone';
import { canAccessInternalObservations as hasInternalObservationsAccess } from '../../../core/utils/internal-observations-access';
import { hasSuperAdminContractDeleteAccess } from '../../../core/utils/contract-delete-access';
import { ContractDeleteConfirmModal } from '../../../shared/components/contract-delete-confirm-modal/contract-delete-confirm-modal';


@Component({
  selector: 'app-nossa-energia-b2b-contract-detail',
  imports: [ContractRegistration, ContractAssignee,AttachmentRenameButton, 
    LoadingSkeleton,
    ContractDeleteConfirmModal,
    EditableSelectCombobox,
    CommonModule,
    FormsModule,
    ContractFieldMaskDirective,
    VisibleAttachmentsPipe,
    RouterLink,
    ContractActivityPanel,
    ObservationsThread,
    FileDropzone,
  ],
  templateUrl: './nossa-energia-b2b-contract-detail.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './nossa-energia-b2b-contract-detail.scss',
})
export class NossaEnergiaB2BContractDetail implements OnInit {
  get canViewSupplyDates(): boolean {
    const user = this.auth.getCurrentUser();
    return canViewSupplyDates(user?.role, user?.id);
  }

  readonly qualityControlBackofficeOptions = QUALITY_CONTROL_BACKOFFICE_OPTIONS;
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly auth = inject(Auth);
  private readonly userService = inject(UserService);
  private readonly fileAccess = inject(FileAccessService);
  private readonly documentPreview = inject(DocumentPreviewService);
  private readonly nossaEnergiaB2BContractService = inject(NossaEnergiaB2BContractService);
  private readonly preferencesService = inject(PreferencesService);
  private readonly socketService = inject(SocketService);

  private currentUserId = '';
  currentUserName = '';
  private suppressNextOwnSocketUpdate = false;
  private ownSocketSuppressionTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly router = inject(Router);

  contract: NossaEnergiaB2BContractDetailModel | null = null;

  showDeleteContractConfirm = false;
  isDeletingContract = false;
  campaigns: Campaign[] = [];

  observationDraft = '';
  internalObservationDraft = '';
  isSubmittingObservation = false;
  isSubmittingInternalObservation = false;
  selectedFiles: File[] = [];
  deletingAttachmentFileNames = new Set<string>();

  editForm = this.buildEmptyEditForm();
  originalEditForm = this.buildEmptyEditForm();

  campaignSelectionMode: CampaignSelectionMode = 'existing';
  originalCampaignSelectionMode: CampaignSelectionMode = 'existing';

  collapsedSections = this.buildCollapsedSections(false);

  isLoading = false;
  isSaving = false;
  readonly assignee = viewChild(ContractAssignee);
  get editingAssignmentOnly(): boolean { return !!this.assignee()?.limited(); }
  isEditing = false;
  isSuperAdmin = false;
  isRequiredTeamMember = false;
  private readonly toast = inject(ToastService);
  private dataBaixaBackendInvalid = false;
  private dataAtivacaoBackendInvalid = false;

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

  socketMessage = '';

  contractId = '';
  lastSocketUpdate = '';

  readonly tipoSegmentoOptions = ['Empresarial', 'Condomínios'];
  readonly tipoTarifaOptions = ['MT', 'BTE', 'BTN'];
  readonly fidelizacaoOptions = NOSSA_ENERGIA_B2B_LOYALTY_OPTIONS;

  readonly tipoProdutoOptions = ['Luz', 'Luz + Gás', 'Gás'];

  readonly contratacaoOptions = ['Contratação Papel', 'Contratação Digital'];

  readonly tipoContratacaoOptions = [
    'Mudança de Comercializadora',
    'Mudança de Comercializadora & AT',
    'Entrada Direta',
  ];

  readonly estadoOptions: readonly NossaEnergiaB2BContractStatus[] = NOSSA_ENERGIA_B2B_CONTRACT_STATUSES;

  readonly cancellationReasonOptions = CONTRACT_CANCELLATION_REASONS;

  get shouldShowCancellationReason(): boolean {
    const estado = this.isEditing ? this.editForm.estado : this.contract?.estado;
    return isContractCancellationState(estado);
  }

  get isCancellationReasonRequired(): boolean {
    if (!this.isEditing) {
      return false;
    }

    return isCancellationReasonEditRequired({
      currentState: this.editForm.estado,
      originalState: this.originalEditForm.estado,
      currentReason: this.editForm.motivoAnulacao,
      originalReason: this.originalEditForm.motivoAnulacao,
      currentOther: this.editForm.motivoAnulacaoOutras,
      originalOther: this.originalEditForm.motivoAnulacaoOutras,
    });
  }

  get shouldShowCancellationReasonOther(): boolean {
    const motivo = this.isEditing ? this.editForm.motivoAnulacao : this.contract?.motivoAnulacao;

    return this.shouldShowCancellationReason && motivo === 'Outras';
  }

  get isMotivoAnulacaoInvalid(): boolean {
    return (
      this.isCancellationReasonRequired &&
      !isContractCancellationReason(this.editForm.motivoAnulacao)
    );
  }

  get isMotivoAnulacaoOutrasInvalid(): boolean {
    return (
      this.isCancellationReasonRequired &&
      this.editForm.motivoAnulacao === 'Outras' &&
      !this.editForm.motivoAnulacaoOutras.trim()
    );
  }

  onEstadoChange(): void {
    if (this.editForm.estado !== this.originalEditForm.estado) {
      this.editForm.motivoAnulacao = '';
      this.editForm.motivoAnulacaoOutras = '';
      return;
    }

    if (!isContractCancellationState(this.editForm.estado)) {
      this.editForm.motivoAnulacao = '';
      this.editForm.motivoAnulacaoOutras = '';
    }
  }

  onMotivoAnulacaoChange(value: string): void {
    this.editForm.motivoAnulacao = value;

    if (value !== 'Outras') {
      this.editForm.motivoAnulacaoOutras = '';
    }
  }

  onContractCancellationReasonUpdated(update: ContractCancellationReasonUpdate): void {
    if (!this.contract) {
      return;
    }

    this.contract = {
      ...this.contract,
      motivoAnulacao: update.motivoAnulacao,
      motivoAnulacaoOutras: update.motivoAnulacaoOutras,
    };

    const synced = mergeCancellationReasonIntoEditState(
      this.editForm,
      this.originalEditForm,
      update,
    );

    this.editForm = synced.current;
    this.originalEditForm = synced.original;
  }

  private validateCancellationReasonRequirement(): boolean {
    if (!this.isCancellationReasonRequired) {
      return true;
    }

    if (this.isMotivoAnulacaoInvalid) {
      this.showError('Selecione um motivo de anulação válido.');
      return false;
    }

    if (this.isMotivoAnulacaoOutrasInvalid) {
      this.showError('Descreva o motivo da anulação.');
      return false;
    }

    return true;
  }

  get isDataRegistoRequired(): boolean {
    const estado = this.isEditing ? this.editForm.estado : this.contract?.estado;
    return requiresDataRegisto('nossa-energia-b2b', estado);
  }

  get isDataRegistoMissing(): boolean {
    const dataRegisto = this.isEditing ? this.editForm.dataRegisto : this.contract?.dataRegisto;
    return this.isDataRegistoRequired && !hasDataRegistoValue(dataRegisto);
  }

  get terminationDateValidation() {
    const estado = this.isEditing ? this.editForm.estado : this.contract?.estado;
    const tipoProduto = this.isEditing ? this.editForm.tipoProduto : this.contract?.tipoProduto;
    const dataBaixaCPE = this.isEditing ? this.editForm.dataBaixaCPE : this.contract?.dataBaixaCPE;
    const dataBaixaCUI = this.isEditing ? this.editForm.dataBaixaCUI : this.contract?.dataBaixaCUI;

    return getTerminationDateValidation(
      'nossa-energia-b2b',
      estado,
      tipoProduto,
      dataBaixaCPE,
      dataBaixaCUI,
    );
  }

  get isDataBaixaCpeRequired(): boolean {
    return this.terminationDateValidation.requireCpe;
  }

  get isDataBaixaCuiRequired(): boolean {
    return this.terminationDateValidation.requireCui;
  }

  get isPartialDataBaixaRequirement(): boolean {
    return this.terminationDateValidation.requireAtLeastOne;
  }

  get isDataBaixaCpeMissing(): boolean {
    return this.terminationDateValidation.missingCpe;
  }

  get isDataBaixaCuiMissing(): boolean {
    return this.terminationDateValidation.missingCui;
  }

  get isPartialDataBaixaMissing(): boolean {
    return this.terminationDateValidation.missingAtLeastOne;
  }

  get isDataBaixaCpeInvalid(): boolean {
    return (
      this.isDataBaixaCpeMissing ||
      (this.dataBaixaBackendInvalid &&
        (this.isDataBaixaCpeRequired || this.isPartialDataBaixaRequirement))
    );
  }

  get isDataBaixaCuiInvalid(): boolean {
    return (
      this.isDataBaixaCuiMissing ||
      (this.dataBaixaBackendInvalid &&
        (this.isDataBaixaCuiRequired || this.isPartialDataBaixaRequirement))
    );
  }

  clearDataBaixaBackendError(): void {
    this.dataBaixaBackendInvalid = false;
  }

  get activationDateValidation() {
    const estado = this.isEditing ? this.editForm.estado : this.contract?.estado;
    const tipoProduto = this.isEditing ? this.editForm.tipoProduto : this.contract?.tipoProduto;
    const dataAtivacaoCPE = this.isEditing
      ? this.editForm.dataAtivacaoCPE
      : this.contract?.dataAtivacaoCPE;
    const dataAtivacaoCUI = this.isEditing
      ? this.editForm.dataAtivacaoCUI
      : this.contract?.dataAtivacaoCUI;
    const dataBaixaCPE = this.isEditing ? this.editForm.dataBaixaCPE : this.contract?.dataBaixaCPE;
    const dataBaixaCUI = this.isEditing ? this.editForm.dataBaixaCUI : this.contract?.dataBaixaCUI;

    return getEnergyActivationDateValidation(
      estado,
      tipoProduto,
      dataAtivacaoCPE,
      dataAtivacaoCUI,
      dataBaixaCPE,
      dataBaixaCUI,
    );
  }

  get isDataAtivacaoCpeRequired(): boolean {
    return this.activationDateValidation.requireCpe;
  }

  get isDataAtivacaoCuiRequired(): boolean {
    return this.activationDateValidation.requireCui;
  }

  get isDualDataAtivacaoRequirement(): boolean {
    return this.activationDateValidation.isDual;
  }

  get isDataAtivacaoCpeMissing(): boolean {
    return this.activationDateValidation.missingCpe;
  }

  get isDataAtivacaoCuiMissing(): boolean {
    return this.activationDateValidation.missingCui;
  }

  get isDataAtivacaoActiveSupplyMissing(): boolean {
    return this.activationDateValidation.missingActiveSupply;
  }

  get isDataAtivacaoCpeInvalid(): boolean {
    return (
      this.activationDateValidation.missingCpe ||
      this.activationDateValidation.missingActiveSupply ||
      (this.dataAtivacaoBackendInvalid && !this.activationDateValidation.valid)
    );
  }

  get isDataAtivacaoCuiInvalid(): boolean {
    return (
      this.activationDateValidation.missingCui ||
      this.activationDateValidation.missingActiveSupply ||
      (this.dataAtivacaoBackendInvalid && !this.activationDateValidation.valid)
    );
  }

  readonly cicloHorarioOptions = [
    'Simples',
    'Bi-Horário Diário',
    'Bi-Horário Semanal',
    'Tri-Horário Diário',
    'Tri-Horário Semanal',
    'Tetra-Horário',
  ];

  readonly nivelTensaoOptions = ['Monofásico', 'Trifásico'];

  readonly powerSuggestions = ELECTRICITY_POWERS.map((power) => power.toFixed(2));

  readonly gasLevelSuggestions = GAS_LEVELS;

  readonly antigaComercializadoraSuggestions = ANTIGA_COMERCIALIZADORA_SUGGESTIONS;

  get canMutateContract(): boolean {
    return (
      !!this.contract &&
      canMutateContractByBusinessRule(this.contract.estado, this.isRequiredTeamMember)
    );
  }

  get canDeleteContract(): boolean {
    return hasSuperAdminContractDeleteAccess(this.auth.getCurrentUser()) || this.hasScopedManagementAccess;
  }

  get canDuplicateContract(): boolean {
    return !!this.contract && isContractDuplicateAllowed(this.contract.estado);
  }

  private get hasScopedManagementAccess(): boolean {
    return !!this.contract && this.contract.id === this.contractId &&
      !!this.contract.companyId && this.hasContractAccess(this.contract) &&
      hasScopedContractManagementAccess(this.auth.getCurrentUser()?.id, {
        companyId: this.contract.companyId,
        provider: 'nossa-energia-b2b',
      });
  }

  get canEditContract(): boolean {
    return (
      this.hasScopedManagementAccess ||
      (this.isSuperAdmin && this.canMutateContract)
    );
  }

  get inactiveCurrentCampaignOption(): { id: string; name: string } | null {
    const currentCampaign = this.contract?.campaign;
    const currentCampaignId = currentCampaign?.id?.trim() ?? '';

    if (!currentCampaignId) {
      return null;
    }

    const isActiveOption = this.campaigns.some((campaign) => campaign.id === currentCampaignId);

    if (isActiveOption) {
      return null;
    }

    return {
      id: currentCampaignId,
      name: currentCampaign?.name?.trim() || currentCampaignId,
    };
  }

  get canAccessInternalObservations(): boolean {
    return hasInternalObservationsAccess(this.auth.getCurrentUser()) || this.hasScopedManagementAccess;
  }

  ngOnInit(): void {
    this.resolvePermissions();

    const collapseByDefault =
      this.preferencesService.getPreferences().contractDetailsCollapsedByDefault;

    this.collapsedSections = this.buildCollapsedSections(collapseByDefault);

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.contractId = params.get('id') ?? '';

      if (this.contractId) {
        this.loadContract(this.contractId);
      }
    });

    this.socketService
      .listenNossaEnergiaB2BContractUpdated()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        if (event.contractId !== this.contractId) {
          return;
        }

        const activityUpdate = mergeContractActivitySocketPayload(this.contract, event);

        if (activityUpdate.updated) {
          this.contract = activityUpdate.contract;
        }

        if (
          this.contract &&
          (event.observacoes !== undefined || event.observacoesInternas !== undefined)
        ) {
          this.contract = {
            ...this.contract,
            ...(event.observacoes !== undefined ? { observacoes: event.observacoes ?? '' } : {}),
            ...(event.observacoesInternas !== undefined
              ? { observacoesInternas: event.observacoesInternas ?? '' }
              : {}),
          };
        }

        const stateUpdate = mergeContractStateSocketPayload(
          this.contract,
          event,
          this.estadoOptions,
        );

        if (stateUpdate.updated && stateUpdate.contract) {
          this.contract = stateUpdate.contract;

          if (
            this.isEditing &&
            stateUpdate.estado &&
            this.editForm.estado === this.originalEditForm.estado
          ) {
            this.editForm = {
              ...this.editForm,
              estado: stateUpdate.estado,
            };

            this.originalEditForm = {
              ...this.originalEditForm,
              estado: stateUpdate.estado,
            };
          }
        }

        if (!this.canEditContract && this.isEditing) {
          this.isEditing = false;
          this.selectedFiles = [];
        }

        const currentTime = new Date().toLocaleTimeString('pt-PT');

        this.lastSocketUpdate = currentTime;

        if (event.ticketEvent && Array.isArray(event.tickets)) {
          if (!Array.isArray(event.fluxo)) {
            this.refreshContractActivity();
          }

          return;
        }

        const eventUserId = this.getSocketEventUserId(event);

        const isOwnSocketUpdate = Boolean(
          eventUserId && this.currentUserId && eventUserId === this.currentUserId,
        );

        if (isOwnSocketUpdate || (!eventUserId && this.suppressNextOwnSocketUpdate)) {
          if (!Array.isArray(event.fluxo)) {
            this.refreshContractActivity();
          }

          this.clearOwnSocketSuppression();
          return;
        }

        if (this.isEditing) {
          this.synchronizeExternalUpdate(currentTime);
          return;
        }

        this.socketMessage = `Este contrato foi atualizado por outro utilizador às ${currentTime}.`;

        this.loadContract(this.contractId);
      });
  }

  loadContract(contractId: string): void {
    this.isLoading = true;
    this.errorMessage = '';

    this.nossaEnergiaB2BContractService
      .getNossaEnergiaB2BContractById(contractId)
      .pipe(
        finalize(() => {
          this.isLoading = false;
        }),
      )
      .subscribe({
        next: (contract) => {
          if (!this.hasContractAccess(contract)) {
            this.contract = null;
            this.isLoading = false;

            this.showError('Não tem permissão para aceder a este contrato.');

            this.router.navigateByUrl('/error', {
              replaceUrl: true,
            });

            return;
          }

          this.campaigns = contract.campaigns ?? [];
          this.contract = contract;
          this.initializeEditForm(contract);
        },
        error: () => {
          this.showError('Não foi possível carregar o contrato Nossa Energia B2B.');
        },
      });
  }

  get canSubmitObservation(): boolean {
    return !!this.contract && this.canMutateContract && this.hasContractAccess(this.contract);
  }

  submitObservation(message: string): void {
    this.submitObservationValue(message, false);
  }

  submitInternalObservation(message: string): void {
    this.submitObservationValue(message, true);
  }

  private submitObservationValue(message: string, internal: boolean): void {
    if (
      !this.contract ||
      !this.contractId ||
      (internal
        ? !this.canEditContract || !this.canAccessInternalObservations
        : !this.canSubmitObservation) ||
      (internal ? this.isSubmittingInternalObservation : this.isSubmittingObservation)
    ) {
      return;
    }

    const currentValue = internal ? this.contract.observacoesInternas : this.contract.observacoes;

    const nextHistory = appendObservationHistory(currentValue, message, this.currentUserName);

    if (!nextHistory) {
      return;
    }

    if (internal) {
      this.isSubmittingInternalObservation = true;
    } else {
      this.isSubmittingObservation = true;
    }

    this.errorMessage = '';

    const payload = internal ? { observacoesInternas: nextHistory } : { observacoes: nextHistory };

    this.nossaEnergiaB2BContractService
      .updateNossaEnergiaB2BContract(this.contractId, payload)
      .pipe(
        finalize(() => {
          if (internal) {
            this.isSubmittingInternalObservation = false;
          } else {
            this.isSubmittingObservation = false;
          }
        }),
      )
      .subscribe({
        next: (updatedContract) => {
          if (!this.contract) {
            return;
          }

          if (internal) {
            this.contract = {
              ...this.contract,
              observacoesInternas: updatedContract.observacoesInternas ?? nextHistory,
            };
            this.internalObservationDraft = '';
          } else {
            this.contract = {
              ...this.contract,
              observacoes: updatedContract.observacoes ?? nextHistory,
            };
            this.observationDraft = '';
          }

          this.successMessage = internal
            ? 'Observação interna enviada com sucesso.'
            : 'Observação enviada com sucesso.';
        },
        error: () => {
          this.showError(
            internal
              ? 'Não foi possível enviar a observação interna.'
              : 'Não foi possível enviar a observação.',
          );
        },
      });
  }

  requestDeleteContract(): void {
    if (!this.canDeleteContract || !this.contract || this.isDeletingContract) {
      return;
    }

    this.showDeleteContractConfirm = true;
  }

  cancelDeleteContract(): void {
    if (this.isDeletingContract) {
      return;
    }

    this.showDeleteContractConfirm = false;
  }

  confirmDeleteContract(): void {
    if (!this.canDeleteContract || !this.contractId || this.isDeletingContract) {
      return;
    }

    this.isDeletingContract = true;

    this.nossaEnergiaB2BContractService
      .deleteContract(this.contractId)
      .pipe(finalize(() => (this.isDeletingContract = false)))
      .subscribe({
        next: () => {
          this.showDeleteContractConfirm = false;
          this.router.navigate(['/home/contracts', 'nossa-energia-b2b']);
        },
        error: (error) => {
          this.showError(error?.error?.message || (error?.status === 403 ? 'Não tem permissão para eliminar este contrato.' : 'Não foi possível eliminar o contrato.'));
        },
      });
  }

  duplicateContract(): void {
    if (!this.contract) {
      return;
    }

    storeContractDuplicateDraft('nossa-energia-b2b', this.contract);
    const route = getContractCreateRouteByProvider('nossa-energia-b2b');

    if (route) {
      void this.router.navigate(route);
    }
  }

  startEditing(): void {
    if (!this.canEditContract) {
      this.assignee()?.beginLimited();
      return;
    }
    if (!this.canEditContract || !this.contract) {
      return;
    }

    this.initializeEditForm(this.contract);
    this.dataBaixaBackendInvalid = false;
    this.selectedFiles = [];
    this.isEditing = true;
    this.errorMessage = '';
    this.successMessage = '';
  }


  cancelEditing(): void {
    const limited = this.editingAssignmentOnly;
    this.assignee()?.reset();
    if (limited) return;
    if (this.contract) {
      this.initializeEditForm(this.contract);
      this.dataBaixaBackendInvalid = false;
    }

    this.selectedFiles = [];
    this.isEditing = false;
    this.errorMessage = '';
    this.successMessage = '';
  }

  shouldShowLuzFields(): boolean {
    const product = this.isEditing ? this.editForm.tipoProduto : this.contract?.tipoProduto;

    return product === 'Luz' || product === 'Luz + Gás';
  }

  shouldShowGasFields(): boolean {
    const product = this.isEditing ? this.editForm.tipoProduto : this.contract?.tipoProduto;

    return product === 'Gás' || product === 'Luz + Gás';
  }

  onPhoneInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const digits = input.value.replace(/\D/g, '').slice(0, 9);

    input.value = digits;
    this.editForm.telefone = digits ? Number(digits) : null;
  }

  private validateB2BSpecificRequirements(): boolean {
    if (this.editForm.nomeResponsavel.trim() && !this.editForm.contactoResponsavel) {
      this.showError(
        'O contacto do responsável é obrigatório quando o nome do responsável está preenchido.',
      );
      return false;
    }

    if (
      this.editForm.contactoResponsavel !== null &&
      !/^\d{9}$/.test(String(this.editForm.contactoResponsavel))
    ) {
      this.showError('O contacto do responsável deve ter exatamente 9 dígitos.');
      return false;
    }

    if (this.editForm.estado !== 'Registo Plataforma Nossa Energia') {
      return true;
    }

    const required: Array<[unknown, string]> = [
      [this.editForm.dataRegisto, 'Data de Registo'],
      [this.editForm.nomeClienteEmpresa, 'Nome Cliente / Empresa'],
      [this.contract?.clientId, 'ID Cliente'],
      [this.editForm.nif, 'NIF'],
      [this.editForm.telefone, 'Telefone'],
      [this.editForm.email, 'Email'],
      [this.editForm.cae, 'CAE'],
      [this.editForm.crc, 'CRC'],
      [this.editForm.nomeGerente, 'Nome Gerente'],
    ];

    const missing = required
      .filter(([value]) => value == null || String(value).trim() === '')
      .map(([, label]) => label);

    if (missing.length) {
      this.showError(
        `Para o estado Registo Plataforma Nossa Energia, preencha: ${missing.join(', ')}.`,
      );
      return false;
    }

    return true;
  }

  saveChanges(): void {
    const limited = this.editingAssignmentOnly;
    if (!this.contract || !this.contractId || this.isSaving || (!limited && !this.canEditContract)) return;
    const userId = this.assignee()?.change();
    const payload: UpdateNossaEnergiaB2BContractRequest = limited ? {} : this.buildPatchPayload();
    if (!limited && (!userId || Object.keys(payload).length)) {
      if (!this.validateCancellationReasonRequirement()) {
        return;
      }

      if (!this.validateB2BSpecificRequirements()) {
        return;
      }

      if (!this.validateDataRegistoRequirement()) {
        return;
      }

      if (!this.validateActivationDateRequirement()) {
        return;
      }

      if (!this.validateTerminationDateRequirement()) {
        return;
      }

      if (!/^\d{9}$/.test(String(this.editForm.telefone ?? ''))) {
        this.showError('O telefone deve ter exatamente 9 dígitos.');
        return;
      }

      const energyValidationError = getContractEnergyValidationError({
        requiresElectricity: this.shouldShowLuzFields(),
        requiresGas: this.shouldShowGasFields(),
        cpe: this.editForm.cpe,
        cui: this.editForm.cui,
        potencia: this.editForm.potencia,
        escalao: this.editForm.escalao,
        cicloHorario: this.editForm.cicloHorario,
      });

      if (energyValidationError) {
        this.showError(energyValidationError);
        return;
      }

      const campaignValue = this.getCurrentCampaignValue();

      if (!campaignValue) {
        this.showError(
          this.campaignSelectionMode === 'other'
            ? 'O nome da campanha é obrigatório.'
            : 'É obrigatório selecionar uma campanha.',
        );
        return;
      }

      const fieldValidationError = getContractFormValidationError(
        this.editForm as unknown as Record<string, unknown>,
        {
          requireCommercialChoices: true,
          originalElectronicInvoice: this.originalEditForm,
          validateCpe: this.shouldShowLuzFields(),
          validateCui: this.shouldShowGasFields(),
          ibanMode: 'international',
        },
      );

      if (fieldValidationError) {
        this.showError(fieldValidationError);
        return;
      }
    }
    if (userId) Object.assign(payload, { userId });
    if (limited && !userId) {
      this.assignee()?.reset();
      return;
    }
    const hasContractChanges = Object.keys(payload).length > 0;
    const hasFiles = !limited && this.selectedFiles.length > 0;

    if (!hasContractChanges && !hasFiles) {
      this.showSuccess('Não existem alterações para guardar.');
      this.isEditing = false;
      return;
    }

    this.isSaving = true;
    this.errorMessage = '';
    this.successMessage = '';
    this.prepareOwnSocketSuppression();

    const updateRequest = hasContractChanges
      ? this.nossaEnergiaB2BContractService.updateNossaEnergiaB2BContract(this.contractId, payload)
      : of(this.contract);

    updateRequest
      .pipe(
        switchMap((updatedContract) => {
          if (!hasFiles) {
            return of({
              contract: updatedContract,
              uploadFailed: false,
              uploadError: null as unknown,
            });
          }

          return this.nossaEnergiaB2BContractService
            .uploadAttachments(this.contractId, this.selectedFiles)
            .pipe(
              map((contractWithFiles) => ({
                contract: preserveContractAssignmentContext(contractWithFiles, updatedContract),
                uploadFailed: false,
                uploadError: null as unknown,
              })),
              catchError((uploadError) =>
                of({
                  contract: updatedContract,
                  uploadFailed: true,
                  uploadError,
                }),
              ),
            );
        }),
        finalize(() => {
          this.isSaving = false;
        }),
      )
      .subscribe({
        next: ({ contract: updatedContract, uploadFailed, uploadError }) => {
          this.assignee()?.reset();
          const normalizedContract = this.normalizeContractResponse(updatedContract);

          this.contract = normalizedContract;
          this.initializeEditForm(normalizedContract);
          this.observationDraft = '';
          this.internalObservationDraft = '';

          if (uploadFailed) {
            this.isEditing = this.canEditContract;
            this.showError(
              (
                uploadError as {
                  error?: { message?: string };
                } | null
              )?.error?.message ||
                'As alterações foram guardadas, mas não foi possível carregar os ficheiros. Pode tentar novamente sem perder a seleção.',
            );
            return;
          }

          const uploadedFiles = this.selectedFiles.length;
          this.selectedFiles = [];
          this.isEditing = false;

          this.showSuccess(
            uploadedFiles
              ? 'Contrato e ficheiros atualizados com sucesso.'
              : 'Contrato atualizado com sucesso.',
          );
        },
        error: (error) => {
          this.clearOwnSocketSuppression();

          if (error?.status === 403) {
            this.showError('Não tem permissão para alterar este contrato.');
            return;
          }

          if (isDataAtivacaoRequiredError(error)) {
            this.dataAtivacaoBackendInvalid = true;
            this.showError(
              getDataAtivacaoBackendMessage(error) ||
                this.activationDateValidation.message ||
                'É necessário preencher as datas de ativação exigidas para este estado.',
            );
            return;
          }

          if (isDataBaixaRequiredError(error)) {
            this.dataBaixaBackendInvalid = true;
            this.showError(
              getDataBaixaBackendMessage(error) ||
                this.terminationDateValidation.message ||
                'É necessário preencher as datas de baixa exigidas para este estado.',
            );
            return;
          }

          if (isDataRegistoRequiredError(error)) {
            this.showError(DATA_REGISTO_REQUIRED_MESSAGE);
            return;
          }

          this.showError(
            error?.error?.details?.join(' ') ||
              error?.error?.message ||
              'Não foi possível atualizar o contrato Nossa Energia B2B.',
          );
        },
      });
  }

  private validateActivationDateRequirement(): boolean {
    if (!this.canViewSupplyDates) return true;
    const validation = getEnergyActivationDateValidation(
      this.editForm.estado,
      this.editForm.tipoProduto,
      this.editForm.dataAtivacaoCPE,
      this.editForm.dataAtivacaoCUI,
      this.editForm.dataBaixaCPE,
      this.editForm.dataBaixaCUI,
    );

    this.dataAtivacaoBackendInvalid = !validation.valid;

    if (validation.valid) {
      return true;
    }

    this.showError(
      validation.message ||
        'É necessário preencher as datas de ativação exigidas para este estado.',
    );
    return false;
  }

  private validateTerminationDateRequirement(): boolean {
    if (!this.canViewSupplyDates) return true;
    const validation = getTerminationDateValidation(
      'nossa-energia-b2b',
      this.editForm.estado,
      this.editForm.tipoProduto,
      this.editForm.dataBaixaCPE,
      this.editForm.dataBaixaCUI,
    );

    this.dataBaixaBackendInvalid = !validation.valid;

    if (validation.valid) {
      return true;
    }

    this.showError(
      validation.message || 'É necessário preencher as datas de baixa exigidas para este estado.',
    );
    return false;
  }

  private validateDataRegistoRequirement(): boolean {
    if (
      !requiresDataRegisto('nossa-energia-b2b', this.editForm.estado) ||
      hasDataRegistoValue(this.editForm.dataRegisto)
    ) {
      return true;
    }

    this.showError(DATA_REGISTO_REQUIRED_MESSAGE);
    return false;
  }

  onCampaignModeChange(): void {
    if (this.campaignSelectionMode === 'other') {
      this.editForm.campaignId = '';
      return;
    }

    this.editForm.customCampaign = '';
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

  deleteAttachment(document: NossaEnergiaB2BContractDocument): void {
    if (
      !this.canEditContract ||
      !this.isEditing ||
      !this.contract ||
      !this.contractId ||
      this.deletingAttachmentFileNames.has(document.fileName)
    ) {
      return;
    }

    const confirmed = window.confirm(`Pretende remover o ficheiro "${document.originalName}"?`);

    if (!confirmed) {
      return;
    }

    const previousContract = this.contract;

    this.deletingAttachmentFileNames.add(document.fileName);
    this.deletingAttachmentFileNames = new Set(this.deletingAttachmentFileNames);

    this.contract = {
      ...previousContract,
      documentos: previousContract.documentos.filter(
        (existingDocument) => existingDocument.fileName !== document.fileName,
      ),
    };

    this.errorMessage = '';
    this.successMessage = '';
    this.prepareOwnSocketSuppression();

    this.nossaEnergiaB2BContractService
      .deleteAttachment(this.contractId, document.fileName)
      .pipe(
        finalize(() => {
          this.deletingAttachmentFileNames.delete(document.fileName);
          this.deletingAttachmentFileNames = new Set(this.deletingAttachmentFileNames);
        }),
      )
      .subscribe({
        next: (updatedContract) => {
          const contractWithAssignment = preserveContractAssignmentContext(
            updatedContract,
            previousContract,
          );

          this.contract = this.normalizeContractResponse(contractWithAssignment);
          this.showSuccess(`O ficheiro "${document.originalName}" foi removido com sucesso.`);
        },
        error: (error) => {
          this.clearOwnSocketSuppression();
          this.contract = previousContract;

          this.showError(
            error?.error?.message ||
              (error?.status === 403
                ? 'Não tem permissão para remover anexos deste contrato.'
                : `Não foi possível remover o ficheiro "${document.originalName}".`),
          );
        },
      });
  }

  isDeletingAttachment(document: NossaEnergiaB2BContractDocument): boolean {
    return this.deletingAttachmentFileNames.has(document.fileName);
  }

  private getFileKey(file: File): string {
    return `${file.name}-${file.size}-${file.lastModified}`;
  }

  private resolvePermissions(): void {
    const currentUser = this.auth.getCurrentUser() as AuthenticatedUserLike | null;

    const role = currentUser?.role?.toLowerCase() ?? '';

    this.currentUserId = currentUser?.id ?? currentUser?._id ?? '';
    this.currentUserName = currentUser?.name ?? currentUser?.username ?? 'Utilizador';
    this.isSuperAdmin = role.includes('super admin') || role.includes('du');
    this.isRequiredTeamMember = isRequiredContractTeamMember(currentUser);

    if (!this.currentUserId) {
      return;
    }

    if (!this.canAccessInternalObservations) {
      this.internalObservationDraft = '';
    }
  }

  private refreshContractActivity(): void {
    if (!this.contract || !this.contractId) {
      return;
    }

    this.nossaEnergiaB2BContractService.getNossaEnergiaB2BContractById(this.contractId).subscribe({
      next: (latestContract) => {
        if (!this.contract || latestContract.id !== this.contractId) {
          return;
        }

        const activityUpdate = mergeContractActivitySocketPayload(this.contract, {
          fluxo: latestContract.fluxo,
          tickets: latestContract.tickets,
        });

        if (activityUpdate.updated) {
          this.contract = activityUpdate.contract;
        }
      },
    });
  }

  private getSocketEventUserId(event: unknown): string {
    const socketEvent = event as {
      updatedBy?: string;
      userId?: string;
      updatedByUserId?: string;
    };

    return socketEvent.updatedBy ?? socketEvent.userId ?? socketEvent.updatedByUserId ?? '';
  }

  private synchronizeExternalUpdate(currentTime: string): void {
    /*
     * Os dois campos de observações funcionam exatamente
     * da mesma forma durante uma atualização por socket:
     *
     * - o histórico vem novamente do backend;
     * - o rascunho local não é alterado;
     * - ao guardar, o rascunho é acrescentado ao histórico
     *   mais recente recebido do servidor.
     */
    const observationDraft = this.observationDraft;

    const internalObservationDraft = this.internalObservationDraft;

    this.nossaEnergiaB2BContractService.getNossaEnergiaB2BContractById(this.contractId).subscribe({
      next: (latestContract) => {
        const normalizedContract = this.normalizeContractResponse(latestContract);

        const result = this.mergeExternalContract(normalizedContract);

        /*
         * Atualiza o histórico normal e o histórico
         * interno porque ambos pertencem ao contract,
         * e não ao editForm.
         */
        this.contract = normalizedContract;

        /*
         * Preserva explicitamente os dois rascunhos.
         * Desta forma um socket nunca apaga aquilo que
         * o utilizador está a escrever.
         */
        this.observationDraft = observationDraft;

        this.internalObservationDraft = internalObservationDraft;

        if (result.conflicts > 0) {
          this.socketMessage =
            `Este contrato foi atualizado por outro utilizador às ${currentTime}. ` +
            `${result.updated} campo(s) não alterado(s) por si foram atualizados automaticamente. ` +
            `${result.conflicts} campo(s) que também estava a editar foram preservados com os seus valores. ` +
            'Os históricos de observações foram sincronizados sem perder os seus rascunhos. ' +
            'Ao guardar, os seus valores nesses campos irão prevalecer.';
          return;
        }

        const observationsMessage = this.canAccessInternalObservations
          ? 'incluindo os históricos de observações e observações internas, bem como os anexos'
          : 'incluindo o histórico de observações e os anexos';

        this.socketMessage =
          `Este contrato foi atualizado por outro utilizador às ${currentTime}. ` +
          `${result.updated} campo(s) não alterado(s) por si foram atualizados automaticamente, ` +
          `${observationsMessage}, sem perder os seus rascunhos nem os ficheiros selecionados.`;
      },
      error: () => {
        this.socketMessage =
          `Este contrato foi atualizado por outro utilizador às ${currentTime}, ` +
          'mas não foi possível sincronizar os dados automaticamente. ' +
          'Atualize a página antes de guardar para garantir que trabalha sobre a versão mais recente.';
      },
    });
  }

  private mergeExternalContract(latestContract: NossaEnergiaB2BContractDetailModel): {
    updated: number;
    conflicts: number;
  } {
    const latestState = this.buildEditableState(latestContract);
    const nextEditForm = structuredClone(this.editForm);
    const nextOriginalForm = structuredClone(this.originalEditForm);

    let updated = 0;
    let conflicts = 0;

    const campaignKeys: Array<keyof EditableContractForm> = ['campaignId', 'customCampaign'];

    const keys = Object.keys(latestState.form) as Array<keyof EditableContractForm>;

    keys.forEach((key) => {
      if (campaignKeys.includes(key)) {
        return;
      }

      const currentValue = this.editForm[key];
      const originalValue = this.originalEditForm[key];
      const latestValue = latestState.form[key];

      const userChanged = !this.areValuesEqual(currentValue, originalValue);
      const serverChanged = !this.areValuesEqual(latestValue, originalValue);

      if (!serverChanged) {
        return;
      }

      if (!userChanged) {
        this.setFormValue(nextEditForm, key, latestValue);
        updated += 1;
      } else if (!this.areValuesEqual(currentValue, latestValue)) {
        conflicts += 1;
      }

      this.setFormValue(nextOriginalForm, key, latestValue);
    });

    const currentCampaign = this.getCampaignSnapshot(this.campaignSelectionMode, this.editForm);
    const originalCampaign = this.getCampaignSnapshot(
      this.originalCampaignSelectionMode,
      this.originalEditForm,
    );
    const latestCampaign = this.getCampaignSnapshot(latestState.campaignMode, latestState.form);

    const userChangedCampaign = !this.areValuesEqual(currentCampaign, originalCampaign);
    const serverChangedCampaign = !this.areValuesEqual(latestCampaign, originalCampaign);

    if (serverChangedCampaign) {
      if (!userChangedCampaign) {
        this.campaignSelectionMode = latestState.campaignMode;
        nextEditForm.campaignId = latestState.form.campaignId;
        nextEditForm.customCampaign = latestState.form.customCampaign;
        updated += 1;
      } else if (!this.areValuesEqual(currentCampaign, latestCampaign)) {
        conflicts += 1;
      }

      this.originalCampaignSelectionMode = latestState.campaignMode;
      nextOriginalForm.campaignId = latestState.form.campaignId;
      nextOriginalForm.customCampaign = latestState.form.customCampaign;
    }

    this.editForm = nextEditForm;
    this.originalEditForm = nextOriginalForm;

    return { updated, conflicts };
  }

  private getCampaignSnapshot(
    mode: CampaignSelectionMode,
    form: EditableContractForm,
  ): {
    mode: CampaignSelectionMode;
    value: string;
  } {
    return {
      mode,
      value: mode === 'other' ? form.customCampaign.trim() : form.campaignId,
    };
  }

  private areValuesEqual(firstValue: unknown, secondValue: unknown): boolean {
    return (
      JSON.stringify(this.normalizeValue(firstValue)) ===
      JSON.stringify(this.normalizeValue(secondValue))
    );
  }

  private setFormValue<Key extends keyof EditableContractForm>(
    form: EditableContractForm,
    key: Key,
    value: EditableContractForm[Key],
  ): void {
    form[key] = value;
  }

  private prepareOwnSocketSuppression(): void {
    this.clearOwnSocketSuppression();
    this.suppressNextOwnSocketUpdate = true;

    this.ownSocketSuppressionTimer = setTimeout(() => {
      this.clearOwnSocketSuppression();
    }, 10000);
  }

  private clearOwnSocketSuppression(): void {
    this.suppressNextOwnSocketUpdate = false;

    if (this.ownSocketSuppressionTimer) {
      clearTimeout(this.ownSocketSuppressionTimer);
      this.ownSocketSuppressionTimer = null;
    }
  }

  private hasContractAccess(contract: NossaEnergiaB2BContractDetailModel): boolean {
    if (this.isSuperAdmin) {
      return true;
    }

    return contract.isFollower === true;
  }

  private normalizeContractResponse(
    contract: NossaEnergiaB2BContractDetailModel,
  ): NossaEnergiaB2BContractDetailModel {
    contract = preserveContractActivity(contract, this.contract);

    const apiContract = contract as NossaEnergiaB2BContractApiShape;
    const rawCampaign = apiContract.campanha?.trim() ?? '';

    if (!rawCampaign) {
      return contract;
    }

    if (!rawCampaign.startsWith('cam_')) {
      return {
        ...contract,
        campaign: {
          id: null,
          name: rawCampaign,
        },
      };
    }

    const matchedCampaign = this.campaigns.find((campaign) => campaign.id === rawCampaign);

    const currentCampaign =
      this.contract?.campaign?.id === rawCampaign ? this.contract.campaign : null;

    return {
      ...contract,
      campaign: {
        id: rawCampaign,
        name: matchedCampaign?.name ?? currentCampaign?.name ?? rawCampaign,
      },
    };
  }

  private initializeEditForm(contract: NossaEnergiaB2BContractDetailModel): void {
    const state = this.buildEditableState(contract);

    this.editForm = structuredClone(state.form);
    this.originalEditForm = structuredClone(state.form);
    this.campaignSelectionMode = state.campaignMode;
    this.originalCampaignSelectionMode = state.campaignMode;
  }

  private buildEditableState(contract: NossaEnergiaB2BContractDetailModel): {
    form: EditableContractForm;
    campaignMode: CampaignSelectionMode;
  } {
    const campaign = contract.campaign;
    const resolvedCampaign = this.resolveCampaignSelection(campaign);

    return {
      campaignMode: resolvedCampaign.mode,
      form: {
        nomeClienteEmpresa: contract.nomeClienteEmpresa ?? '',
        nif: contract.nif ?? null,
        telefone: contract.telefone ?? null,
        email: contract.email ?? '',
        cae: contract.cae ?? '',
        crc: contract.crc ?? '',
        nomeGerente: contract.nomeGerente ?? '',
        nomeResponsavel: contract.nomeResponsavel ?? '',
        contactoResponsavel: contract.contactoResponsavel ?? null,

        tipoSegmento: contract.tipoSegmento ?? '',
        tipoProduto: contract.tipoProduto ?? '',
        indexed: contract.indexed === true,
        tipoTarifa: contract.tipoTarifa ?? '',
        contratacao: contract.contratacao ?? '',
        tipoContratacaoLuz: contract.tipoContratacaoLuz ?? '',
        tipoContratacaoGas: contract.tipoContratacaoGas ?? '',

        controleQualidade: contract.controleQualidade ?? '',
        codigoRegistoCE: contract.codigoRegistoCE ?? '',
        nomeRegistoCE: contract.nomeRegistoCE ?? '',
        estado: contract.estado,
        motivoAnulacao: contract.motivoAnulacao ?? '',
        motivoAnulacaoOutras: contract.motivoAnulacaoOutras ?? '',

        agendamento: this.toDateTimeLocal(contract.agendamento),
        dataAssinatura: this.toDateInput(contract.dataAssinatura),
        dataContrato: this.toDateInput(contract.dataContrato),
        dataRegisto: this.toDateInput(contract.dataRegisto),
        dataAtivacaoCPE: this.toDateInput(contract.dataAtivacaoCPE),
        dataBaixaCPE: this.toDateInput(contract.dataBaixaCPE),
        dataAtivacaoCUI: this.toDateInput(contract.dataAtivacaoCUI),
        dataBaixaCUI: this.toDateInput(contract.dataBaixaCUI),

        moradaInstalacao: contract.moradaInstalacao ?? '',
        moradaFaturacao: contract.moradaFaturacao ?? '',

        faturaEletronica: typeof contract.faturaEletronica === 'boolean' ? contract.faturaEletronica : null,
        emailFaturaEletronica: contract.faturaEletronica ? (contract.emailFaturaEletronica ?? '') : '',
        debitoDireto: typeof contract.debitoDireto === 'boolean' ? contract.debitoDireto : null,
        iban: contract.iban ?? '',

        fidelizacao: contract.fidelizacao ?? '',
        go: contract.go ?? '',
        consumo: contract.consumo ?? '',
        antigaComercializadora: contract.antigaComercializadora ?? '',
        cpe: contract.cpe?.trim() || DEFAULT_CPE_PREFIX,
        cui: contract.cui?.trim() || DEFAULT_CUI_PREFIX,
        potencia: contract.potencia ?? null,
        escalao: contract.escalao ?? null,
        cicloHorario: contract.cicloHorario ?? '',
        nivelTensao: contract.nivelTensao ?? '',

        campaignId: resolvedCampaign.campaignId,
        customCampaign: resolvedCampaign.customCampaign,
      },
    };
  }

  private resolveCampaignSelection(campaign: NossaEnergiaB2BContractDetailModel['campaign']): {
    mode: CampaignSelectionMode;
    campaignId: string;
    customCampaign: string;
  } {
    if (!campaign) {
      return {
        mode: 'existing',
        campaignId: '',
        customCampaign: '',
      };
    }

    const campaignId = campaign.id?.trim() ?? '';
    const normalizedName = this.normalizeCampaignName(campaign.name);

    const campaignById = campaignId
      ? this.campaigns.find((availableCampaign) => availableCampaign.id === campaignId)
      : undefined;

    const campaignByName = normalizedName
      ? this.campaigns.find(
          (availableCampaign) =>
            this.normalizeCampaignName(availableCampaign.name) === normalizedName,
        )
      : undefined;

    const existingCampaign = campaignById ?? campaignByName;

    if (existingCampaign) {
      return {
        mode: 'existing',
        campaignId: existingCampaign.id,
        customCampaign: '',
      };
    }

    if (campaignId) {
      return {
        mode: 'existing',
        campaignId,
        customCampaign: '',
      };
    }

    return {
      mode: 'other',
      campaignId: '',
      customCampaign: campaign.name?.trim() ?? '',
    };
  }

  private normalizeCampaignName(value: string): string {
    return value
      .trim()
      .toLocaleLowerCase('pt-PT')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  private buildPatchPayload(): UpdateNossaEnergiaB2BContractRequest {
    const payload: UpdateNossaEnergiaB2BContractRequest = {};

    // Preserve legacy fixed contracts and send a boolean only when the modality changes.
    this.assignChangedValue(payload, 'indexed', this.editForm.indexed === true, this.originalEditForm.indexed === true);

    this.assignChangedValue(
      payload,
      'nomeClienteEmpresa',
      this.editForm.nomeClienteEmpresa,
      this.originalEditForm.nomeClienteEmpresa,
    );
    this.assignChangedValue(
      payload,
      'telefone',
      this.editForm.telefone,
      this.originalEditForm.telefone,
    );
    this.assignChangedValue(payload, 'email', this.editForm.email, this.originalEditForm.email);
    this.assignChangedValue(payload, 'cae', this.editForm.cae, this.originalEditForm.cae);
    this.assignChangedValue(payload, 'crc', this.editForm.crc, this.originalEditForm.crc);
    this.assignChangedValue(
      payload,
      'nomeGerente',
      this.editForm.nomeGerente,
      this.originalEditForm.nomeGerente,
    );
    this.assignChangedValue(
      payload,
      'nomeResponsavel',
      this.editForm.nomeResponsavel,
      this.originalEditForm.nomeResponsavel,
    );
    this.assignChangedValue(
      payload,
      'contactoResponsavel',
      this.editForm.contactoResponsavel,
      this.originalEditForm.contactoResponsavel,
    );
    this.assignChangedValue(
      payload,
      'tipoSegmento',
      this.editForm.tipoSegmento,
      this.originalEditForm.tipoSegmento,
    );
    this.assignChangedValue(
      payload,
      'tipoProduto',
      this.editForm.tipoProduto,
      this.originalEditForm.tipoProduto,
    );
    this.assignChangedValue(
      payload,
      'tipoTarifa',
      this.editForm.tipoTarifa,
      this.originalEditForm.tipoTarifa,
    );
    this.assignChangedValue(
      payload,
      'contratacao',
      this.editForm.contratacao,
      this.originalEditForm.contratacao,
    );
    this.assignChangedValue(
      payload,
      'tipoContratacaoLuz',
      this.editForm.tipoContratacaoLuz,
      this.originalEditForm.tipoContratacaoLuz,
    );
    this.assignChangedValue(
      payload,
      'tipoContratacaoGas',
      this.editForm.tipoContratacaoGas,
      this.originalEditForm.tipoContratacaoGas,
    );

    if (this.canManageQualityControl()) {
      this.assignChangedValue(
        payload,
        'controleQualidade',
        this.editForm.controleQualidade,
        this.originalEditForm.controleQualidade,
      );
    }
    this.assignChangedValue(
      payload,
      'codigoRegistoCE',
      this.editForm.codigoRegistoCE,
      this.originalEditForm.codigoRegistoCE,
    );
    this.assignChangedValue(
      payload,
      'nomeRegistoCE',
      this.editForm.nomeRegistoCE,
      this.originalEditForm.nomeRegistoCE,
    );
    this.assignChangedValue(payload, 'estado', this.editForm.estado, this.originalEditForm.estado);

    if (isContractCancellationState(this.editForm.estado)) {
      this.assignChangedValue(
        payload,
        'motivoAnulacao',
        this.editForm.motivoAnulacao,
        this.originalEditForm.motivoAnulacao,
      );
      this.assignChangedValue(
        payload,
        'motivoAnulacaoOutras',
        this.editForm.motivoAnulacaoOutras,
        this.originalEditForm.motivoAnulacaoOutras,
      );
    }

    this.assignChangedValue(
      payload,
      'agendamento',
      this.editForm.agendamento,
      this.originalEditForm.agendamento,
    );
    this.assignChangedValue(
      payload,
      'dataAssinatura',
      this.editForm.dataAssinatura,
      this.originalEditForm.dataAssinatura,
    );
    this.assignChangedValue(
      payload,
      'dataContrato',
      this.editForm.dataContrato,
      this.originalEditForm.dataContrato,
    );
    assignChangedContractLifecycleDate(
      payload,
      'dataRegisto',
      this.editForm.dataRegisto,
      this.originalEditForm.dataRegisto,
    );
    if (this.canViewSupplyDates) assignChangedContractLifecycleDate(
      payload,
      'dataAtivacaoCPE',
      this.editForm.dataAtivacaoCPE,
      this.originalEditForm.dataAtivacaoCPE,
    );
    if (this.canViewSupplyDates) assignChangedContractLifecycleDate(
      payload,
      'dataBaixaCPE',
      this.editForm.dataBaixaCPE,
      this.originalEditForm.dataBaixaCPE,
    );
    if (this.canViewSupplyDates) assignChangedContractLifecycleDate(
      payload,
      'dataAtivacaoCUI',
      this.editForm.dataAtivacaoCUI,
      this.originalEditForm.dataAtivacaoCUI,
    );
    if (this.canViewSupplyDates) assignChangedContractLifecycleDate(
      payload,
      'dataBaixaCUI',
      this.editForm.dataBaixaCUI,
      this.originalEditForm.dataBaixaCUI,
    );
    this.assignChangedValue(
      payload,
      'moradaInstalacao',
      this.editForm.moradaInstalacao,
      this.originalEditForm.moradaInstalacao,
    );
    this.assignChangedValue(
      payload,
      'moradaFaturacao',
      this.editForm.moradaFaturacao,
      this.originalEditForm.moradaFaturacao,
    );
    this.assignChangedValue(
      payload,
      'faturaEletronica',
      this.editForm.faturaEletronica ?? undefined,
      this.originalEditForm.faturaEletronica ?? undefined,
    );
    const invoiceEmail = this.editForm.faturaEletronica
      ? this.editForm.emailFaturaEletronica.trim()
      : '';
    if (invoiceEmail !== this.originalEditForm.emailFaturaEletronica) {
      payload.emailFaturaEletronica = invoiceEmail;
    }
    this.assignChangedValue(
      payload,
      'debitoDireto',
      this.editForm.debitoDireto ?? undefined,
      this.originalEditForm.debitoDireto ?? undefined,
    );
    this.assignChangedValue(payload, 'iban', this.editForm.iban, this.originalEditForm.iban);
    this.assignRawStringChangedValue(
      payload,
      'fidelizacao',
      this.editForm.fidelizacao,
      this.originalEditForm.fidelizacao,
    );
    this.assignRawStringChangedValue(
      payload,
      'go',
      this.editForm.go,
      this.originalEditForm.go,
    );
    this.assignRawStringChangedValue(
      payload,
      'consumo',
      this.editForm.consumo,
      this.originalEditForm.consumo,
    );
    this.assignChangedValue(
      payload,
      'antigaComercializadora',
      this.editForm.antigaComercializadora,
      this.originalEditForm.antigaComercializadora,
    );
    this.assignChangedValue(payload, 'cpe', this.editForm.cpe, this.originalEditForm.cpe);
    this.assignChangedValue(payload, 'cui', this.editForm.cui, this.originalEditForm.cui);
    this.assignChangedValue(
      payload,
      'potencia',
      this.editForm.potencia,
      this.originalEditForm.potencia,
    );
    this.assignChangedValue(
      payload,
      'escalao',
      this.editForm.escalao,
      this.originalEditForm.escalao,
    );
    this.assignChangedValue(
      payload,
      'cicloHorario',
      this.editForm.cicloHorario,
      this.originalEditForm.cicloHorario,
    );
    this.assignChangedValue(
      payload,
      'nivelTensao',
      this.editForm.nivelTensao,
      this.originalEditForm.nivelTensao,
    );
    const currentCampaign = this.getCurrentCampaignValue();
    const originalCampaign = this.getOriginalCampaignValue();

    if (currentCampaign !== originalCampaign) {
      payload.campanha = currentCampaign;
    }

    return payload;
  }

  private assignRawStringChangedValue(
    payload: UpdateNossaEnergiaB2BContractRequest,
    key: 'fidelizacao' | 'go' | 'consumo',
    currentValue: string,
    originalValue: string,
  ): void {
    if (currentValue !== originalValue) {
      payload[key] = currentValue;
    }
  }

  private assignChangedValue<Key extends keyof UpdateNossaEnergiaB2BContractRequest>(
    payload: UpdateNossaEnergiaB2BContractRequest,
    key: Key,
    currentValue: UpdateNossaEnergiaB2BContractRequest[Key],
    originalValue: UpdateNossaEnergiaB2BContractRequest[Key],
  ): void {
    const normalizedCurrent = this.normalizeValue(currentValue);
    const normalizedOriginal = this.normalizeValue(originalValue);

    if (JSON.stringify(normalizedCurrent) !== JSON.stringify(normalizedOriginal)) {
      payload[key] = normalizedCurrent as UpdateNossaEnergiaB2BContractRequest[Key];
    }
  }

  private getCurrentCampaignValue(): string {
    return this.campaignSelectionMode === 'other'
      ? this.editForm.customCampaign.trim()
      : this.editForm.campaignId;
  }

  private getOriginalCampaignValue(): string {
    return this.originalCampaignSelectionMode === 'other'
      ? this.originalEditForm.customCampaign.trim()
      : this.originalEditForm.campaignId;
  }

  private normalizeValue(value: unknown): unknown {
    return typeof value === 'string' ? value.trim() : value;
  }

  private toDateInput(value: string | null | undefined): string {
    if (!value) {
      return '';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return value.slice(0, 10);
    }

    return date.toISOString().slice(0, 10);
  }

  private toDateTimeLocal(value: string | null | undefined): string {
    if (!value) {
      return '';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return value.slice(0, 16);
    }

    const timezoneOffset = date.getTimezoneOffset() * 60_000;

    return new Date(date.getTime() - timezoneOffset).toISOString().slice(0, 16);
  }

  private buildEmptyEditForm(): EditableContractForm {
    return {
      nomeClienteEmpresa: '',
      nif: null,
      telefone: null,
      email: '',
      cae: '',
      crc: '',
      nomeGerente: '',
      nomeResponsavel: '',
      contactoResponsavel: null,

      tipoSegmento: '',
      tipoProduto: '',
      indexed: false,
      tipoTarifa: '',
      contratacao: '',
      tipoContratacaoLuz: '',
      tipoContratacaoGas: '',

      controleQualidade: '',
      codigoRegistoCE: '',
      nomeRegistoCE: '',
      estado: NOSSA_ENERGIA_B2B_CONTRACT_STATUSES[0],
      motivoAnulacao: '',
      motivoAnulacaoOutras: '',

      agendamento: '',
      dataAssinatura: '',
      dataContrato: '',
      dataRegisto: '',
      dataAtivacaoCPE: '',
      dataBaixaCPE: '',
      dataAtivacaoCUI: '',
      dataBaixaCUI: '',

      moradaInstalacao: '',
      moradaFaturacao: '',

      faturaEletronica: null as boolean | null,
      emailFaturaEletronica: '',
      debitoDireto: null as boolean | null,
      iban: '',

      fidelizacao: '',
      go: '',
      consumo: '',
      antigaComercializadora: '',
      cpe: '',
      cui: '',
      potencia: null,
      escalao: null,
      cicloHorario: '',
      nivelTensao: '',

      campaignId: '',
      customCampaign: '',
    };
  }

  private buildCollapsedSections(value: boolean) {
    return {
      client: value,
      contract: value,
      status: value,
      billing: value,
      campaign: value,
      energy: value,
      attachments: value,
      observations: value,
      internalObservations: value,
    };
  }

  toggleSection(section: keyof typeof this.collapsedSections): void {
    this.collapsedSections[section] = !this.collapsedSections[section];
  }

  getStatusClass(status: NossaEnergiaB2BContractStatus): string {
    const classes: Record<NossaEnergiaB2BContractStatus, string> = {
      'Pedido de Contratação': 'status-call-request',
      'Pedido de Proposta': 'status-validation',
      'Pendente Docs': 'status-docs',
      'Documentos Enviados': 'status-docs-sent',
      'Não Conformidade': 'status-non-compliance',
      'Pendente Assinatura': 'status-signature',
      'Registo Plataforma Nossa Energia': 'status-rpe-access',
      Cancelado: 'status-cancelled',
      Ativo: 'status-active',
      'Parcialmente Baixa': 'status-partial-low',
      Baixa: 'status-low',
    };

    return classes[status];
  }

  canPreviewDocument(file: NossaEnergiaB2BContractDocument): boolean {
    return this.documentPreview.canPreview(file);
  }

  previewDocument(file: NossaEnergiaB2BContractDocument): void {
    if (!this.contract?.id) {
      return;
    }

    this.documentPreview
      .preview(file, () =>
        this.nossaEnergiaB2BContractService.downloadDocument(this.contract!.id, file),
      )
      .subscribe({
        error: () => this.showError('Não foi possível pré-visualizar o anexo.'),
      });
  }

  downloadDocument(file: NossaEnergiaB2BContractDocument): void {
    if (!this.fileAccess.canViewFile(file)) {
      this.showError('Não tem permissão para visualizar ficheiros de áudio.');
      return;
    }

    if (!this.contract?.id) {
      return;
    }

    this.nossaEnergiaB2BContractService.downloadDocument(this.contract.id, file).subscribe({
      next: (blob) => {
        const url = window.URL.createObjectURL(blob);
        const link = window.document.createElement('a');

        link.href = url;
        link.download = file.originalName || file.fileName;

        window.document.body.appendChild(link);
        link.click();
        window.document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
      },
      error: () => {
        this.showError('Não foi possível descarregar o anexo.');
      },
    });
  }

  formatBoolean(value: boolean | null | undefined): string {
    return value === true ? 'Sim' : value === false ? 'Não' : '-';
  }

  formatDate(date: string): string {
    return new Intl.DateTimeFormat('pt-PT', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(date));
  }

  formatDateOnly(value: string | null | undefined): string {
    if (!value) {
      return '-';
    }

    const normalized = value.slice(0, 10);
    const [year, month, day] = normalized.split('-');

    if (year && month && day) {
      return `${day}/${month}/${year}`;
    }

    return value;
  }

  canManageQualityControl(): boolean {
    return canManageQualityControlRole(this.auth.getCurrentUser()?.role);
  }

  getValue(value: string | number | null | undefined): string | number {
    return value || '-';
  }

  formatFileSize(bytes: number): string {
    if (bytes < 1024) {
      return `${bytes} B`;
    }

    if (bytes < 1024 * 1024) {
      return `${(bytes / 1024).toFixed(1)} KB`;
    }

    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }

  getFileIcon(mimetype: string): string {
    if (mimetype.startsWith('audio/')) {
      return '🎧';
    }

    if (mimetype.includes('pdf')) {
      return '📄';
    }

    if (mimetype.includes('word')) {
      return '📝';
    }

    if (mimetype.startsWith('image/')) {
      return '🖼️';
    }

    return '📎';
  }

  private showSuccess(message: string): void {
    this.successMessage = message;

    setTimeout(() => {
      if (this.successMessage === message) {
        this.successMessage = '';
      }
    }, 5000);
  }

  private showError(message: string): void {
    this.errorMessage = message;

    setTimeout(() => {
      if (this.errorMessage === message) {
        this.errorMessage = '';
      }
    }, 5000);
  }
}
