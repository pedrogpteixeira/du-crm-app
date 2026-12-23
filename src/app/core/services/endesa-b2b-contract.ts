import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';
import type { Campaign } from './campaign';
import { ContractCreationResponse } from './contract-preflight';
import type { ContractFlowEntry, ContractTicketSummary } from '../models/contract-activity';
import {
  ContractKanbanQuery,
  ContractListItemBase,
  ContractKanbanResponse,
  buildContractFiltersParams,
} from '../utils/contract-kanban';
import {
  ContractTableQuery,
  ContractTableResponse,
  buildContractTableParams,
} from '../utils/contract-table';
import { ENDESA_B2B_COMPANY_ID } from '../config/endesa-b2b-access';

export type EndesaB2BContractStatus =
  | 'Pedido de Contratação'
  | 'Pedido de Proposta'
  | 'Pendente Docs'
  | 'Documentos Enviados'
  | 'Não Conformidade'
  | 'Pendente Assinatura'
  | 'Registo Plataforma Endesa'
  | 'Cancelado'
  | 'Ativo'
  | 'Parcialmente Baixa'
  | 'Baixa';

export const ENDESA_B2B_CONTRACT_STATUSES: readonly EndesaB2BContractStatus[] = [
  'Pedido de Contratação',
  'Pedido de Proposta',
  'Pendente Docs',
  'Documentos Enviados',
  'Não Conformidade',
  'Pendente Assinatura',
  'Registo Plataforma Endesa',
  'Cancelado',
  'Ativo',
  'Parcialmente Baixa',
  'Baixa',
];

export const ENDESA_B2B_SEGMENT_OPTIONS = ['Empresarial', 'Condomínios'] as const;
export const ENDESA_B2B_TARIFF_TYPE_OPTIONS = ['MT', 'BTE', 'BTN'] as const;
export const ENDESA_B2B_LOYALTY_OPTIONS = ['12 meses', '24 meses'] as const;

export interface EndesaB2BContractListUser {
  id: string;
  name: string;
}

export interface EndesaB2BContract {
  indexed?: boolean;
  id: string;
  nomeClienteEmpresa: string;
  nif: number;
  estado: EndesaB2BContractStatus;
  tipoSegmento?: string;
  tipoProduto?: string;
  tipoTarifa?: string;
  go?: string;
  consumo?: string;
  user: EndesaB2BContractListUser | null;
  nomeRegistoCE?: string;
  observacoes?: string;
  observacoesInternas?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface EndesaB2BContractUser {
  id: string;
  name: string;
}

export interface EndesaB2BContractDocument {
  originalName: string;
  fileName: string;
  path: string;
  storageKey: string;
  storageProvider: string;
  mimetype: string;
  size: number;
  _id: string;
}

export interface EndesaB2BContractTeamVisibility {
  teamId: string;
  minimumPositionIndex: number;
}

export interface EndesaB2BContractTeam {
  id: string;
  name: string;
  registrationNumber: number;
  minimumPositionIndex: number;
  minimumPosition?: string;
  teamId?: string;
}

export interface EndesaB2BContractFollower {
  id: string;
  name: string;
}

export interface EndesaB2BContractCampaign {
  id: string | null;
  name: string;
}

export interface EndesaB2BContractDetail {
  indexed?: boolean;
  id: string;
  companyId: string;
  clientId: string;

  tipoSegmento: string;
  tipoProduto: string;
  tipoTarifa?: string;
  contratacao: string;
  tipoContratacaoLuz: string;
  tipoContratacaoGas: string;

  controleQualidade: string;
  codigoRegistoCE: string;
  nomeRegistoCE: string;

  estado: EndesaB2BContractStatus;

  motivoAnulacao?: string | null;
  motivoAnulacaoOutras?: string | null;

  agendamento?: string;
  dataAssinatura?: string;
  dataContrato?: string;
  dataRegisto?: string;
  dataAtivacaoCPE?: string;
  dataBaixaCPE?: string;
  dataAtivacaoCUI?: string;
  dataBaixaCUI?: string;

  nomeClienteEmpresa: string;
  nomeGerente?: string;
  nomeResponsavel?: string;
  contactoResponsavel?: number | null;
  nif: number;
  telefone: number;
  email: string;
  cae: string;
  crc: string;

  moradaInstalacao: string;
  moradaFaturacao: string;

  faturaEletronica: boolean;
  emailFaturaEletronica?: string;
  debitoDireto: boolean;
  iban: string;

  campaign: EndesaB2BContractCampaign | null;
  campaigns?: Campaign[];
  fidelizacao?: string | null;
  go?: string;
  consumo?: string;
  antigaComercializadora: string;

  cpe: string;
  cui: string;
  potencia: string | number;
  escalao?: number;
  cicloHorario: string;
  nivelTensao: string;

  documentos: EndesaB2BContractDocument[];

  observacoes: string;
  observacoesInternas?: string;

  user: EndesaB2BContractUser | null;
  teams: EndesaB2BContractTeam[];
  followers: EndesaB2BContractFollower[];

  createdAt: string;
  updatedAt: string;

  fluxo?: ContractFlowEntry[];
  tickets?: ContractTicketSummary[];
}

export interface CreateEndesaB2BContractRequest {
  indexed?: boolean;
  clientId: string;
  companyId: string;

  tipoSegmento?: string;
  tipoProduto?: string;
  tipoTarifa?: string;
  contratacao?: string;
  tipoContratacaoLuz?: string;
  tipoContratacaoGas?: string;

