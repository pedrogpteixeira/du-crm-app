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
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, catchError, finalize, map, of, switchMap } from 'rxjs';

import { environment } from '../../../../environments/environment';

import { getContractEnergyValidationError } from '../../../core/utils/contract-energy-validation';
import { getContractFormValidationError } from '../../../core/utils/contract-field-formatting';
import { appendObservationHistory } from '../../../core/utils/observation-history';
import {
  canMutateContractByBusinessRule,
  isRequiredContractTeamMember,
} from '../../../core/utils/contract-mutation-access';

import {
  mergeContractActivitySocketPayload,
  mergeContractStateSocketPayload,
  preserveContractActivity,
} from '../../../core/models/contract-activity';
import { Auth } from '../../../core/services/auth';
import { UserService } from '../../../core/services/user';
import { FileAccessService } from '../../../core/services/file-access';
import { DocumentPreviewService } from '../../../core/services/document-preview';
import type { Campaign } from '../../../core/services/campaign';
import { PreferencesService } from '../../../core/services/preferences';
import { SocketService } from '../../../core/services/socket';
import {
  UpdateIberdrolaContractRequest,
  IBERDROLA_CONTRACT_STATUSES,
  IBERDROLA_GAS_LEVEL_SUGGESTIONS,
  IBERDROLA_POWER_SUGGESTIONS,
  IberdrolaCicloHorario,
  IberdrolaContractDetail as IberdrolaContractDetailModel,
  IberdrolaContractDocument,
  IberdrolaContractService,
  IberdrolaContractStatus,
  IberdrolaContratacao,
  IberdrolaNivelTensao,
  IberdrolaTipoContratacao,
  IberdrolaTipoProduto,
  IberdrolaTipoSegmento,
} from '../../../core/services/iberdrola-contract';

type CampaignSelectionMode = 'existing' | 'other';

import {
  CONTRACT_CANCELLATION_REASONS,
  ContractCancellationReasonUpdate,
  isCancellationReasonEditRequired,
  isContractCancellationReason,
  isContractCancellationState,
  mergeCancellationReasonIntoEditState,
} from '../../../core/constants/contract-cancellation-reasons';

interface EditableContractForm {
  nomeClienteEmpresa: string;
  nif: number | null;
  cartaoCidadao: string;
  telefone: number | null;
  email: string;
  cae: string;
  crc: string;

  tipoSegmento: IberdrolaTipoSegmento;
  tipoProduto: IberdrolaTipoProduto;
  indexed: boolean;
  contratacao: IberdrolaContratacao;

  tipoContratacaoLuz: IberdrolaTipoContratacao | '';

  tipoContratacaoGas: IberdrolaTipoContratacao | '';

  controleQualidade: string;
  codigoRegistoCE: string;
  nomeRegistoCE: string;

  estado: IberdrolaContractStatus;
  motivoAnulacao: string;
  motivoAnulacaoOutras: string;
  idVenda: string;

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
  PEL: boolean;
  PELPlus: boolean;
  MGI: boolean;
  debitoDireto: boolean | null;
  iban: string;

  antigaComercializadora: string;
  cpe: string;
  cui: string;
  potencia: string;
  escalao: string;

  cicloHorario: IberdrolaCicloHorario | '';

  nivelTensao: IberdrolaNivelTensao | '';

  campaignId: string;
  customCampaign: string;
}

interface SaveContractResult {
  contract: IberdrolaContractDetailModel;
  uploadFailed: boolean;
  uploadError: unknown;
}

interface AuthenticatedUserLike {
  id?: string;
  _id?: string;
  role?: string;
  name?: string;
  username?: string;
  teams?: Array<{ id?: string }>;
}

interface IberdrolaContractApiShape extends IberdrolaContractDetailModel {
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
  selector: 'app-iberdrola-contract-detail',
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
  templateUrl: './iberdrola-contract-detail.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './iberdrola-contract-detail.scss',
})
export class IberdrolaContractDetail implements OnInit {
  get canViewSupplyDates(): boolean {
    const user = this.auth.getCurrentUser();
    return canViewSupplyDates(user?.role, user?.id);
  }

  private readonly fileAccess = inject(FileAccessService);
  private readonly documentPreview = inject(DocumentPreviewService);
  readonly qualityControlBackofficeOptions = QUALITY_CONTROL_BACKOFFICE_OPTIONS;
  private readonly destroyRef = inject(DestroyRef);

