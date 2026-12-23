/** Match the API's final-position authorization, not team-name substrings. */
export function isTicketDeletionAdminRole(role: unknown): boolean {
  if (typeof role !== 'string') return false;
  const normalized = role.trim().toLowerCase();
  if (normalized === 'super admin') return true;
  const separator = normalized.lastIndexOf(' - ');
  return separator > 0 && normalized.slice(0, separator).trim().length > 0 &&
    normalized.slice(separator + 3).trim() === 'super admin';
}

export const TICKET_CREATION_EXCEPTION_STATES = [
  'Não Conformidade',
  'Não Conformidade Broker',
  'Não Conformidade Plataforma 3M',
  'Pendente Docs',
] as const;

function normalizeState(value: unknown): string {
  return typeof value === 'string'
    ? value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ')
    : '';
}

const allowedStates = new Set(TICKET_CREATION_EXCEPTION_STATES.map(normalizeState));

export function canCreateTicketForContractState(
  actor: { active?: boolean; role?: unknown } | null | undefined,
  contractState: unknown,
): boolean {
  if (actor?.active !== true) return false;

  if (isTicketDeletionAdminRole(actor.role)) return true;
  if (typeof actor.role === 'string' && actor.role.trim().replace(/\s+/g, ' ').toLowerCase() === 'du - backoffice') return true;

  return allowedStates.has(normalizeState(contractState));
}
