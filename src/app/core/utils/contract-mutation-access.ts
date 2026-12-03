import { environment } from '../../../environments/environment';

export interface ContractTeamMembershipLike {
  id?: string | null;
}

export interface ContractAccessUserLike {
  teams?: readonly ContractTeamMembershipLike[] | null;
  defaultTeam?: ContractTeamMembershipLike | null;
}

const SCOPED_CONTRACT_MANAGER_ID = 'usr_JtUHUWXBwF';

// Deliberately independent of sidebar grouping, display names and user role.
const SCOPED_COMPANIES: Readonly<Record<string, string>> = Object.freeze({
  'portulogos-b2b': 'cmp_8rkornAQ4H',
  edp: 'cmp_ijGIgzDUrA',
  'edp-solar': 'cmp_yH50RBtMbI',
  'ezu-b2b': 'cmp_cYTHohh7uo',
  'nossa-energia-b2b': 'cmp_s4mjPGw-gJ',
  'audax-b2b': 'cmp_r26ycsfqpu',
  'plenitude-b2b': 'cmp_KXGnjPcbx-',
  'endesa-b2b': 'cmp_4xFQ0RiwtJ',
});

export interface ContractManagementScope {
  companyId?: string | null;
  provider?: string | null;
}

const LOCKED_CONTRACT_STATUSES = new Set([
  'ativo',
  'atribuido',
  'anulado',
  'cancelado',
  'cancelada',
  'baixa',
  'parcialmente baixa',
]);

function normalizeStatus(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/** Operation exception only; never use to grant contract visibility or ticket/bulk access. */
export function hasScopedContractManagementAccess(
  userId: string | null | undefined,
  scope: ContractManagementScope | null | undefined,
): boolean {
  if (userId !== SCOPED_CONTRACT_MANAGER_ID || !scope) return false;
  const { provider, companyId } = scope;
  if (provider) {
    if (!Object.prototype.hasOwnProperty.call(SCOPED_COMPANIES, provider)) return false;
    return companyId == null || SCOPED_COMPANIES[provider] === companyId;
  }
  return Boolean(companyId && Object.values(SCOPED_COMPANIES).includes(companyId));
}

export function getRequiredContractTeamIds(): string[] {
  return [environment.EQUIPA_CRM_ID, environment.EQUIPA_DU_ID].filter(
    (teamId): teamId is string => Boolean(teamId),
  );
}

export function isLockedContractStatus(status: string | null | undefined): boolean {
  return LOCKED_CONTRACT_STATUSES.has(normalizeStatus(status));
}

export function isRequiredContractTeamMember(user: unknown): boolean {
  if (!user || typeof user !== 'object') {
    return false;
  }

  const accessUser = user as ContractAccessUserLike;
  const requiredTeamIds = new Set(getRequiredContractTeamIds());
  const teamIds = [
    accessUser.defaultTeam?.id ?? '',
    ...(accessUser.teams ?? []).map((team) => team.id ?? ''),
  ].filter(Boolean);

  return teamIds.some((teamId) => requiredTeamIds.has(teamId));
}

export function canMutateContractByBusinessRule(
  status: string | null | undefined,
  isRequiredTeamMember: boolean,
): boolean {
  return !isLockedContractStatus(status) || isRequiredTeamMember;
}
