import type { AutoItem } from '../../../core/services/auto';

export interface ActiveDaysLine {
  text: string;
  unavailable: boolean;
}

/** Formatação exclusivamente visual: nunca calcula dias nem infere datas. */
export function getActiveDaysLines(
  item: Pick<AutoItem, 'state' | 'tipoProduto' | 'activeDays'>,
): ActiveDaysLine[] {
  const state = item.state?.trim().toLowerCase();
  const partial = state === 'parcialmente baixa';
  if (state !== 'baixa' && !partial) {
    return [{ text: '-', unavailable: false }];
  }

  const days = item.activeDays;
  if (!days) return [{ text: '-', unavailable: true }];

  const hasCpe = days.cpe !== undefined;
  const hasCui = days.cui !== undefined;
  const product = item.tipoProduto?.trim().toLowerCase();
  const identifySupply = partial || product === 'luz + gás' || product === 'dual' || (hasCpe && hasCui);

  const format = (value: number | null | undefined, label = ''): ActiveDaysLine => {
    const unavailable = typeof value !== 'number' || !Number.isFinite(value);
    const text = unavailable ? '-' : `${value} dias`;
    return { text: label ? `${label}: ${text}` : text, unavailable };
  };

  // A presença da chave identifica o fornecimento devolvido pelo backend.
  // null indica datas insuficientes; uma chave ausente não deve aparecer.
  const lines: ActiveDaysLine[] = [];
  if (hasCpe) lines.push(format(days.cpe, identifySupply ? 'Luz' : ''));
  if (hasCui) lines.push(format(days.cui, identifySupply ? 'Gás' : ''));
  if (lines.length) return lines;

  return [format(days.contract)];
}
