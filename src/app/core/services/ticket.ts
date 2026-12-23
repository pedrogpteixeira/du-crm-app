import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import { canAccessB2BContracts, isRestrictedB2BCompany } from '../config/portulogos-b2b-access';
import { canAccessEdp, isEdpCompany } from '../config/edp-access';
import { Auth } from './auth';
import { ContractCancellationReason } from '../constants/contract-cancellation-reasons';

/** Match the API's final-position authorization, not team-name substrings. */
export function isTicketDeletionAdminRole(role: unknown): boolean {
  if (typeof role !== 'string') return false;
  const normalized = role.trim().toLowerCase();
  if (normalized === 'super admin') return true;
  const separator = normalized.lastIndexOf(' - ');
  return separator > 0 && normalized.slice(0, separator).trim().length > 0 &&
    normalized.slice(separator + 3).trim() === 'super admin';
}

export type TicketTipo =
  'Novo Pedido de Chamada' | 'Tratamento de Pendência' | 'Pedido de Anulação';

export type TicketEstado = 'Novo' | 'Concluído';

export function normalizeTicketEstado(value?: TicketEstado | 'Em Tratamento'): TicketEstado {
  return value === 'Concluído' ? 'Concluído' : 'Novo';
}

export type TicketPrioridade = 'Baixo' | 'Normal' | 'Alto' | 'Urgente';

export interface TicketFollower {
  id: string;
  name: string | null;
  username: string | null;
}

export interface TicketUserSummary {
  id: string;
  name: string | null;
  username: string | null;
}

export interface TicketDocument {
  fileName: string;
  originalName: string;
  mimetype: string | null;
  size: number | null;
  storageProvider: string | null;
}

export interface TicketFlowEntry {
  userId: string | null;
  userName: string | null;
  acao: string;
  dataHora: string;
}

export interface CreateTicketRequest {
  contractId: string;
  companyId: string;
  tipo: TicketTipo;
  motivoAnulacao?: ContractCancellationReason | null;
  motivoAnulacaoOutras?: string | null;
  estado?: TicketEstado;
  prioridade?: TicketPrioridade;
  agendamento?: string | null;
  descricao?: string;
  observacoes?: string;
  userId: string;
  documentosConfirmados?: boolean;
}

export interface UpdateTicketRequest {
  tipo?: TicketTipo;
  estado?: TicketEstado;
  prioridade?: TicketPrioridade;
  agendamento?: string | null;
  descricao?: string;
  observacoes?: string;
  userId?: string;
  documentosConfirmados?: boolean;
  motivoAnulacao?: ContractCancellationReason | null;
  motivoAnulacaoOutras?: string | null;
}

export interface CreatedTicket {
  ticketId: string;
  estado: TicketEstado;
  tipo: TicketTipo;
  motivoAnulacao?: ContractCancellationReason | null;
  motivoAnulacaoOutras?: string | null;
  prioridade?: TicketPrioridade;
  agendamento?: string | null;
  descricao?: string | null;
  observacoes?: string | null;
  contractId?: string;
  companyId?: string;
  userId: string;
  userName?: string | null;
}

