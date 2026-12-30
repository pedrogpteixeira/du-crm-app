import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';

export interface TemplateVersion {
  revision: number;
  name: string;
  enabled: boolean;
  changedAt?: string;
  changedBy?: string;
}

export interface TemplateOverview {
  definition: { formula: string; providers: {key: string; name: string}[] };
  current: TemplateVersion;
  history: TemplateVersion[];
}

export interface SplitExample {
  payableCents: number;
}

@Injectable({ providedIn: 'root' })
export class IndividualCommissionTemplateService {
  private readonly http = inject(HttpClient);
  private readonly url = environment.apiUrl + '/api/individual-commissions/templates/b2b-consumo-go';

  get() { return this.http.get<TemplateOverview>(this.url); }

  save(revision: number, name: string, enabled: boolean) {
    return this.http.put<TemplateOverview>(this.url, { revision, name, enabled });
  }

  example(consumption: string, go: string, referenceRateBps: number, partnerRateBps: number, ownContract: boolean) {
    return this.http.post<SplitExample>(this.url + '/example', { consumption, go, referenceRateBps, partnerRateBps, ownContract });
  }
}
