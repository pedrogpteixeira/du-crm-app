import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { defer, filter, map, Observable, takeUntil } from 'rxjs';
import { Auth } from './auth';
import { commissionSessionKey, withoutVodafoneCommission } from '../utils/vodafone-commercial-commission';

import type { Campaign } from './campaign';

import { ContractCreationResponse } from './contract-preflight';

import type { ContractFlowEntry } from '../models/contract-activity';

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
export const VODAFONE_COMPANY_ID = 'cmp_UL2eeL1SvE' as const;

export type VodafoneTipoSegmento = 'Residencial' | 'Empresarial';

export type VodafoneTipoProduto = string;

export type VodafoneContratacao = 'Contratação Digital' | 'Contratação Papel';

export const VODAFONE_STATES = [
  'Em validação',
  'Sem efeito',
  'Pendente',
  'Ativo',
  'Anulado',
] as const;

export type VodafoneContractStatus = (typeof VODAFONE_STATES)[number];

export function isVodafoneContractStatus(value: string): value is VodafoneContractStatus {
  return (VODAFONE_STATES as readonly string[]).includes(value);
}

export interface VodafoneContractListUser {
  id: string;
  name: string;
}

export interface VodafoneContract {
  id: string;
  nomeClienteEmpresa: string;
  nif: number;
  estado: string;
  tipoSegmento?: VodafoneTipoSegmento;
  tipoProduto?: string;
  nomeRegistoCE?: string;
  user: VodafoneContractListUser | null;
  comissaoComercial?: number | null;
  observacoes?: string;
  observacoesInternas?: string;

  createdAt?: string;
  updatedAt?: string;
}

export interface VodafoneContractUser {
  id: string;
  name: string;
}

export interface VodafoneContractDocument {
  originalName: string;
  fileName: string;
  path: string;
  storageKey: string;
  storageProvider: string;
  mimetype: string;
  size: number;
  _id: string;
}

export interface VodafoneContractTeamVisibility {
  teamId: string;
  minimumPositionIndex: number;
}

export interface VodafoneContractTeam {
  id: string;
  name: string;
  registrationNumber: number | null;
  minimumPositionIndex: number;
  minimumPosition?: string;
  teamId?: string;
}

export interface VodafoneContractFollower {
  id: string;
  name: string;
}

export interface VodafoneContractCampaign {
  id: string | null;
  name: string;
}

export interface VodafoneContractDetail {
  id: string;
  companyId: string;
  clientId: string;

  tipoSegmento: VodafoneTipoSegmento;
  tipoProduto: string;
  contratacao: VodafoneContratacao;

  /*
   * Os módulos atuais de contratos de energia tratam controleQualidade como texto livre.
   * Mantemos string e não criamos enum artificial.
   */
  controleQualidade?: string;
  nomeRegistoCE?: string;
  codigoRegistoCE?: string;
  estado: string;

  motivoAnulacao?: string | null;
  motivoAnulacaoOutras?: string | null;

  agendamento?: string;
  dataAssinatura?: string;
  dataAtivacao?: string;
  dataBaixa?: string;
  dataRegisto?: string;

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
  iban?: string;

  comissaoComercial?: number | null;
  campaign: VodafoneContractCampaign | null;
  campaigns?: Campaign[];
  antigaComercializadora?: string;

  documentos: VodafoneContractDocument[];
  observacoes?: string;
  observacoesInternas?: string;

  user: VodafoneContractUser | null;
  teams: VodafoneContractTeam[];
  followers: VodafoneContractFollower[];
  createdAt: string;
  updatedAt: string;

  fluxo?: ContractFlowEntry[];
}

export interface CreateVodafoneContractRequest {
  companyId: typeof VODAFONE_COMPANY_ID;
  clientId: string;

  tipoSegmento: VodafoneTipoSegmento;
  tipoProduto: string;
  contratacao: VodafoneContratacao;

  controleQualidade?: string;
  nomeRegistoCE?: string;
  codigoRegistoCE?: string;
  estado?: VodafoneContractStatus;

  motivoAnulacao?: string | null;
  motivoAnulacaoOutras?: string | null;

  agendamento?: string;
  dataAssinatura?: string;
  dataAtivacao?: string;
  dataBaixa?: string;
  dataRegisto?: string;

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
  iban?: string;

  comissaoComercial?: number | null;
  campanha: string;
  antigaComercializadora?: string;

  observacoes?: string;
  observacoesInternas?: string;
  userId: string;
  teams?: VodafoneContractTeamVisibility[];
}

