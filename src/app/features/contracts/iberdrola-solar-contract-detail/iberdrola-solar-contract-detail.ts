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
  getDataAtivacaoBackendMessage,
  getSimpleActivationDateValidation,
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
import { Campaign, CampaignService } from '../../../core/services/campaign';
import {
  IBERDROLA_SOLAR_CONTRACT_STATUSES,
  IBERDROLA_SOLAR_PAYMENT_METHODS,
  IberdrolaSolarContract,
  IberdrolaSolarContractDocument,
  IberdrolaSolarContractService,
  IberdrolaSolarContractStatus,
  IberdrolaSolarContratacao,
  IberdrolaSolarMetodoPagamento,
  IberdrolaSolarTipoProduto,
  IberdrolaSolarTipoSegmento,
  UpdateIberdrolaSolarContractRequest,
} from '../../../core/services/iberdrola-solar-contract';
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

interface EditableContractForm {
  nomeClienteEmpresa: string;
  nif: number | null;
  telefone: number | null;
  email: string;
  cae: string;
  crc: string;

  tipoSegmento: IberdrolaSolarTipoSegmento;
  tipoProduto: IberdrolaSolarTipoProduto;
  contratacao: IberdrolaSolarContratacao;
  numeroLead: string;
  offer: string;

  controleQualidade: string;
  codigoRegistoCE: string;
  nomeRegistoCE: string;
  estado: IberdrolaSolarContractStatus;
  motivoAnulacao: string;
  motivoAnulacaoOutras: string;

  agendamento: string;
  dataAssinatura: string;
  dataContrato: string;
  dataRegisto: string;
  dataInstalacao: string;
  dataAtivacao: string;
  dataBaixa: string;

  moradaInstalacao: string;
  moradaFaturacao: string;

  faturaEletronica: boolean | null;
  emailFaturaEletronica: string;
  debitoDireto: boolean | null;
  nib: string;

  microinversor: boolean;
  baterias: boolean;
  numeroPaineisSolares: number;
  metodoPagamento: IberdrolaSolarMetodoPagamento;
}

interface IberdrolaSolarContractApiShape extends IberdrolaSolarContract {
  campanha?: string | null;
}

interface AuthenticatedUserLike {
  id?: string;
  _id?: string;
  role?: string;
  name?: string;
  username?: string;
  teams?: Array<{ id?: string }>;
}
import { appendObservationHistory } from '../../../core/utils/observation-history';
import {
  canMutateContractByBusinessRule,
  isRequiredContractTeamMember,
} from '../../../core/utils/contract-mutation-access';
import { ContractActivityPanel } from '../../../shared/components/contract-activity-panel/contract-activity-panel';
import { ObservationsThread } from '../../../shared/components/observations-thread/observations-thread';

import { getContractFormValidationError } from '../../../core/utils/contract-field-formatting';
import { resolveContractRegistrationFromUser } from '../../../core/utils/contract-registration';
import { VisibleAttachmentsPipe } from '../../../shared/pipes/visible-attachments.pipe';
import { EditableSelectCombobox } from '../../../shared/components/editable-select-combobox/editable-select-combobox';
import { ContractFieldMaskDirective } from '../../../shared/directives/contract-field-mask.directive';
import { FileDropzone } from '../../../shared/components/file-dropzone/file-dropzone';
import { canAccessInternalObservations as hasInternalObservationsAccess } from '../../../core/utils/internal-observations-access';

import { hasSuperAdminContractDeleteAccess } from '../../../core/utils/contract-delete-access';
import { ContractDeleteConfirmModal } from '../../../shared/components/contract-delete-confirm-modal/contract-delete-confirm-modal';


