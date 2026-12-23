import { GALP_POWER_GAS_STATUSES, type GalpPowerGasContractStatus } from './galp-power-gas-contract';
import { getContractStatusColor } from '../config/contract-status-colors';

describe('Galp Power & Gas — Platform 3M status', () => {
  it('lists the new status once, immediately after the existing non-compliance status', () => {
    const status: GalpPowerGasContractStatus = 'Não Conformidade Plataforma 3M';
    expect(GALP_POWER_GAS_STATUSES.filter(value => value === status).length).toBe(1);
    expect(GALP_POWER_GAS_STATUSES.indexOf(status)).toBe(GALP_POWER_GAS_STATUSES.indexOf('Não Conformidade') + 1);
    expect(getContractStatusColor(status)).toBe(getContractStatusColor('Não Conformidade'));
  });
});
