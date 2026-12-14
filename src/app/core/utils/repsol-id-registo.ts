/** The Broker identifier is an optional, case-sensitive string, never a number. */
export const REPSOL_ID_REGISTO_MAX_LENGTH = 64;
export const REPSOL_ID_REGISTO_PATTERN = '[A-Za-z0-9]*';

export function repsolIdRegistoValidationError(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > REPSOL_ID_REGISTO_MAX_LENGTH || /[^A-Za-z0-9]/.test(value)) {
    return 'O ID Registo deve conter apenas letras e algarismos, até 64 caracteres.';
  }
  return null;
}
