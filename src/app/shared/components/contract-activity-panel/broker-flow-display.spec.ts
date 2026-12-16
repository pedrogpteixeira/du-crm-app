import { formatBrokerFlowAction } from './broker-flow-display';

const prefix = 'Aceitou recomendações Repsol Broker (job_782f8b0f-5641-4022-846f-e24bab3d97a5): ';
const display = 'Aplicou recomendações do Repsol Broker — ';

describe('Broker flow presentation', () => {
  it('removes the technical job reference and repeated state summary', () => {
    expect(formatBrokerFlowAction(prefix + 'Estado: Pedido de Chamada → Ativo; Atualizou estado para Ativo'))
      .toBe(display + 'Estado: Pedido de Chamada → Ativo');
  });
  it('uses friendly labels and Portuguese date format', () => {
    expect(formatBrokerFlowAction(prefix + 'dataAssinatura: — → 2026-11-25; Atualizou o campo Data de assinatura'))
      .toBe(display + 'Assinatura: — → 25/11/2026');
  });
  it('preserves both supplies and multiple selected changes', () => {
    expect(formatBrokerFlowAction(prefix + 'Estado: Ativo → Parcialmente Baixa; dataBaixaCUI: — → 2026-12-10; dataAtivacaoCPE: 2026-12-02 → 2026-12-01; Atualizou estado para Parcialmente Baixa; alterou os campos: Data de baixa CUI, Data de ativação CPE'))
      .toBe(display + 'Estado: Ativo → Parcialmente Baixa; Baixa Gás: — → 10/12/2026; Ativação Luz: 02/12/2026 → 01/12/2026');
  });
  it('preserves additional side effects not represented by accepted fields', () => {
    expect(formatBrokerFlowAction(prefix + 'dataAtivacaoCUI: — → 2026-11-25; dataBaixaCPE: — → 2026-12-10; Atualizou os campos: Data de ativação CUI, Data de baixa CPE, Motivo de anulação'))
      .toBe(display + 'Ativação Gás: — → 25/11/2026; Baixa Luz: — → 10/12/2026; Alterou o campo Motivo de anulação');
  });
  it('preserves unexpected summaries rather than dropping distinct changes', () => {
    expect(formatBrokerFlowAction(prefix + 'Estado: Pedido de Chamada → Ativo; Atualizou estado para Baixa; outro evento'))
      .toBe(display + 'Estado: Pedido de Chamada → Ativo; Atualizou estado para Baixa; outro evento');
  });
  it('leaves normal and unknown messages intact', () => {
    for (const action of ['Atualizou estado para Ativo', 'Atualizou o campo Data de assinatura', prefix + 'Formato inesperado', 'Adicionou 1 anexo']) {
      expect(formatBrokerFlowAction(action)).toBe(action);
    }
  });
});
