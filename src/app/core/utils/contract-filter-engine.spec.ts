import type { ContractFilterDefinition, ContractFilterSelection } from '../models/contract-filter.model';
import type { ContractTableCatalogue } from '../models/contract-table.model';
import { compileContractFilters, countContractFilterSelections, getContractFilterDefinitions, lisbonCalendarBoundary, clearContractFilterSelections } from './contract-filter-engine';
import { buildContractFiltersParams } from './contract-kanban';
import { buildContractTableParams } from './contract-table';
import { buildContractExportFilters } from './contract-export';
import { buildContractApiFiltersFromDefinitions, countActiveContractFilters } from './contract-list-filters';

const def = (key: string, type: ContractFilterDefinition['type'], operators: ContractFilterDefinition['operators'], extra: Partial<ContractFilterDefinition> = {}): ContractFilterDefinition => ({ key, filterKey: key, label: key, group: 'Dados', type, operators, defaultOperator: operators[0], ...extra });
const catalogue: ContractTableCatalogue = { provider: 'repsol', version: 8, defaultColumns: [], fields: [], filterVersion: 2, filters: [
  def('nif', 'identifier', ['eq','contains','ne','in'], {digitsOnly:true}),
  def('telefone','identifier',['contains','eq'],{digitsOnly:true}),
  def('cpe','identifier',['contains','eq']),
  def('contacto','identifier',['eq','contains'],{filterKey:'contactoResponsavel',digitsOnly:true}),
  def('indexed','boolean',['eq']), def('sva','boolean',['eq']),
  def('estado','enum',['eq','in'],{options:['Ativo','Baixa']}),
  def('potencia','enum',['eq','in'],{options:['6,9','3,45','10,35']}),
  def('tipoSVA','enum',['eq','in'],{options:['Apoio Luz +','Apoio Dual','Apoio Total']}),
  def('nome','string',['eq','contains','ne']),
  def('escalao','number',['eq','gte','lte']),
  def('dataAgendamento','date',['gte','lt','lte'],{filterKey:'agendamento'}),
  def('dataContrato','date',['gte','lt']),
  def('teamId','identifier',['eq']), def('userId','identifier',['eq']),
] };
function compile(selections: ContractFilterSelection[], cat = catalogue) {
  const result = compileContractFilters(cat, selections);
  if (!result.valid) throw Error(JSON.stringify(result.issues));
  return result.filters;
}
function invalid(selections: ContractFilterSelection[], cat = catalogue) {
  const result = compileContractFilters(cat,selections);
  expect(result.valid).toBeFalse();
  expect('filters' in result).toBeFalse();
}

