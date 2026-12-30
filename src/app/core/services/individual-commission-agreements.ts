import type { IndividualAutoProvider } from './individual-commission-autos';
import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';

export interface AgreementVersion {
  revision: number;
  rateBps: number | null;
  referenceRateBps?: number | null; // absent on historical versions
  ownReferenceRateBps?: number | null;
  changedBy: string | null;
  changedAt: string | null;
}
export interface AgreementMember extends AgreementVersion {
  userId: string;
  membershipId: string;
  name: string;
  position: string;
  ownAgreementEditable?: boolean;
  agreementEditable?: boolean; // Actor-specific; optional during coordinated deployment.
}
export interface AgreementTeam { id: string; name: string }
export interface AgreementTeamDetail {
  teamId: string; teamName: string; provider: IndividualAutoProvider; members: AgreementMember[];
}

@Injectable({providedIn:'root'})
export class IndividualCommissionAgreementsService {
  private readonly http = inject(HttpClient);
  private readonly url = environment.apiUrl + '/api/individual-commissions/agreements/teams';
  teams() { return this.http.get<AgreementTeam[]>(this.url); }
  members(teamId: string, provider:IndividualAutoProvider) { return this.http.get<AgreementTeamDetail>(this.url + '/' + encodeURIComponent(teamId),{params:{provider}}); }
  private memberUrl(teamId: string,userId:string) {
    return this.url + '/' + encodeURIComponent(teamId) + '/members/' + encodeURIComponent(userId);
  }
  save(teamId:string,provider:IndividualAutoProvider,member:AgreementMember,rateBps:number|null,referenceRateBps:number|null) {
    return this.http.put<AgreementVersion>(this.memberUrl(teamId,member.userId), {
      membershipId:member.membershipId,revision:member.revision,rateBps,referenceRateBps
    },{params:{provider}});
  }
  saveOwn(teamId:string,provider:IndividualAutoProvider,member:AgreementMember,ownReferenceRateBps:number|null) {
    return this.http.put<AgreementVersion>(this.memberUrl(teamId,member.userId)+'/own',{
      membershipId:member.membershipId,revision:member.revision,ownReferenceRateBps
    },{params:{provider}});
  }
  history(teamId:string,provider:IndividualAutoProvider,userId:string) {
    return this.http.get<{membershipId:string;provider:IndividualAutoProvider;history:AgreementVersion[]}>(this.memberUrl(teamId,userId)+'/history',{params:{provider}});
  }
}