  controleQualidade?: string;
  codigoRegistoCE?: string;
  nomeRegistoCE?: string;

  estado?: EndesaB2BContractStatus;

  motivoAnulacao?: string | null;
  motivoAnulacaoOutras?: string | null;

  agendamento?: string;
  dataAssinatura?: string;
  dataContrato?: string;
  dataRegisto?: string;
  dataAtivacaoCPE?: string;
  dataBaixaCPE?: string;
  dataAtivacaoCUI?: string;
  dataBaixaCUI?: string;

  nomeClienteEmpresa: string;
  nomeGerente?: string;
  nomeResponsavel?: string;
  contactoResponsavel?: number;
  nif: number;
  telefone?: number;
  email?: string;
  cae?: string;
  crc?: string;

  moradaInstalacao?: string;
  moradaFaturacao?: string;

  faturaEletronica?: boolean;
  emailFaturaEletronica?: string;
  debitoDireto?: boolean;
  iban?: string;

  campanha?: string;
  fidelizacao?: string;
  go?: string;
  consumo?: string;
  antigaComercializadora?: string;

  cpe?: string;
  cui?: string;
  potencia?: string | number;
  escalao?: number;
  cicloHorario?: string;
  nivelTensao?: string;

  observacoes?: string;
  observacoesInternas?: string;

  userId: string;
  teams?: EndesaB2BContractTeamVisibility[];
}

export type UpdateEndesaB2BContractRequest = Partial<
  Omit<
    CreateEndesaB2BContractRequest,
    | 'clientId'
    | 'companyId'
    | 'userId'
    | 'teams'
    | 'nif'
    | 'telefone'
    | 'contactoResponsavel'
    | 'potencia'
    | 'escalao'
    | 'dataRegisto'
    | 'dataAtivacaoCPE'
    | 'dataBaixaCPE'
    | 'dataAtivacaoCUI'
    | 'dataBaixaCUI'
  >
> & {
  dataRegisto?: string | null;
  dataAtivacaoCPE?: string | null;
  dataBaixaCPE?: string | null;
  dataAtivacaoCUI?: string | null;
  dataBaixaCUI?: string | null;
  nif?: number | null;
  telefone?: number | null;
  contactoResponsavel?: number | null;
  potencia?: string | number | null;
  escalao?: number | null;
  observacoesInternas?: string;
};

export type EndesaB2BContractList = ContractListItemBase<EndesaB2BContractStatus> & { indexed?: boolean };

@Injectable({ providedIn: 'root' })
export class EndesaB2BContractService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;
  private readonly baseUrl = `${this.apiUrl}/api/contracts/endesa-b2b`;

  readonly companyId = ENDESA_B2B_COMPANY_ID;

  getEndesaB2BContracts(
    userId: string,
    query: ContractKanbanQuery = {},
  ): Observable<ContractKanbanResponse<EndesaB2BContractList>> {
    const params = buildContractFiltersParams(query.filters, query.offset ?? 5, query.estado);

    return this.http.get<ContractKanbanResponse<EndesaB2BContractList>>(
      `${this.baseUrl}/followers/${encodeURIComponent(userId)}`,
      { params },
    );
  }

  getTableContracts(
    userId: string,
    query: ContractTableQuery = {},
  ): Observable<ContractTableResponse<EndesaB2BContractList>> {
    const params = buildContractTableParams(query);

    return this.http.get<ContractTableResponse<EndesaB2BContractList>>(
      `${this.baseUrl}/followers/${encodeURIComponent(userId)}/table`,
      { params },
    );
  }

  getEndesaB2BContractById(contractId: string): Observable<EndesaB2BContractDetail> {
    return this.http.get<EndesaB2BContractDetail>(
      `${this.baseUrl}/${encodeURIComponent(contractId)}`,
    );
  }

  createEndesaB2BContract(
    payload: CreateEndesaB2BContractRequest,
  ): Observable<ContractCreationResponse<EndesaB2BContractDetail>> {
    return this.http.post<ContractCreationResponse<EndesaB2BContractDetail>>(this.baseUrl, {
      ...payload,
      companyId: ENDESA_B2B_COMPANY_ID,
    });
  }

  updateEndesaB2BContract(
    contractId: string,
    payload: UpdateEndesaB2BContractRequest,
  ): Observable<EndesaB2BContractDetail> {
    return this.http.patch<EndesaB2BContractDetail>(
      `${this.baseUrl}/${encodeURIComponent(contractId)}`,
      payload,
    );
  }

  deleteContract(contractId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.baseUrl}/${encodeURIComponent(contractId)}`);
  }

  uploadAttachments(contractId: string, files: File[]): Observable<EndesaB2BContractDetail> {
    const formData = new FormData();
    files.forEach((file) => formData.append('files', file, file.name));

    return this.http.post<EndesaB2BContractDetail>(
      `${this.baseUrl}/${encodeURIComponent(contractId)}/attachments`,
      formData,
    );
  }

  deleteAttachment(contractId: string, fileName: string): Observable<EndesaB2BContractDetail> {
    return this.http.delete<EndesaB2BContractDetail>(
      `${this.baseUrl}/${encodeURIComponent(contractId)}/attachments/${encodeURIComponent(fileName)}`,
    );
  }

  downloadDocument(contractId: string, document: EndesaB2BContractDocument): Observable<Blob> {
    return this.http.get(
      `${this.baseUrl}/${encodeURIComponent(contractId)}/attachments/${encodeURIComponent(document.fileName)}/download`,
      { responseType: 'blob' },
    );
  }
}
