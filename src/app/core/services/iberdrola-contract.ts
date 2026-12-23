import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import type { Campaign } from './campaign';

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
export const IBERDROLA_COMPANY_ID = 'cmp_JHtuvY63fm' as const;

export type IberdrolaTipoSegmento = 'Residencial' | 'Empresarial' | 'Condomínios';

export type IberdrolaTipoProduto = 'Luz' | 'Luz + Gás' | 'Gás';

export type IberdrolaContratacao =
  'Contratação Digital' | 'Contratação Papel' | 'Contratação Tablet';

export type IberdrolaTipoContratacao =
  'Mudança de Comercializadora' | 'Mudança de Comercializadora & AT' | 'Entrada Direta';

export type IberdrolaContractStatus =
  | 'Pedido de Contratação'
  | 'Pedido de Simulação'
  | 'Pendente Validação Comercial'
  | 'Pedido SMS (RGPD)'
  | 'Pedido VTV'
  | 'Pendente SMS "Cond Contratuais"'
  | 'Não Conformidade'
  | 'Pendente Docs'
  | 'Documentos Enviados'
  | 'BackOffice'
  | 'Controle'
  | 'Pedido de Fornecimento'
  | 'Em fornecimento'
  | 'Ativo'
  | 'Parcialmente Baixa'
  | 'Cancelado'
  | 'Baixa';

export const IBERDROLA_CONTRACT_STATUSES: readonly IberdrolaContractStatus[] = [
  'Pedido de Contratação',
  'Pedido de Simulação',
  'Pendente Validação Comercial',
  'Pedido SMS (RGPD)',
  'Pedido VTV',
  'Pendente SMS "Cond Contratuais"',
  'Não Conformidade',
  'Pendente Docs',
  'Documentos Enviados',
  'BackOffice',
  'Controle',
  'Pedido de Fornecimento',
  'Em fornecimento',
  'Ativo',
  'Parcialmente Baixa',
  'Cancelado',
  'Baixa',
];

export type IberdrolaCicloHorario =
  | 'Simples'
  | 'Bi-Horário Diário'
  | 'Bi-Horário Semanal'
  | 'Tri-Horário Diário'
  | 'Tri-Horário Semanal'
  | 'Tetra-Horário'
  | (string & {});

export type IberdrolaNivelTensao = 'Monofásico' | 'Trifásico'
  | (string & {});

export const IBERDROLA_POWER_SUGGESTIONS = [
  '1.15',
  '2.30',
  '3.45',
  '4.60',
  '5.75',
  '6.90',
  '10.35',
  '13.80',
  '17.25',
  '20.70',
  '27.60',
  '34.50',
  '41.40',
] as const;

export const IBERDROLA_GAS_LEVEL_SUGGESTIONS = ['1', '2', '3', '4'] as const;

export interface IberdrolaContractListUser {
  id: string;
  name: string;
}

export interface IberdrolaContract {
  indexed?: boolean;
  id: string;
  idVenda?: string;
  nomeClienteEmpresa: string;
  nif: number;
  estado: IberdrolaContractStatus;
  tipoSegmento?: IberdrolaTipoSegmento;
  tipoProduto?: IberdrolaTipoProduto;
  PEL?: boolean;
  PELPlus?: boolean;
  MGI?: boolean;
  nomeRegistoCE?: string;
  user: IberdrolaContractListUser | null;
  observacoes?: string;
  observacoesInternas?: string;

  createdAt?: string;
  updatedAt?: string;
}

export interface IberdrolaContractUser {
  id: string;
  name: string;
}

export interface IberdrolaContractDocument {
  originalName: string;
  fileName: string;
  path: string;
  storageKey: string;
  storageProvider: string;
  mimetype: string;
  size: number;
  _id: string;
}

export interface IberdrolaContractTeamVisibility {
  teamId: string;
  minimumPositionIndex: number;
}

export interface IberdrolaContractTeam {
  id: string;
  name: string;
  registrationNumber: number | null;
  minimumPositionIndex: number;
  minimumPosition?: string;
  teamId?: string;
}

export interface IberdrolaContractFollower {
  id: string;
  name: string;
}

export interface IberdrolaContractCampaign {
  id: string | null;
  name: string;
}

export interface IberdrolaContractDetail {
  indexed?: boolean;
  id: string;
  companyId: string;
  clientId: string;
  idVenda?: string;

  tipoSegmento: IberdrolaTipoSegmento;
  tipoProduto: IberdrolaTipoProduto;
  contratacao: IberdrolaContratacao;
  tipoContratacaoLuz?: IberdrolaTipoContratacao;
  tipoContratacaoGas?: IberdrolaTipoContratacao;

  /*
   * O módulo Yes Energy atual trata controleQualidade como texto livre.
   * Sem um DTO Iberdrola disponível no frontend, mantemos a mesma tipagem.
   */
  controleQualidade?: string;
  nomeRegistoCE?: string;
  codigoRegistoCE?: string;
  estado: IberdrolaContractStatus;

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
  cartaoCidadao?: string;
  telefone: number;
  email?: string;
  cae?: string;
  crc?: string;

  moradaInstalacao?: string;
  moradaFaturacao?: string;

  faturaEletronica: boolean;
  emailFaturaEletronica?: string;
  debitoDireto: boolean;
  PEL?: boolean;
  PELPlus?: boolean;
  MGI?: boolean;
  iban?: string;

