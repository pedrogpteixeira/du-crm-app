/** UI validation only: the backend remains authoritative. */
export const VODAFONE_COMMISSION_ERROR =
  'A Comissão Comercial deve ser um valor não negativo com, no máximo, duas casas decimais.';

export function parseVodafoneCommission(value: string): number | null | undefined {
  const text = value.trim();
  if (!text) return null;
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(text)) return undefined;
  const amount = Number(text.replace(',', '.'));
  return Number.isFinite(amount) ? amount : undefined;
}

export function commissionInputValue(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? new Intl.NumberFormat('pt-PT', { useGrouping: false, maximumFractionDigits: 2 }).format(value)
    : '';
}

export function formatVodafoneCommission(value: number | null | undefined): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' }).format(value)
    : '-';
}

export function withoutVodafoneCommission<T extends object>(value: T): T {
  const copy = { ...value };
  delete (copy as T & { comissaoComercial?: unknown }).comissaoComercial;
  return copy;
}

/** The session identity changes on logout, account switch or role change. */
export function commissionSessionKey(user: { id: string; role: string; active?: boolean } | null): string {
  return user ? JSON.stringify([user.id, user.role, user.active]) : '';
}

export function filterVodafoneCommissionFields<T extends { key: string }>(
  fields: T[], allowed: boolean,
): T[] {
  return allowed ? fields : fields.filter(field => field.key !== 'comissaoComercial');
}

/** Empty creation inputs are omitted; clearing an existing amount is a null PATCH. */
export function vodafoneCommissionCreatePayload(value: string, allowed: boolean): { comissaoComercial?: number } {
  const amount = allowed ? parseVodafoneCommission(value) : undefined;
  return typeof amount === 'number' ? { comissaoComercial: amount } : {};
}

export function vodafoneCommissionPatchPayload(value: string, original: string, allowed: boolean): { comissaoComercial?: number | null } {
  if (!allowed) return {};
  const amount = parseVodafoneCommission(value);
  return amount !== undefined && amount !== parseVodafoneCommission(original)
    ? { comissaoComercial: amount } : {};
}
