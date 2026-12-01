import { HttpClient, HttpResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { catchError, defer, filter, map, Observable, shareReplay, takeUntil, throwError } from 'rxjs';
import { Auth } from './auth';
import { commissionSessionKey, filterVodafoneCommissionFields } from '../utils/vodafone-commercial-commission';

import { environment } from '../../../environments/environment';
import {
  ContractExportFieldsResponse,
  ContractExportProvider,
  ContractExportRequest,
} from '../utils/contract-export';

@Injectable({ providedIn: 'root' })
export class ContractExportService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);

  // Vodafone's export catalogue depends on the authenticated role. Never share/replay it.
  private scopedVodafoneRequest<T>(request: () => Observable<T>): Observable<T> {
    return defer(() => {
      const session = commissionSessionKey(this.auth.getCurrentUser());
      return request().pipe(takeUntil(this.auth.currentUser$.pipe(
        filter(user => commissionSessionKey(user) !== session),
      )));
    });
  }
  private readonly apiUrl = environment.apiUrl;

  private readonly fieldsCache = new Map<
    ContractExportProvider,
    Observable<ContractExportFieldsResponse>
  >();
  private readonly fieldPreferences = new Map<ContractExportProvider, string[]>();

  getFields(provider: ContractExportProvider): Observable<ContractExportFieldsResponse> {
    if (provider === 'vodafone') {
      return this.scopedVodafoneRequest(() => this.http.get<ContractExportFieldsResponse>(
        `${this.apiUrl}/api/contracts/export/vodafone/fields`,
      )).pipe(map(response => ({
        ...response,
        fields: filterVodafoneCommissionFields(response.fields ?? [], this.auth.roleIncludes('Super Admin')),
      })));
    }

    const cached = this.fieldsCache.get(provider);

    if (cached) {
      return cached;
    }

    const request = this.http
      .get<ContractExportFieldsResponse>(
        `${this.apiUrl}/api/contracts/export/${encodeURIComponent(provider)}/fields`,
      )
      .pipe(
        catchError((error) => {
          this.fieldsCache.delete(provider);
          return throwError(() => error);
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );

    this.fieldsCache.set(provider, request);
    return request;
  }

  exportContracts(
    provider: ContractExportProvider,
    payload: ContractExportRequest,
  ): Observable<HttpResponse<Blob>> {
    if (provider === 'vodafone') {
      return this.scopedVodafoneRequest(() => this.http.post(
        `${this.apiUrl}/api/contracts/export/vodafone`,
        {
          ...payload,
          fields: this.auth.roleIncludes('Super Admin')
            ? payload.fields : payload.fields.filter(key => key !== 'comissaoComercial'),
        },
        { observe: 'response', responseType: 'blob' },
      ));
    }
    return this.http.post(
      `${this.apiUrl}/api/contracts/export/${encodeURIComponent(provider)}`,
      payload,
      { observe: 'response', responseType: 'blob' },
    );
  }

  getFieldPreference(provider: ContractExportProvider): string[] | null {
    const fields = this.fieldPreferences.get(provider);
    return fields ? (provider === 'vodafone' ? fields.filter(key => key !== 'comissaoComercial') : [...fields]) : null;
  }

  setFieldPreference(provider: ContractExportProvider, fields: readonly string[]): void {
    // Sensitive selections are intentionally not retained between export dialogs.
    this.fieldPreferences.set(provider, provider === 'vodafone'
      ? fields.filter(key => key !== 'comissaoComercial') : [...fields]);
  }
}