@Component({
  selector: 'app-iberdrola-solar-contract-detail',
  imports: [AttachmentRenameButton, 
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
  templateUrl: './iberdrola-solar-contract-detail.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './iberdrola-solar-contract-detail.scss',
})
export class IberdrolaSolarContractDetail implements OnInit {
  readonly qualityControlBackofficeOptions = QUALITY_CONTROL_BACKOFFICE_OPTIONS;
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(Auth);
  private readonly userService = inject(UserService);
  private readonly fileAccess = inject(FileAccessService);
  private readonly documentPreview = inject(DocumentPreviewService);
  private readonly campaignService = inject(CampaignService);
  private readonly iberdrolaSolarContractService = inject(IberdrolaSolarContractService);
  private readonly preferencesService = inject(PreferencesService);
  private readonly socketService = inject(SocketService);
  private readonly destroyRef = inject(DestroyRef);

  private currentUserId = '';
  currentUserName = '';
  private suppressNextOwnSocketUpdate = false;
  private ownSocketSuppressionTimer: ReturnType<typeof setTimeout> | null = null;

  contract: IberdrolaSolarContract | null = null;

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

  collapsedSections = this.buildCollapsedSections(false);

  isLoading = false;
  isSaving = false;
  isEditing = false;
  isSuperAdmin = false;
  isRequiredTeamMember = false;
  private readonly toast = inject(ToastService);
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

  readonly tipoSegmentoOptions: IberdrolaSolarTipoSegmento[] = ['Residencial', 'Empresarial'];

  readonly tipoProdutoOptions: IberdrolaSolarTipoProduto[] = ['Painéis Solares'];

  readonly contratacaoOptions: IberdrolaSolarContratacao[] = [
    'Contratação Papel',
    'Contratação Digital',
  ];

  readonly estadoOptions = IBERDROLA_SOLAR_CONTRACT_STATUSES;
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
    return requiresDataRegisto('iberdrola-solar', estado);
  }

  get isDataRegistoMissing(): boolean {
    const dataRegisto = this.isEditing ? this.editForm.dataRegisto : this.contract?.dataRegisto;
    return this.isDataRegistoRequired && !hasDataRegistoValue(dataRegisto);
  }

  get activationDateValidation() {
    const estado = this.isEditing ? this.editForm.estado : this.contract?.estado;
    const dataAtivacao = this.isEditing ? this.editForm.dataAtivacao : this.contract?.dataAtivacao;

    return getSimpleActivationDateValidation(estado, dataAtivacao);
  }

  get isDataAtivacaoRequired(): boolean {
    return this.activationDateValidation.required;
  }

  get isDataAtivacaoMissing(): boolean {
    return this.activationDateValidation.missing;
  }

  get isDataAtivacaoInvalid(): boolean {
    return (
      this.activationDateValidation.missing ||
      (this.dataAtivacaoBackendInvalid && !this.activationDateValidation.valid)
    );
  }

  readonly paymentMethodOptions: readonly IberdrolaSolarMetodoPagamento[] =
    IBERDROLA_SOLAR_PAYMENT_METHODS;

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
        this.loadContract(this.contractId, true, true);
      }
    });

    this.socketService
      .listenIberdrolaSolarContractUpdated()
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

        this.loadContract(this.contractId, false);
      });
  }

  loadContract(contractId: string, showLoading = true, loadCampaignOptions = false): void {
    if (!contractId) {
      this.showError('Contrato inválido.');
      return;
    }

    if (showLoading) {
      this.isLoading = true;
    }

    this.errorMessage = '';

    this.iberdrolaSolarContractService
      .getById(contractId)
      .pipe(
        finalize(() => {
          if (showLoading) {
            this.isLoading = false;
          }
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

          const normalizedContract = this.normalizeContractResponse(contract);

          this.contract = normalizedContract;

          this.initializeEditForm(normalizedContract);

          if (loadCampaignOptions) {
            this.loadCampaigns(normalizedContract.companyId);
          }
        },
        error: () => {
          this.showError('Não foi possível carregar o contrato Iberdrola Solar.');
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

    this.iberdrolaSolarContractService
      .update(this.contractId, payload)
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
    this.iberdrolaSolarContractService.deleteContract(this.contractId)
      .pipe(finalize(() => (this.isDeletingContract = false)))
      .subscribe({
        next: () => {
          this.showDeleteContractConfirm = false;
          this.router.navigate(['/home/contracts', 'iberdrola-solar']);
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

    storeContractDuplicateDraft('iberdrola-solar', this.contract);
    const route = getContractCreateRouteByProvider('iberdrola-solar');

    if (route) {
      void this.router.navigate(route);
    }
  }

  startEditing(): void {
    if (!this.canEditContract || !this.contract) {
      return;
    }

    this.initializeEditForm(this.contract);
    this.selectedFiles = [];
    this.isEditing = true;
    this.syncRegistrationFromAssignedUser();
    this.errorMessage = '';
    this.successMessage = '';
  }

  private syncRegistrationFromAssignedUser(): void {
    const assignedUserId = this.contract?.user?.id;

    if (!assignedUserId) {
      return;
    }

    const applyRegistration = (users: ReturnType<UserService['getAssignableUsersSnapshot']>): void => {
      if (!this.isEditing || this.contract?.user?.id !== assignedUserId) {
        return;
      }

      const assignedUser = users.find((user) => user.id === assignedUserId);

      if (!assignedUser) {
        return;
      }

      const registration = resolveContractRegistrationFromUser(assignedUser);
      this.editForm.codigoRegistoCE = registration.codigoRegistoCE;
      this.editForm.nomeRegistoCE = registration.nomeRegistoCE;
    };

    const cachedUsers = this.userService.getAssignableUsersSnapshot();

    if (cachedUsers.some((user) => user.id === assignedUserId)) {
      applyRegistration(cachedUsers);
      return;
    }

    this.userService.getAssignableUsers().subscribe({
      next: applyRegistration,
      error: () => undefined,
    });
  }

  cancelEditing(): void {
    if (this.contract) {
      this.initializeEditForm(this.contract);
    }

    this.observationDraft = '';
    this.internalObservationDraft = '';
    this.selectedFiles = [];
    this.isEditing = false;
    this.errorMessage = '';
    this.successMessage = '';
  }

  onPhoneInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const digits = input.value.replace(/\D/g, '').slice(0, 9);

    input.value = digits;
    this.editForm.telefone = digits ? Number(digits) : null;
  }

  saveChanges(): void {
    if (!this.canEditContract || !this.contract || !this.contractId) {
      return;
    }

    if (!this.validateCancellationReasonRequirement()) {
      return;
    }

    if (!this.validateDataRegistoRequirement()) {
      return;
    }

    if (!this.validateActivationDateRequirement()) {
      return;
    }

    if (!/^\d{9}$/.test(String(this.editForm.telefone ?? ''))) {
      this.showError('O telefone deve ter exatamente 9 dígitos.');
      return;
    }

    const numeroPaineis = Number(this.editForm.numeroPaineisSolares);

    if (!Number.isFinite(numeroPaineis) || !Number.isInteger(numeroPaineis) || numeroPaineis < 1) {
      this.showError(
        'O número de painéis solares deve ser um número inteiro igual ou superior a 1.',
      );
      return;
    }

    if (!this.editForm.metodoPagamento) {
      this.showError('O método de pagamento é obrigatório.');
      return;
    }

    const fieldValidationError = getContractFormValidationError(
      this.editForm as unknown as Record<string, unknown>,
    {
        requireCommercialChoices: true, originalElectronicInvoice: this.originalEditForm },
    );

    if (fieldValidationError) {
      this.showError(fieldValidationError);
      return;
    }

    const payload = this.buildPatchPayload();
    const hasContractChanges = Object.keys(payload).length > 0;
    const hasFiles = this.selectedFiles.length > 0;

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
      ? this.iberdrolaSolarContractService.update(this.contractId, payload)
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

          return this.iberdrolaSolarContractService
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
          const contractWithAssignment = preserveContractAssignmentContext(
            updatedContract,
            this.contract,
          );

          const normalizedContract = this.normalizeContractResponse(contractWithAssignment);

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
              : 'Contrato Iberdrola Solar atualizado com sucesso.',
          );
        },
        error: (error) => {
          this.clearOwnSocketSuppression();

          if (isDataAtivacaoRequiredError(error)) {
            this.dataAtivacaoBackendInvalid = true;
            this.showError(
              getDataAtivacaoBackendMessage(error) ||
                this.activationDateValidation.message ||
                'A Data de Ativação é obrigatória ao alterar o estado para Ativo.',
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
              'Não foi possível atualizar o contrato Iberdrola Solar.',
          );
        },
      });
  }

  private validateActivationDateRequirement(): boolean {
    const validation = getSimpleActivationDateValidation(
      this.editForm.estado,
      this.editForm.dataAtivacao,
    );

    this.dataAtivacaoBackendInvalid = !validation.valid;

    if (validation.valid) {
      return true;
    }

    this.showError(validation.message || 'A Data de Ativação é obrigatória para este estado.');
    return false;
  }

  private validateDataRegistoRequirement(): boolean {
    if (
      !requiresDataRegisto('iberdrola-solar', this.editForm.estado) ||
      hasDataRegistoValue(this.editForm.dataRegisto)
    ) {
      return true;
    }

    this.showError(DATA_REGISTO_REQUIRED_MESSAGE);
    return false;
  }

  onFilesSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files: File[] = input.files ? Array.from(input.files) : [];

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

  deleteAttachment(document: IberdrolaSolarContractDocument): void {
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
      documentos: (previousContract.documentos ?? []).filter(
        (existingDocument) => existingDocument.fileName !== document.fileName,
      ),
    };

    this.errorMessage = '';
    this.successMessage = '';
    this.prepareOwnSocketSuppression();

    this.iberdrolaSolarContractService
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
              `Não foi possível remover o ficheiro "${document.originalName}".`,
          );
        },
      });
  }

  isDeletingAttachment(document: IberdrolaSolarContractDocument): boolean {
    return this.deletingAttachmentFileNames.has(document.fileName);
  }

  canPreviewDocument(document: IberdrolaSolarContractDocument): boolean {
    return this.documentPreview.canPreview(document);
  }

  previewDocument(document: IberdrolaSolarContractDocument): void {
    if (!this.contract?.id) {
      return;
    }

    this.documentPreview
      .preview(document, () =>
        this.iberdrolaSolarContractService.downloadAttachment(this.contract!.id, document.fileName),
      )
      .subscribe({
        error: () => this.showError('Não foi possível pré-visualizar o anexo.'),
      });
  }

  downloadDocument(document: IberdrolaSolarContractDocument): void {
    if (!this.fileAccess.canViewFile(document)) {
      this.showError('Não tem permissão para visualizar ficheiros de áudio.');
      return;
    }

    if (!this.contract?.id || !document.fileName) {
      return;
    }

    this.iberdrolaSolarContractService
      .downloadAttachment(this.contract.id, document.fileName)
      .subscribe({
        next: (blob) => {
          const url = window.URL.createObjectURL(blob);
          const link = window.document.createElement('a');

          link.href = url;
          link.download = document.originalName || document.fileName;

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

  getStatusClass(status: IberdrolaSolarContractStatus): string {
    const classes: Record<IberdrolaSolarContractStatus, string> = {
      'Pedido de Proposta': 'status-proposal-request',
      'Proposta Enviada': 'status-proposal-sent',
      'Pendente Docs': 'status-docs',
      'Documentos Enviados': 'status-docs-sent',
      'Em instalação': 'status-installation',
      Cancelado: 'status-cancelled',
      Ativo: 'status-active',
    };

    return classes[status];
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
    return value === null || value === undefined || value === '' ? '-' : value;
  }

  formatFileSize(bytes: number | undefined): string {
    const size = bytes ?? 0;

    if (size < 1024) {
      return `${size} B`;
    }

    if (size < 1024 * 1024) {
      return `${(size / 1024).toFixed(1)} KB`;
    }

    return `${(size / 1024 / 1024).toFixed(1)} MB`;
  }

  getFileIcon(mimetype: string | undefined): string {
    const type = mimetype ?? '';

    if (type.startsWith('audio/')) {
      return '🎧';
    }

    if (type.includes('pdf')) {
      return '📄';
    }

    if (type.includes('word')) {
      return '📝';
    }

    if (type.startsWith('image/')) {
      return '🖼️';
    }

    return '📎';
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

  private loadCampaigns(companyId: string): void {
    this.campaignService
      .getCampaignsByCompanyId(companyId)
      .pipe(
        map((campaigns) => {
          const assignedCampaign = this.contract?.campaign;

          const assignedId = assignedCampaign?.id ?? '';

          const assignedName = this.normalizeCampaignName(assignedCampaign?.name ?? '');

          return campaigns.filter((campaign) => {
            const isAssignedById = Boolean(assignedId && campaign.id === assignedId);

            const isAssignedByName = Boolean(
              assignedName && this.normalizeCampaignName(campaign.name) === assignedName,
            );

            return campaign.active || isAssignedById || isAssignedByName;
          });
        }),
      )
      .subscribe({
        next: (campaigns) => {
          this.campaigns = campaigns;

          if (this.contract && !this.isEditing) {
            this.contract = this.normalizeContractResponse(this.contract);

            this.initializeEditForm(this.contract);
          }
        },

        error: () => {
          this.showError('Não foi possível carregar as campanhas.');
        },
      });
  }

  private normalizeContractResponse(contract: IberdrolaSolarContract): IberdrolaSolarContract {
    contract = preserveContractActivity(contract, this.contract);

    const apiContract = contract as IberdrolaSolarContractApiShape;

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

    return {
      ...contract,
      campaign: {
        id: rawCampaign,
        name: matchedCampaign?.name ?? contract.campaign?.name ?? rawCampaign,
      },
    };
  }

  private resolveCampaignSelection(campaign: IberdrolaSolarContract['campaign']): {
    mode: 'existing' | 'other';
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
      customCampaign: campaign.name.trim(),
    };
  }

  private normalizeCampaignName(value: string): string {
    return value
      .trim()
      .toLocaleLowerCase('pt-PT')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  private hasContractAccess(contract: IberdrolaSolarContract): boolean {
    if (this.isSuperAdmin) {
      return true;
    }

    return (contract.followers ?? []).some((follower) => {
      const followerId = typeof follower === 'string' ? follower : (follower.id ?? '');

      return followerId === this.currentUserId;
    });
  }

  private refreshContractActivity(): void {
    if (!this.contract || !this.contractId) {
      return;
    }

    this.iberdrolaSolarContractService.getById(this.contractId).subscribe({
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

    this.iberdrolaSolarContractService.getById(this.contractId).subscribe({
      next: (latestContract) => {
        const normalizedContract = this.normalizeContractResponse(latestContract);

        const result = this.mergeExternalContract(normalizedContract);

        this.contract = normalizedContract;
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

  private mergeExternalContract(latestContract: IberdrolaSolarContract): {
    updated: number;
    conflicts: number;
  } {
    const latestForm = this.buildEditableState(latestContract);
    const nextEditForm = structuredClone(this.editForm);
    const nextOriginalForm = structuredClone(this.originalEditForm);

    let updated = 0;
    let conflicts = 0;

    const keys = Object.keys(latestForm) as Array<keyof EditableContractForm>;

    keys.forEach((key) => {
      const currentValue = this.editForm[key];
      const originalValue = this.originalEditForm[key];
      const latestValue = latestForm[key];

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

    this.editForm = nextEditForm;
    this.originalEditForm = nextOriginalForm;

    return { updated, conflicts };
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

  private initializeEditForm(contract: IberdrolaSolarContract): void {
    const form = this.buildEditableState(contract);

    this.editForm = structuredClone(form);

    this.originalEditForm = structuredClone(form);
  }

  private buildEditableState(contract: IberdrolaSolarContract): EditableContractForm {
    const campaign = this.resolveCampaignSelection(contract.campaign);

    return {
      nomeClienteEmpresa: contract.nomeClienteEmpresa ?? '',
      nif: contract.nif ?? null,
      telefone: contract.telefone ?? null,
      email: contract.email ?? '',
      cae: contract.cae ?? '',
      crc: contract.crc ?? '',

      tipoSegmento: contract.tipoSegmento,
      tipoProduto: contract.tipoProduto,
      contratacao: contract.contratacao,
      numeroLead: contract.numeroLead ?? '',
      offer: contract.offer ?? '',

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
      dataInstalacao: this.toDateInput(contract.dataInstalacao),
      dataAtivacao: this.toDateInput(contract.dataAtivacao),
      dataBaixa: this.toDateInput(contract.dataBaixa),

      moradaInstalacao: contract.moradaInstalacao ?? '',
      moradaFaturacao: contract.moradaFaturacao ?? '',

      faturaEletronica: typeof contract.faturaEletronica === 'boolean' ? contract.faturaEletronica : null,
      emailFaturaEletronica: contract.faturaEletronica ? (contract.emailFaturaEletronica ?? '') : '',
      debitoDireto: typeof contract.debitoDireto === 'boolean' ? contract.debitoDireto : null,
      nib: contract.nib ?? '',

      microinversor: Boolean(contract.microinversor),
      baterias: Boolean(contract.baterias),
      numeroPaineisSolares: contract.numeroPaineisSolares ?? 1,
      metodoPagamento: contract.metodoPagamento,
    };
  }

  private buildPatchPayload(): UpdateIberdrolaSolarContractRequest {
    const payload: UpdateIberdrolaSolarContractRequest = {};

    this.assignChangedValue(
      payload,
      'nomeClienteEmpresa',
      this.editForm.nomeClienteEmpresa,
      this.originalEditForm.nomeClienteEmpresa,
    );

    this.assignChangedValue(
      payload,
      'telefone',
      this.editForm.telefone ?? undefined,
      this.originalEditForm.telefone ?? undefined,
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
      'contratacao',
      this.editForm.contratacao,
      this.originalEditForm.contratacao,
    );

    this.assignChangedValue(
      payload,
      'numeroLead',
      this.editForm.numeroLead,
      this.originalEditForm.numeroLead,
    );

    this.assignChangedValue(payload, 'offer', this.editForm.offer, this.originalEditForm.offer);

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

    this.assignChangedValue(
      payload,
      'dataInstalacao',
      this.editForm.dataInstalacao,
      this.originalEditForm.dataInstalacao,
    );

    assignChangedContractLifecycleDate(
      payload,
      'dataAtivacao',
      this.editForm.dataAtivacao,
      this.originalEditForm.dataAtivacao,
    );

    this.assignChangedValue(
      payload,
      'dataBaixa',
      this.editForm.dataBaixa,
      this.originalEditForm.dataBaixa,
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

    this.assignChangedValue(payload, 'nib', this.editForm.nib, this.originalEditForm.nib);

    this.assignChangedValue(
      payload,
      'microinversor',
      this.editForm.microinversor,
      this.originalEditForm.microinversor,
    );

    this.assignChangedValue(
      payload,
      'baterias',
      this.editForm.baterias,
      this.originalEditForm.baterias,
    );

    this.assignChangedValue(
      payload,
      'numeroPaineisSolares',
      Number(this.editForm.numeroPaineisSolares),
      Number(this.originalEditForm.numeroPaineisSolares),
    );

    this.assignChangedValue(
      payload,
      'metodoPagamento',
      this.editForm.metodoPagamento,
      this.originalEditForm.metodoPagamento,
    );

    return payload;
  }

  private assignChangedValue<Key extends keyof UpdateIberdrolaSolarContractRequest>(
    payload: UpdateIberdrolaSolarContractRequest,
    key: Key,
    currentValue: UpdateIberdrolaSolarContractRequest[Key],
    originalValue: UpdateIberdrolaSolarContractRequest[Key],
  ): void {
    const normalizedCurrent = this.normalizeValue(currentValue);
    const normalizedOriginal = this.normalizeValue(originalValue);

    if (JSON.stringify(normalizedCurrent) !== JSON.stringify(normalizedOriginal)) {
      payload[key] = normalizedCurrent as UpdateIberdrolaSolarContractRequest[Key];
    }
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

      tipoSegmento: 'Residencial',
      tipoProduto: 'Painéis Solares',
      contratacao: 'Contratação Digital',
      numeroLead: '',
      offer: '',

      controleQualidade: '',
      codigoRegistoCE: '',
      nomeRegistoCE: '',
      estado: 'Pedido de Proposta',
      motivoAnulacao: '',
      motivoAnulacaoOutras: '',

      agendamento: '',
      dataAssinatura: '',
      dataContrato: '',
      dataRegisto: '',
      dataInstalacao: '',
      dataAtivacao: '',
      dataBaixa: '',

      moradaInstalacao: '',
      moradaFaturacao: '',

      faturaEletronica: null as boolean | null,
      emailFaturaEletronica: '',
      debitoDireto: null as boolean | null,
      nib: '',

      microinversor: false,
      baterias: false,
      numeroPaineisSolares: 1,
      metodoPagamento: 'Pronto Pagamento',
    };
  }

  private buildCollapsedSections(value: boolean) {
    return {
      client: value,
      contract: value,
      status: value,
      billing: value,
      campaign: value,
      solar: value,
      attachments: value,
      observations: value,
      internalObservations: value,
    };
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
