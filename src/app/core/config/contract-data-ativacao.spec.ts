import {
  getEnergyActivationDateValidation,
  getSimpleActivationDateValidation,
  getDataAtivacaoBackendMessage,
  isDataAtivacaoRequiredError,
} from './contract-data-ativacao';
import { DataBaixaProvider, getTerminationDateValidation } from './contract-data-baixa';

const activation = '2026-11-01';
const termination = '2026-11-20';
const providers: DataBaixaProvider[] = [
  'repsol', 'galp-power-gas', 'edp', 'iberdrola', 'yes-energy', 'portulogos',
  'portulogos-b2b', 'ezu-b2b', 'nossa-energia-b2b', 'audax-b2b',
  'plenitude-b2b', 'endesa-b2b', 'meo-energias',
];

function validate(provider: DataBaixaProvider, state: string, product: string,
  activationCpe: string, activationCui: string, terminationCpe: string, terminationCui: string) {
  return getEnergyActivationDateValidation(state, product, activationCpe, activationCui,
    terminationCpe, terminationCui).valid &&
    getTerminationDateValidation(provider, state, product, terminationCpe, terminationCui).valid;
}

describe('Datas de ativação nas baixas de energia', () => {
  for (const provider of providers) {
    it(`${provider}: exige ativação e baixa CPE para Luz`, () => {
      expect(validate(provider, 'Baixa', 'Luz', '', '', termination, '')).toBeFalse();
      expect(validate(provider, 'Baixa', 'Luz', activation, '', '', '')).toBeFalse();
      expect(validate(provider, 'Baixa', 'Luz', activation, '', termination, '')).toBeTrue();
    });
    if (provider === 'meo-energias') continue;
    it(`${provider}: exige ativação e baixa CUI para Gás`, () => {
      expect(validate(provider, 'Baixa', 'Gás', '', '', '', termination)).toBeFalse();
      expect(validate(provider, 'Baixa', 'Gás', '', activation, '', '')).toBeFalse();
      expect(validate(provider, 'Baixa', 'Gás', '', activation, '', termination)).toBeTrue();
    });
    it(`${provider}: exige as quatro datas para Dual em Baixa`, () => {
      expect(validate(provider, 'Baixa', 'Luz + Gás', activation, '', termination, termination)).toBeFalse();
      expect(validate(provider, 'Baixa', 'Luz + Gás', '', activation, termination, termination)).toBeFalse();
      expect(validate(provider, 'Baixa', 'Luz + Gás', activation, activation, termination, '')).toBeFalse();
      expect(validate(provider, 'Baixa', 'Luz + Gás', activation, activation, termination, termination)).toBeTrue();
    });
    it(`${provider}: Dual em Parcialmente Baixa exige duas ativações e exatamente uma baixa`, () => {
      expect(validate(provider, 'Parcialmente Baixa', 'Luz + Gás', activation, '', termination, '')).toBeFalse();
      expect(validate(provider, 'Parcialmente Baixa', 'Luz + Gás', '', activation, '', termination)).toBeFalse();
      expect(validate(provider, 'Parcialmente Baixa', 'Luz + Gás', activation, activation, '', '')).toBeFalse();
      expect(validate(provider, 'Parcialmente Baixa', 'Luz + Gás', activation, activation, termination, termination)).toBeFalse();
      expect(validate(provider, 'Parcialmente Baixa', 'Luz + Gás', activation, activation, termination, '')).toBeTrue();
      expect(validate(provider, 'Parcialmente Baixa', 'Luz + Gás', activation, activation, '', termination)).toBeTrue();
    });
  }

  it('marca os dois campos Dual como obrigatórios e apenas os campos em falta como inválidos', () => {
    const result = getEnergyActivationDateValidation('Parcialmente Baixa', 'Luz + Gás', activation, '', termination, '');
    expect(result.requireCpe).toBeTrue();
    expect(result.requireCui).toBeTrue();
    expect(result.missingCpe).toBeFalse();
    expect(result.missingCui).toBeTrue();
    expect(result.isActiveState).toBeFalse();
  });
  it('continua a rejeitar a remoção de uma ativação de um contrato já em Baixa', () => {
    expect(getEnergyActivationDateValidation('Baixa', 'Luz', activation, '', termination, '').valid).toBeTrue();
    expect(getEnergyActivationDateValidation('Baixa', 'Luz', ' ', '', termination, '').valid).toBeFalse();
  });
  it('mantém as exceções de reativação Dual em Ativo', () => {
    expect(getEnergyActivationDateValidation('Ativo', 'Luz + Gás', activation, '', '', termination).valid).toBeTrue();
    expect(getEnergyActivationDateValidation('Ativo', 'Luz + Gás', '', activation, termination, '').valid).toBeTrue();
    expect(getEnergyActivationDateValidation('Ativo', 'Luz + Gás', '', '', termination, termination).valid).toBeFalse();
    expect(getEnergyActivationDateValidation('Ativo', 'Luz + Gás', activation, '', '', '').valid).toBeFalse();
  });
  it('não introduz requisitos de ativação ou baixa em Cancelado e Anulado', () => {
    for (const state of ['Anulado', 'Cancelado', 'Em validação']) {
      expect(validate('repsol', state, 'Luz + Gás', '', '', '', '')).toBeTrue();
    }
  });
  it('preserva a validação simples dos providers fora do âmbito', () => {
    expect(getSimpleActivationDateValidation('Ativo', '').valid).toBeFalse();
    expect(getSimpleActivationDateValidation('Ativo', activation).valid).toBeTrue();
    expect(getSimpleActivationDateValidation('Baixa', '').valid).toBeTrue();
  });
  it('reconhece o código e conserva a mensagem real do backend', () => {
    const error = { status: 400, error: { code: 'data-ativacao-required', message: 'Data CPE em falta.' } };
    expect(isDataAtivacaoRequiredError(error)).toBeTrue();
    expect(getDataAtivacaoBackendMessage(error)).toBe('Data CPE em falta.');
  });
});
