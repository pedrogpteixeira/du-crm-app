import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';
import {
  CommissionAccessGrant, CommissionAccessOverview, IndividualCommissionScope,
} from '../models/individual-commission-access.model';

@Injectable({ providedIn: 'root' })
export class IndividualCommissionAccessService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiUrl}/api/individual-commissions/access`;

  overview() {
    return this.http.get<CommissionAccessOverview>(this.url);
  }

  scope() {
    return this.http.get<IndividualCommissionScope>(`${this.url}/me`);
  }

  grant(userId: string, teamId: string) {
    return this.http.post<CommissionAccessGrant>(this.url, { userId, teamId });
  }

  revoke(id: string) {
    return this.http.delete<{ id: string; status: 'revoked' }>(`${this.url}/${encodeURIComponent(id)}`);
  }
}
