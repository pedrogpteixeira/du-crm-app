import { REPSOL_CONTRACT_STATUSES, type RepsolContractStatus } from './repsol-contract';
import { GALP_POWER_GAS_STATUSES } from './galp-power-gas-contract';
import { getContractStatusColor } from '../config/contract-status-colors';

describe('Repsol — Broker non-conformity status', () => {
  it('lists the new status once, immediately after the existing non-conformity status', () => {
    const status: RepsolContractStatus = 'Não Conformidade Broker';
    expect(REPSOL_CONTRACT_STATUSES.filter(value => value === status).length).toBe(1);
    expect(REPSOL_CONTRACT_STATUSES.indexOf(status)).toBe(REPSOL_CONTRACT_STATUSES.indexOf('Não Conformidade') + 1);
    expect(getContractStatusColor(status)).toBe(getContractStatusColor('Não Conformidade'));
    expect((GALP_POWER_GAS_STATUSES as readonly string[]).includes(status)).toBeFalse();
  });
});
