import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, throwError } from 'rxjs';
import { isMeoElectricityProduct, meoElectricityPayload } from '../utils/meo-electricity';
import { meoContractWritePayload } from '../utils/meo-historical-assignment';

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
export const MEO_ENERGIAS_COMPANY_ID = 'cmp_KCnjrA0i-U' as const;

export type MeoEnergiasTipoSegmento = 'Residencial' | 'Empresarial';

export type MeoEnergiasTipoProduto = 'Luz';
// Produtos antigos permanecem consultáveis, sem conversão automática.
export type MeoEnergiasStoredProduct = MeoEnergiasTipoProduto | 'Luz + Gás' | 'Gás';

export type MeoEnergiasContratacao = 'Contratação Digital' | 'Contratação Papel';

export type MeoEnergiasTipoContratacao =
  'Mudança de Comercializadora' | 'Mudança de Comercializadora & AT' | 'Entrada Direta';

export type MeoEnergiasContractStatus =
  | 'Pedido de Chamada'
  | 'Em validação'
  | 'Não Conformidade'
  | 'Pendente Docs'
  | 'Documentos Enviados'
  | 'Registo MEO'
  | 'Anulado'
  | 'Ativo'
  | 'Baixa';

export const MEO_ENERGIAS_CONTRACT_STATUSES: readonly MeoEnergiasContractStatus[] = [
  'Pedido de Chamada',
  'Em validação',
  'Não Conformidade',
  'Pendente Docs',
  'Documentos Enviados',
  'Registo MEO',
  'Anulado',
  'Ativo',
  'Baixa',
];

export type MeoEnergiasCicloHorario =
  | 'Simples'
  | 'Bi-Horário Diário'
  | 'Bi-Horário Semanal'
  | 'Tri-Horário Diário'
  | 'Tri-Horário Semanal'
  | 'Tetra-Horário'
  | (string & {});

export type MeoEnergiasNivelTensao = 'Monofásico' | 'Trifásico'
  | (string & {});

