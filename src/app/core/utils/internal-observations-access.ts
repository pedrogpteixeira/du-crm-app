import { ContractManagementScope, hasScopedContractManagementAccess } from './contract-mutation-access';

export interface InternalObservationsUserLike {
  role?: string | null;
  id?: string | null;
  _id?: string | null;
}

export function canAccessInternalObservations(
  user: InternalObservationsUserLike | null | undefined,
  scope?: ContractManagementScope | null,
): boolean {
  const role = (user?.role ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-PT');

  return role.includes('super admin') || role === 'du - backoffice' ||
    hasScopedContractManagementAccess(user?.id ?? user?._id, scope);
}
