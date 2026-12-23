import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import type { Campaign } from './campaign';
import type { RepsolSvaType } from '../utils/repsol-sva';

import { ContractCreationResponse } from './contract-preflight';

import type { ContractFlowEntry, ContractTicketSummary } from '../models/contract-activity';

import { environment } from '../../../environments/environment';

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
export type RepsolContractStatus =
  | 'Pedido de Chamada'
  | 'Em validação'
  | 'Chamada Efetuada'
  | 'Pendente Assinatura Digital'
  | 'Não Conformidade'
  | 'Não Conformidade Broker'
  | 'Pendente Docs'
  | 'Documentos Enviados'
  | 'Processos sem DDc - A validar'
  | 'Atribuído'
  | 'Acesso RPE'
  | 'Eswich'
  | 'Em curso'
  | 'Ativo'
  | 'Parcialmente Baixa'
  | 'Cancelado'
  | 'Baixa';

export const REPSOL_CONTRACT_STATUSES: readonly RepsolContractStatus[] = [
  'Pedido de Chamada',
  'Em validação',
  'Chamada Efetuada',
  'Pendente Assinatura Digital',
  'Não Conformidade',
  'Não Conformidade Broker',
  'Pendente Docs',
  'Documentos Enviados',
  'Processos sem DDc - A validar',
  'Atribuído',
  'Acesso RPE',
  'Eswich',
  'Em curso',
  'Ativo',
  'Parcialmente Baixa',
  'Cancelado',
  'Baixa',
];

export interface RepsolContractListUser {
  id: string;
  name: string;
}

export interface RepsolContract {
  idRegisto?: string;
  indexed?: boolean;
  sva?: boolean;
  tipoSVA?: RepsolSvaType | null;
  id: string;

  nomeClienteEmpresa: string;
  nif: number;

  estado: RepsolContractStatus;

  tipoSegmento?: string;
  tipoProduto?: string;

  user: RepsolContractListUser | null;

  nomeRegistoCE?: string;

  observacoes?: string;
  observacoesInternas?: string;

  createdAt?: string;
  updatedAt?: string;
}

export interface RepsolContractUser {
  id: string;
  name: string;
}

export interface RepsolContractDocument {
  originalName: string;
  fileName: string;
  path: string;
  storageKey: string;
  storageProvider: string;
  mimetype: string;
  size: number;
  _id: string;
}

export interface RepsolContractTeamVisibility {
  teamId: string;
  minimumPositionIndex: number;
}

export interface RepsolContractTeam {
  id: string;
  name: string;
  registrationNumber: number;
  minimumPositionIndex: number;
  minimumPosition?: string;
  teamId?: string;
}

export interface RepsolContractFollower {
  id: string;
  name: string;
}

export interface RepsolContractCampaign {
  id: string | null;
  name: string;
}

export interface RepsolContractDetail {
  idRegisto?: string;
  indexed?: boolean;
  id: string;
  companyId: string;
  clientId: string;

  tipoSegmento: string;
  tipoProduto: string;
  contratacao: string;
  tipoContratacaoLuz: string;
  tipoContratacaoGas: string;

  controleQualidade: string;
  codigoRegistoCE: string;
  nomeRegistoCE: string;

  estado: RepsolContractStatus;

  motivoAnulacao?: string | null;
  motivoAnulacaoOutras?: string | null;

  agendamento?: string;
  dataAssinatura?: string | null;
  dataContrato?: string;
  dataRegisto?: string;
  dataAtivacaoCPE?: string;
  dataBaixaCPE?: string;
  dataAtivacaoCUI?: string;
  dataBaixaCUI?: string;

  nomeClienteEmpresa: string;
  nif: number;
  telefone: number;
  email: string;
  cae: string;
  crc: string;

  moradaInstalacao: string;
  moradaFaturacao: string;

  faturaEletronica: boolean;
  emailFaturaEletronica?: string;
  sva: boolean;
  tipoSVA?: RepsolSvaType | null;
  debitoDireto: boolean;
  iban: string;

  campaign: RepsolContractCampaign | null;
  campaigns?: Campaign[];
  antigaComercializadora: string;

  cpe: string;
  cui: string;
  potencia: string | number;
  escalao?: number;
  cicloHorario: string;
  nivelTensao: string;

  documentos: RepsolContractDocument[];

  observacoes: string;
  observacoesInternas?: string;

  user: RepsolContractUser | null;
  teams: RepsolContractTeam[];
  followers: RepsolContractFollower[];

  createdAt: string;
  updatedAt: string;

  fluxo?: ContractFlowEntry[];
  tickets?: ContractTicketSummary[];
}

export interface CreateRepsolContractRequest {
  idRegisto?: string;
  indexed?: boolean;
  clientId: string;
  companyId: string;

  tipoSegmento?: string;
  tipoProduto?: string;
  contratacao?: string;
  tipoContratacaoLuz?: string;
  tipoContratacaoGas?: string;