  private readonly route = inject(ActivatedRoute);

  private readonly router = inject(Router);

  private readonly auth = inject(Auth);
  private readonly userService = inject(UserService);

  private readonly iberdrolaContractService = inject(IberdrolaContractService);

  private readonly preferencesService = inject(PreferencesService);

  private readonly socketService = inject(SocketService);

  private currentUserId = '';
  currentUserName = '';

  private suppressNextOwnSocketUpdate = false;

  private ownSocketSuppressionTimer: ReturnType<typeof setTimeout> | null = null;

  contract: IberdrolaContractDetailModel | null = null;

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

  readonly tipoSegmentoOptions: IberdrolaTipoSegmento[] = [
    'Residencial',
    'Empresarial',
    'Condomínios',
  ];

  readonly tipoProdutoOptions: IberdrolaTipoProduto[] = ['Luz', 'Luz + Gás', 'Gás'];

  readonly contratacaoOptions: IberdrolaContratacao[] = [
    'Contratação Digital',
    'Contratação Papel',
    'Contratação Tablet',
  ];

  readonly tipoContratacaoOptions: IberdrolaTipoContratacao[] = [
    'Mudança de Comercializadora',
    'Mudança de Comercializadora & AT',
    'Entrada Direta',
  ];

  readonly estadoOptions: readonly IberdrolaContractStatus[] = IBERDROLA_CONTRACT_STATUSES;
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
    const motivo = this.isEditing
      ? this.editForm.motivoAnulacao
      : this.contract?.motivoAnulacao;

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