export interface TicketListItem {
  id: string;
  contractId: string;
  companyId: string;
  tipo: TicketTipo;
  estado: TicketEstado;
  prioridade: TicketPrioridade;
  agendamento: string | null;
  descricao: string;
  observacoes: string;
  userId: string;
  userName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TicketDetail {
  id: string;
  contractId: string;
  companyId: string;
  nomeClienteEmpresa: string | null;
  nif: number | null;
  estadoContrato: string | null;
  tipo: TicketTipo;
  motivoAnulacao?: ContractCancellationReason | null;
  motivoAnulacaoOutras?: string | null;
  estado: TicketEstado;
  prioridade: TicketPrioridade;
  agendamento: string | null;
  descricao: string;
  observacoes: string;
  anexos: TicketDocument[];
  userId: string;
  user: TicketUserSummary | null;
  followers: TicketFollower[];
  fluxo: TicketFlowEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface TransferTicketAttachmentsResult {
  transferred: number;
  ticket: TicketDetail;
}

interface TicketApiUser {
  id?: string;
  _id?: string;
  userId?: string;
  name?: string | null;
  userName?: string | null;
  username?: string | null;
}

interface TicketApiFollower extends TicketApiUser {}

interface TicketApiDocument {
  fileName?: string;
  filename?: string;
  originalName?: string;
  originalname?: string;
  mimetype?: string | null;
  size?: number | null;
  storageProvider?: string | null;
}

interface TicketApiFlowEntry {
  userId?: string | null;
  userName?: string | null;
  name?: string | null;
  acao?: string | null;
  action?: string | null;
  dataHora?: string | null;
  createdAt?: string | null;
}

export interface TicketApiModel {
  id?: string;
  _id?: string;
  ticketId?: string;
  nomeClienteEmpresa?: string | null;
  nif?: number | null;
  estadoContrato?: string | null;
  estado?: TicketEstado | 'Em Tratamento';
  tipo?: TicketTipo;
  prioridade?: TicketPrioridade;
  agendamento?: string | null;
  descricao?: string | null;
  observacoes?: string | null;
  contractId?: string;
  companyId?: string;
  userId?: string;
  userName?: string | null;
  user?: TicketApiUser | null;
  followers?: Array<TicketApiFollower | string>;
  fluxo?: TicketApiFlowEntry[];
  anexos?: TicketApiDocument[];
  documentos?: TicketApiDocument[];
  createdAt?: string;
  updatedAt?: string;
  motivoAnulacao?: ContractCancellationReason | null;
  motivoAnulacaoOutras?: string | null;
}

interface TransferTicketAttachmentsApiResponse {
  transferred?: number;
  ticket?: TicketApiModel;
  contract?: unknown;
}

interface TicketApiEnvelope {
  ticket?: TicketApiModel;
  data?: TicketApiModel;
}

interface TicketFollowerListDataEnvelope {
  tickets?: TicketApiModel[];
}

interface TicketFollowerListEnvelope {
  tickets?: TicketApiModel[];
  data?: TicketApiModel[] | TicketFollowerListDataEnvelope;
  results?: TicketApiModel[];
}

type TicketFollowerListResponse = TicketApiModel[] | TicketFollowerListEnvelope;

export const TICKET_TYPE_OPTIONS: readonly TicketTipo[] = [
  'Novo Pedido de Chamada',
  'Tratamento de Pendência',
  'Pedido de Anulação',
];

export const TICKET_STATUS_OPTIONS: readonly TicketEstado[] = [
  'Novo',
  'Concluído',
];

export const TICKET_PRIORITY_OPTIONS: readonly TicketPrioridade[] = [
  'Baixo',
  'Normal',
  'Alto',
  'Urgente',
];

export const TREATMENT_TICKET_TYPE: TicketTipo = 'Tratamento de Pendência';
export const CANCELLATION_TICKET_TYPE: TicketTipo = 'Pedido de Anulação';

export function getEffectiveTicketType(
  currentTicket: Pick<TicketDetail, 'tipo'>,
  changes: Pick<UpdateTicketRequest, 'tipo'>,
): TicketTipo {
  return changes.tipo ?? currentTicket.tipo;
}

export function hasRequiredDocuments(
  existingDocuments: readonly TicketDocument[] = [],
  newFiles: readonly File[] = [],
  removedFileNames: readonly string[] = [],
): boolean {
  const removedFiles = new Set(removedFileNames);
  const remainingDocuments = existingDocuments.filter(
    (document) => !removedFiles.has(document.fileName),
  );

  return remainingDocuments.length + newFiles.length > 0;
}

export function prepareTicketCreatePayload(
  payload: CreateTicketRequest,
  hasDocuments: boolean,
): CreateTicketRequest {
  const { documentosConfirmados: _documentosConfirmados, ...sanitizedPayload } = payload;

  if (payload.tipo === TREATMENT_TICKET_TYPE && hasDocuments) {
    return {
      ...sanitizedPayload,
      documentosConfirmados: true,
    };
  }

  return sanitizedPayload;
}

export function prepareTicketUpdatePayload(
  currentTicket: TicketDetail,
  changes: UpdateTicketRequest,
): UpdateTicketRequest {
  const { documentosConfirmados: _documentosConfirmados, ...sanitizedChanges } = changes;
  const effectiveType = getEffectiveTicketType(currentTicket, sanitizedChanges);

  if (effectiveType === TREATMENT_TICKET_TYPE) {
    return {
      ...sanitizedChanges,
      documentosConfirmados: true,
    };
  }

  return sanitizedChanges;
}

/**
 * Mantido por compatibilidade com testes/utilizadores antigos. Os novos
 * Pedidos de Anulação usam motivoAnulacao/motivoAnulacaoOutras no payload.
 */
export function buildCancellationDescription(
  currentDescription: string | null | undefined,
  reason: string,
): string {
  const description = currentDescription?.trim();
  const cancellationReason = `Motivo da anulação: ${reason.trim()}`;

  return description ? `${description}\n\n${cancellationReason}` : cancellationReason;
}

export function isDocumentConfirmationApiError(message: string | null | undefined): boolean {
  const normalizedMessage = (message ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  return (
    normalizedMessage.includes('documentosconfirmados') ||
    (normalizedMessage.includes('document') && normalizedMessage.includes('confirm'))
  );
}

@Injectable({
  providedIn: 'root',
})
export class TicketService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly baseUrl = `${environment.apiUrl}/api/tickets`;

  createTicket(payload: CreateTicketRequest): Observable<CreatedTicket> {
    return this.http
      .post<TicketApiModel | TicketApiEnvelope>(this.baseUrl, payload)
      .pipe(map((response) => this.normalizeCreatedTicket(response, payload)));
  }

  getTicketsByFollower(userId: string): Observable<TicketListItem[]> {
    return this.http
      .get<TicketFollowerListResponse>(`${this.baseUrl}/followers/${encodeURIComponent(userId)}`)
      .pipe(
        map((response) =>
          this.unwrapTicketList(response)
            .map((ticket) => this.normalizeTicketListItem(ticket))
            .filter((ticket): ticket is TicketListItem => ticket !== null)
            .filter((ticket) => this.canExposeTicketCompany(ticket.companyId)),
        ),
      );
  }

  getTicketById(ticketId: string): Observable<TicketDetail> {
    return this.http
      .get<TicketApiModel | TicketApiEnvelope>(`${this.baseUrl}/${encodeURIComponent(ticketId)}`)
      .pipe(map((response) => this.normalizeTicketDetail(response, ticketId)));
  }

  updateTicket(ticketId: string, payload: UpdateTicketRequest): Observable<TicketDetail> {
    return this.http
      .patch<TicketApiModel | TicketApiEnvelope>(
        `${this.baseUrl}/${encodeURIComponent(ticketId)}`,
        payload,
      )
      .pipe(map((response) => this.normalizeTicketDetail(response, ticketId)));
  }

  deleteTicket(ticketId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(
      `${this.baseUrl}/${encodeURIComponent(ticketId)}`,
    );
  }

  uploadAttachments(ticketId: string, files: File[]): Observable<TicketDetail> {
    const formData = new FormData();

    files.forEach((file) => {
      formData.append('files', file, file.name);
    });

    return this.http
      .post<TicketApiModel | TicketApiEnvelope>(
        `${this.baseUrl}/${encodeURIComponent(ticketId)}/attachments`,
        formData,
      )
      .pipe(map((response) => this.normalizeTicketDetail(response, ticketId)));
  }

  deleteAttachment(ticketId: string, fileName: string): Observable<TicketDetail> {
    return this.http
      .delete<TicketApiModel | TicketApiEnvelope>(
        `${this.baseUrl}/${encodeURIComponent(ticketId)}/attachments/${encodeURIComponent(
          fileName,
        )}`,
      )
      .pipe(map((response) => this.normalizeTicketDetail(response, ticketId)));
  }

  transferAttachmentsToContract(
    ticketId: string,
    fileNames: readonly string[],
  ): Observable<TransferTicketAttachmentsResult> {
    const uniqueFileNames = Array.from(
      new Set(fileNames.map((fileName) => fileName.trim()).filter(Boolean)),
    );

    return this.http
      .post<TransferTicketAttachmentsApiResponse>(
        `${this.baseUrl}/${encodeURIComponent(ticketId)}/attachments/transfer-to-contract`,
        { fileNames: uniqueFileNames },
      )
      .pipe(
        map((response) => {
          if (!response.ticket) {
            throw new Error(
              'A transferência foi concluída, mas a API não devolveu o Ticket atualizado.',
            );
          }

          return {
            transferred: Math.max(0, Number(response.transferred ?? 0)),
            ticket: this.normalizeTicketDetail(response.ticket, ticketId),
          };
        }),
      );
  }

  downloadDocument(ticketId: string, fileName: string): Observable<Blob> {
    return this.http.get(
      `${this.baseUrl}/${encodeURIComponent(ticketId)}/attachments/${encodeURIComponent(
        fileName,
      )}/download`,
      {
        responseType: 'blob',
      },
    );
  }

  normalizeSocketTicket(
    payload: TicketApiModel | TicketApiEnvelope,
    ticketId: string,
  ): TicketDetail {
    return this.normalizeTicketDetail(payload, ticketId);
  }

  normalizeSocketTicketListItem(
    payload: TicketApiModel,
    fallbackTicketId: string,
    currentTicket: TicketListItem | null = null,
  ): TicketListItem | null {
    const id =
      payload.id ?? payload._id ?? payload.ticketId ?? currentTicket?.id ?? fallbackTicketId;

    const contractId = payload.contractId ?? currentTicket?.contractId ?? '';
    const companyId = payload.companyId ?? currentTicket?.companyId ?? '';
    const tipo = payload.tipo ?? currentTicket?.tipo;
    const estado = payload.estado ?? currentTicket?.estado;
    const prioridade = payload.prioridade ?? currentTicket?.prioridade;
    const userId =
      payload.userId ??
      payload.user?.id ??
      payload.user?._id ??
      payload.user?.userId ??
      currentTicket?.userId ??
      '';

    if (!id || !contractId || !companyId || !tipo || !estado || !prioridade || !userId) {
      return null;
    }

    const now = new Date().toISOString();

    if (!this.canExposeTicketCompany(companyId)) {
      return null;
    }

    return {
      id,
      contractId,
      companyId,
      tipo,
      estado: normalizeTicketEstado(estado),
      prioridade,
      agendamento:
        payload.agendamento !== undefined
          ? payload.agendamento
          : (currentTicket?.agendamento ?? null),
      descricao:
        payload.descricao !== undefined
          ? (payload.descricao ?? '')
          : (currentTicket?.descricao ?? ''),
      observacoes:
        payload.observacoes !== undefined
          ? (payload.observacoes ?? '')
          : (currentTicket?.observacoes ?? ''),
      userId,
      userName:
        payload.userName !== undefined
          ? payload.userName
          : (payload.user?.name ?? payload.user?.userName ?? currentTicket?.userName ?? null),
      createdAt: payload.createdAt ?? currentTicket?.createdAt ?? now,
      updatedAt: payload.updatedAt ?? now,
    };
  }

  getSocketFollowerMembership(payload: TicketApiModel, userId: string): boolean | null {
    if (!Array.isArray(payload.followers)) {
      return null;
    }

    return payload.followers.some((follower) => {
      if (typeof follower === 'string') {
        return follower === userId;
      }

      return follower.id === userId || follower._id === userId || follower.userId === userId;
    });
  }

  toTicketListItem(ticket: TicketDetail): TicketListItem {
    return {
      id: ticket.id,
      contractId: ticket.contractId,
      companyId: ticket.companyId,
      tipo: ticket.tipo,
      estado: ticket.estado,
      prioridade: ticket.prioridade,
      agendamento: ticket.agendamento,
      descricao: ticket.descricao,
      observacoes: ticket.observacoes,
      userId: ticket.userId,
      userName: ticket.user?.name ?? ticket.user?.username ?? null,
      createdAt: ticket.createdAt,
      updatedAt: ticket.updatedAt,
    };
  }

  private canExposeTicketCompany(companyId: string): boolean {
    const user = this.auth.getCurrentUser();

    if (isRestrictedB2BCompany(companyId) && !canAccessB2BContracts(user)) {
      return false;
    }

    if (isEdpCompany(companyId) && !canAccessEdp(user)) {
      return false;
    }

    return true;
  }

  private unwrapTicketList(response: TicketFollowerListResponse): TicketApiModel[] {
    if (Array.isArray(response)) {
      return response;
    }

    if (Array.isArray(response.tickets)) {
      return response.tickets;
    }

    if (Array.isArray(response.results)) {
      return response.results;
    }

    if (Array.isArray(response.data)) {
      return response.data;
    }

    if (response.data && Array.isArray(response.data.tickets)) {
      return response.data.tickets;
    }

    return [];
  }

  private normalizeTicketListItem(ticket: TicketApiModel): TicketListItem | null {
    const id = ticket.id ?? ticket._id ?? ticket.ticketId ?? '';

    if (!id) {
      return null;
    }

    const userId =
      ticket.userId ?? ticket.user?.id ?? ticket.user?._id ?? ticket.user?.userId ?? '';

    return {
      id,
      contractId: ticket.contractId ?? '',
      companyId: ticket.companyId ?? '',
      tipo: ticket.tipo ?? 'Tratamento de Pendência',
      estado: normalizeTicketEstado(ticket.estado),
      prioridade: ticket.prioridade ?? 'Normal',
      agendamento: ticket.agendamento ?? null,
      descricao: ticket.descricao ?? '',
      observacoes: ticket.observacoes ?? '',
      userId,
      userName: ticket.userName ?? ticket.user?.name ?? ticket.user?.userName ?? null,
      createdAt: ticket.createdAt ?? '',
      updatedAt: ticket.updatedAt ?? '',
    };
  }

  private normalizeCreatedTicket(
    response: TicketApiModel | TicketApiEnvelope,
    payload: CreateTicketRequest,
  ): CreatedTicket {
    const ticket = this.unwrapTicket(response);
    const ticketId = ticket.ticketId ?? ticket.id ?? ticket._id;

    if (!ticketId) {
      throw new Error('O Ticket foi criado, mas a API não devolveu o respetivo identificador.');
    }

    return {
      ticketId,
      estado: normalizeTicketEstado(ticket.estado),
      tipo: ticket.tipo ?? payload.tipo,
      motivoAnulacao: ticket.motivoAnulacao ?? payload.motivoAnulacao ?? null,
      motivoAnulacaoOutras: ticket.motivoAnulacaoOutras ?? payload.motivoAnulacaoOutras ?? null,
      prioridade: ticket.prioridade ?? payload.prioridade ?? 'Normal',
      agendamento: ticket.agendamento ?? payload.agendamento ?? null,
      descricao: ticket.descricao ?? payload.descricao ?? null,
      observacoes: ticket.observacoes ?? payload.observacoes ?? null,
      contractId: ticket.contractId ?? payload.contractId,
      companyId: ticket.companyId ?? payload.companyId,
      userId: ticket.userId ?? payload.userId,
      userName: ticket.userName ?? ticket.user?.name ?? ticket.user?.userName ?? null,
    };
  }

  private normalizeTicketDetail(
    response: TicketApiModel | TicketApiEnvelope,
    fallbackTicketId: string,
  ): TicketDetail {
    const ticket = this.unwrapTicket(response);
    const id = ticket.id ?? ticket._id ?? ticket.ticketId ?? fallbackTicketId;

    if (!id) {
      throw new Error('A API não devolveu um identificador válido para o Ticket.');
    }

    const userId =
      ticket.userId ?? ticket.user?.id ?? ticket.user?._id ?? ticket.user?.userId ?? '';

    const userName = ticket.userName ?? ticket.user?.name ?? ticket.user?.userName ?? null;

    const username = ticket.user?.username ?? null;

    if (!this.canExposeTicketCompany(ticket.companyId ?? '')) {
      throw new HttpErrorResponse({
        status: 403,
        statusText: 'Forbidden',
        error: { message: 'Não tem acesso à Portulogos B2B.' },
      });
    }

    return {
      id,
      contractId: ticket.contractId ?? '',
      companyId: ticket.companyId ?? '',
      nomeClienteEmpresa: ticket.nomeClienteEmpresa ?? null,
      nif: typeof ticket.nif === 'number' ? ticket.nif : null,
      estadoContrato:
        typeof ticket.estadoContrato === 'string' && ticket.estadoContrato.trim()
          ? ticket.estadoContrato.trim()
          : null,
      tipo: ticket.tipo ?? 'Tratamento de Pendência',
      motivoAnulacao: ticket.motivoAnulacao ?? null,
      motivoAnulacaoOutras: ticket.motivoAnulacaoOutras ?? null,
      estado: normalizeTicketEstado(ticket.estado),
      prioridade: ticket.prioridade ?? 'Normal',
      agendamento: ticket.agendamento ?? null,
      descricao: ticket.descricao ?? '',
      observacoes: ticket.observacoes ?? '',
      anexos: this.normalizeDocuments(ticket.anexos ?? ticket.documentos ?? []),
      userId,
      user: userId
        ? {
            id: userId,
            name: userName,
            username,
          }
        : null,
      followers: this.normalizeFollowers(ticket.followers ?? []),
      fluxo: this.normalizeFlow(ticket.fluxo ?? []),
      createdAt: ticket.createdAt ?? '',
      updatedAt: ticket.updatedAt ?? '',
    };
  }

  private normalizeFollowers(followers: Array<TicketApiFollower | string>): TicketFollower[] {
    return followers
      .map((follower) => {
        if (typeof follower === 'string') {
          return {
            id: follower,
            name: null,
            username: null,
          };
        }

        return {
          id: follower.id ?? follower._id ?? follower.userId ?? '',
          name: follower.name ?? follower.userName ?? null,
          username: follower.username ?? null,
        };
      })
      .filter((follower) => Boolean(follower.id));
  }

  private normalizeFlow(entries: TicketApiFlowEntry[]): TicketFlowEntry[] {
    return entries
      .map((entry) => ({
        userId: entry.userId ?? null,
        userName: entry.userName ?? entry.name ?? null,
        acao: entry.acao ?? entry.action ?? '',
        dataHora: entry.dataHora ?? entry.createdAt ?? '',
      }))
      .filter((entry) => Boolean(entry.acao || entry.dataHora));
  }

  private normalizeDocuments(documents: TicketApiDocument[]): TicketDocument[] {
    return documents
      .map((document) => {
        const fileName = document.fileName ?? document.filename ?? '';

        return {
          fileName,
          originalName: document.originalName ?? document.originalname ?? fileName,
          mimetype: document.mimetype ?? null,
          size: typeof document.size === 'number' ? document.size : null,
          storageProvider: document.storageProvider ?? null,
        };
      })
      .filter((document) => Boolean(document.fileName));
  }

  private unwrapTicket(response: TicketApiModel | TicketApiEnvelope): TicketApiModel {
    const envelope = response as TicketApiEnvelope;

    if (envelope.ticket || envelope.data) {
      return envelope.ticket ?? envelope.data ?? {};
    }

    return response as TicketApiModel;
  }
}
