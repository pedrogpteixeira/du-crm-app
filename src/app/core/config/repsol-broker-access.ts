/** Keep in sync with the API's requireRepsolBrokerAdmin middleware.
 * A team name containing "Super Admin" must not grant access. */
export function isRepsolBrokerAdminRole(role: unknown): boolean {
  if (typeof role !== 'string') return false;
  const normalized = role.trim().toLowerCase();
  if (normalized === 'super admin') return true;
  const separator = normalized.lastIndexOf(' - ');
  return separator > 0 && normalized.slice(0, separator).trim().length > 0 &&
    normalized.slice(separator + 3).trim() === 'super admin';
}