describe('Catalogue-driven contract filter engine v2', () => {
  it('uses the independent filter version, even with no visible columns', () => {
    expect(getContractFilterDefinitions(catalogue).length).toBe(catalogue.filters!.length);
    expect(compile([{key:'teamId',value:'tea_a'},{key:'userId',value:'usr_b'}])).toEqual({teamId__eq:'tea_a',userId__eq:'usr_b'});
  });
  it('does not infer operators from the column type or an older catalogue', () => {
    invalid([{key:'nif',value:'123'}],{...catalogue,filterVersion:1});
    invalid([{key:'nif',value:'123'}],{...catalogue,filters:undefined});
  });
  it('uses exact NIF equality and preserves leading zeros', () => {
    expect(compile([{key:'nif',value:'012345678'}])).toEqual({nif__eq:'012345678'});
  });
  it('allows partial NIF searches and uses contains for the default', () => {
    expect(compile([{key:'nif',value:'001'}])).toEqual({nif__contains:'001'});
  });
  it('rejects invalid NIFs, explicit incomplete equality, and numeric coercion', () => {
    for (const value of ['1234567890','123x',123456789]) invalid([{key:'nif',value}]);
    invalid([{key:'nif',value:'123',operator:'eq'}]);
  });
  it('uses the authorized operator only, including when a partial NIF is unsupported', () => {
    invalid([{key:'nif',value:'123',operator:'gt'}]);
    invalid([{key:'nif',value:'123'}],{...catalogue,filters:[def('nif','identifier',['eq'])]});
  });
  it('retains identifiers and aliases without number coercion', () => {
    expect(compile([{key:'telefone',value:'0912'},{key:'cpe',value:'PT0002'},{key:'contacto',operator:'contains',value:'001'}])).toEqual({telefone__contains:'0912',cpe__contains:'PT0002',contactoResponsavel__contains:'001'});
  });
  it('rejects non-digits when the catalogue demands digitsOnly', () => invalid([{key:'telefone',value:'912 123'}]));
  it('preserves actual booleans including false and fixed tariff mode', () => {
    expect(compile([{key:'indexed',value:'false'},{key:'sva',value:true}])).toEqual({indexed__eq:false,sva__eq:true});
    invalid([{key:'indexed',value:'Não'}]);
  });
  it('uses equality for one enum, in for multiple, and refuses unknown options', () => {
    expect(compile([{key:'estado',value:['Ativo']}])).toEqual({estado__eq:'Ativo'});
    expect(compile([{key:'estado',value:['Ativo','Baixa']}])).toEqual({estado__in:['Ativo','Baixa']});
    invalid([{key:'estado',value:['Ativo','Inválido']}]);
  });
  it('retains decimal commas in enum equality and literal text', () => {
    expect(compile([{key:'potencia',value:'6,9'},{key:'nome',operator:'contains',value:'Ação, Lda.'}])).toEqual({potencia__eq:'6,9',nome__contains:'Ação, Lda.'});
  });
  it('bounds expanded text searches and preserves the original filter text', () => {
    expect(compile([{key:'nome',operator:'contains',value:'Luís'}])).toEqual({nome__contains:'Luís'});
    expect(compile([{key:'nome',operator:'contains',value:'a'.repeat(256)}])).toEqual({nome__contains:'a'.repeat(256)});
    invalid([{key:'nome',operator:'contains',value:'a'.repeat(257)}]);
    invalid([{key:'nome',operator:'eq',value:'a'.repeat(257)}]);
  });
  it('handles the same field key differently across provider catalogues', () => {
    expect(compile([{key:'escalao',value:'0'}])).toEqual({escalao__eq:0});
    expect(compile([{key:'escalao',value:'Escalão 1'}],{...catalogue,provider:'edp',filters:[def('escalao','enum',['eq'],{options:['Escalão 1']})]})).toEqual({escalao__eq:'Escalão 1'});
  });
  it('validates numeric comparisons and disallows contains for quantities', () => {
    expect(compile([{key:'escalao',operator:'gte',value:'3,45'}])).toEqual({escalao__gte:3.45});
    invalid([{key:'escalao',value:'NaN'}]); invalid([{key:'escalao',value:'0x10'}]);
    invalid([{key:'escalao',operator:'contains',value:'1'}],{...catalogue,filters:[def('escalao','number',['contains'])]});
  });
  it('uses whole calendar days in Lisbon, including 23 and 25 hour days', () => {
    expect(compile([{key:'dataContrato',value:'2026-03-29'}])).toEqual({dataContrato__gte:'2026-03-29T00:00:00.000Z',dataContrato__lt:'2026-03-29T23:00:00.000Z'});
    expect(compile([{key:'dataContrato',value:'2026-10-25'}])).toEqual({dataContrato__gte:'2026-10-24T23:00:00.000Z',dataContrato__lt:'2026-10-26T00:00:00.000Z'});
    expect(lisbonCalendarBoundary('2026-07-01')).toBe('2026-06-30T23:00:00.000Z');
  });
  it('supports date aliases and inclusive user-selected range end', () => {
    expect(compile([{key:'dataAgendamento',value:{from:'2026-12-01',to:'2026-12-03'}}])).toEqual({agendamento__gte:'2026-12-01T00:00:00.000Z',agendamento__lt:'2026-12-04T00:00:00.000Z'});
    expect(compile([{key:'dataAgendamento',operator:'lte',value:'2026-12-03'}])).toEqual({agendamento__lt:'2026-12-04T00:00:00.000Z'});
  });
  it('rejects invalid dates, reversed ranges and unsupported day bounds', () => {
    invalid([{key:'dataContrato',value:'2026-02-30'}]);
    invalid([{key:'dataContrato',value:{from:'2026-12-03',to:'2026-12-01'}}]);
    invalid([{key:'dataContrato',value:'2026-12-01'}],{...catalogue,filters:[def('dataContrato','date',['eq'])]});
  });
  it('does not emit any filters when one selected field loses authorization', () => invalid([{key:'nif',value:'123'},{key:'reserved',value:'secret'}]));
  it('rejects duplicate selections and technical keys disguised as filters', () => {
    invalid([{key:'nif',value:'123'},{key:'nif',value:'456'}]);
    invalid([{key:'x',value:'1'}],{...catalogue,filters:[def('x','string',['eq'],{filterKey:'orderBy'})]});
  });
  it('counts false and zero, but not cleared or empty inputs', () => {
    const selections: ContractFilterSelection[] = [{key:'indexed',value:false},{key:'escalao',value:0},{key:'nif',value:''},{key:'estado',value:[]},{key:'dataContrato',value:{}}];
    expect(countContractFilterSelections(selections)).toBe(2);
    expect(countActiveContractFilters({indexed:false,escalao:0,empty:''})).toBe(2);
    expect(clearContractFilterSelections()).toEqual([]);
  });
  it('preserves scalar equality and plus signs via the actual HTTP serializer', () => {
    const params = buildContractFiltersParams(compile([{key:'potencia',value:'6,9'},{key:'tipoSVA',value:'Apoio Luz +'},{key:'nome',value:'Ação, Lda.'}]));
    expect(params.toString()).toContain('potencia__eq=6%2C9');
    expect(params.toString()).toContain('tipoSVA__eq=Apoio%20Luz%20%2B');
    expect(params.get('nome__eq')).toBe('Ação, Lda.');
  });
  it('uses repeated parameters for comma-containing selections and arrays for JSON', () => {
    const filters = compile([{key:'potencia',value:['6,9','3,45']}]);
    const params = buildContractTableParams({filters,offset:0});
    expect(params.getAll('potencia__in')).toEqual(['6,9','3,45']);
    expect(params.toString()).toContain('potencia__in=6%2C9&potencia__in=3%2C45');
    expect(buildContractExportFilters(filters,[])).toEqual({potencia__in:['6,9','3,45']});
  });
  it('keeps state selection unambiguous during Kanban column pagination', () => {
    const filters = compile([{key:'estado',value:['Ativo','Baixa']}]);
    const params = buildContractFiltersParams(filters,10,'Ativo');
    expect(params.get('estado')).toBe('Ativo'); expect(params.has('estado__in')).toBeFalse();
    expect(buildContractExportFilters(filters,[])).toEqual({estado__in:['Ativo','Baixa']});
  });
  it('preserves view offsets and ordering only in table queries', () => {
    const filters = {...compile([{key:'indexed',value:false}]),offset:99,fields:'x',orderBy:'x',order:'asc',ids:'x'};
    const table = buildContractTableParams({filters,orderBy:'dataContrato',order:'desc'});
    const kanban = buildContractFiltersParams(filters);
    expect(table.get('offset')).toBe('0'); expect(table.get('orderBy')).toBe('dataContrato');
    expect(kanban.get('offset')).toBe('5'); expect(kanban.has('orderBy')).toBeFalse(); expect(kanban.has('fields')).toBeFalse();
    expect(buildContractExportFilters(filters,[])).toEqual({indexed__eq:false});
  });
  it('retains legacy multi-selection arrays for both HTTP and JSON', () => {
    const filters = buildContractApiFiltersFromDefinitions({reason:['A,B','C']},[{key:'reason',label:'Motivo',apiKey:'motivoAnulacao',type:'multi-select'}]);
    expect(filters).toEqual({motivoAnulacao__in:['A,B','C']});
    expect(buildContractFiltersParams(filters).getAll('motivoAnulacao__in')).toEqual(['A,B','C']);
  });
  it('rejects single exclusion with a literal comma rather than broadening the filter', () => invalid([{key:'nome',operator:'ne',value:'A,B'}]));
});

