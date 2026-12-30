import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';

export type PointType = 'CPE' | 'CUI';
export type ReferenceSource = 'activation' | 'deactivation';

export interface ReentryFilters {
  companyId: string;
  companyIds?: readonly string[];
  statuses?: readonly string[];
  clientName?: string;
  nif?: string;
  identifier?: string;
  team?: string;
  registrationCode?: string;
  type: '' | PointType;
  source: '' | ReferenceSource;
  status: string;
  search: string;
  recent: '' | '7' | '30' | '90';
  order: 'newest' | 'oldest';
}

export interface ReentryCompany {
  id: string;
  name: string;
  provider: string;
  requiredDays: number;
  types: PointType[];
  active: boolean;
  statuses: string[];
}

export interface ReentryRow {
  contractId: string;
  provider: string;
  companyId: string;
  companyName: string;
  companyActive: boolean;
  clientName?: string;
  nif?: number | string;
  status?: string;
  team?: string;
  registrationCode?: string;
  type: PointType;
  identifier: string;
  referenceDate: string;
  source: ReferenceSource;
  requiredDays: number;
  eligibleAt: string;
  daysSinceEligible: number;
}

export interface ReentryResponse {
  evaluatedAt: string;
  companies: ReentryCompany[];
  rows: ReentryRow[];
  total: number;
  cpe: number;
  cui: number;
  contractCount: number;
  page: number;
  pageSize: number;
}

export const defaultReentryFilters = (): ReentryFilters => ({
  companyId: '', type: '', source: '', status: '', search: '', recent: '', order: 'newest',
});

@Injectable({ providedIn: 'root' })
export class SupplyPointReentryService {
  private readonly http = inject(HttpClient);

  private filterParams(filters: ReentryFilters): HttpParams {
    let params = new HttpParams();
    for (const [key, value] of Object.entries(filters)) {
      if (Array.isArray(value)) {
        for (const item of value) if (item.trim()) params = params.append(key, item.trim());
      } else if (typeof value === 'string' && value.trim()) params = params.set(key, value.trim());
    }
    return params;
  }

  list(filters: ReentryFilters, page: number, pageSize: number) {
    const params = this.filterParams(filters).set('page', page).set('pageSize', pageSize);
    return this.http.get<ReentryResponse>(`${environment.apiUrl}/api/admin/supply-point-reentry`, { params });
  }

  exportExcel(filters: ReentryFilters, fields?: readonly string[]) {
    return this.http.get(`${environment.apiUrl}/api/admin/supply-point-reentry/export`, {
      params: fields ? this.filterParams(filters).set('fields', fields.join(',')) : this.filterParams(filters),
      observe: 'response',
      responseType: 'blob',
    });
  }
}