  controleQualidade?: string;
  codigoRegistoCE?: string;
  nomeRegistoCE?: string;

  estado?: RepsolContractStatus;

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
  nif: number;
  telefone?: number;
  email?: string;
  cae?: string;
  crc?: string;

  moradaInstalacao?: string;
  moradaFaturacao?: string;

  faturaEletronica?: boolean;
  emailFaturaEletronica?: string;
  sva?: boolean;
  tipoSVA?: RepsolSvaType | null;
  debitoDireto?: boolean;
  iban?: string;

  campanha?: string;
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
  teams?: RepsolContractTeamVisibility[];
}

export type UpdateRepsolContractRequest = Partial<
  Omit<
    CreateRepsolContractRequest,
    | 'clientId'
    | 'companyId'
    | 'userId'
    | 'teams'
    | 'nif'
    | 'telefone'
    | 'potencia'
    | 'escalao'
    | 'dataAssinatura'
    | 'dataRegisto'
    | 'dataAtivacaoCPE'
    | 'dataBaixaCPE'
    | 'dataAtivacaoCUI'
    | 'dataBaixaCUI'
  >
> & {
  dataAssinatura?: string | null;
  dataRegisto?: string | null;
  dataAtivacaoCPE?: string | null;
  dataBaixaCPE?: string | null;
  dataAtivacaoCUI?: string | null;
  dataBaixaCUI?: string | null;
  nif?: number | null;
  telefone?: number | null;
  potencia?: string | number | null;
  escalao?: number | null;

  /*
   * Mantém explicitamente string para permitir:
   *
   * {
   *   observacoesInternas: ''
   * }
   *
   * e assim limpar o campo através do PATCH.
   */
  observacoesInternas?: string;
};

export type RepsolContractList = ContractListItemBase<RepsolContractStatus> & { indexed?: boolean; sva?: boolean; tipoSVA?: RepsolSvaType | null; idRegisto?: string };

@Injectable({
  providedIn: 'root',
})
export class RepsolContractService {
  private readonly http = inject(HttpClient);

  private readonly apiUrl = environment.apiUrl;

  getRepsolContracts(
    userId: string,
    query: ContractKanbanQuery = {},
  ): Observable<ContractKanbanResponse<RepsolContractList>> {
    const params = buildContractFiltersParams(query.filters, query.offset ?? 5, query.estado);

    return this.http.get<ContractKanbanResponse<RepsolContractList>>(
      `${this.apiUrl}/api/contracts/repsol/followers/${userId}`,
      { params },
    );
  }

  getTableContracts(
    userId: string,
    query: ContractTableQuery = {},
  ): Observable<ContractTableResponse<RepsolContractList>> {
    const params = buildContractTableParams(query);

    return this.http.get<ContractTableResponse<RepsolContractList>>(
      `${this.apiUrl}/api/contracts/repsol/followers/${userId}/table`,
      { params },
    );
  }

  getRepsolContractById(contractId: string): Observable<RepsolContractDetail> {
    return this.http.get<RepsolContractDetail>(`${this.apiUrl}/api/contracts/repsol/${contractId}`);
  }

  createRepsolContract(
    payload: CreateRepsolContractRequest,
  ): Observable<ContractCreationResponse<RepsolContractDetail>> {
    return this.http.post<ContractCreationResponse<RepsolContractDetail>>(
      `${this.apiUrl}/api/contracts/repsol`,
      payload,
    );
  }

  updateRepsolContract(
    contractId: string,
    payload: UpdateRepsolContractRequest,
  ): Observable<RepsolContractDetail> {
    return this.http.patch<RepsolContractDetail>(
      `${this.apiUrl}/api/contracts/repsol/${contractId}`,
      payload,
    );
  }

  deleteContract(contractId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/api/contracts/repsol/${encodeURIComponent(contractId)}`);
  }

  uploadAttachments(contractId: string, files: File[]): Observable<RepsolContractDetail> {
    const formData = new FormData();

    files.forEach((file) => {
      formData.append('files', file, file.name);
    });

    return this.http.post<RepsolContractDetail>(
      `${this.apiUrl}/api/contracts/repsol/${contractId}/attachments`,
      formData,
    );
  }

  deleteAttachment(contractId: string, fileName: string): Observable<RepsolContractDetail> {
    return this.http.delete<RepsolContractDetail>(
      `${this.apiUrl}/api/contracts/repsol/${contractId}/attachments/${encodeURIComponent(
        fileName,
      )}`,
    );
  }

  downloadDocument(contractId: string, document: RepsolContractDocument): Observable<Blob> {
    return this.http.get(
      `${this.apiUrl}/api/contracts/repsol/${contractId}/attachments/${encodeURIComponent(
        document.fileName,
      )}/download`,
      {
        responseType: 'blob',
      },
    );
  }
}
