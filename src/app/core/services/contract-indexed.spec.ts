import { HttpClient } from '@angular/common/http';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { of } from 'rxjs';
import { RepsolContractService } from './repsol-contract';
import { GalpPowerGasContractService } from './galp-power-gas-contract';
import { IberdrolaContractService, IBERDROLA_COMPANY_ID } from './iberdrola-contract';
import { YesEnergyContractService, YES_ENERGY_COMPANY_ID } from './yes-energy-contract';
import { MeoEnergiasContractService, MEO_ENERGIAS_COMPANY_ID } from './meo-energias-contract';
import { EdpPowerGasContractService } from './edp-power-gas-contract';
import { PortulogosContractService } from './portulogos-contract';
import { PortulogosB2BContractService } from './portulogos-b2b-contract';
import { EzuB2BContractService } from './ezu-b2b-contract';
import { NossaEnergiaB2BContractService } from './nossa-energia-b2b-contract';
import { AudaxB2BContractService } from './audax-b2b-contract';
import { PlenitudeB2BContractService } from './plenitude-b2b-contract';
import { EndesaB2BContractService } from './endesa-b2b-contract';

// Synthetic payloads: this verifies the real service boundary, not the backend's business rules.
describe('Contract services — indexed tariff modality', () => {
  const base = {
    clientId: 'client', companyId: 'company', userId: 'user',
    nomeClienteEmpresa: 'Cliente de teste', nif: 123456789, telefone: 912345678,
    tipoSegmento: 'Residencial', tipoProduto: 'Luz', contratacao: 'Contratação Digital', campanha: 'campaign',
  } as const;

  function withHttp(test: (calls: { method: string; body: Record<string, unknown> }[]) => void): void {
    const calls: { method: string; body: Record<string, unknown> }[] = [];
    const capture = (method: string) => (_url: string, body: Record<string, unknown>) => {
      calls.push({ method, body: JSON.parse(JSON.stringify(body)) });
      return of(null);
    };
    const injector = createEnvironmentInjector([
      { provide: HttpClient, useValue: { post: capture('POST'), patch: capture('PATCH') } },
    ], null!);
    try {
      runInInjectionContext(injector, () => test(calls));
    } finally { injector.destroy(); }
  }

  it('repsol: preserves true, false and omitted indexed in POST and PATCH', () => withHttp(calls => {
    const service = new RepsolContractService();
    for (const indexed of [true, false, undefined]) {
      const modality = indexed === undefined ? {} : { indexed };
      service.createRepsolContract({ ...base, ...modality }).subscribe();
      service.updateRepsolContract('contract', modality).subscribe();
    }
    expect(calls.map(call => call.method)).toEqual(['POST', 'PATCH', 'POST', 'PATCH', 'POST', 'PATCH']);
    expect(calls.map(call => call.body['indexed'])).toEqual([true, true, false, false, undefined, undefined]);
    expect(calls.slice(4).every(call => !Object.hasOwn(call.body, 'indexed'))).toBeTrue();
  }));

  it('galp-power-gas: preserves true, false and omitted indexed in POST and PATCH', () => withHttp(calls => {
    const service = new GalpPowerGasContractService();
    for (const indexed of [true, false, undefined]) {
      const modality = indexed === undefined ? {} : { indexed };
      service.createGalpPowerGasContract({ ...base, ...modality }).subscribe();
      service.updateGalpPowerGasContract('contract', modality).subscribe();
    }
    expect(calls.map(call => call.method)).toEqual(['POST', 'PATCH', 'POST', 'PATCH', 'POST', 'PATCH']);
    expect(calls.map(call => call.body['indexed'])).toEqual([true, true, false, false, undefined, undefined]);
    expect(calls.slice(4).every(call => !Object.hasOwn(call.body, 'indexed'))).toBeTrue();
  }));

  it('iberdrola: preserves true, false and omitted indexed in POST and PATCH', () => withHttp(calls => {
    const service = new IberdrolaContractService();
    for (const indexed of [true, false, undefined]) {
      const modality = indexed === undefined ? {} : { indexed };
      service.createIberdrolaContract({ ...base, ...modality, companyId: IBERDROLA_COMPANY_ID }).subscribe();
      service.updateIberdrolaContract('contract', modality).subscribe();
    }
    expect(calls.map(call => call.method)).toEqual(['POST', 'PATCH', 'POST', 'PATCH', 'POST', 'PATCH']);
    expect(calls.map(call => call.body['indexed'])).toEqual([true, true, false, false, undefined, undefined]);
    expect(calls.slice(4).every(call => !Object.hasOwn(call.body, 'indexed'))).toBeTrue();
  }));

  it('yes-energy: preserves true, false and omitted indexed in POST and PATCH', () => withHttp(calls => {
    const service = new YesEnergyContractService();
    for (const indexed of [true, false, undefined]) {
      const modality = indexed === undefined ? {} : { indexed };
      service.createYesEnergyContract({ ...base, ...modality, companyId: YES_ENERGY_COMPANY_ID }).subscribe();
      service.updateYesEnergyContract('contract', modality).subscribe();
    }
    expect(calls.map(call => call.method)).toEqual(['POST', 'PATCH', 'POST', 'PATCH', 'POST', 'PATCH']);
    expect(calls.map(call => call.body['indexed'])).toEqual([true, true, false, false, undefined, undefined]);
    expect(calls.slice(4).every(call => !Object.hasOwn(call.body, 'indexed'))).toBeTrue();
  }));

  it('meo-energias: preserves true, false and omitted indexed in POST and PATCH', () => withHttp(calls => {
    const service = new MeoEnergiasContractService();
    for (const indexed of [true, false, undefined]) {
      const modality = indexed === undefined ? {} : { indexed };
      service.createMeoEnergiasContract({ ...base, ...modality, companyId: MEO_ENERGIAS_COMPANY_ID }).subscribe();
      service.updateMeoEnergiasContract('contract', modality).subscribe();
    }
    expect(calls.map(call => call.method)).toEqual(['POST', 'PATCH', 'POST', 'PATCH', 'POST', 'PATCH']);
    expect(calls.map(call => call.body['indexed'])).toEqual([true, true, false, false, undefined, undefined]);
    expect(calls.slice(4).every(call => !Object.hasOwn(call.body, 'indexed'))).toBeTrue();
  }));

  it('edp-power-gas: preserves true, false and omitted indexed in POST and PATCH', () => withHttp(calls => {
    const service = new EdpPowerGasContractService();
    for (const indexed of [true, false, undefined]) {
      const modality = indexed === undefined ? {} : { indexed };
      service.createEdpPowerGasContract({ ...base, ...modality }).subscribe();
      service.updateEdpPowerGasContract('contract', modality).subscribe();
    }
    expect(calls.map(call => call.method)).toEqual(['POST', 'PATCH', 'POST', 'PATCH', 'POST', 'PATCH']);
    expect(calls.map(call => call.body['indexed'])).toEqual([true, true, false, false, undefined, undefined]);
    expect(calls.slice(4).every(call => !Object.hasOwn(call.body, 'indexed'))).toBeTrue();
  }));

  it('portulogos: preserves true, false and omitted indexed in POST and PATCH', () => withHttp(calls => {
    const service = new PortulogosContractService();
    for (const indexed of [true, false, undefined]) {
      const modality = indexed === undefined ? {} : { indexed };
      service.createPortulogosContract({ ...base, ...modality }).subscribe();
      service.updatePortulogosContract('contract', modality).subscribe();
    }
    expect(calls.map(call => call.method)).toEqual(['POST', 'PATCH', 'POST', 'PATCH', 'POST', 'PATCH']);
    expect(calls.map(call => call.body['indexed'])).toEqual([true, true, false, false, undefined, undefined]);
    expect(calls.slice(4).every(call => !Object.hasOwn(call.body, 'indexed'))).toBeTrue();
  }));

  it('portulogos-b2b: preserves true, false and omitted indexed in POST and PATCH', () => withHttp(calls => {
    const service = new PortulogosB2BContractService();
    for (const indexed of [true, false, undefined]) {
      const modality = indexed === undefined ? {} : { indexed };
      service.createPortulogosB2BContract({ ...base, ...modality }).subscribe();
      service.updatePortulogosB2BContract('contract', modality).subscribe();
    }
    expect(calls.map(call => call.method)).toEqual(['POST', 'PATCH', 'POST', 'PATCH', 'POST', 'PATCH']);
    expect(calls.map(call => call.body['indexed'])).toEqual([true, true, false, false, undefined, undefined]);
    expect(calls.slice(4).every(call => !Object.hasOwn(call.body, 'indexed'))).toBeTrue();
  }));

  it('ezu-b2b: preserves true, false and omitted indexed in POST and PATCH', () => withHttp(calls => {
    const service = new EzuB2BContractService();
    for (const indexed of [true, false, undefined]) {
      const modality = indexed === undefined ? {} : { indexed };
      service.createEzuB2BContract({ ...base, ...modality }).subscribe();
      service.updateEzuB2BContract('contract', modality).subscribe();
    }
    expect(calls.map(call => call.method)).toEqual(['POST', 'PATCH', 'POST', 'PATCH', 'POST', 'PATCH']);
    expect(calls.map(call => call.body['indexed'])).toEqual([true, true, false, false, undefined, undefined]);
    expect(calls.slice(4).every(call => !Object.hasOwn(call.body, 'indexed'))).toBeTrue();
  }));

  it('nossa-energia-b2b: preserves true, false and omitted indexed in POST and PATCH', () => withHttp(calls => {
    const service = new NossaEnergiaB2BContractService();
    for (const indexed of [true, false, undefined]) {
      const modality = indexed === undefined ? {} : { indexed };
      service.createNossaEnergiaB2BContract({ ...base, ...modality }).subscribe();
      service.updateNossaEnergiaB2BContract('contract', modality).subscribe();
    }
    expect(calls.map(call => call.method)).toEqual(['POST', 'PATCH', 'POST', 'PATCH', 'POST', 'PATCH']);
    expect(calls.map(call => call.body['indexed'])).toEqual([true, true, false, false, undefined, undefined]);
    expect(calls.slice(4).every(call => !Object.hasOwn(call.body, 'indexed'))).toBeTrue();
  }));

  it('audax-b2b: preserves true, false and omitted indexed in POST and PATCH', () => withHttp(calls => {
    const service = new AudaxB2BContractService();
    for (const indexed of [true, false, undefined]) {
      const modality = indexed === undefined ? {} : { indexed };
      service.createAudaxB2BContract({ ...base, ...modality }).subscribe();
      service.updateAudaxB2BContract('contract', modality).subscribe();
    }
    expect(calls.map(call => call.method)).toEqual(['POST', 'PATCH', 'POST', 'PATCH', 'POST', 'PATCH']);
    expect(calls.map(call => call.body['indexed'])).toEqual([true, true, false, false, undefined, undefined]);
    expect(calls.slice(4).every(call => !Object.hasOwn(call.body, 'indexed'))).toBeTrue();
  }));

  it('plenitude-b2b: preserves true, false and omitted indexed in POST and PATCH', () => withHttp(calls => {
    const service = new PlenitudeB2BContractService();
    for (const indexed of [true, false, undefined]) {
      const modality = indexed === undefined ? {} : { indexed };
      service.createPlenitudeB2BContract({ ...base, ...modality }).subscribe();
      service.updatePlenitudeB2BContract('contract', modality).subscribe();
    }
    expect(calls.map(call => call.method)).toEqual(['POST', 'PATCH', 'POST', 'PATCH', 'POST', 'PATCH']);
    expect(calls.map(call => call.body['indexed'])).toEqual([true, true, false, false, undefined, undefined]);
    expect(calls.slice(4).every(call => !Object.hasOwn(call.body, 'indexed'))).toBeTrue();
  }));

  it('endesa-b2b: preserves true, false and omitted indexed in POST and PATCH', () => withHttp(calls => {
    const service = new EndesaB2BContractService();
    for (const indexed of [true, false, undefined]) {
      const modality = indexed === undefined ? {} : { indexed };
      service.createEndesaB2BContract({ ...base, ...modality }).subscribe();
      service.updateEndesaB2BContract('contract', modality).subscribe();
    }
    expect(calls.map(call => call.method)).toEqual(['POST', 'PATCH', 'POST', 'PATCH', 'POST', 'PATCH']);
    expect(calls.map(call => call.body['indexed'])).toEqual([true, true, false, false, undefined, undefined]);
    expect(calls.slice(4).every(call => !Object.hasOwn(call.body, 'indexed'))).toBeTrue();
  }));
});
