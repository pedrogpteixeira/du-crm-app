import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { BehaviorSubject, Observable, defer, distinctUntilChanged, filter, map, takeUntil } from 'rxjs';

import { environment } from '../../../environments/environment';
import type { AuthUser } from '../models/auth-user';
import type {
  ContractTableCatalogue,
  ContractTablePreference,
  ContractTablePreferencePatch,
  ContractTableRowsQuery,
  ContractTableRowsResponse,
  ProjectedContractTableResponse,
} from '../models/contract-table.model';
import { buildContractTableParams, type ContractTableQuery } from '../utils/contract-table';
import { validateContractTableColumns } from '../utils/contract-table-preferences';
import { Auth } from './auth';
import type { ClientContractProvider } from './client';

export interface ContractTableSession {
  readonly userId: string;
  /** Changes on logout, account change or a known permission-context change. */
  readonly revision: number;
}

function permissionContext(user: AuthUser | null): string | null {
  if (!user?.id) return null;
  return JSON.stringify([user.id, user.role, user.active, user.defaultTeam?.id ?? null,
    (user.teams ?? []).map(team => team.id).sort()]);
}

/** Shared HTTP integration. No localStorage, shared response cache or socket connection. */
@Injectable({ providedIn: 'root' })
export class ContractTableService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(Auth);
  private readonly destroyRef = inject(DestroyRef);
  private readonly sessionSubject = new BehaviorSubject<ContractTableSession | null>(null);
  readonly session$ = this.sessionSubject.asObservable();
  private revision = 0;

  constructor() {
    this.auth.currentUser$.pipe(
      distinctUntilChanged((a, b) => permissionContext(a) === permissionContext(b)),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(user => {
      this.revision += 1;
      this.sessionSubject.next(user?.id ? { userId: user.id, revision: this.revision } : null);
    });
  }

  getCatalogue(provider: ClientContractProvider): Observable<ContractTableCatalogue> {
    return this.request(() => this.http.get<ContractTableCatalogue>(`${this.contractUrl(provider)}/table/fields`))
      .pipe(map(result => this.forProvider(provider, result)));
  }

  getPreference(provider: ClientContractProvider): Observable<ContractTablePreference> {
    return this.request(userId => this.http.get<ContractTablePreference>(this.preferenceUrl(userId, provider)))
      .pipe(map(result => this.forProvider(provider, result)));
  }

  savePreference(
    provider: ClientContractProvider,
    catalogue: ContractTableCatalogue,
    columns: readonly string[],
  ): Observable<ContractTablePreference> {
    return this.request(userId => {
      const body: ContractTablePreferencePatch = { columns: this.columns(provider, catalogue, columns) };
      return this.http.patch<ContractTablePreference>(this.preferenceUrl(userId, provider), body);
    }).pipe(map(result => this.forProvider(provider, result)));
  }

  resetPreference(provider: ClientContractProvider): Observable<ContractTablePreference> {
    return this.request(userId => this.http.delete<ContractTablePreference>(this.preferenceUrl(userId, provider)))
      .pipe(map(result => this.forProvider(provider, result)));
  }

  /** Use only for customized tables. The existing typed legacy requests remain untouched. */
  getProjectedTable(
    provider: ClientContractProvider,
    catalogue: ContractTableCatalogue,
    columns: readonly string[],
    query: ContractTableQuery = {},
  ): Observable<ProjectedContractTableResponse> {
    return this.request(userId => {
      const fields = this.columns(provider, catalogue, columns);
      const params = buildContractTableParams(query).delete('ids').set('fields', fields.join(','));
      return this.http.get<ProjectedContractTableResponse>(
        `${this.contractUrl(provider)}/followers/${encodeURIComponent(userId)}/table`, { params },
      );
    });
  }

  /** One batch of at most 100 unique IDs; callers coordinate batching and revalidation. */
  getRows(
    provider: ClientContractProvider,
    catalogue: ContractTableCatalogue,
    columns: readonly string[],
    ids: readonly string[],
    query: ContractTableRowsQuery = {},
  ): Observable<ContractTableRowsResponse> {
    return this.request(() => {
      const fields = this.columns(provider, catalogue, columns);
      const uniqueIds = [...new Set(ids)];
      if (!uniqueIds.length || uniqueIds.length > 100 || uniqueIds.some(id => !id.trim() || id.includes(','))) {
        throw new RangeError('Selecione entre 1 e 100 identificadores de contratos válidos.');
      }
      const params = buildContractTableParams(query).delete('offset')
        .set('ids', uniqueIds.join(',')).set('fields', fields.join(','));
      return this.http.get<ContractTableRowsResponse>(`${this.contractUrl(provider)}/table/rows`, { params });
    }).pipe(map(result => this.forProvider(provider, result)));
  }

  private columns(provider: ClientContractProvider, catalogue: ContractTableCatalogue, columns: readonly string[]): string[] {
    this.forProvider(provider, catalogue);
    return validateContractTableColumns(catalogue, columns);
  }

  private forProvider<T extends { provider: string }>(provider: ClientContractProvider, response: T): T {
    if (response?.provider !== provider) throw new Error('Resposta de comercializadora inesperada.');
    return response;
  }

  private contractUrl(provider: ClientContractProvider): string {
    return `${environment.apiUrl}/api/contracts/${encodeURIComponent(provider)}`;
  }

  private preferenceUrl(userId: string, provider: ClientContractProvider): string {
    return `${environment.apiUrl}/api/user-preferences/user/${encodeURIComponent(userId)}/contract-tables/${encodeURIComponent(provider)}`;
  }

  private request<T>(execute: (userId: string) => Observable<T>): Observable<T> {
    // Bind at creation and re-check at subscription: a deferred write from an old
    // session must not be sent on behalf of the next authenticated account.
    const session = this.sessionSubject.value;
    return defer(() => {
      if (!session || session !== this.sessionSubject.value) {
        throw new HttpErrorResponse({ status: 401, statusText: 'Sessão inválida' });
      }
      return execute(session.userId).pipe(
        takeUntil(this.session$.pipe(filter(current => current !== session))),
      );
    });
  }
}
