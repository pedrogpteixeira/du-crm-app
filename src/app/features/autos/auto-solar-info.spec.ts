import { AUTO_COLUMNS_BY_PROVIDER, isAutoProviderActive, type AutoItem } from '../../core/services/auto';
import { AutoItemsTable } from './auto-items-table/auto-items-table';
import { solarBatteryLabel, solarCalculatedAmount, solarMoneyLabel, solarPanelLabel, solarTierLabel } from './auto-solar-info';

const breakdown = { minPanels: 4, maxPanels: 5, panelCommission: 290, batteryCommission: 90, total: 375 };
const item: AutoItem = { contractId: 'test', commission: -20, movementType: 'refund', solarPanelCount: 4, solarHasBattery: false, solarCommissionBreakdown: breakdown };

describe('Apresentação de comissões solares nos Autos', () => {
  it('limita as três novas colunas aos providers solares, incluindo históricos EDP', () => {
    for (const [provider, columns] of Object.entries(AUTO_COLUMNS_BY_PROVIDER)) {
      const solar = ['galp-solar', 'iberdrola-solar', 'edp-solar'].includes(provider);
      for (const column of ['solarPanelCount', 'solarHasBattery', 'solarCalculatedCommission'] as const) {
        expect(columns.includes(column)).toBe(solar);
      }
      expect(columns[columns.indexOf('state') + 1]).toBe('activeDays');
      expect(columns).toContain('commission');
    }
    expect(isAutoProviderActive('edp-solar')).toBeFalse();
  });
  it('distingue baterias ausentes de false e true', () => {
    expect([solarBatteryLabel(undefined), solarBatteryLabel(null), solarBatteryLabel(false), solarBatteryLabel(true)]).toEqual(['-', '-', 'Não', 'Sim']);
  });
  it('preserva zero e não inventa números de painéis', () => {
    expect([solarPanelLabel(0), solarPanelLabel(6), solarPanelLabel(null), solarPanelLabel(undefined)]).toEqual(['0', '6', '-', '-']);
  });
  it('apresenta escalões únicos, fechados e sem limite', () => {
    expect(solarTierLabel({minPanels: 3, maxPanels: 3})).toBe('3 painéis');
    expect(solarTierLabel({minPanels: 4, maxPanels: 5})).toBe('4–5 painéis');
    expect(solarTierLabel({minPanels: 6, maxPanels: null})).toBe('6+ painéis');
  });
  it('não soma componentes nem confunde comissão calculada com movimento assinado', () => {
    expect(solarCalculatedAmount(item)).toBe(solarMoneyLabel(375));
    expect(solarCalculatedAmount({solarCommissionBreakdown: {...breakdown, total: 0}})).toBe(solarMoneyLabel(0));
    expect(solarCalculatedAmount({})).toBe('-');
    expect(solarMoneyLabel(null)).toBe('-');
    expect(item.commission).toBe(-20);
  });
  it('preserva o detalhe solar e o chargeback no modal partilhado', () => {
    const table = new AutoItemsTable();
    table.provider = 'galp-solar';
    const event = { stopPropagation() {}, currentTarget: null } as unknown as MouseEvent;
    table.openMovementDescription(event, item);
    expect(table.selectedMovementDescription?.solarInfo).toBe(breakdown);
    expect(table.selectedMovementDescription?.chargebackInfo).toBe(item);
    expect(table.selectedMovementDescription?.amount).toBe(-20);
    expect(table.selectedMovementDescription?.solarHasBattery).toBeFalse();
    expect(table.movementDetailsTitle(item)).toContain('Baterias: Não');
    expect(table.movementDetailsTitle(item)).toContain('aplicado uma única vez');
    table.openMovementDescription(event, {...item, solarHasBattery: true});
    expect(table.selectedMovementDescription?.solarHasBattery).toBeTrue();
    table.openMovementDescription(event, {...item, solarHasBattery: undefined});
    expect(table.selectedMovementDescription?.solarHasBattery).toBeNull();
    expect(table.movementDetailsTitle({...item, solarHasBattery: undefined})).toContain('Baterias: -');
    table.provider = 'repsol';
    table.openMovementDescription(event, item);
    expect(table.selectedMovementDescription?.solarInfo).toBeNull();
    expect(table.selectedMovementDescription?.solarHasBattery).toBeNull();
    expect(table.movementDetailsTitle(item)).not.toContain('Baterias:');
    table.provider = 'edp-solar';
    table.openMovementDescription(event, {...item, solarCommissionBreakdown: undefined});
    expect(table.selectedMovementDescription?.solarInfo).toBeNull();
  });
});
