// Match the API's explicit spelling aliases; do not merge distinct lifecycle states.
const ALIASES: Readonly<Record<string, string>> = Object.freeze({
  'Pedido de chamada': 'Pedido de Chamada',
  'Pendente de Assinatura Digital': 'Pendente Assinatura Digital',
  'Não conformidade': 'Não Conformidade',
  'Em ativação': 'Em Ativação',
  'Proposta enviada': 'Proposta Enviada',
});
export function canonicalContractState(value: string): string {
  return Object.prototype.hasOwnProperty.call(ALIASES, value) ? ALIASES[value] : value;
}