  campaign: IberdrolaContractCampaign | null;
  campaigns?: Campaign[];
  antigaComercializadora?: string;
  cpe?: string;
  cui?: string;
  potencia?: string;
  escalao?: string;
  cicloHorario?: IberdrolaCicloHorario;
  nivelTensao?: IberdrolaNivelTensao;

  documentos: IberdrolaContractDocument[];
  observacoes?: string;
  observacoesInternas?: string;

  user: IberdrolaContractUser | null;
  teams: IberdrolaContractTeam[];
  followers: IberdrolaContractFollower[];
  createdAt: string;
  updatedAt: string;

  fluxo?: ContractFlowEntry[];
  tickets?: ContractTicketSummary[];
}

export interface CreateIberdrolaContractRequest {
  indexed?: boolean;
  companyId: typeof IBERDROLA_COMPANY_ID;
  clientId: string;
  idVenda?: string;

  tipoSegmento: IberdrolaTipoSegmento;
  tipoProduto: IberdrolaTipoProduto;
  contratacao: IberdrolaContratacao;
  tipoContratacaoLuz?: IberdrolaTipoContratacao;
  tipoContratacaoGas?: IberdrolaTipoContratacao;

  controleQualidade?: string;
  nomeRegistoCE?: string;
  codigoRegistoCE?: string;
  estado?: IberdrolaContractStatus;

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
  cartaoCidadao?: string;
  telefone: number;
  email?: string;
  cae?: string;
  crc?: string;

  moradaInstalacao?: string;
  moradaFaturacao?: string;

  faturaEletronica?: boolean;
  emailFaturaEletronica?: string;
  debitoDireto?: boolean;
  PEL?: boolean;
  PELPlus?: boolean;
  MGI?: boolean;
  iban?: string;

  campanha: string;
  antigaComercializadora?: string;
  cpe?: string;
  cui?: string;
  potencia?: string;
  escalao?: string;
  cicloHorario?: IberdrolaCicloHorario;
  nivelTensao?: IberdrolaNivelTensao;

  observacoes?: string;
  observacoesInternas?: string;
  userId: string;
  teams?: IberdrolaContractTeamVisibility[];
}

export type UpdateIberdrolaContractRequest = Partial<
  Omit<
    CreateIberdrolaContractRequest,
    | 'companyId'
    | 'clientId'
    | 'userId'
    | 'teams'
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
  observacoes?: string;
  observacoesInternas?: string;
};

export type IberdrolaContractList = ContractListItemBase<IberdrolaContractStatus> & { indexed?: boolean };

@Injectable({
  providedIn: 'root',
})
export class IberdrolaContractService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;

  getIberdrolaContracts(
    userId: string,
    query: ContractKanbanQuery = {},
  ): Observable<ContractKanbanResponse<IberdrolaContractList>> {
    const params = buildContractFiltersParams(query.filters, query.offset ?? 5, query.estado);

    return this.http.get<ContractKanbanResponse<IberdrolaContractList>>(
      `${this.apiUrl}/api/contracts/iberdrola/followers/${userId}`,
      { params },
    );
  }

  getTableContracts(
    userId: string,
    query: ContractTableQuery = {},
  ): Observable<ContractTableResponse<IberdrolaContractList>> {
    const params = buildContractTableParams(query);

    return this.http.get<ContractTableResponse<IberdrolaContractList>>(
      `${this.apiUrl}/api/contracts/iberdrola/followers/${userId}/table`,
      { params },
    );
  }

  getIberdrolaContractById(contractId: string): Observable<IberdrolaContractDetail> {
    return this.http.get<IberdrolaContractDetail>(
      `${this.apiUrl}/api/contracts/iberdrola/${contractId}`,
    );
  }

  createIberdrolaContract(
    payload: CreateIberdrolaContractRequest,
  ): Observable<ContractCreationResponse<IberdrolaContractDetail>> {
    return this.http.post<ContractCreationResponse<IberdrolaContractDetail>>(
      `${this.apiUrl}/api/contracts/iberdrola`,
      payload,
    );
  }

  updateIberdrolaContract(
    contractId: string,
    payload: UpdateIberdrolaContractRequest,
  ): Observable<IberdrolaContractDetail> {
    return this.http.patch<IberdrolaContractDetail>(
      `${this.apiUrl}/api/contracts/iberdrola/${contractId}`,
      payload,
    );
  }

  deleteContract(contractId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/api/contracts/iberdrola/${encodeURIComponent(contractId)}`);
  }

  uploadAttachments(contractId: string, files: File[]): Observable<IberdrolaContractDetail> {
    const formData = new FormData();

    files.forEach((file) => {
      formData.append('files', file, file.name);
    });

    return this.http.post<IberdrolaContractDetail>(
      `${this.apiUrl}/api/contracts/iberdrola/${contractId}/attachments`,
      formData,
    );
  }

  deleteAttachment(contractId: string, fileName: string): Observable<IberdrolaContractDetail> {
    return this.http.delete<IberdrolaContractDetail>(
      `${this.apiUrl}/api/contracts/iberdrola/${contractId}/attachments/${encodeURIComponent(
        fileName,
      )}`,
    );
  }

  downloadDocument(contractId: string, document: IberdrolaContractDocument): Observable<Blob> {
    return this.http.get(
      `${this.apiUrl}/api/contracts/iberdrola/${contractId}/attachments/${encodeURIComponent(
        document.fileName,
      )}/download`,
      { responseType: 'blob' },
    );
  }
}
