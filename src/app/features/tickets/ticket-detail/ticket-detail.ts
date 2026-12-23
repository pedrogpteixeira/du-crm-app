import { AttachmentRenameButton } from '../../../shared/components/attachment-rename-button/attachment-rename-button';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton/loading-skeleton';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { catchError, finalize, map, merge, Observable, of, switchMap } from 'rxjs';

import { ToastService } from '../../../core/services/toast';

import { getContractDetailRoute } from '../../../core/config/contract-detail-route';
import {
  cancellationReasonsFor,
  isContractCancellationReason,
} from '../../../core/constants/contract-cancellation-reasons';
import { Auth } from '../../../core/services/auth';
import { FileAccessService } from '../../../core/services/file-access';
import { DocumentPreviewService } from '../../../core/services/document-preview';
import { SocketService, TicketSocketEvent } from '../../../core/services/socket';
import {
  hasRequiredDocuments,
  isTicketDeletionAdminRole,
  isDocumentConfirmationApiError,
  prepareTicketUpdatePayload,
  TICKET_PRIORITY_OPTIONS,
  TICKET_STATUS_OPTIONS,
  TREATMENT_TICKET_TYPE,
  TicketApiModel,
  TicketDetail as TicketDetailModel,
  TicketDocument,
  TicketEstado,
  TicketPrioridade,
  TicketService,
  UpdateTicketRequest,
} from '../../../core/services/ticket';
import { appendObservationHistory } from '../../../core/utils/observation-history';
import {
  canMutateContractByBusinessRule,
  isRequiredContractTeamMember,
} from '../../../core/utils/contract-mutation-access';
import { ContractDeleteConfirmModal } from '../../../shared/components/contract-delete-confirm-modal/contract-delete-confirm-modal';
import { FileDropzone } from '../../../shared/components/file-dropzone/file-dropzone';
import { ObservationsThread } from '../../../shared/components/observations-thread/observations-thread';
import { VisibleAttachmentsPipe } from '../../../shared/pipes/visible-attachments.pipe';

interface AuthenticatedUserLike {
  id?: string;
  _id?: string;
  role?: string;
  name?: string;
  username?: string;
  defaultTeam?: { id?: string | null } | null;
  teams?: Array<{ id?: string | null }>;
}

interface TicketEditSnapshot {
  estado: TicketEstado;
  prioridade: TicketPrioridade;
  agendamento: string | null;
  descricao: string;
  motivoAnulacao: string;
  motivoAnulacaoOutras: string;
}

interface SaveTicketResult {
  ticket: TicketDetailModel;
  uploadFailed: boolean;
  uploadError: unknown;
}

