import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable, defer, throwError } from 'rxjs';

import { environment } from '../../../environments/environment';
import type { TeamWalletMovementQuery, TeamWalletStatement } from '../models/team-wallet.model';
import { Auth } from './auth';

@Injectable({ providedIn: 'root' })
export class TeamWalletService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly apiUrl = environment.apiUrl;

  canViewStatement(): boolean {
    return this.auth.roleIncludes('Super Admin');
  }

  /** Read-only statement. Preserve all financial values and API ordering unchanged. */
  getMovements(teamId: string, query: TeamWalletMovementQuery = {}): Observable<TeamWalletStatement> {
    // Check access when subscribed, including requests prepared before a role change.
    return defer(() => {
      if (!this.canViewStatement()) {
        return throwError(() => new HttpErrorResponse({
          status: 403,
          statusText: 'Forbidden',
          error: { message: 'Apenas Super Admin pode consultar a conta corrente.' },
        }));
      }

      const id = teamId.trim();
      if (!id) throw new RangeError('É necessário identificar a equipa.');
      const params = this.buildParams(query);
      return this.http.get<TeamWalletStatement>(
        `${this.apiUrl}/api/teams/${encodeURIComponent(id)}/wallet/movements`,
        { params },
      );
    });
  }

  private buildParams(query: TeamWalletMovementQuery): HttpParams {
    let params = new HttpParams();
    const { page, limit, from, to, type, provider, search } = query;
    if (page !== undefined) {
      if (!Number.isSafeInteger(page) || page < 1) throw new RangeError('Página inválida.');
      params = params.set('page', page);
    }
    if (limit !== undefined) {
      if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
        throw new RangeError('O limite deve estar entre 1 e 100.');
      }
      params = params.set('limit', limit);
    }
    for (const [key, value] of [['from', from], ['to', to]] as const) {
      if (value !== undefined) {
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) || !Number.isFinite(Date.parse(value))) {
          throw new RangeError('As datas devem estar em formato ISO com fuso horário explícito.');
        }
        params = params.set(key, value);
      }
    }
    if (from !== undefined && to !== undefined && Date.parse(from) >= Date.parse(to)) {
      throw new RangeError('O limite final exclusivo deve ser posterior ao início.');
    }
    if (type) params = params.set('type', type);
    if (provider?.trim()) params = params.set('provider', provider.trim());
    if (search?.trim()) params = params.set('search', search.trim());
    return params;
  }
}
