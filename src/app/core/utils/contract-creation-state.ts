import { isTicketDeletionAdminRole } from './ticket-access';
import { cancellationReasonsFor, isContractCancellationReason, isContractCancellationState } from '../constants/contract-cancellation-reasons';
import { requiresDataRegisto, type DataRegistoProvider } from '../config/contract-data-registo';
import { getEnergyActivationDateValidation, getSimpleActivationDateValidation } from '../config/contract-data-ativacao';
import { getTerminationDateValidation, type DataBaixaProvider } from '../config/contract-data-baixa';
import { getVodafoneLifecycleDateValidationError } from './vodafone-contract-lifecycle';

export type CreationStateProvider = DataRegistoProvider | 'vodafone';
export { cancellationReasonsFor, isContractCancellationState };

interface Actor { active?: boolean; role?: unknown }
interface CreationDates {
  tipoProduto?: string;
  dataContrato?: string | null;
  dataRegisto?: string | null;
  dataAtivacao?: string | null;
  dataBaixa?: string | null;
  dataAtivacaoCPE?: string | null;
  dataAtivacaoCUI?: string | null;
  dataBaixaCPE?: string | null;
  dataBaixaCUI?: string | null;
}
const genericProviders = new Set<CreationStateProvider>(['galp-solar', 'edp-solar', 'iberdrola-solar', 'wallbox', 'vodafone']);

export function canChooseContractCreationState(actor: Actor | null | undefined): boolean {
  if (actor?.active !== true) return false;
  return isTicketDeletionAdminRole(actor.role) ||
    (typeof actor.role === 'string' && actor.role.trim().replace(/\s+/g, ' ').toLowerCase() === 'du - backoffice');
}

export function resolveContractCreationState<T extends string>(options: readonly T[], selected: T, actor: Actor | null | undefined): T {
  return canChooseContractCreationState(actor) && options.includes(selected) ? selected : options[0];
}

/** Validate advanced states even on the Light layout, using existing lifecycle rules. */
export function contractCreationStateError(provider: CreationStateProvider, state: string, dates: CreationDates, reason: string, detail: string): string | null {
  if (isContractCancellationState(state)) {
    if (!isContractCancellationReason(reason, provider)) return 'Selecione um motivo de anulação válido.';
    if (reason === 'Outras' && !detail.trim()) return 'Descreva o motivo de anulação.';
    if (reason === 'Outras' && detail.trim().length > 2000) return 'O motivo de anulação não pode exceder 2000 caracteres.';
  }
  if (provider !== 'vodafone' && requiresDataRegisto(provider, state) && !dates.dataRegisto) return 'A Data de Registo é obrigatória para este estado.';
  if (provider === 'vodafone') return getVodafoneLifecycleDateValidationError(state, dates.dataAtivacao, dates.dataBaixa);
  if (genericProviders.has(provider)) return getSimpleActivationDateValidation(state, dates.dataAtivacao).message;
  const activation = getEnergyActivationDateValidation(state, dates.tipoProduto, dates.dataAtivacaoCPE, dates.dataAtivacaoCUI, dates.dataBaixaCPE, dates.dataBaixaCUI);
  if (!activation.valid) return activation.message;
  return getTerminationDateValidation(provider as DataBaixaProvider, state, dates.tipoProduto, dates.dataBaixaCPE, dates.dataBaixaCUI).message;
}

/** Include lifecycle fields on an advanced Light-layout creation without sending unrelated hidden data. */
export function contractCreationStateFields(provider: CreationStateProvider, state: string, dates: CreationDates, reason: string, detail: string): Record<string, string> {
  const result: Record<string, string> = {};
  const keys: (keyof CreationDates)[] = ['dataContrato', 'dataRegisto'];
  if (genericProviders.has(provider)) keys.push('dataAtivacao', 'dataBaixa');
  else {
    if (dates.tipoProduto === 'Luz' || dates.tipoProduto === 'Luz + Gás') keys.push('dataAtivacaoCPE', 'dataBaixaCPE');
    if (provider !== 'meo-energias' && (dates.tipoProduto === 'Gás' || dates.tipoProduto === 'Luz + Gás')) keys.push('dataAtivacaoCUI', 'dataBaixaCUI');
  }
  for (const key of keys) {
    const value = dates[key];
    if (typeof value === 'string' && value.trim()) result[key] = value.trim();
  }
  if (isContractCancellationState(state)) {
    if (reason) result['motivoAnulacao'] = reason;
    if (reason === 'Outras' && detail.trim()) result['motivoAnulacaoOutras'] = detail.trim();
  }
  return result;
}
