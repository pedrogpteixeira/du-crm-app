import { AudaxB2BContractDetail } from './audax-b2b-contract-detail/audax-b2b-contract-detail';
import { EdpPowerGasContractDetail } from './edp-power-gas-contract-detail/edp-power-gas-contract-detail';
import { EndesaB2BContractDetail } from './endesa-b2b-contract-detail/endesa-b2b-contract-detail';
import { EzuB2BContractDetail } from './ezu-b2b-contract-detail/ezu-b2b-contract-detail';
import { GalpPowerGasContractDetail } from './galp-power-gas-contract-detail/galp-power-gas-contract-detail';
import { IberdrolaContractDetail } from './iberdrola-contract-detail/iberdrola-contract-detail';
import { MeoEnergiasContractDetail } from './meo-energias-contract-detail/meo-energias-contract-detail';
import { NossaEnergiaB2BContractDetail } from './nossa-energia-b2b-contract-detail/nossa-energia-b2b-contract-detail';
import { PlenitudeB2BContractDetail } from './plenitude-b2b-contract-detail/plenitude-b2b-contract-detail';
import { PortulogosB2BContractDetail } from './portulogos-b2b-contract-detail/portulogos-b2b-contract-detail';
import { PortulogosContractDetail } from './portulogos-contract-detail/portulogos-contract-detail';
import { RepsolContractDetail } from './repsol-contract-detail/repsol-contract-detail';
import { YesEnergyContractDetail } from './yes-energy-contract-detail/yes-energy-contract-detail';

// Exercise the real edit-state and PATCH builders for every supported provider.
// The tests isolate pure form logic from the DI, HTTP and navigation lifecycle.
interface TariffEditHarness {
  buildEmptyEditForm(): { indexed: boolean };
  initializeEditForm(contract: { indexed?: boolean; estado: string }): void;
  editForm: { indexed: boolean };
  originalEditForm: { indexed: boolean };
  buildPatchPayload(): Record<string, unknown>;
  canManageQualityControl(): boolean;
}

const providers: readonly [string, object][] = [
  ['audax-b2b', AudaxB2BContractDetail.prototype],
  ['edp-power-gas', EdpPowerGasContractDetail.prototype],
  ['endesa-b2b', EndesaB2BContractDetail.prototype],
  ['ezu-b2b', EzuB2BContractDetail.prototype],
  ['galp-power-gas', GalpPowerGasContractDetail.prototype],
  ['iberdrola', IberdrolaContractDetail.prototype],
  ['meo-energias', MeoEnergiasContractDetail.prototype],
  ['nossa-energia-b2b', NossaEnergiaB2BContractDetail.prototype],
  ['plenitude-b2b', PlenitudeB2BContractDetail.prototype],
  ['portulogos-b2b', PortulogosB2BContractDetail.prototype],
  ['portulogos', PortulogosContractDetail.prototype],
  ['repsol', RepsolContractDetail.prototype],
  ['yes-energy', YesEnergyContractDetail.prototype],
];

describe('Contract edit forms — tariff modality regression', () => {
  for (const [provider, prototype] of providers) {
    function form(): TariffEditHarness {
      const component = Object.create(prototype) as TariffEditHarness;
      // Quality-control permissions are independent of tariff modality.
      component.canManageQualityControl = () => false;
      return component;
    }

    it(`${provider}: initializes legacy and explicit boolean values without a spurious PATCH`, () => {
      const component = form();
      expect(component.buildEmptyEditForm().indexed).toBeFalse();
      for (const indexed of [undefined, false, true]) {
        component.initializeEditForm({ estado: 'Pedido de Chamada', ...(indexed === undefined ? {} : { indexed }) });
        expect(component.editForm.indexed).toBe(indexed === true);
        expect(component.originalEditForm.indexed).toBe(indexed === true);
        expect(Object.hasOwn(component.buildPatchPayload(), 'indexed')).toBeFalse();
      }
    });

    it(`${provider}: sends explicit boolean changes in both directions`, () => {
      const component = form();
      for (const initial of [false, true]) {
        component.initializeEditForm({ estado: 'Pedido de Chamada', indexed: initial });
        component.editForm.indexed = !initial;
        expect(component.buildPatchPayload()['indexed']).toBe(!initial);
        component.editForm.indexed = initial;
        expect(Object.hasOwn(component.buildPatchPayload(), 'indexed')).toBeFalse();
      }
    });
  }
});
