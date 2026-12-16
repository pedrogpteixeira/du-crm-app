import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import type { RepsolBrokerDashboard, RepsolBrokerStatus } from '../models/repsol-broker.model';

import type { BrokerContractRecommendationResponse, BrokerAcceptanceRequest } from '../models/repsol-broker-contract.model';
import type { BrokerAuditEvent, BrokerCursorPage, BrokerHistoryFilters, BrokerJobDetail, BrokerRunDetail, BrokerRunSummary, BrokerSimulationPage } from '../models/repsol-broker-history.model';

import type { BrokerSettingsResponse, BrokerSettingsPatch, BrokerSettingsUpdate, BrokerManualRequest, BrokerManualResponse, BrokerSettingsAuditPage } from '../models/repsol-broker-settings.model';

@Injectable({ providedIn: 'root' })
export class RepsolBrokerService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiUrl}/api/integrations/repsol-broker`;

  getDashboard(): Observable<RepsolBrokerDashboard> {
    return this.http.get<RepsolBrokerDashboard>(`${this.baseUrl}/dashboard`);
  }

  getRuns(filters: BrokerHistoryFilters): Observable<BrokerCursorPage<BrokerRunSummary>> {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value !== '') params = params.set(key, String(value));
    }
    return this.http.get<BrokerCursorPage<BrokerRunSummary>>(`${this.baseUrl}/runs`, { params });
  }

  getRunDetail(id: string): Observable<BrokerRunDetail> {
    return this.http.get<BrokerRunDetail>(`${this.baseUrl}/runs/${encodeURIComponent(id)}/detail`);
  }

  getJobDetail(id: string): Observable<BrokerJobDetail> {
    return this.http.get<BrokerJobDetail>(`${this.baseUrl}/jobs/${encodeURIComponent(id)}`);
  }

  getJobRecommendations(id: string, after?: string, view: 'attention' | 'all' = 'all'): Observable<BrokerSimulationPage> {
    let params = new HttpParams().set('limit', 20).set('view', view);
    if (after) params = params.set('after', after);
    return this.http.get<BrokerSimulationPage>(`${this.baseUrl}/jobs/${encodeURIComponent(id)}/recommendations`, { params });
  }

  getRecommendationAudit(runId: string, jobId?: string, before?: string): Observable<BrokerCursorPage<BrokerAuditEvent>> {
    let params = new HttpParams().set('limit', 20).set('runId', runId);
    if (jobId) params = params.set('jobId', jobId);
    if (before) params = params.set('before', before);
    return this.http.get<BrokerCursorPage<BrokerAuditEvent>>(`${this.baseUrl}/audit/recommendations`, { params });
  }

  getSettings(): Observable<BrokerSettingsResponse> {
    return this.http.get<BrokerSettingsResponse>(`${this.baseUrl}/settings`);
  }

  updateSettings(patch: BrokerSettingsPatch): Observable<BrokerSettingsUpdate> {
    return this.http.patch<BrokerSettingsUpdate>(`${this.baseUrl}/settings`, patch);
  }

  getSettingsHistory(beforeRevision?: number): Observable<BrokerSettingsAuditPage> {
    let params = new HttpParams().set('limit', 20);
    if (beforeRevision !== undefined) params = params.set('beforeRevision', beforeRevision);
    return this.http.get<BrokerSettingsAuditPage>(`${this.baseUrl}/settings/history`, { params });
  }

  createRun(request: BrokerManualRequest): Observable<BrokerManualResponse> {
    return this.http.post<BrokerManualResponse>(`${this.baseUrl}/runs`, request);
  }

  getContractRecommendation(contractId: string): Observable<BrokerContractRecommendationResponse> {
    return this.http.get<BrokerContractRecommendationResponse>(`${this.baseUrl}/contracts/${encodeURIComponent(contractId)}/recommendation`);
  }

  acceptContractRecommendation(contractId:string, request:BrokerAcceptanceRequest):Observable<{accepted:true}> {
    return this.http.post<{accepted:true}>(`${this.baseUrl}/contracts/${encodeURIComponent(contractId)}/recommendation/accept`,request);
  }

  getStatus(): Observable<RepsolBrokerStatus> {
    return this.http.get<RepsolBrokerStatus>(`${this.baseUrl}/status`);
  }
}
