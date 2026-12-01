import { isMeoElectricityProduct, isMeoRemovedGasField, meoElectricityPayload } from './meo-electricity';
import { cancellationReasonsFor, isContractCancellationReason } from '../constants/contract-cancellation-reasons';
import { getEnergyActivationDateValidation } from '../config/contract-data-ativacao';
import { getTerminationDateValidation } from '../config/contract-data-baixa';

const companyId = 'cmp_KCnjrA0i-U';

describe('MEO Energias electricity only', () => {
  it('accepts Luz only, without converting historical products', () => {
    expect(isMeoElectricityProduct('Luz')).toBeTrue();
    for (const product of ['Gás', 'Luz + Gás', undefined]) {
      expect(isMeoElectricityProduct(product)).toBeFalse();
    }
  });

  it('omits all five removed gas fields including null and empty values', () => {
    const source = { tipoProduto: 'Luz', cpe: 'PT123', potencia: '6.90', cui: '', escalao: null,
      tipoContratacaoGas: 'Entrada Direta', dataAtivacaoCUI: null, dataBaixaCUI: undefined };
    expect(meoElectricityPayload(source)).toEqual({ tipoProduto: 'Luz', cpe: 'PT123', potencia: '6.90' });
    expect(source.cui).toBe('');
  });

  it('detects retired gas fields and filter keys without blocking electricity', () => {
    for (const key of ['cui', 'escalao', 'tipoContratacaoGas', 'dataAtivacaoCUI__gte', 'dataBaixaCUI__lte']) {
      expect(isMeoRemovedGasField(key)).toBeTrue();
    }
    expect(isMeoRemovedGasField('dataAtivacaoCPE')).toBeFalse();
  });

  it('offers the new CPE reasons only for MEO', () => {
    for (const key of ['meo-energias', companyId]) {
      expect(cancellationReasonsFor(key)).toContain('CPE ativo');
      expect(cancellationReasonsFor(key)).not.toContain('CPE/CUI ativo');
      expect(isContractCancellationReason('Dívida existente - CPE', key)).toBeTrue();
      expect(isContractCancellationReason('Dívida existente - CPE/CUI', key)).toBeFalse();
    }
    expect(isContractCancellationReason('CPE/CUI ativo', 'repsol')).toBeTrue();
    expect(isContractCancellationReason('CPE ativo', 'repsol')).toBeFalse();
  });

  it('requires only the CPE activation date for an active electricity contract', () => {
    expect(getEnergyActivationDateValidation('Ativo', 'Luz', '', undefined, '', undefined).valid).toBeFalse();
    expect(getEnergyActivationDateValidation('Ativo', 'Luz', '2026-11-27', undefined, '', undefined).valid).toBeTrue();
  });

  it('requires CPE termination for Baixa but not Anulado', () => {
    expect(getTerminationDateValidation('meo-energias', 'Baixa', 'Luz', '', undefined).valid).toBeFalse();
    expect(getTerminationDateValidation('meo-energias', 'Baixa', 'Luz', '2026-11-27', undefined).valid).toBeTrue();
    expect(getTerminationDateValidation('meo-energias', 'Anulado', 'Luz', '', undefined).valid).toBeTrue();
  });
});
