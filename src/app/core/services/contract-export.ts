import { HttpClient, HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, defer, distinctUntilChanged, filter, finalize, map, Observable, of, shareReplay, takeUntil, tap } from 'rxjs';
import { Auth } from './auth';
import type { AuthUser } from '../models/auth-user';
import { commissionSessionKey, filterVodafoneCommissionFields } from '../utils/vodafone-commercial-commission';

import { environment } from '../../../environments/environment';
import {
  ContractExportFieldsResponse,
  ContractExportProvider,
  ContractExportRequest,
} from '../utils/contract-export';

export interface ExportTemplate {
  id: string;
  name: string;
  fields: string[];
  revision: number;
  unavailableCount: number;
}

const EXPORT_FIELDS_TTL_MS = 15 * 60 * 1000;

function permissionContext(user: AuthUser | null): string {
  return JSON.stringify([commissionSessionKey(user), user?.defaultTeam?.id ?? null,
    (user?.teams ?? []).map(team => team.id).sort()]);
}

@Injectable({ providedIn: 'root' })
export class ContractExportService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly destroyRef = inject(DestroyRef);
  private readonly apiUrl = environment.apiUrl;

  private readonly sessionRevision = new BehaviorSubject(0);
  readonly session$ = this.sessionRevision.asObservable();
  private readonly fieldPreferences = new Map<ContractExportProvider, string[]>();
  private readonly fieldsCache = new Map<ContractExportProvider, {
    response: ContractExportFieldsResponse;
    expiresAt: number;
  }>();
  private readonly pendingFields = new Map<ContractExportProvider, Observable<ContractExportFieldsResponse>>();

  constructor() {
    this.auth.currentUser$.pipe(
      map(permissionContext),
      distinctUntilChanged(),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(() => {
      this.fieldsCache.clear();
      this.pendingFields.clear();
      this.fieldPreferences.clear();
      this.sessionRevision.next(this.sessionRevision.value + 1);
    });
  }

  private scopedSessionRequest<T>(request: () => Observable<T>): Observable<T> {
    const revision = this.sessionRevision.value;
    return defer(() => {
      if (revision !== this.sessionRevision.value) {
        throw new HttpErrorResponse({ status: 401, statusText: 'Sessão inválida' });
      }
      return request().pipe(takeUntil(this.session$.pipe(
        filter(current => current !== revision),
      )));
    });
  }

  private templateUrl(provider: ContractExportProvider): string {
    return `${this.apiUrl}/api/contracts/export/${encodeURIComponent(provider)}/templates`;
  }

  getTemplates(provider: ContractExportProvider): Observable<ExportTemplate[]> {
    return this.scopedSessionRequest(() => this.http.get<ExportTemplate[]>(this.templateUrl(provider)));
  }

  saveTemplate(provider: ContractExportProvider, name: string, fields: string[], current?: ExportTemplate) {
    const url = this.templateUrl(provider);
    return this.scopedSessionRequest(() => current
      ? this.http.put<ExportTemplate>(`${url}/${current.id}`, { name, fields, revision: current.revision })
      : this.http.post<ExportTemplate>(url, { name, fields }));
  }

  deleteTemplate(provider: ContractExportProvider, current: ExportTemplate) {
    return this.scopedSessionRequest(() => this.http.delete<void>(
      `${this.templateUrl(provider)}/${current.id}`, { params: { revision: current.revision } },
    ));
  }

  getFields(provider: ContractExportProvider): Observable<ContractExportFieldsResponse> {
    return this.scopedSessionRequest(() => this.getOrLoadFields(provider)).pipe(
      // Consumers must not mutate the shared catalogue.
      map(response => ({ ...response, fields: response.fields.map(field => ({ ...field })) })),
    );
  }

  private getOrLoadFields(provider: ContractExportProvider): Observable<ContractExportFieldsResponse> {
    const cached = this.fieldsCache.get(provider);
    if (cached && Date.now() < cached.expiresAt) {
      return of(cached.response);
    }
    this.fieldsCache.delete(provider);

    const pending = this.pendingFields.get(provider);
    if (pending) return pending;

    const revision = this.sessionRevision.value;
    const removePending = () => {
      if (this.pendingFields.get(provider) === request$) {
        this.pendingFields.delete(provider);
      }
    };
    const request$ = defer(() => this.http.get<ContractExportFieldsResponse>(
      `${this.apiUrl}/api/contracts/export/${encodeURIComponent(provider)}/fields`,
    )).pipe(
      takeUntil(this.session$.pipe(filter(current => current !== revision))),
      map(response => ({
        ...response,
        fields: provider === 'vodafone'
          ? filterVodafoneCommissionFields(response.fields ?? [], this.auth.roleIncludes('Super Admin'))
          : (response.fields ?? []),
      })),
      tap({
        next: response => {
          // Cache only successful, non-empty catalogues for an authenticated session.
          if (revision === this.sessionRevision.value && this.auth.getCurrentUser() && response.fields.length) {
            this.fieldsCache.set(provider, { response, expiresAt: Date.now() + EXPORT_FIELDS_TTL_MS });
          }
        },
        error: removePending,
        complete: removePending,
      }),
      finalize(removePending),
      shareReplay({ bufferSize: 1, refCount: true }),
    );
    this.pendingFields.set(provider, request$);
    return request$;
  }

  exportContracts(
    provider: ContractExportProvider,
    payload: ContractExportRequest,
  ): Observable<HttpResponse<Blob>> {
    return this.scopedSessionRequest(() => this.http.post(
      `${this.apiUrl}/api/contracts/export/${encodeURIComponent(provider)}`,
      provider === 'vodafone' && !this.auth.roleIncludes('Super Admin')
        ? { ...payload, fields: payload.fields.filter(key => key !== 'comissaoComercial') }
        : payload,
      { observe: 'response', responseType: 'blob' },
    ));
  }

  getFieldPreference(provider: ContractExportProvider): string[] | null {
    const fields = this.fieldPreferences.get(provider);
    return fields ? (provider === 'vodafone' ? fields.filter(key => key !== 'comissaoComercial') : [...fields]) : null;
  }

  setFieldPreference(provider: ContractExportProvider, fields: readonly string[]): void {
    // Sensitive commission selections are intentionally not retained between export dialogs.
    this.fieldPreferences.set(provider, provider === 'vodafone'
      ? fields.filter(key => key !== 'comissaoComercial') : [...fields]);
  }
}
