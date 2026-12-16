// The persisted audit message retains the originating job and the full update
// summary. Only the presentation is simplified, including historical entries.
const BROKER_PREFIX = /^Aceitou recomendações Repsol Broker \(job_[a-zA-Z0-9_-]+\): /;

const DATE_FIELDS: Record<string, { display: string; flowLabel: string }> = {
  dataAssinatura: { display: 'Assinatura', flowLabel: 'Data de assinatura' },
  dataAtivacaoCPE: { display: 'Ativação Luz', flowLabel: 'Data de ativação CPE' },
  dataAtivacaoCUI: { display: 'Ativação Gás', flowLabel: 'Data de ativação CUI' },
  dataBaixaCPE: { display: 'Baixa Luz', flowLabel: 'Data de baixa CPE' },
  dataBaixaCUI: { display: 'Baixa Gás', flowLabel: 'Data de baixa CUI' },
};

function formatDay(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
}

export function formatBrokerFlowAction(action: string): string {
  if (!BROKER_PREFIX.test(action)) return action;

  const parts = action.replace(BROKER_PREFIX, '').split('; ');
  const changes: string[] = [];
  const recordedFields = new Set<string>();
  let recommendedState: string | undefined;
  let index = 0;

  // Accept only the known structured prefix produced by prepareAcceptance.
  for (; index < parts.length; index++) {
    const part = parts[index];
    const state = /^Estado: (.+) → (.+)$/.exec(part);
    if (state) {
      changes.push(part);
      recommendedState = state[2];
      continue;
    }
    const date = /^(data\w+): (—|\d{4}-\d{2}-\d{2}) → (\d{4}-\d{2}-\d{2})$/.exec(part);
    if (!date || !Object.hasOwn(DATE_FIELDS, date[1])) break;
    const field = DATE_FIELDS[date[1]];
    changes.push(`${field.display}: ${formatDay(date[2])} → ${formatDay(date[3])}`);
    recordedFields.add(field.flowLabel);
  }
  if (!changes.length) return action;

  // The generic update summary may also mention real side effects. Suppress
  // only fields already represented by the detailed before/after comparison.
  for (const part of parts.slice(index)) {
    if (recommendedState && part === `Atualizou estado para ${recommendedState}`) continue;
    const summary = /^(?:Atualizou o campo|Atualizou os campos:|alterou o campo|alterou os campos:) (.+)$/.exec(part);
    if (summary) {
      const remaining = summary[1].split(', ').filter(label => !recordedFields.has(label));
      if (remaining.length === 1) changes.push(`Alterou o campo ${remaining[0]}`);
      else if (remaining.length > 1) changes.push(`Alterou os campos: ${remaining.join(', ')}`);
    } else {
      changes.push(part);
    }
  }

  return `Aplicou recomendações do Repsol Broker — ${changes.join('; ')}`;
}