export const MEO_ENERGIAS_POWER_SUGGESTIONS = [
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


export interface MeoEnergiasContractListUser {
  id: string;
  name: string;
}

export interface MeoHistoricalAssignment {
  unassignedHistoricalUser?: boolean;
  historicalAssigneeName?: string;
}

export interface MeoEnergiasContract extends MeoHistoricalAssignment {
  indexed?: boolean;
  id: string;
  nomeClienteEmpresa: string;
  nif: number;
  estado: MeoEnergiasContractStatus;
  tipoSegmento?: MeoEnergiasTipoSegmento;
  tipoProduto?: MeoEnergiasStoredProduct;
  nomeRegistoCE?: string;
  user: MeoEnergiasContractListUser | null;
  observacoes?: string;
  observacoesInternas?: string;

  createdAt?: string;
  updatedAt?: string;
}

export interface MeoEnergiasContractUser {
  id: string;
  name: string;
}

export interface MeoEnergiasContractDocument {
  originalName: string;
  fileName: string;
  path: string;
  storageKey: string;
  storageProvider: string;
  mimetype: string;
  size: number;
  _id: string;
}

export interface MeoEnergiasContractTeamVisibility {
  teamId: string;
  minimumPositionIndex: number;
}

export interface MeoEnergiasContractTeam {
  id: string;
  name: string;
  registrationNumber: number | null;
  minimumPositionIndex: number;
  minimumPosition?: string;
  teamId?: string;
}

export interface MeoEnergiasContractFollower {
  id: string;
  name: string;
}

export interface MeoEnergiasContractCampaign {
  id: string | null;
  name: string;
}

export interface MeoEnergiasContractDetail extends MeoHistoricalAssignment {
  indexed?: boolean;
  id: string;
  companyId: string;
  clientId: string;

  tipoSegmento: MeoEnergiasTipoSegmento;
  tipoProduto: MeoEnergiasStoredProduct;
  contratacao: MeoEnergiasContratacao;
  tipoContratacaoLuz?: MeoEnergiasTipoContratacao;

  /*
   * Os módulos atuais de contratos de energia tratam controleQualidade como texto livre.
   * Mantemos string e não criamos enum artificial.
   */
  controleQualidade?: string;
  nomeRegistoCE?: string;
  codigoRegistoCE?: string;
  estado: MeoEnergiasContractStatus;

  motivoAnulacao?: string | null;
  motivoAnulacaoOutras?: string | null;

  agendamento?: string;
  dataAssinatura?: string;
  dataContrato?: string;
  dataRegisto?: string;
  dataAtivacaoCPE?: string;
  dataBaixaCPE?: string;

  nomeClienteEmpresa: string;
  nif: number;
  telefone: number;
  email?: string;
  cae?: string;
  crc?: string;

  moradaInstalacao?: string;
  moradaFaturacao?: string;

  faturaEletronica: boolean;
  emailFaturaEletronica?: string;
  debitoDireto: boolean;
  tarifaSocial: boolean;
  iban?: string;

  campaign: MeoEnergiasContractCampaign | null;
  campaigns?: Campaign[];
  antigaComercializadora?: string;
  cpe?: string;
  potencia?: string;
  cicloHorario?: MeoEnergiasCicloHorario;
  nivelTensao?: MeoEnergiasNivelTensao;

  documentos: MeoEnergiasContractDocument[];
  observacoes?: string;
  observacoesInternas?: string;

  user: MeoEnergiasContractUser | null;
  teams: MeoEnergiasContractTeam[];
  followers: MeoEnergiasContractFollower[];
  createdAt: string;
  updatedAt: string;

  fluxo?: ContractFlowEntry[];
  tickets?: ContractTicketSummary[];
}

export interface CreateMeoEnergiasContractRequest {
  indexed?: boolean;
  companyId: typeof MEO_ENERGIAS_COMPANY_ID;
  clientId: string;

  tipoSegmento: MeoEnergiasTipoSegmento;
  tipoProduto: MeoEnergiasTipoProduto;
  contratacao: MeoEnergiasContratacao;
  tipoContratacaoLuz?: MeoEnergiasTipoContratacao;

  controleQualidade?: string;
  nomeRegistoCE?: string;
  codigoRegistoCE?: string;
  estado?: MeoEnergiasContractStatus;

  motivoAnulacao?: string | null;
  motivoAnulacaoOutras?: string | null;

  agendamento?: string;
  dataAssinatura?: string;
  dataContrato?: string;
  dataRegisto?: string;
  dataAtivacaoCPE?: string;
  dataBaixaCPE?: string;

  nomeClienteEmpresa: string;
  nif: number;
  telefone: number;
  email?: string;
  cae?: string;
  crc?: string;

  moradaInstalacao?: string;
  moradaFaturacao?: string;

  faturaEletronica?: boolean;
  emailFaturaEletronica?: string;
  debitoDireto?: boolean;
  tarifaSocial?: boolean;
  iban?: string;

  campanha: string;
  antigaComercializadora?: string;
  cpe?: string;
  potencia?: string;
  cicloHorario?: MeoEnergiasCicloHorario;
  nivelTensao?: MeoEnergiasNivelTensao;

  observacoes?: string;
  observacoesInternas?: string;
  userId: string;
  teams?: MeoEnergiasContractTeamVisibility[];
}

export type UpdateMeoEnergiasContractRequest = Partial<
  Omit<
    CreateMeoEnergiasContractRequest,
    | 'tipoProduto'
    | 'companyId'
    | 'clientId'
    | 'userId'
    | 'teams'
    | 'dataRegisto'
    | 'dataAtivacaoCPE'
    | 'dataBaixaCPE'
  >
> & {
  userId?: string;
  teams?: MeoEnergiasContractTeamVisibility[];
  dataRegisto?: string | null;
  dataAtivacaoCPE?: string | null;
  dataBaixaCPE?: string | null;
  nif?: number | null;
  telefone?: number | null;
  observacoes?: string;
  observacoesInternas?: string;
};

export type MeoEnergiasContractList = ContractListItemBase<MeoEnergiasContractStatus> & MeoHistoricalAssignment & { indexed?: boolean };

@Injectable({
  providedIn: 'root',
})
export class MeoEnergiasContractService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = environment.apiUrl;

  getMeoEnergiasContracts(
    userId: string,
    query: ContractKanbanQuery = {},
  ): Observable<ContractKanbanResponse<MeoEnergiasContractList>> {
    const params = buildContractFiltersParams(query.filters, query.offset ?? 5, query.estado);

    return this.http.get<ContractKanbanResponse<MeoEnergiasContractList>>(
      `${this.apiUrl}/api/contracts/meo-energias/followers/${userId}`,
      { params },
    );
  }

  getTableContracts(
    userId: string,
    query: ContractTableQuery = {},
  ): Observable<ContractTableResponse<MeoEnergiasContractList>> {
    const params = buildContractTableParams(query);

    return this.http.get<ContractTableResponse<MeoEnergiasContractList>>(
      `${this.apiUrl}/api/contracts/meo-energias/followers/${userId}/table`,
      { params },
    );
  }

  getMeoEnergiasContractById(contractId: string): Observable<MeoEnergiasContractDetail> {
    return this.http.get<MeoEnergiasContractDetail>(
      `${this.apiUrl}/api/contracts/meo-energias/${contractId}`,
    );
  }

  createMeoEnergiasContract(
    payload: CreateMeoEnergiasContractRequest,
  ): Observable<ContractCreationResponse<MeoEnergiasContractDetail>> {
    if (!isMeoElectricityProduct(payload.tipoProduto)) {
      return throwError(() => ({ error: { message: 'A MEO Energias apenas permite novos contratos de Luz.' } }));
    }
    return this.http.post<ContractCreationResponse<MeoEnergiasContractDetail>>(
      `${this.apiUrl}/api/contracts/meo-energias`,
      { ...meoElectricityPayload(meoContractWritePayload(payload)), tipoProduto: 'Luz' },
    );
  }

  updateMeoEnergiasContract(
    contractId: string,
    payload: UpdateMeoEnergiasContractRequest,
  ): Observable<MeoEnergiasContractDetail> {
    const { tipoProduto: _product, ...changes } = meoElectricityPayload(meoContractWritePayload(payload)) as UpdateMeoEnergiasContractRequest & { tipoProduto?: unknown };
    return this.http.patch<MeoEnergiasContractDetail>(
      `${this.apiUrl}/api/contracts/meo-energias/${contractId}`,
      changes,
    );
  }

  deleteContract(contractId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/api/contracts/meo-energias/${encodeURIComponent(contractId)}`);
  }

  uploadAttachments(contractId: string, files: File[]): Observable<MeoEnergiasContractDetail> {
    const formData = new FormData();

    files.forEach((file) => {
      formData.append('files', file, file.name);
    });

    return this.http.post<MeoEnergiasContractDetail>(
      `${this.apiUrl}/api/contracts/meo-energias/${contractId}/attachments`,
      formData,
    );
  }

  deleteAttachment(contractId: string, fileName: string): Observable<MeoEnergiasContractDetail> {
    return this.http.delete<MeoEnergiasContractDetail>(
      `${this.apiUrl}/api/contracts/meo-energias/${contractId}/attachments/${encodeURIComponent(
        fileName,
      )}`,
    );
  }

  downloadDocument(contractId: string, document: MeoEnergiasContractDocument): Observable<Blob> {
    return this.http.get(
      `${this.apiUrl}/api/contracts/meo-energias/${contractId}/attachments/${encodeURIComponent(
        document.fileName,
      )}/download`,
      { responseType: 'blob' },
    );
  }
}
