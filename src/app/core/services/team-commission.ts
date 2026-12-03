import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';

import { environment } from '../../../environments/environment';

export type TeamCommissionSegment =
  | 'residential'
  | 'business'
  | 'condominium';

export type TeamCommissionField =
  | 'electricityCommission'
  | 'electricityPowerCommissions'
  | 'gasCommission'
  | 'directDebitCommission'
  | 'electronicInvoiceCommission'
  | 'SVACommission'
  | 'PELCommission'
  | 'PELPlusCommission'
  | 'PGICommission'
  | 'MGICommission'
  | 'solarCommission';

export type TeamCommissionSegmentMode = 'enum' | 'free-text' | 'unknown';

export interface TeamCommissionProfile {
  companyId: string;
  provider: string;
  name: string;
  catalogName: string | null;
  companyExists: boolean;
  companyActive: boolean;
  contractSegments: TeamCommissionSegment[];
  availableSegments: TeamCommissionSegment[];
  segmentMode: TeamCommissionSegmentMode;
  suggestedFields: TeamCommissionField[];
  additionalFields: TeamCommissionField[];
  electricityLabel: string;
  autosSupported: boolean;
  financialRulesPending: boolean;
  commissionSource?: 'team-commission' | 'contract-fixed';
}

export interface TeamCommissionCoverage {
  teamId: string;
  teamActive: boolean;
  entries: {
    companyId: string;
    provider: string;
    name: string;
    companyExists: boolean;
    companyActive: boolean;
    autosSupported: boolean;
    segmentMode: TeamCommissionSegmentMode;
    segments: {
      segment: TeamCommissionSegment;
      status: 'active' | 'inactive' | 'missing';
      commissionId: string | null;
      solarConfigured?: boolean;
    }[];
  }[];
  outOfProfile: {
    commissionId: string;
    companyId: string;
    segment: TeamCommissionSegment;
  }[];
  summary: {
    total: number;
    active: number;
    inactive: number;
    missing: number;
  };
}

export interface ElectricityPowerCommission {
  powerKva: number;
  commission: number;
}

export interface SolarPanelCommissionTier {
  minPanels: number;
  maxPanels: number | null;
  commission: number;
}

export interface SolarCommissionConfig {
  panelTiers: SolarPanelCommissionTier[];
  batteryCommission: number | null;
}

/** The server profile, not Autos availability, determines the editor mode. */
export function supportsSolarCommission(profile?: TeamCommissionProfile | null): boolean {
  return profile?.suggestedFields.includes('solarCommission') ?? false;
}

export interface TeamCommission {
  id: string;

  teamId: string;
  companyId: string;

  segment: TeamCommissionSegment;

  electricityCommission: number;

  electricityPowerCommissions:
    ElectricityPowerCommission[];

  gasCommission: number;

  directDebitCommission: number;
  electronicInvoiceCommission: number;

  SVACommission: number;

  PELCommission: number;
  PGICommission: number;
  MGICommission: number;
  PELPlusCommission: number;

  solarCommission?: SolarCommissionConfig | null;

  active: boolean;

  createdAt?: string;
  updatedAt?: string;
}

export interface CreateTeamCommissionRequest {
  teamId: string;
  companyId: string;

  segment: TeamCommissionSegment;

  electricityCommission: number;

  electricityPowerCommissions:
    ElectricityPowerCommission[];

  gasCommission: number;

  directDebitCommission: number;
  electronicInvoiceCommission: number;

  SVACommission: number;

  PELCommission: number;
  PGICommission: number;
  MGICommission: number;
  PELPlusCommission: number;

  solarCommission?: SolarCommissionConfig | null;
}

export interface BulkTeamCommissionRequest extends Omit<CreateTeamCommissionRequest, 'teamId'> {
  teamIds?: string[];
  overwriteExisting?: boolean;
  active?: boolean;
}

export interface BulkTeamCommissionResult {
  message: string;
  companyId: string;
  segment: TeamCommissionSegment;
  totalTeams: number;
  created: number;
  updated: number;
  skipped: number;
  overwriteExisting: boolean;
}

export interface UpdateTeamCommissionRequest {
  electricityCommission?: number;

  electricityPowerCommissions?:
    ElectricityPowerCommission[];

  gasCommission?: number;

  directDebitCommission?: number;
  electronicInvoiceCommission?: number;

  SVACommission?: number;

  PELCommission?: number;
  PGICommission?: number;
  MGICommission?: number;
  PELPlusCommission?: number;

  solarCommission?: SolarCommissionConfig | null;

  active?: boolean;
}

@Injectable({
  providedIn: 'root',
})
export class TeamCommissionService {
  private readonly http =
    inject(HttpClient);

  private readonly baseUrl =
    `${environment.apiUrl}/api/team-commissions`;

  getProfiles(): Observable<TeamCommissionProfile[]> {
    return this.http.get<TeamCommissionProfile[]>(`${this.baseUrl}/profiles`);
  }

  getCoverage(teamId: string): Observable<TeamCommissionCoverage> {
    return this.http.get<TeamCommissionCoverage>(
      `${this.baseUrl}/team/${encodeURIComponent(teamId)}/coverage`,
    );
  }

  bulkAllTeams(payload: BulkTeamCommissionRequest): Observable<BulkTeamCommissionResult> {
    return this.http.post<BulkTeamCommissionResult>(`${this.baseUrl}/bulk/all-teams`, payload);
  }

  getAll(): Observable<TeamCommission[]> {
    return this.http.get<TeamCommission[]>(
      this.baseUrl,
    );
  }

  getById(
    id: string,
  ): Observable<TeamCommission> {
    return this.http.get<TeamCommission>(
      `${this.baseUrl}/${id}`,
    );
  }

  getByTeamId(
    teamId: string,
  ): Observable<TeamCommission[]> {
    return this.http.get<TeamCommission[]>(
      `${this.baseUrl}/team/${teamId}`,
    );
  }

  create(
    payload: CreateTeamCommissionRequest,
  ): Observable<TeamCommission> {
    return this.http.post<TeamCommission>(
      this.baseUrl,
      payload,
    );
  }

  update(
    id: string,
    payload: UpdateTeamCommissionRequest,
  ): Observable<TeamCommission> {
    return this.http.patch<TeamCommission>(
      `${this.baseUrl}/${id}`,
      payload,
    );
  }

  delete(
    id: string,
  ): Observable<void> {
    return this.http.delete<void>(
      `${this.baseUrl}/${id}`,
    );
  }
}