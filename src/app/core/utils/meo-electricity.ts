/** Scope the removed fields to MEO Energias only; other providers retain gas. */
export const MEO_REMOVED_GAS_FIELDS: ReadonlySet<string> = new Set([
  'cui', 'escalao', 'tipoContratacaoGas', 'dataAtivacaoCUI', 'dataBaixaCUI',
]);

export function isMeoRemovedGasField(key: string): boolean {
  return MEO_REMOVED_GAS_FIELDS.has(key.split('__')[0]);
}

export function isMeoElectricityProduct(product: unknown): product is 'Luz' {
  return product === 'Luz';
}

export function meoElectricityPayload<T extends object>(payload: T): Omit<T, 'cui' | 'escalao' | 'tipoContratacaoGas' | 'dataAtivacaoCUI' | 'dataBaixaCUI'> {
  return Object.fromEntries(Object.entries(payload).filter(([key]) => !isMeoRemovedGasField(key))) as Omit<T, 'cui' | 'escalao' | 'tipoContratacaoGas' | 'dataAtivacaoCUI' | 'dataBaixaCUI'>;
}
