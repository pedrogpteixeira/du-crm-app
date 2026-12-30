/** Repsol-only SVA rules. Historical active contracts may still lack a type. */
export const REPSOL_SVA_TYPES = ['Apoio Luz +', 'Apoio Dual', 'Apoio Total'] as const;
export type RepsolSvaType = typeof REPSOL_SVA_TYPES[number];
export const REPSOL_SVA_REQUIRED_MESSAGE = 'Selecione o Tipo de SVA: Apoio Luz +, Apoio Dual ou Apoio Total.';

export function isRepsolSvaType(value: unknown): value is RepsolSvaType {
  return REPSOL_SVA_TYPES.some(type => type === value);
}

export function normalizeRepsolSvaType(sva: boolean | null, value: unknown): RepsolSvaType | null {
  return sva && isRepsolSvaType(value) ? value : null;
}

export interface RepsolSvaForm {
  sva: boolean | null;
  tipoSVA: RepsolSvaType | null;
}

export function requiresRepsolSvaType(original?: RepsolSvaForm, reactivated = false): boolean {
  return reactivated || !original?.sva || original.tipoSVA !== null;
}

export function repsolSvaValidationError(current: RepsolSvaForm, original?: RepsolSvaForm, reactivated = false): string | null {
  if (!current.sva) return null;
  if (isRepsolSvaType(current.tipoSVA)) return null;
  return current.tipoSVA !== null || requiresRepsolSvaType(original, reactivated) ? REPSOL_SVA_REQUIRED_MESSAGE : null;
}

export function buildRepsolSvaPatch(current: RepsolSvaForm, original: RepsolSvaForm): { sva?: boolean; tipoSVA?: RepsolSvaType | null } {
  const patch: { sva?: boolean; tipoSVA?: RepsolSvaType | null } = {};
  if (current.sva === null) return patch;
  if (current.sva !== original.sva) patch.sva = current.sva;
  if (!current.sva) {
    if (original.sva || original.tipoSVA !== null) patch.tipoSVA = null;
  } else if (isRepsolSvaType(current.tipoSVA) && (!original.sva || current.tipoSVA !== original.tipoSVA)) {
    patch.tipoSVA = current.tipoSVA;
  }
  return patch;
}

export function isInvalidRepsolSvaTypeError(error: unknown): boolean {
  const response = error as { status?: number; code?: string; error?: { code?: string; errorCode?: string; error?: string | { code?: string } } | string } | null;
  if (response?.status !== 400) return false;
  const body = response.error;
  const nested = typeof body === 'object' && body !== null ? body.error : undefined;
  return [response.code, typeof body === 'string' ? body : body?.code,
    typeof body === 'object' ? body?.errorCode : undefined,
    typeof nested === 'string' ? nested : nested?.code].includes('INVALID_REPSOL_SVA_TYPE');
}