export type UpdateVodafoneContractRequest = Partial<
  Omit<
    CreateVodafoneContractRequest,
    | 'companyId'
    | 'clientId'
    | 'userId'
    | 'teams'
    | 'dataAtivacao'
    | 'dataBaixa'
    | 'dataRegisto'
  >
> & {
  dataAtivacao?: string | null;
  dataBaixa?: string | null;
  dataRegisto?: string | null;
  nif?: number | null;
  telefone?: number | null;
  observacoes?: string;
  observacoesInternas?: string;
};

export type VodafoneContractList = ContractListItemBase<VodafoneContractStatus>;

@Injectable({
  providedIn: 'root',
})
export class VodafoneContractService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);

  private scopedDetail<T extends VodafoneContractDetail>(request: () => Observable<T>): Observable<T> {
    return defer(() => {
      const session = commissionSessionKey(this.auth.getCurrentUser());
      return request().pipe(
        takeUntil(this.auth.currentUser$.pipe(filter(user => commissionSessionKey(user) !== session))),
        map(contract => this.auth.roleIncludes('Super Admin') ? contract : withoutVodafoneCommission(contract)),
      );
    });
  }

  private commissionPayload<T extends object>(payload: T): T {
    return this.auth.roleIncludes('Super Admin') ? payload : withoutVodafoneCommission(payload);
  }
  private readonly apiUrl = environment.apiUrl;

  getVodafoneContracts(
    userId: string,
    query: ContractKanbanQuery = {},
  ): Observable<ContractKanbanResponse<VodafoneContractList>> {
    const params = buildContractFiltersParams(query.filters, query.offset ?? 5, query.estado);

    return this.http.get<ContractKanbanResponse<VodafoneContractList>>(
      `${this.apiUrl}/api/contracts/vodafone/followers/${userId}`,
      { params },
    ).pipe(map(response => ({ ...response, states: response.states.map(state => ({ ...state, contracts: state.contracts.map(withoutVodafoneCommission) })) })));
  }

  getTableContracts(
    userId: string,
    query: ContractTableQuery = {},
  ): Observable<ContractTableResponse<VodafoneContractList>> {
    const params = buildContractTableParams(query);

    return this.http.get<ContractTableResponse<VodafoneContractList>>(
      `${this.apiUrl}/api/contracts/vodafone/followers/${userId}/table`,
      { params },
    ).pipe(map(response => ({ ...response, contracts: response.contracts.map(withoutVodafoneCommission) })));
  }

  getVodafoneContractById(contractId: string): Observable<VodafoneContractDetail> {
    return this.scopedDetail(() => this.http.get<VodafoneContractDetail>(
      `${this.apiUrl}/api/contracts/vodafone/${contractId}`,
    ));
  }

  createVodafoneContract(
    payload: CreateVodafoneContractRequest,
  ): Observable<ContractCreationResponse<VodafoneContractDetail>> {
    return this.scopedDetail(() => this.http.post<ContractCreationResponse<VodafoneContractDetail>>(
      `${this.apiUrl}/api/contracts/vodafone`,
      this.commissionPayload(payload),
    ));
  }

  updateVodafoneContract(
    contractId: string,
    payload: UpdateVodafoneContractRequest,
  ): Observable<VodafoneContractDetail> {
    return this.scopedDetail(() => this.http.patch<VodafoneContractDetail>(
      `${this.apiUrl}/api/contracts/vodafone/${contractId}`,
      this.commissionPayload(payload),
    ));
  }

  deleteContract(contractId: string): Observable<{ message: string }> {
    return this.http.delete<{ message: string }>(`${this.apiUrl}/api/contracts/vodafone/${encodeURIComponent(contractId)}`);
  }

  uploadAttachments(contractId: string, files: File[]): Observable<VodafoneContractDetail> {
    const formData = new FormData();

    files.forEach((file) => {
      formData.append('files', file, file.name);
    });

    return this.scopedDetail(() => this.http.post<VodafoneContractDetail>(
      `${this.apiUrl}/api/contracts/vodafone/${contractId}/attachments`,
      formData,
    ));
  }

  deleteAttachment(contractId: string, fileName: string): Observable<VodafoneContractDetail> {
    return this.scopedDetail(() => this.http.delete<VodafoneContractDetail>(
      `${this.apiUrl}/api/contracts/vodafone/${contractId}/attachments/${encodeURIComponent(
        fileName,
      )}`,
    ));
  }

  downloadDocument(contractId: string, document: VodafoneContractDocument): Observable<Blob> {
    return this.http.get(
      `${this.apiUrl}/api/contracts/vodafone/${contractId}/attachments/${encodeURIComponent(
        document.fileName,
      )}/download`,
      { responseType: 'blob' },
    );
  }
}
