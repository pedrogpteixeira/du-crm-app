import { canViewSupplyDates } from './contract-supply-dates';

describe('Supply point date permissions', () => {
  it('allows the two privileged roles and the explicit user ID', () => {
    expect(canViewSupplyDates('Super Admin')).toBeTrue();
    expect(canViewSupplyDates('DU - Backoffice')).toBeTrue();
    expect(canViewSupplyDates('Comercial', 'usr_JtUHUWXBwF')).toBeTrue();
    expect(canViewSupplyDates('Admin', 'usr_other')).toBeFalse();
    expect(canViewSupplyDates('Comercial', 'usr_JtUHUWXBwFx')).toBeFalse();
  });
});
