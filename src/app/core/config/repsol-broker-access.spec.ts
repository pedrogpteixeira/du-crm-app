import { isRepsolBrokerAdminRole } from './repsol-broker-access';

describe('Repsol Broker access policy', () => {
  it('accepts the exact Super Admin position and compound final position', () => {
    for (const role of ['Super Admin', ' super ADMIN ', 'Manutenção CRM - Super Admin', 'DU - Gestão - Super Admin']) {
      expect(isRepsolBrokerAdminRole(role)).toBe(true);
    }
  });
  it('denies a substring or a Super Admin team name with a different position', () => {
    for (const role of [null, undefined, {}, '', 'DU - Backoffice', 'Repsol', 'Super Administrator', 'Super Admin - Backoffice', 'Team - Super Admin - Comercial', ' - Super Admin']) {
      expect(isRepsolBrokerAdminRole(role)).toBe(false);
    }
  });
});