  onContractCancellationReasonUpdated(
    update: ContractCancellationReasonUpdate,
  ): void {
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
    return requiresDataRegisto('iberdrola', estado);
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
      'iberdrola',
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

  readonly cicloHorarioOptions: IberdrolaCicloHorario[] = [
    'Simples',
    'Bi-Horário Diário',
    'Bi-Horário Semanal',
    'Tri-Horário Diário',
    'Tri-Horário Semanal',
    'Tetra-Horário',
  ];

  readonly nivelTensaoOptions: IberdrolaNivelTensao[] = ['Monofásico', 'Trifásico'];

  readonly powerSuggestions = IBERDROLA_POWER_SUGGESTIONS;

  readonly gasLevelSuggestions = IBERDROLA_GAS_LEVEL_SUGGESTIONS;

  readonly antigaComercializadoraSuggestions = ANTIGA_COMERCIALIZADORA_SUGGESTIONS;

  get canMutateContract(): boolean {
    return (
      !!this.contract &&
      canMutateContractByBusinessRule(this.contract.estado, this.isRequiredTeamMember)
    );
  }

  get canDeleteContract(): boolean {
    return hasSuperAdminContractDeleteAccess(this.auth.getCurrentUser());
  }

  get canDuplicateContract(): boolean {
    return !!this.contract && isContractDuplicateAllowed(this.contract.estado);
  }

  get canEditContract(): boolean {
    return (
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
    return hasInternalObservationsAccess(this.auth.getCurrentUser());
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
      .listenIberdrolaContractUpdated()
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

    this.iberdrolaContractService
      .getIberdrolaContractById(contractId)
      .pipe(
        finalize(() => {
          this.isLoading = false;
        }),
      )
      .subscribe({
        next: (contract) => {
          if (!this.hasContractAccess(contract)) {
            this.contract = null;

            this.showError('Não tem permissão para aceder a este contrato.');

            this.router.navigateByUrl('/error', {
              replaceUrl: true,
            });

            return;
          }

          this.campaigns = contract.campaigns ?? [];

          const normalizedContract = this.normalizeContractResponse(contract);

          this.contract = normalizedContract;

          this.initializeEditForm(normalizedContract);
        },

        error: () => {
          this.showError('Não foi possível carregar o contrato Iberdrola.');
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

    this.iberdrolaContractService
      .updateIberdrolaContract(this.contractId, payload)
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
    if (!this.isDeletingContract) {
      this.showDeleteContractConfirm = false;
    }
  }

  confirmDeleteContract(): void {
    if (!this.canDeleteContract || !this.contractId || this.isDeletingContract) {
      return;
    }
    this.isDeletingContract = true;
    this.iberdrolaContractService.deleteContract(this.contractId)
      .pipe(finalize(() => (this.isDeletingContract = false)))
      .subscribe({
        next: () => {
          this.showDeleteContractConfirm = false;
          this.router.navigate(['/home/contracts', 'iberdrola']);
        },
        error: (error) => this.showError(
          error?.error?.message || 'Não foi possível eliminar o contrato.',
        ),
      });
  }

  duplicateContract(): void {
    if (!this.contract) {
      return;
    }

    storeContractDuplicateDraft('iberdrola', this.contract);
    const route = getContractCreateRouteByProvider('iberdrola');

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

    this.internalObservationDraft = '';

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

    this.internalObservationDraft = '';

    this.selectedFiles = [];

    this.isEditing = false;

    this.errorMessage = '';
    this.successMessage = '';
  }

  onTipoProdutoChange(): void {
    if (!this.shouldShowLuzFields()) {
      this.clearElectricityFields();
      this.editForm.PEL = false;
      this.editForm.PELPlus = false;
    }

    if (!this.shouldShowGasFields()) {
      this.clearGasFields();
      this.editForm.MGI = false;
    }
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

  onPelChanged(enabled: boolean): void {
    if (!this.shouldShowLuzFields()) {
      this.editForm.PEL = false;
      return;
    }

    this.editForm.PEL = enabled;

    if (enabled) {
      this.editForm.PELPlus = false;
    }
  }

  onPelPlusChanged(enabled: boolean): void {
    if (!this.shouldShowLuzFields()) {
      this.editForm.PELPlus = false;
      return;
    }

    this.editForm.PELPlus = enabled;

    if (enabled) {
      this.editForm.PEL = false;
    }
  }

  saveChanges(): void {
    const limited = this.editingAssignmentOnly;
    if (!this.contract || !this.contractId || this.isSaving || (!limited && !this.canEditContract)) return;
    const userId = this.assignee()?.change();
    const payload: UpdateIberdrolaContractRequest = limited ? {} : this.buildPatchPayload();
    if (!limited && (!userId || Object.keys(payload).length)) {
      if (!this.validateCancellationReasonRequirement()) {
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

      if (!this.editForm.nomeClienteEmpresa.trim()) {
        this.showError('O nome do cliente é obrigatório.');

        return;
      }

      if (!this.editForm.nif) {
        this.showError('O NIF é obrigatório.');

        return;
      }

      if (!/^\d{9}$/.test(String(this.editForm.telefone ?? ''))) {
        this.showError('O telefone deve ter exatamente 9 dígitos.');
        return;
      }

      if (!this.shouldShowLuzFields() && (this.editForm.PEL || this.editForm.PELPlus)) {
        this.showError('PEL e PEL Plus só podem ser utilizados em produtos com Luz.');
        return;
      }

      if (!this.shouldShowGasFields() && this.editForm.MGI) {
        this.showError('MGI só pode ser utilizado em produtos com Gás.');
        return;
      }

      if (this.editForm.PEL && this.editForm.PELPlus) {
        this.showError('PEL e PEL Plus não podem estar ativos em simultâneo.');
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

      if (this.editForm.email.trim() && !this.isValidEmail(this.editForm.email)) {
        this.showError('Indica um email válido.');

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

    const updateRequest: Observable<IberdrolaContractDetailModel> = hasContractChanges
      ? this.iberdrolaContractService.updateIberdrolaContract(this.contractId, payload)
      : of(this.contract);

    updateRequest
      .pipe(
        switchMap((updatedContract): Observable<SaveContractResult> => {
          if (!hasFiles) {
            return of<SaveContractResult>({
              contract: updatedContract,
              uploadFailed: false,
              uploadError: null,
            });
          }

          return this.iberdrolaContractService
            .uploadAttachments(this.contractId, this.selectedFiles)
            .pipe(
              map((contract): SaveContractResult => ({
                contract,
                uploadFailed: false,
                uploadError: null,
              })),
              catchError((uploadError: unknown) =>
                this.iberdrolaContractService.getIberdrolaContractById(this.contractId).pipe(
                  map((contract): SaveContractResult => ({
                    contract,
                    uploadFailed: true,
                    uploadError,
                  })),
                  catchError(() =>
                    of<SaveContractResult>({
                      contract: updatedContract,
                      uploadFailed: true,
                      uploadError,
                    }),
                  ),
                ),
              ),
            );
        }),
        finalize(() => {
          this.isSaving = false;
        }),
      )
      .subscribe({
        next: ({ contract: updatedContract, uploadFailed, uploadError }: SaveContractResult) => {
          this.assignee()?.reset();
          const normalizedContract = this.normalizeContractResponse(updatedContract);

          this.contract = normalizedContract;

          this.initializeEditForm(normalizedContract);

          this.observationDraft = '';
          this.internalObservationDraft = '';

          if (uploadFailed) {
            this.isEditing = true;

            this.showError(
              (
                uploadError as {
                  error?: {
                    message?: string;
                  };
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

        error: (error: HttpErrorResponse) => {
          this.clearOwnSocketSuppression();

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
              'Não foi possível atualizar o contrato Iberdrola.',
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
      'iberdrola',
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
      !requiresDataRegisto('iberdrola', this.editForm.estado) ||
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

  deleteAttachment(document: IberdrolaContractDocument): void {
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

    this.iberdrolaContractService
      .deleteAttachment(this.contractId, document.fileName)
      .pipe(
        finalize(() => {
          this.deletingAttachmentFileNames.delete(document.fileName);

          this.deletingAttachmentFileNames = new Set(this.deletingAttachmentFileNames);
        }),
      )
      .subscribe({
        next: (updatedContract) => {
          this.contract = this.normalizeContractResponse(updatedContract);

          this.showSuccess(`O ficheiro "${document.originalName}" foi removido com sucesso.`);
        },

        error: (error: HttpErrorResponse) => {
          this.clearOwnSocketSuppression();

          this.contract = previousContract;

          this.showError(
            error?.error?.message ||
              `Não foi possível remover o ficheiro "${document.originalName}".`,
          );
        },
      });
  }

  isDeletingAttachment(document: IberdrolaContractDocument): boolean {
    return this.deletingAttachmentFileNames.has(document.fileName);
  }

  canPreviewDocument(file: IberdrolaContractDocument): boolean {
    return this.documentPreview.canPreview(file);
  }

  previewDocument(file: IberdrolaContractDocument): void {
    if (!this.contract?.id) {
      return;
    }

    this.documentPreview
      .preview(file, () => this.iberdrolaContractService.downloadDocument(this.contract!.id, file))
      .subscribe({
        error: () => this.showError('Não foi possível pré-visualizar o anexo.'),
      });
  }

  downloadDocument(file: IberdrolaContractDocument): void {
    if (!this.fileAccess.canViewFile(file)) {
      this.showError('Não tem permissão para visualizar ficheiros de áudio.');
      return;
    }

    if (!this.contract?.id) {
      return;
    }

    this.iberdrolaContractService.downloadDocument(this.contract.id, file).subscribe({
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

  toggleSection(section: keyof typeof this.collapsedSections): void {
    this.collapsedSections[section] = !this.collapsedSections[section];
  }

  getStatusClass(status: IberdrolaContractStatus): string {
    const classes: Record<IberdrolaContractStatus, string> = {
      'Pedido de Contratação': 'status-contract-request',
      'Pedido de Simulação': 'status-simulation',
      'Pendente Validação Comercial': 'status-commercial-validation',
      'Pedido SMS (RGPD)': 'status-rgpd',
      'Pedido VTV': 'status-vtv',
      'Pendente SMS "Cond Contratuais"': 'status-contractual-sms',
      'Não Conformidade': 'status-non-compliance',
      'Pendente Docs': 'status-docs',
      'Documentos Enviados': 'status-docs-sent',
      BackOffice: 'status-backoffice',
      Controle: 'status-control',
      'Pedido de Fornecimento': 'status-supply-request',
      'Em fornecimento': 'status-supply',
      Ativo: 'status-active',
      'Parcialmente Baixa': 'status-partial-low',
      Cancelado: 'status-cancelled',
      Baixa: 'status-low',
    };

    return classes[status];
  }

  formatBoolean(value: boolean | null | undefined): string {
    return value === true ? 'Sim' : value === false ? 'Não' : '-';
  }

  formatDateTime(value: string | null | undefined): string {
    if (!value) {
      return '—';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return value;
    }

    return new Intl.DateTimeFormat('pt-PT', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }

  formatDateOnly(value: string | null | undefined): string {
    if (!value) {
      return '—';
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
    if (value === null || value === undefined || value === '') {
      return '—';
    }

    return value;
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

    this.iberdrolaContractService.getIberdrolaContractById(this.contractId).subscribe({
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
    const observationDraft = this.observationDraft;

    const internalObservationDraft = this.internalObservationDraft;

    const selectedFiles = [...this.selectedFiles];

    this.iberdrolaContractService.getIberdrolaContractById(this.contractId).subscribe({
      next: (latestContract) => {
        const normalizedContract = this.normalizeContractResponse(latestContract);

        const result = this.mergeExternalContract(normalizedContract);

        this.contract = normalizedContract;

        this.observationDraft = observationDraft;

        this.internalObservationDraft = internalObservationDraft;

        this.selectedFiles = selectedFiles;

        if (result.conflicts > 0) {
          this.socketMessage =
            `Este contrato foi atualizado por outro utilizador às ${currentTime}. ` +
            `${result.updated} campo(s) não alterado(s) por si foram atualizados automaticamente. ` +
            `${result.conflicts} campo(s) que também estava a editar foram preservados com os seus valores. ` +
            'Ao guardar, os seus valores nesses campos irão prevalecer.';

          return;
        }

        this.socketMessage =
          `Este contrato foi atualizado por outro utilizador às ${currentTime}. ` +
          `${result.updated} campo(s) foram sincronizados automaticamente sem perder os seus rascunhos nem os ficheiros selecionados.`;
      },

      error: () => {
        this.socketMessage =
          `Este contrato foi atualizado por outro utilizador às ${currentTime}, ` +
          'mas não foi possível sincronizar os dados automaticamente. Atualize a página antes de guardar.';
      },
    });
  }

  private mergeExternalContract(latestContract: IberdrolaContractDetailModel): {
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

    return {
      updated,
      conflicts,
    };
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

  private hasContractAccess(contract: IberdrolaContractDetailModel): boolean {
    if (this.isSuperAdmin) {
      return true;
    }

    return contract.isFollower === true;
  }

  private normalizeContractResponse(
    contract: IberdrolaContractDetailModel,
  ): IberdrolaContractDetailModel {
    contract = preserveContractActivity(contract, this.contract);

    const apiContract = contract as IberdrolaContractApiShape;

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

  private initializeEditForm(contract: IberdrolaContractDetailModel): void {
    const state = this.buildEditableState(contract);

    this.editForm = structuredClone(state.form);

    this.originalEditForm = structuredClone(state.form);

    this.campaignSelectionMode = state.campaignMode;

    this.originalCampaignSelectionMode = state.campaignMode;
  }

  private buildEditableState(contract: IberdrolaContractDetailModel): {
    form: EditableContractForm;
    campaignMode: CampaignSelectionMode;
  } {
    const resolvedCampaign = this.resolveCampaignSelection(contract.campaign);

    return {
      campaignMode: resolvedCampaign.mode,

      form: {
        nomeClienteEmpresa: contract.nomeClienteEmpresa ?? '',

        nif: contract.nif ?? null,

        cartaoCidadao: contract.cartaoCidadao ?? '',

        telefone: contract.telefone ?? null,

        email: contract.email ?? '',

        cae: contract.cae ?? '',

        crc: contract.crc ?? '',

        tipoSegmento: contract.tipoSegmento,

        tipoProduto: contract.tipoProduto,
        indexed: contract.indexed === true,

        contratacao: contract.contratacao,

        tipoContratacaoLuz: contract.tipoContratacaoLuz ?? '',

        tipoContratacaoGas: contract.tipoContratacaoGas ?? '',

        controleQualidade: contract.controleQualidade ?? '',

        codigoRegistoCE: contract.codigoRegistoCE ?? '',

        nomeRegistoCE: contract.nomeRegistoCE ?? '',

        estado: contract.estado,
        motivoAnulacao: contract.motivoAnulacao ?? '',
        motivoAnulacaoOutras: contract.motivoAnulacaoOutras ?? '',

        idVenda: contract.idVenda ?? '',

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

        PEL:
          (contract.tipoProduto === 'Luz' || contract.tipoProduto === 'Luz + Gás') &&
          (contract.PEL ?? false),

        PELPlus:
          (contract.tipoProduto === 'Luz' || contract.tipoProduto === 'Luz + Gás') &&
          (contract.PELPlus ?? false),

        MGI:
          (contract.tipoProduto === 'Gás' || contract.tipoProduto === 'Luz + Gás') &&
          (contract.MGI ?? false),

        debitoDireto: typeof contract.debitoDireto === 'boolean' ? contract.debitoDireto : null,

        iban: contract.iban ?? '',

        antigaComercializadora: contract.antigaComercializadora ?? '',

        cpe: contract.cpe?.trim() || DEFAULT_CPE_PREFIX,

        cui: contract.cui?.trim() || DEFAULT_CUI_PREFIX,

        potencia: contract.potencia ?? '',

        escalao: contract.escalao ?? '',

        cicloHorario: contract.cicloHorario ?? '',

        nivelTensao: contract.nivelTensao ?? '',

        campaignId: resolvedCampaign.campaignId,

        customCampaign: resolvedCampaign.customCampaign,
      },
    };
  }

  private resolveCampaignSelection(campaign: IberdrolaContractDetailModel['campaign']): {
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

  private buildPatchPayload(): UpdateIberdrolaContractRequest {
    const payload: UpdateIberdrolaContractRequest = {};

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
      'cartaoCidadao',
      this.editForm.cartaoCidadao,
      this.originalEditForm.cartaoCidadao,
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
      'idVenda',
      this.editForm.idVenda,
      this.originalEditForm.idVenda,
    );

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

    this.assignChangedValue(payload, 'PEL', this.editForm.PEL, this.originalEditForm.PEL);

    this.assignChangedValue(
      payload,
      'PELPlus',
      this.editForm.PELPlus,
      this.originalEditForm.PELPlus,
    );

    this.assignChangedValue(payload, 'MGI', this.editForm.MGI, this.originalEditForm.MGI);

    this.assignChangedValue(
      payload,
      'debitoDireto',
      this.editForm.debitoDireto ?? undefined,
      this.originalEditForm.debitoDireto ?? undefined,
    );

    this.assignChangedValue(payload, 'iban', this.editForm.iban, this.originalEditForm.iban);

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

  private assignChangedValue(
    payload: UpdateIberdrolaContractRequest,
    key: keyof UpdateIberdrolaContractRequest,
    currentValue: unknown,
    originalValue: unknown,
  ): void {
    const normalizedCurrent = this.normalizeValue(currentValue);

    const normalizedOriginal = this.normalizeValue(originalValue);

    if (JSON.stringify(normalizedCurrent) !== JSON.stringify(normalizedOriginal)) {
      (payload as unknown as Record<string, unknown>)[key] = normalizedCurrent;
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

  private clearElectricityFields(): void {
    this.editForm.tipoContratacaoLuz = '';

    this.editForm.cpe = '';
    this.editForm.potencia = '';
    this.editForm.cicloHorario = '';
    this.editForm.nivelTensao = '';

    this.editForm.dataAtivacaoCPE = '';

    this.editForm.dataBaixaCPE = '';
  }

  private clearGasFields(): void {
    this.editForm.tipoContratacaoGas = '';

    this.editForm.cui = '';
    this.editForm.escalao = '';

    this.editForm.dataAtivacaoCUI = '';

    this.editForm.dataBaixaCUI = '';
  }

  private toDateInput(value: string | null | undefined): string {
    if (!value) {
      return '';
    }

    return value.slice(0, 10);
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
      cartaoCidadao: '',
      telefone: null,
      email: '',
      cae: '',
      crc: '',

      tipoSegmento: 'Residencial',

      tipoProduto: 'Luz + Gás',
      indexed: false,

      contratacao: 'Contratação Digital',

      tipoContratacaoLuz: '',
      tipoContratacaoGas: '',

      controleQualidade: '',
      codigoRegistoCE: '',
      nomeRegistoCE: '',

      estado: 'Pedido de Contratação',
      motivoAnulacao: '',
      motivoAnulacaoOutras: '',

      idVenda: '',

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
      PEL: false,
      PELPlus: false,
      MGI: false,
      debitoDireto: null as boolean | null,
      iban: '',

      antigaComercializadora: '',
      cpe: '',
      cui: '',
      potencia: '',
      escalao: '',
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
      dates: value,
      billing: value,
      campaign: value,
      energy: value,
      attachments: value,
      observations: value,
      internalObservations: value,
    };
  }

  private getFileKey(file: File): string {
    return `${file.name}-${file.size}-${file.lastModified}`;
  }

  private isValidEmail(value: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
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
