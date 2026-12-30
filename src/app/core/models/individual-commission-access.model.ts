export interface CommissionAccessGrant {
  id: string;
  userId: string;
  userName: string;
  teamId: string;
  teamName: string;
  position: string | null;
  status: 'active' | 'ineligible' | 'revoked';
  grantedBy: string;
  grantedAt: string;
  revokedBy: string | null;
  revokedAt: string | null;
}

export interface CommissionAccessCandidateTeam {
  teamId: string;
  teamName: string;
  users: { userId: string; name: string; position: string }[];
}

export interface CommissionAccessOverview {
  grants: CommissionAccessGrant[];
  candidates: CommissionAccessCandidateTeam[];
}

export interface IndividualCommissionScope {
  canManageAccess: boolean;
  globalAccess: boolean;
  canAccess: boolean;
  teamIds: string[];
}