@Component({
  selector: 'app-ticket-detail',
  imports: [AttachmentRenameButton, 
    LoadingSkeleton,
    ContractDeleteConfirmModal,
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    FileDropzone,
    VisibleAttachmentsPipe,
    ObservationsThread,
  ],
  templateUrl: './ticket-detail.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './ticket-detail.scss',
})
export class TicketDetail implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly auth = inject(Auth);
  private readonly fileAccess = inject(FileAccessService);
  private readonly documentPreview = inject(DocumentPreviewService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fb = inject(FormBuilder);
  private readonly socketService = inject(SocketService);
  private readonly ticketService = inject(TicketService);

  private currentUserId = '';
  private deletedTicketId = '';
  private suppressNextOwnSocketUpdate = false;
  private ownSocketSuppressionTimer: ReturnType<typeof setTimeout> | null = null;
  private originalEditSnapshot: TicketEditSnapshot | null = null;

  ticket: TicketDetailModel | null = null;
  ticketId = '';

  selectedFiles: File[] = [];
  deletingAttachmentFileNames = new Set<string>();
  transferAttachmentFileNames = new Set<string>();

  isLoading = false;
  isSaving = false;
  showDeleteTicketConfirm = false;
  isDeletingTicket = false;
  isEditing = false;
  isUploadingAttachments = false;
  isTransferringAttachments = false;
  isSuperAdmin = false;
  canTransferAttachments = false;
  canEditTicket = false;
  isRequiredTeamMember = false;
  contractAccessWarning = '';

  loadError = '';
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

  socketMessage = '';
  lastSocketUpdate = '';
  observationDraft = '';
  isSubmittingObservation = false;

  readonly ticketStatusOptions = TICKET_STATUS_OPTIONS;
  readonly ticketPriorityOptions = TICKET_PRIORITY_OPTIONS;
  get cancellationReasonOptions() { return cancellationReasonsFor(this.ticket?.companyId); }

  readonly ticketForm = this.fb.group({
    estado: this.fb.nonNullable.control<TicketEstado>('Novo', Validators.required),
    prioridade: this.fb.nonNullable.control<TicketPrioridade>('Normal', Validators.required),
    agendamento: this.fb.nonNullable.control<string>(''),
    descricao: this.fb.nonNullable.control<string>(''),
    motivoAnulacao: this.fb.nonNullable.control<string>(''),
    motivoAnulacaoOutras: this.fb.nonNullable.control<string>(''),
  });

  ngOnInit(): void {
    this.resolveAuthenticatedUser();

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      this.showDeleteTicketConfirm = false;
      const nextId = params.get('id') ?? '';
      if (nextId !== this.ticketId) this.deletedTicketId = '';
      this.ticketId = nextId;

      if (!this.ticketId) {
        this.loadError = 'Não foi possível identificar o Ticket.';
        return;
      }

      this.loadTicket(this.ticketId);
    });

    this.socketService
      .listenTicketUpdated()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.handleTicketUpdated(event));

    this.socketService.listenTicketDeleted()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => this.handleTicketDeleted(event));

    this.observeAssociatedContractUpdates();
  }

  get isTicketDeleted(): boolean {
    return !!this.ticketId && this.deletedTicketId === this.ticketId;
  }

  get canDeleteTicket(): boolean {
    const currentUser = this.auth.getCurrentUser();
    return !this.isTicketDeleted && !!this.ticket && this.ticket.id === this.ticketId &&
      !!currentUser?.id && currentUser.id === this.currentUserId &&
      currentUser.active === true && isTicketDeletionAdminRole(currentUser.role);
  }

  get ticketDeletionBusy(): boolean {
    return this.isLoading || this.isSaving || this.isEditing || this.isDeletingTicket ||
      this.isUploadingAttachments || this.isTransferringAttachments ||
      this.isSubmittingObservation || this.deletingAttachmentFileNames.size > 0;
  }

  requestDeleteTicket(): void {
    if (!this.canDeleteTicket || this.ticketDeletionBusy) return;
    this.showDeleteTicketConfirm = true;
  }

  cancelDeleteTicket(): void {
    if (!this.isDeletingTicket) this.showDeleteTicketConfirm = false;
  }

  confirmDeleteTicket(): void {
    if (!this.showDeleteTicketConfirm || !this.canDeleteTicket || this.ticketDeletionBusy) return;
    const id = this.ticketId;
    this.isDeletingTicket = true;
    this.ticketService.deleteTicket(id)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => { this.isDeletingTicket = false; }),
      )
      .subscribe({
        next: () => {
          this.toast.success('Ticket eliminado com sucesso.');
          if (this.ticketId === id) this.leaveDeletedTicket();
        },
        error: (error: HttpErrorResponse) => {
          if (error.status === 404 && this.ticketId === id) {
            this.toast.info('Este ticket já não existe.');
            this.leaveDeletedTicket();
            return;
          }
          this.showError(error.error?.message || 'Não foi possível eliminar o ticket.');
        },
      });
  }

  private handleTicketDeleted(event: TicketSocketEvent): void {
    if (this.getSocketTicketId(event) !== this.ticketId || this.isDeletingTicket || this.isTicketDeleted) return;
    this.toast.info('Este ticket foi eliminado.');
    this.leaveDeletedTicket();
  }

  private leaveDeletedTicket(): void {
    this.deletedTicketId = this.ticketId;
    this.showDeleteTicketConfirm = false;
    this.ticket = null;
    this.canEditTicket = false;
    this.isEditing = false;
    this.loadError = 'Este ticket já não existe.';
    void this.router.navigate(['/home/tickets'], { replaceUrl: true });
  }

  get currentUserName(): string {
    const currentUser = this.auth.getCurrentUser() as AuthenticatedUserLike | null;
    return (currentUser?.name ?? currentUser?.username ?? 'Utilizador').trim();
  }

  get contractRoute(): string[] | null {
    if (!this.ticket) {
      return null;
    }

    return getContractDetailRoute(this.ticket.companyId, this.ticket.contractId);
  }

  get isTreatmentEditType(): boolean {
    return this.ticket?.tipo === TREATMENT_TICKET_TYPE;
  }


  get isCancellationTicket(): boolean {
    return this.ticket?.tipo === 'Pedido de Anulação';
  }

  get isCancellationReasonOther(): boolean {
    const motivo = this.isEditing
      ? this.ticketForm.controls.motivoAnulacao.value
      : this.ticket?.motivoAnulacao;
    return motivo === 'Outras';
  }

  get isCancellationReasonEdited(): boolean {
    if (!this.originalEditSnapshot) return false;
    return (
      this.ticketForm.controls.motivoAnulacao.value !== this.originalEditSnapshot.motivoAnulacao ||
      this.ticketForm.controls.motivoAnulacaoOutras.value !== this.originalEditSnapshot.motivoAnulacaoOutras
    );
  }

  get isCancellationReasonInvalid(): boolean {
    return (
      this.isEditing &&
      this.isCancellationTicket &&
      this.isCancellationReasonEdited &&
      !isContractCancellationReason(this.ticketForm.controls.motivoAnulacao.value, this.ticket?.companyId)
    );
  }

  get isCancellationReasonOtherInvalid(): boolean {
    return (
      this.isEditing &&
      this.isCancellationTicket &&
      this.isCancellationReasonEdited &&
      this.ticketForm.controls.motivoAnulacao.value === 'Outras' &&
      !this.ticketForm.controls.motivoAnulacaoOutras.value.trim()
    );
  }

  onCancellationReasonChange(value: string): void {
    if (value !== 'Outras') {
      this.ticketForm.controls.motivoAnulacaoOutras.setValue('');
    }
  }

  get canTransferTreatmentAttachments(): boolean {
    return (
      this.canTransferAttachments &&
      this.canEditTicket &&
      this.ticket?.tipo === TREATMENT_TICKET_TYPE &&
      this.ticket.anexos.length > 0
    );
  }

  get isReadOnlyByContractState(): boolean {
    const contractStatus = this.ticket?.estadoContrato ?? null;

    return (
      Boolean(contractStatus) &&
      !canMutateContractByBusinessRule(
        contractStatus,
        this.isRequiredTeamMember,
      )
    );
  }

  get selectedTransferAttachmentCount(): number {
    return this.transferAttachmentFileNames.size;
  }

  loadTicket(ticketId: string): void {
    this.isLoading = true;
    this.loadError = '';
    this.errorMessage = '';
    this.contractAccessWarning = '';
    this.canEditTicket = false;

    this.ticketService
      .getTicketById(ticketId)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => (this.isLoading = false)))
      .subscribe({
        next: (ticket) => {
          if (this.ticketId !== ticketId || this.isTicketDeleted) return;
          this.ticket = ticket;
          this.pruneTransferAttachmentSelection(ticket);

          if (!this.isEditing) {
            this.initializeEditForm(ticket);
          }

          this.applyContractAccessFromTicket(ticket);
        },
        error: (error: HttpErrorResponse) => {
          if (this.ticketId !== ticketId || this.isTicketDeleted) return;
          this.ticket = null;
          this.loadError =
            error.status === 404
              ? 'O Ticket indicado não existe.'
              : error.status === 403
                ? 'Não tem permissão para aceder a este Ticket.'
                : error.error?.message || 'Não foi possível carregar o Ticket.';
        },
      });
  }

  submitObservation(): void {
    if (!this.ticket || !this.canEditTicket || this.isSubmittingObservation) {
      return;
    }

    const nextHistory = appendObservationHistory(
      this.ticket.observacoes,
      this.observationDraft,
      this.currentUserName,
    );

    if (!nextHistory) {
      return;
    }

    if (this.ticket.tipo === TREATMENT_TICKET_TYPE && !hasRequiredDocuments(this.ticket.anexos)) {
      this.showError(
        'É necessário associar pelo menos um documento antes de guardar um Ticket de Tratamento de Pendência.',
      );
      return;
    }

    const payload = prepareTicketUpdatePayload(this.ticket, {
      observacoes: nextHistory,
    });

    this.isSubmittingObservation = true;
    this.errorMessage = '';
    this.prepareOwnSocketSuppression();

    this.ticketService
      .updateTicket(this.ticket.id, payload)
      .pipe(finalize(() => (this.isSubmittingObservation = false)))
      .subscribe({
        next: (updatedTicket) => {
          if (!this.ticket) {
            return;
          }

          this.ticket = {
            ...this.ticket,
            observacoes: updatedTicket.observacoes || nextHistory,
            fluxo: updatedTicket.fluxo,
            updatedAt: updatedTicket.updatedAt || this.ticket.updatedAt,
          };
          this.observationDraft = '';
          this.successMessage = 'Observação enviada com sucesso.';
        },
        error: (error: HttpErrorResponse) => {
          this.clearOwnSocketSuppression();
          this.showError(error.error?.message || 'Não foi possível enviar a observação.');
        },
      });
  }

  startEditing(): void {
    if (!this.ticket || !this.canEditTicket || this.isSaving) {
      return;
    }

    this.initializeEditForm(this.ticket);
    this.selectedFiles = [];
    this.errorMessage = '';
    this.successMessage = '';
    this.socketMessage = '';
    this.isEditing = true;
  }

  cancelEditing(): void {
    if (this.ticket) {
      this.initializeEditForm(this.ticket);
    }

    this.selectedFiles = [];
    this.isEditing = false;
    this.errorMessage = '';
    this.successMessage = '';
  }

  saveChanges(): void {
    if (!this.ticket || !this.canEditTicket || this.ticketForm.invalid || this.isSaving) {
      this.ticketForm.markAllAsTouched();

      if (this.ticketForm.invalid) {
        this.showError('Preencha os campos obrigatórios antes de guardar.');
      }

      return;
    }

    if (!this.validateCancellationReasonEdit()) {
      return;
    }

    const changes = this.buildPatchPayload();
    const effectiveType = this.ticket.tipo;
    const hasChanges = Object.keys(changes).length > 0;
    const hasFiles = this.selectedFiles.length > 0;

    if (
      effectiveType === TREATMENT_TICKET_TYPE &&
      !hasRequiredDocuments(this.ticket.anexos, this.selectedFiles)
    ) {
      this.showError(
        'É necessário associar pelo menos um documento antes de guardar um Ticket de Tratamento de Pendência.',
      );
      return;
    }

    if (!hasChanges && !hasFiles) {
      this.showSuccess('Não existem alterações para guardar.');
      this.isEditing = false;
      return;
    }

    this.isSaving = true;
    this.errorMessage = '';
    this.successMessage = '';
    this.prepareOwnSocketSuppression();

    if (effectiveType === TREATMENT_TICKET_TYPE && hasFiles) {
      this.saveTreatmentWithAttachments(changes);
      return;
    }

    const payload = prepareTicketUpdatePayload(this.ticket, changes);
    const updateRequest: Observable<TicketDetailModel> = hasChanges
      ? this.ticketService.updateTicket(this.ticket.id, payload)
      : of(this.ticket);

    updateRequest
      .pipe(
        switchMap((updatedTicket): Observable<SaveTicketResult> => {
          if (!hasFiles) {
            return of({ ticket: updatedTicket, uploadFailed: false, uploadError: null });
          }

          this.isUploadingAttachments = true;
          return this.ticketService.uploadAttachments(updatedTicket.id, this.selectedFiles).pipe(
            map((ticket) => ({ ticket, uploadFailed: false, uploadError: null })),
            catchError((uploadError: unknown) =>
              of({ ticket: updatedTicket, uploadFailed: true, uploadError }),
            ),
            finalize(() => (this.isUploadingAttachments = false)),
          );
        }),
        finalize(() => (this.isSaving = false)),
      )
      .subscribe({
        next: ({ ticket, uploadFailed, uploadError }) => {
          const resolvedTicket = this.preserveAssociationData(ticket);
          this.ticket = resolvedTicket;
          this.updateCanEditTicket();
          this.initializeEditForm(resolvedTicket);

          if (uploadFailed) {
            this.isEditing = this.canEditTicket;
            this.showError(
              this.getApiErrorMessage(
                uploadError,
                'O Ticket foi atualizado, mas não foi possível carregar os anexos. Pode tentar novamente sem perder a seleção.',
              ),
            );
            return;
          }

          const uploadedFiles = this.selectedFiles.length;
          this.selectedFiles = [];
          this.isEditing = false;
          this.showSuccess(
            uploadedFiles
              ? 'Ticket e documentos atualizados com sucesso.'
              : 'Ticket atualizado com sucesso.',
          );
        },
        error: (error: unknown) => {
          this.clearOwnSocketSuppression();
          this.showError(this.getApiErrorMessage(error, 'Não foi possível atualizar o Ticket.'));
        },
      });
  }

  private saveTreatmentWithAttachments(changes: UpdateTicketRequest): void {
    if (!this.ticket) {
      this.isSaving = false;
      return;
    }

    const currentTicket = this.ticket;
    const filesToUpload = [...this.selectedFiles];
    this.isUploadingAttachments = true;

    this.ticketService
      .uploadAttachments(currentTicket.id, filesToUpload)
      .pipe(
        map((uploadedTicket) => ({ uploadedTicket, uploadError: null as unknown })),
        catchError((uploadError: unknown) => of({ uploadedTicket: null, uploadError })),
        switchMap(({ uploadedTicket, uploadError }) => {
          if (!uploadedTicket) {
            return of({
              ticket: currentTicket,
              uploadFailed: true,
              uploadError,
            } satisfies SaveTicketResult);
          }

          const resolvedUploadedTicket = this.preserveAssociationData(uploadedTicket);
          this.ticket = resolvedUploadedTicket;
          this.selectedFiles = [];
          const payload = prepareTicketUpdatePayload(resolvedUploadedTicket, changes);

          return this.ticketService.updateTicket(uploadedTicket.id, payload).pipe(
            map(
              (ticket) =>
                ({ ticket, uploadFailed: false, uploadError: null }) satisfies SaveTicketResult,
            ),
          );
        }),
        finalize(() => {
          this.isUploadingAttachments = false;
          this.isSaving = false;
        }),
      )
      .subscribe({
        next: ({ ticket, uploadFailed, uploadError }) => {
          const resolvedTicket = this.preserveAssociationData(ticket);
          this.ticket = resolvedTicket;
          this.updateCanEditTicket();

          if (uploadFailed) {
            this.showError(
              this.getApiErrorMessage(
                uploadError,
                'Não foi possível carregar os documentos. As alterações do Ticket não foram aplicadas; pode tentar novamente sem perder a seleção.',
              ),
            );
            return;
          }

          this.initializeEditForm(resolvedTicket);
          this.isEditing = false;
          this.showSuccess('Ticket e documentos atualizados com sucesso.');
        },
        error: (error: unknown) => {
          this.clearOwnSocketSuppression();
          this.isEditing = this.canEditTicket;
          this.showError(
            this.getApiErrorMessage(
              error,
              'Os documentos foram carregados, mas não foi possível guardar as restantes alterações do Ticket. Tente guardar novamente.',
            ),
          );
        },
      });
  }

  deleteAttachment(document: TicketDocument): void {
    if (
      !this.ticket ||
      !this.canEditTicket ||
      !this.isEditing ||
      this.deletingAttachmentFileNames.has(document.fileName)
    ) {
      return;
    }

    if (this.ticket.tipo === TREATMENT_TICKET_TYPE && this.ticket.anexos.length <= 1) {
      this.showError(
        'Um ticket de Tratamento de Pendência deve manter pelo menos um documento associado.',
      );
      return;
    }

    const confirmed = window.confirm(
      `Tem a certeza que pretende remover o documento "${document.originalName}"?`,
    );

    if (!confirmed) {
      return;
    }

    this.deletingAttachmentFileNames.add(document.fileName);
    this.deletingAttachmentFileNames = new Set(this.deletingAttachmentFileNames);
    this.errorMessage = '';
    this.successMessage = '';
    this.prepareOwnSocketSuppression();

    this.ticketService
      .deleteAttachment(this.ticket.id, document.fileName)
      .pipe(
        finalize(() => {
          this.deletingAttachmentFileNames.delete(document.fileName);
          this.deletingAttachmentFileNames = new Set(this.deletingAttachmentFileNames);
        }),
      )
      .subscribe({
        next: (updatedTicket) => {
          const resolvedTicket = this.preserveAssociationData(updatedTicket);
          this.ticket = resolvedTicket;
          this.pruneTransferAttachmentSelection(resolvedTicket);
          this.updateCanEditTicket();
          this.showSuccess(`O documento "${document.originalName}" foi removido com sucesso.`);
        },
        error: (error: unknown) => {
          this.clearOwnSocketSuppression();
          this.showError(
            this.getApiErrorMessage(
              error,
              `Não foi possível remover o documento "${document.originalName}".`,
            ),
          );
        },
      });
  }

  isDeletingAttachment(document: TicketDocument): boolean {
    return this.deletingAttachmentFileNames.has(document.fileName);
  }

  isAttachmentSelectedForTransfer(document: TicketDocument): boolean {
    return this.transferAttachmentFileNames.has(document.fileName);
  }

  onTransferAttachmentSelectionChange(document: TicketDocument, event: Event): void {
    const input = event.target as HTMLInputElement | null;
    const checked = Boolean(input?.checked);

    if (!this.canTransferTreatmentAttachments || this.isTransferringAttachments) {
      return;
    }

    const nextSelection = new Set(this.transferAttachmentFileNames);

    if (checked) {
      if (nextSelection.size >= 20 && !nextSelection.has(document.fileName)) {
        if (input) {
          input.checked = false;
        }
        this.showError('Pode transferir no máximo 20 documentos de cada vez.');
        return;
      }

      nextSelection.add(document.fileName);
    } else {
      nextSelection.delete(document.fileName);
    }

    this.transferAttachmentFileNames = nextSelection;
    this.errorMessage = '';
  }

  clearTransferAttachmentSelection(): void {
    if (this.isTransferringAttachments) {
      return;
    }

    this.transferAttachmentFileNames = new Set<string>();
  }

  transferSelectedAttachmentsToContract(): void {
    if (
      !this.ticket ||
      !this.canTransferTreatmentAttachments ||
      this.isTransferringAttachments
    ) {
      return;
    }

    const fileNames = Array.from(this.transferAttachmentFileNames);

    if (fileNames.length === 0) {
      this.showError('Selecione pelo menos um documento para transferir para o contrato.');
      return;
    }

    if (fileNames.length > 20) {
      this.showError('Pode transferir no máximo 20 documentos de cada vez.');
      return;
    }

    this.isTransferringAttachments = true;
    this.errorMessage = '';
    this.successMessage = '';
    this.prepareOwnSocketSuppression();

    this.ticketService
      .transferAttachmentsToContract(this.ticket.id, fileNames)
      .pipe(finalize(() => (this.isTransferringAttachments = false)))
      .subscribe({
        next: ({ transferred, ticket }) => {
          const resolvedTicket = this.preserveAssociationData(ticket);
          this.ticket = resolvedTicket;
          this.transferAttachmentFileNames = new Set<string>();
          this.updateCanEditTicket();

          if (!this.isEditing) {
            this.initializeEditForm(resolvedTicket);
          }

          this.showSuccess(
            transferred === 1
              ? '1 documento foi transferido para o contrato com sucesso.'
              : `${transferred} documentos foram transferidos para o contrato com sucesso.`,
          );
        },
        error: (error: unknown) => {
          this.clearOwnSocketSuppression();
          this.showError(
            this.getApiErrorMessage(
              error,
              'Não foi possível transferir os documentos selecionados para o contrato.',
            ),
          );
        },
      });
  }

  canPreviewDocument(document: TicketDocument): boolean {
    return this.documentPreview.canPreview(document);
  }

  previewDocument(document: TicketDocument): void {
    if (!this.ticket) {
      return;
    }

    this.documentPreview
      .preview(document, () => this.ticketService.downloadDocument(this.ticket!.id, document.fileName))
      .subscribe({
        error: () => this.showError('Não foi possível pré-visualizar o documento.'),
      });
  }

  downloadDocument(document: TicketDocument): void {
    if (!this.fileAccess.canViewFile(document)) {
      this.showError('Não tem permissão para visualizar ficheiros de áudio.');
      return;
    }

    if (!this.ticket) {
      return;
    }

    this.ticketService.downloadDocument(this.ticket.id, document.fileName).subscribe({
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
      error: () => this.showError('Não foi possível descarregar o documento.'),
    });
  }

  getTicketStatusClass(status: TicketEstado): string {
    return {
      Novo: 'ticket-status-new',
      Concluído: 'ticket-status-completed',
    }[status];
  }

  getTicketPriorityClass(priority: TicketPrioridade): string {
    return {
      Baixo: 'ticket-priority-low',
      Normal: 'ticket-priority-normal',
      Alto: 'ticket-priority-high',
      Urgente: 'ticket-priority-urgent',
    }[priority];
  }

  formatDateTime(value: string | null | undefined): string {
    if (!value) {
      return '-';
    }

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return '-';
    }

    return new Intl.DateTimeFormat('pt-PT', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  }

  formatFileSize(bytes: number | null | undefined): string {
    if (!bytes || bytes <= 0) {
      return '0 B';
    }

    const units = ['B', 'KB', 'MB', 'GB'];
    const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    const value = bytes / 1024 ** unitIndex;
    return `${value.toFixed(unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`;
  }

  getFileIcon(mimetype: string | null | undefined): string {
    const type = (mimetype ?? '').toLowerCase();
    if (type.includes('pdf')) return 'PDF';
    if (type.includes('image')) return 'IMG';
    if (type.includes('word')) return 'DOC';
    if (type.includes('sheet') || type.includes('excel')) return 'XLS';
    return 'FILE';
  }

  private resolveAuthenticatedUser(): void {
    const currentUser = this.auth.getCurrentUser() as AuthenticatedUserLike | null;
    const role = currentUser?.role?.toLowerCase() ?? '';
    this.currentUserId = currentUser?.id ?? currentUser?._id ?? '';
    this.isSuperAdmin = role.includes('super admin');
    this.canTransferAttachments =
      role.includes('super admin') || role.includes('du');
    this.isRequiredTeamMember = isRequiredContractTeamMember(currentUser);
  }

  private updateCanEditTicket(): void {
    if (!this.ticket) {
      this.canEditTicket = false;
      return;
    }

    const contractStatus = this.ticket.estadoContrato;

    if (
      !contractStatus ||
      !canMutateContractByBusinessRule(
        contractStatus,
        this.isRequiredTeamMember,
      )
    ) {
      this.canEditTicket = false;
      return;
    }

    if (this.isSuperAdmin) {
      this.canEditTicket = true;
      return;
    }

    if (!this.currentUserId) {
      this.canEditTicket = false;
      return;
    }

    this.canEditTicket =
      this.ticket.userId === this.currentUserId ||
      this.ticket.followers.some((follower) => follower.id === this.currentUserId);
  }

  private applyContractAccessFromTicket(ticket: TicketDetailModel): void {
    this.contractAccessWarning = ticket.estadoContrato
      ? ''
      : 'Não foi possível validar o estado do contrato associado. O Ticket permanece apenas em modo de leitura.';
    this.updateCanEditTicket();
  }

  private preserveAssociationData(ticket: TicketDetailModel): TicketDetailModel {
    if (!this.ticket) {
      return ticket;
    }

    return {
      ...ticket,
      nomeClienteEmpresa: this.ticket.nomeClienteEmpresa,
      nif: this.ticket.nif,
      estadoContrato: this.ticket.estadoContrato,
    };
  }

  private observeAssociatedContractUpdates(): void {
    merge(
      this.socketService.listenRepsolContractUpdated(),
      this.socketService.listenPortulogosContractUpdated(),
      this.socketService.listenPortulogosB2BContractUpdated(),
      this.socketService.listenEzuB2BContractUpdated(),
      this.socketService.listenNossaEnergiaB2BContractUpdated(),
      this.socketService.listenAudaxB2BContractUpdated(),
      this.socketService.listenPlenitudeB2BContractUpdated(),
      this.socketService.listenEndesaB2BContractUpdated(),
      this.socketService.listenWallboxContractUpdated(),
      this.socketService.listenYesEnergyContractUpdated(),
      this.socketService.listenGalpPowerGasContractUpdated(),
      this.socketService.listenGalpSolarContractUpdated(),
      this.socketService.listenEdpPowerGasContractUpdated(),
      this.socketService.listenEdpSolarContractUpdated(),
      this.socketService.listenIberdrolaContractUpdated(),
      this.socketService.listenIberdrolaSolarContractUpdated(),
      this.socketService.listenMeoEnergiasContractUpdated(),
      this.socketService.listenVodafoneContractUpdated(),
    )
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        if (!this.ticket || event.contractId !== this.ticket.contractId || !event.estado) {
          return;
        }

        this.ticket = {
          ...this.ticket,
          estadoContrato: event.estado,
        };
        this.contractAccessWarning = '';
        this.updateCanEditTicket();

        if (!this.canEditTicket && this.isEditing) {
          this.isEditing = false;
          this.selectedFiles = [];
          this.showError(
            'O contrato associado passou para um estado bloqueado. O Ticket ficou disponível apenas para consulta.',
          );
        }
      });
  }

  private pruneTransferAttachmentSelection(ticket: TicketDetailModel): void {
    if (this.transferAttachmentFileNames.size === 0) {
      return;
    }

    const availableFileNames = new Set(
      ticket.anexos.map((document) => document.fileName),
    );

    this.transferAttachmentFileNames = new Set(
      Array.from(this.transferAttachmentFileNames).filter((fileName) =>
        availableFileNames.has(fileName),
      ),
    );
  }

  private initializeEditForm(ticket: TicketDetailModel): void {
    const snapshot = this.buildSnapshotFromTicket(ticket);

    this.ticketForm.setValue({
      estado: snapshot.estado,
      prioridade: snapshot.prioridade,
      agendamento: this.toDateTimeLocal(snapshot.agendamento),
      descricao: snapshot.descricao,
      motivoAnulacao: snapshot.motivoAnulacao,
      motivoAnulacaoOutras: snapshot.motivoAnulacaoOutras,
    });

    this.ticketForm.markAsPristine();
    this.ticketForm.markAsUntouched();
    this.originalEditSnapshot = snapshot;
  }

  private buildSnapshotFromTicket(ticket: TicketDetailModel): TicketEditSnapshot {
    return {
      estado: ticket.estado,
      prioridade: ticket.prioridade,
      agendamento: ticket.agendamento,
      descricao: ticket.descricao ?? '',
      motivoAnulacao: ticket.motivoAnulacao ?? '',
      motivoAnulacaoOutras: ticket.motivoAnulacaoOutras ?? '',
    };
  }

  private buildSnapshotFromForm(): TicketEditSnapshot {
    const value = this.ticketForm.getRawValue();
    return {
      estado: value.estado,
      prioridade: value.prioridade,
      agendamento: value.agendamento ? new Date(value.agendamento).toISOString() : null,
      descricao: value.descricao,
      motivoAnulacao: value.motivoAnulacao,
      motivoAnulacaoOutras: value.motivoAnulacaoOutras,
    };
  }

  private validateCancellationReasonEdit(): boolean {
    if (!this.isCancellationTicket || !this.isCancellationReasonEdited) {
      return true;
    }

    const motivo = this.ticketForm.controls.motivoAnulacao.value;
    if (!isContractCancellationReason(motivo, this.ticket?.companyId)) {
      this.ticketForm.controls.motivoAnulacao.markAsTouched();
      this.showError('Selecione um motivo de anulação válido.');
      return false;
    }

    if (motivo === 'Outras' && !this.ticketForm.controls.motivoAnulacaoOutras.value.trim()) {
      this.ticketForm.controls.motivoAnulacaoOutras.markAsTouched();
      this.showError('Descreva o motivo da anulação.');
      return false;
    }

    return true;
  }

  private buildPatchPayload(): UpdateTicketRequest {
    if (!this.originalEditSnapshot) {
      return {};
    }

    const current = this.buildSnapshotFromForm();
    const original = this.originalEditSnapshot;
    const payload: UpdateTicketRequest = {};

    if (current.estado !== original.estado) payload.estado = current.estado;
    if (current.prioridade !== original.prioridade) payload.prioridade = current.prioridade;
    if (current.agendamento !== original.agendamento) payload.agendamento = current.agendamento;
    if (current.descricao !== original.descricao) payload.descricao = current.descricao;
    if (this.isCancellationTicket && current.motivoAnulacao !== original.motivoAnulacao) {
      payload.motivoAnulacao = isContractCancellationReason(current.motivoAnulacao, this.ticket?.companyId)
        ? current.motivoAnulacao
        : null;
    }
    if (this.isCancellationTicket && current.motivoAnulacaoOutras !== original.motivoAnulacaoOutras) {
      payload.motivoAnulacaoOutras = current.motivoAnulacao === 'Outras'
        ? current.motivoAnulacaoOutras.trim()
        : null;
    }

    return payload;
  }

  private handleTicketUpdated(event: TicketSocketEvent): void {
    const eventTicketId = this.getSocketTicketId(event);
    if (!eventTicketId || eventTicketId !== this.ticketId || this.isTicketDeleted) {
      return;
    }

    const currentTime = new Date().toLocaleTimeString('pt-PT', {
      hour: '2-digit',
      minute: '2-digit',
    });
    this.lastSocketUpdate = currentTime;
    const payload = event.ticket ?? event;

    if (this.ticket && payload.observacoes !== undefined) {
      this.ticket = {
        ...this.ticket,
        observacoes: payload.observacoes ?? '',
        updatedAt: payload.updatedAt ?? this.ticket.updatedAt,
      };
    }

    if (this.suppressNextOwnSocketUpdate) {
      this.clearOwnSocketSuppression();
      return;
    }

    if (this.isEditing) {
      this.synchronizeExternalUpdate(currentTime);
      return;
    }

    if (this.isCompleteSocketTicketPayload(payload)) {
      this.ticket = this.ticketService.normalizeSocketTicket(payload, this.ticketId);
      this.pruneTransferAttachmentSelection(this.ticket);
      this.applyContractAccessFromTicket(this.ticket);
      this.initializeEditForm(this.ticket);
      this.socketMessage = `Este Ticket foi atualizado às ${currentTime}.`;
      return;
    }

    this.refreshTicketFromSocket(currentTime);
  }

  private synchronizeExternalUpdate(currentTime: string): void {
    if (!this.ticketId || !this.ticket || !this.originalEditSnapshot) {
      return;
    }

    const currentSnapshot = this.buildSnapshotFromForm();
    const originalSnapshot = this.originalEditSnapshot;

    this.ticketService.getTicketById(this.ticketId).subscribe({
      next: (latestTicket) => {
        const latestSnapshot = this.buildSnapshotFromTicket(latestTicket);
        let updated = 0;
        let conflicts = 0;
        const keys: Array<keyof TicketEditSnapshot> = [
          'estado',
          'prioridade',
          'agendamento',
          'descricao',
          'motivoAnulacao',
          'motivoAnulacaoOutras',
        ];

        keys.forEach((key) => {
          const userChanged = currentSnapshot[key] !== originalSnapshot[key];
          const serverChanged = latestSnapshot[key] !== originalSnapshot[key];
          if (!serverChanged) return;

          if (!userChanged) {
            this.setFormSnapshotValue(key, latestSnapshot[key]);
            updated += 1;
          } else if (currentSnapshot[key] !== latestSnapshot[key]) {
            conflicts += 1;
          }
        });

        this.ticket = latestTicket;
        this.pruneTransferAttachmentSelection(latestTicket);
        this.originalEditSnapshot = latestSnapshot;
        this.applyContractAccessFromTicket(latestTicket);
        this.socketMessage = conflicts
          ? `Este Ticket foi atualizado por outro utilizador às ${currentTime}. ${updated} campo(s) foram sincronizados automaticamente e ${conflicts} alteração(ões) em conflito foram preservadas com os seus valores locais.`
          : `Este Ticket foi atualizado por outro utilizador às ${currentTime}. ${updated} campo(s) foram sincronizados automaticamente sem perder as suas alterações locais.`;
      },
      error: () => {
        this.socketMessage =
          `Este Ticket foi atualizado por outro utilizador às ${currentTime}, ` +
          'mas não foi possível sincronizar os dados automaticamente. Os seus valores locais foram preservados.';
      },
    });
  }

  private refreshTicketFromSocket(currentTime: string): void {
    this.ticketService.getTicketById(this.ticketId).subscribe({
      next: (ticket) => {
        this.ticket = ticket;
        this.pruneTransferAttachmentSelection(ticket);
        this.applyContractAccessFromTicket(ticket);
        this.initializeEditForm(ticket);
        this.socketMessage = `Este Ticket foi atualizado às ${currentTime}.`;
      },
      error: () => {
        this.socketMessage =
          `Foi recebida uma atualização deste Ticket às ${currentTime}, ` +
          'mas não foi possível sincronizar os dados automaticamente.';
      },
    });
  }

  private getSocketTicketId(event: TicketSocketEvent): string {
    return (
      event.ticketId ??
      event.id ??
      event._id ??
      event.ticket?.ticketId ??
      event.ticket?.id ??
      event.ticket?._id ??
      ''
    );
  }

  private isCompleteSocketTicketPayload(payload: TicketApiModel): boolean {
    const hasId = Boolean(payload.id ?? payload._id ?? payload.ticketId);
    const hasUser = Boolean(payload.userId ?? payload.user?.id ?? payload.user?._id);

    const hasAssociationData =
      Object.prototype.hasOwnProperty.call(payload, 'nomeClienteEmpresa') &&
      Object.prototype.hasOwnProperty.call(payload, 'nif') &&
      Object.prototype.hasOwnProperty.call(payload, 'estadoContrato');

    return Boolean(
      hasId &&
        hasAssociationData &&
        payload.contractId &&
        payload.companyId &&
        payload.tipo &&
        payload.estado &&
        payload.prioridade &&
        hasUser &&
        Array.isArray(payload.followers) &&
        Array.isArray(payload.anexos ?? payload.documentos),
    );
  }

  private setFormSnapshotValue(
    key: keyof TicketEditSnapshot,
    value: TicketEditSnapshot[typeof key],
  ): void {
    switch (key) {
      case 'estado':
        this.ticketForm.controls.estado.setValue(value as TicketEstado);
        break;
      case 'prioridade':
        this.ticketForm.controls.prioridade.setValue(value as TicketPrioridade);
        break;
      case 'agendamento':
        this.ticketForm.controls.agendamento.setValue(this.toDateTimeLocal(value as string | null));
        break;
      case 'descricao':
        this.ticketForm.controls.descricao.setValue(value as string);
        break;
    }
  }

  private prepareOwnSocketSuppression(): void {
    this.clearOwnSocketSuppression();
    this.suppressNextOwnSocketUpdate = true;
    this.ownSocketSuppressionTimer = setTimeout(() => this.clearOwnSocketSuppression(), 10000);
  }

  private clearOwnSocketSuppression(): void {
    this.suppressNextOwnSocketUpdate = false;
    if (this.ownSocketSuppressionTimer) {
      clearTimeout(this.ownSocketSuppressionTimer);
      this.ownSocketSuppressionTimer = null;
    }
  }

  private toDateTimeLocal(value: string | null | undefined): string {
    if (!value) return '';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';
    const pad = (part: number): string => String(part).padStart(2, '0');
    return (
      `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
      `T${pad(date.getHours())}:${pad(date.getMinutes())}`
    );
  }

  private getApiErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof HttpErrorResponse) {
      const apiMessage =
        typeof error.error === 'object' &&
        error.error !== null &&
        'message' in error.error &&
        typeof error.error.message === 'string'
          ? error.error.message
          : '';

      if (isDocumentConfirmationApiError(apiMessage)) {
        return 'É necessário confirmar a existência de documentação para um Tratamento de Pendência.';
      }

      return apiMessage || fallback;
    }

    if (error instanceof Error && error.message) {
      if (isDocumentConfirmationApiError(error.message)) {
        return 'É necessário confirmar a existência de documentação para um Tratamento de Pendência.';
      }
      return error.message;
    }

    return fallback;
  }

  private showError(message: string): void {
    this.errorMessage = message;
    this.successMessage = '';
  }

  private showSuccess(message: string): void {
    this.successMessage = message;
    this.errorMessage = '';
  }
}