describe('Filter audit: unambiguous transport and catalogue constraints', () => {
  it('uses equality when normalization collapses comma-containing values', () => {
    const cat = {...catalogue, filters:[def('nome','string',['in','eq'])]};
    const filters = compile([{key:'nome',operator:'in',value:['A,B',' A,B ']}],cat);
    expect(filters).toEqual({nome__eq:'A,B'});
    expect(buildContractFiltersParams(filters).get('nome__eq')).toBe('A,B');
  });
  it('rejects a singleton comma value when equality is not authorized', () => {
    const cat = {...catalogue, filters:[def('nome','string',['in'])]};
    invalid([{key:'nome',operator:'in',value:['A,B']}],cat);
    expect(compile([{key:'nome',operator:'in',value:['A']}],cat)).toEqual({nome__in:['A']});
  });
  it('validates numeric options in addition to numeric syntax', () => {
    const cat = {...catalogue,filters:[def('escalao','number',['eq'],{options:['0','1']})]};
    expect(compile([{key:'escalao',value:'0'}],cat)).toEqual({escalao__eq:0});
    invalid([{key:'escalao',value:'2'}],cat);
  });
  it('rejects malformed or unsafe UI keys in the catalogue', () => {
    for (const key of ['__proto__','constructor','prototype']) {
      invalid([],{...catalogue,filters:[def(key,'string',['eq'],{filterKey:'name'})]});
    }
  });
});

