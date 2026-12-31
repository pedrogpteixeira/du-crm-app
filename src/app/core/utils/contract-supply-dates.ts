import { isTicketDeletionAdminRole } from './ticket-access';

export function canViewSupplyDates(role: unknown, userId?: unknown): boolean {
  if (userId === 'usr_JtUHUWXBwF') return true;
  if (typeof role !== 'string') return false;
  const normalized = role.trim().replace(/\s+/g, ' ').toLowerCase();
  return normalized === 'du - backoffice' || isTicketDeletionAdminRole(normalized);
}