describe('Numeric quantity filters', () => {
  const cat = {...catalogue, filters:[def('consumo','number',['eq','ne','in','gt','gte','lt','lte']),def('go','number',['eq','gt','gte','lte','lt'])]};
  it('compares quantities numerically, accepting local decimals and grouped digits',()=>{
    const filters = compile([{key:'consumo',operator:'gt',value:'18 754'},{key:'go',operator:'lte',value:'1,10'}],cat);
    expect(filters).toEqual({consumo__gt:18754,go__lte:1.1});
    expect(buildContractExportFilters(filters,[])).toEqual(filters);
    for (const transport of [buildContractFiltersParams(filters),buildContractTableParams({offset:0,filters})]) {
      expect(transport.get('consumo__gt')).toBe('18754');
      expect(transport.get('go__lte')).toBe('1.1');
    }
    expect(compile([{key:'consumo',operator:'eq',value:'18 754'}],cat)).toEqual({consumo__eq:18754});
    expect(compile([{key:'consumo',operator:'eq',value:'18 754'}],cat)).toEqual({consumo__eq:18754});
  });
  it('uses inclusive, optional numeric bounds and retains zero',()=>{
    expect(compile([{key:'consumo',value:{kind:'number-range',min:'0',max:'20 000'}}],cat)).toEqual({consumo__gte:0,consumo__lte:20000});
    expect(compile([{key:'go',value:{kind:'number-range',max:'1,1'}}],cat)).toEqual({go__lte:1.1});
    expect(compile([{key:'go',value:{kind:'number-range',min:'0'}}],cat)).toEqual({go__gte:0});
    expect(compile([{key:'go',value:{kind:'number-range',min:'0,0000001'}}],cat)).toEqual({go__gte:'0.0000001'});
  });
  it('rejects invalid numbers and reversed ranges without broadening the query',()=>{
    for(const value of ['1 2','10 kWh','1,2,3','NaN','0x10','1e3']) invalid([{key:'consumo',operator:'gt',value}],cat);
    invalid([{key:'consumo',value:{kind:'number-range',min:'20',max:'10'}}],cat);
    invalid([{key:'consumo',value:{kind:'number-range',min:'100',max:'abc'}}],cat);
    invalid([{key:'dataContrato',value:{kind:'number-range',min:'100'}}]);
  });
});
