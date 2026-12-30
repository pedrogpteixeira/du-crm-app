import { Injector, SimpleChange } from '@angular/core';
import { BehaviorSubject, of, Subject, throwError, type Observable } from 'rxjs';
import type { ContractFilterDefinition } from '../../../core/models/contract-filter.model';
import type { ContractTableCatalogue } from '../../../core/models/contract-table.model';
import { ContractFilterStateService } from '../../../core/services/contract-filter-state';
import { ContractTableService, type ContractTableSession } from '../../../core/services/contract-table';
import type { ClientContractProvider } from '../../../core/services/client';
import { appliedFilterChips, quickContractFilters, recentContractFilters } from '../../../core/utils/contract-filter-presentation';
import { loadRecentContractFilterKeys, rememberRecentContractFilterKeys } from '../../../core/utils/contract-filter-recent';
import { ContractCatalogueFiltersComponent } from './contract-catalogue-filters';

const def = (key: string, type: ContractFilterDefinition['type'], operators: ContractFilterDefinition['operators'], extra: Partial<ContractFilterDefinition> = {}): ContractFilterDefinition => ({ key, label: key, filterKey: key, group: 'Contrato', type, operators, defaultOperator: operators[0], ...extra });
const fields = [
  def('nif', 'identifier', ['eq','contains','ne','in'], {digitsOnly: true, label: 'NIF', group: 'Cliente'}),
  def('contacto', 'identifier', ['contains','eq'], {digitsOnly: true, filterKey: 'contactoResponsavel', label: 'Contacto do responsável', group: 'Cliente'}),
  def('indexed', 'boolean', ['eq']),
  def('estado', 'enum', ['eq','in'], {options: ['Ativo','Baixa']}),
  def('tipoSVA', 'enum', ['eq'], {options: ['Apoio Luz +','Apoio Dual']}),
  def('potencia', 'enum', ['eq','in'], {options: ['6,9','3,45']}),
  def('escalao', 'number', ['eq','gte','lte']),
  def('nome', 'string', ['contains','eq','in']),
  def('agendamento', 'date', ['gte','lt'], {filterKey: 'dataAgendamento'}),
  def('userId', 'identifier', ['eq']),
  def('teamId', 'identifier', ['eq'], {options: ['tea_1']}),
  def('tipoProduto', 'enum', ['eq','in'], {options: ['Luz','Gás','Dual']}),
  def('cui', 'identifier', ['eq','contains']),
  def('nomeRegistoCE', 'string', ['contains','eq']),
  def('cpe', 'identifier', ['eq','contains']),
  def('codigoRegistoCE', 'identifier', ['eq','contains']),
];
const catalogue: ContractTableCatalogue = { provider: 'repsol', version: 5, filterVersion: 2, fields: [], defaultColumns: [], filters: fields };
const field = (key: string) => fields.find(f => f.key === key)!;
function setup() {
  const session$ = new BehaviorSubject<ContractTableSession | null>({userId:'usr_a',revision:1});
  const calls: ClientContractProvider[] = [];
  let response = (provider: ClientContractProvider): Observable<ContractTableCatalogue> => of({...catalogue, provider});
  const injector = Injector.create({providers: [ContractFilterStateService, { provide: ContractTableService, useValue: {session$, getCatalogue: (provider: ClientContractProvider) => { calls.push(provider); return response(provider); }} }]});
  const state = injector.get(ContractFilterStateService);
  const component = new ContractCatalogueFiltersComponent(); component.state = state;
  component.ngOnChanges({state:new SimpleChange(undefined,state,true)});
  const emitted: unknown[] = []; component.applied.subscribe(value => emitted.push(value));
  return {state,component,session$,calls,emitted,respond: (next: typeof response) => {response=next;}, destroy:()=>{component.ngOnDestroy();injector.destroy();}};
}

describe('Catalogue filter state and dynamic interface', () => {
  let s: ReturnType<typeof setup>;
  const historyKey = (user = 'usr_a', provider = 'repsol') => 'crm:contract-recent-filters:v1:' + user + ':' + provider;
  const clearHistory = () => {
    for (const user of ['usr_a','usr_b','usr_other']) {
      for (const provider of ['repsol','edp']) localStorage.removeItem(historyKey(user,provider));
    }
  };
  beforeEach(()=>{clearHistory();s=setup();s.state.load('repsol',catalogue);});
  afterEach(()=>{s.destroy();clearHistory();});
  it('reuses an authorized catalogue and does not request it again when ready',()=>{
    s.state.load('repsol'); expect(s.calls).toEqual([]); expect(s.state.appliedQuery?.filters).toEqual({});
  });
  it('keeps the previous applied query while the draft is edited and emits only on explicit apply',()=>{
    s.component.scalarInput(s.state.snapshot,field('nif'),'001');
    expect(s.emitted).toEqual([]); expect(s.state.appliedQuery?.filters).toEqual({});
    s.component.apply(); s.component.apply(); expect(s.emitted).toEqual([{nif__contains:'001'}]);
    s.component.scalarInput(s.state.snapshot,field('nif'),'012345678');
    expect(s.state.appliedQuery?.filters).toEqual({nif__contains:'001'});
    s.component.apply(); expect(s.emitted[1]).toEqual({nif__eq:'012345678'});
  });
  it('keeps identifier inputs textual, limits NIF digits and supports accented field search',()=>{
    s.component.scalarInput(s.state.snapshot,field('nif'),'01a234567890');
    expect(s.component.textValue(s.state.snapshot,field('nif'))).toBe('012345678');
    s.component.search='RESPONSAVEL'; expect(s.component.visibleFields(s.state.snapshot).map(f=>f.key)).toEqual(['contacto']);
    s.component.scalarInput(s.state.snapshot,field('contacto'),'0912a'); s.component.apply();
    expect(s.emitted[0]).toEqual({nif__eq:'012345678',contactoResponsavel__contains:'0912'});
  });
  it('handles false and the Fixo label without losing the active count',()=>{
    s.component.booleanInput(field('indexed'),'false');
    expect(s.component.selectionLabel(s.state.snapshot,'indexed')).toBe('Fixo');
    expect(s.state.snapshot.validation.activeCount).toBe(1); s.component.apply();
    expect(s.emitted).toEqual([{indexed__eq:false}]);
  });
  it('selects one or multiple catalogue options, preserving literal commas and plus signs',()=>{
    s.component.toggleChoice(s.state.snapshot,field('estado'),'Ativo');
    s.component.setChoice(field('tipoSVA'),'Apoio Luz +'); s.component.apply();
    expect(s.emitted[0]).toEqual({estado__eq:'Ativo',tipoSVA__eq:'Apoio Luz +'});
    s.component.toggleChoice(s.state.snapshot,field('estado'),'Baixa');
    s.component.toggleChoice(s.state.snapshot,field('potencia'),'6,9');
    s.component.toggleChoice(s.state.snapshot,field('potencia'),'3,45'); s.component.apply();
    expect(s.emitted[1]).toEqual({estado__in:['Ativo','Baixa'],tipoSVA__eq:'Apoio Luz +',potencia__in:['6,9','3,45']});
  });
  it('uses the allowed numeric comparison operators and keeps zero',()=>{
    expect(s.component.operators(field('escalao'))).toEqual(['eq','gte','lte']);
    s.component.setOperator(s.state.snapshot,field('escalao'),'gte');
    s.component.scalarInput(s.state.snapshot,field('escalao'),'0'); s.component.apply();
    expect(s.emitted[0]).toEqual({escalao__gte:0});
  });
  it('supports inclusive numeric intervals, explicit apply, chips and re-editing without refetching',()=>{
    const f=field('escalao');
    expect(s.component.supportsNumberRange(f)).toBeTrue();
    expect(s.component.supportsNumberRange(field('nif'))).toBeFalse();
    s.component.addField(f.key);
    s.component.setOperator(s.state.snapshot,f,'range');
    const set = (bound:'min'|'max',value:string)=>s.component.onNumberRangeInput(s.state.snapshot,f,bound,{target:{value}} as unknown as Event);
    set('min','0'); set('max','10,5');
    expect(s.component.operator(s.state.snapshot,f)).toBe('range');
    expect(s.emitted).toEqual([]);
    s.component.apply();
    expect(s.emitted).toEqual([{escalao__gte:0,escalao__lte:10.5}]);
    expect(appliedFilterChips(s.state.snapshot)[0].value).toBe('0 – 10,5');
    set('min','20'); s.component.apply();
    expect(s.state.snapshot.validation.valid).toBeFalse(); expect(s.emitted.length).toBe(1);
    s.component.cancel();
    expect(s.component.numberRangeValue(s.state.snapshot,f,'min')).toBe('0');
    s.component.setOperator(s.state.snapshot,f,'lte');
    expect(s.component.textValue(s.state.snapshot,f)).toBe('10,5');
    s.component.apply(); expect(s.emitted[1]).toEqual({escalao__lte:10.5});
    expect(s.calls).toEqual([]);
  });
  it('prevents an invalid numeric input from silently clearing a criterion',()=>{
    s.component.scalarInput(s.state.snapshot,field('escalao'),'5'); s.component.apply();
    s.component.onScalarInput(s.state.snapshot,field('escalao'),{target:{value:'',validity:{badInput:true}}} as unknown as Event);
    expect(s.state.snapshot.validation.valid).toBeFalse(); s.component.apply();
    expect(s.emitted.length).toBe(1); expect(s.state.appliedQuery?.filters).toEqual({escalao__eq:5});
  });
  it('uses Lisbon calendar boundaries for a single day and an inclusive interval',()=>{
    s.component.setDay(field('agendamento'),'2026-03-29'); s.component.apply();
    expect(s.emitted[0]).toEqual({dataAgendamento__gte:'2026-03-29T00:00:00.000Z',dataAgendamento__lt:'2026-03-29T23:00:00.000Z'});
    s.component.changeDateMode(s.state.snapshot,field('agendamento'),'range');
    s.component.setDate(s.state.snapshot,field('agendamento'),'to','2026-03-30'); s.component.apply();
    expect(s.emitted[1]).toEqual({dataAgendamento__gte:'2026-03-29T00:00:00.000Z',dataAgendamento__lt:'2026-03-30T23:00:00.000Z'});
  });
  it('blocks reversed date ranges',()=>{
    s.component.setDate(s.state.snapshot,field('agendamento'),'from','2026-12-10');
    s.component.setDate(s.state.snapshot,field('agendamento'),'to','2026-12-09');
    s.component.apply(); expect(s.emitted).toEqual([]); expect(s.state.snapshot.validation.valid).toBeFalse();
  });
  it('uses authorized entity IDs and restricts options to the catalogue when present',()=>{
    s.component.entityOptions={teamId:[{value:'tea_1',label:'Equipa A'},{value:'tea_2',label:'Equipa B'}],userId:[{value:'usr_1',label:'Utilizador A'}]};
    expect(s.component.options(field('teamId'))).toEqual([{value:'tea_1',label:'Equipa A'}]);
    s.component.setChoice(field('teamId'),'tea_1'); s.component.setChoice(field('userId'),'usr_1'); s.component.apply();
    expect(s.emitted[0]).toEqual({teamId__eq:'tea_1',userId__eq:'usr_1'});
  });
  it('preserves values containing commas in explicitly entered lists and blocks unfinished entries',()=>{
    const f=field('nome'); s.component.setOperator(s.state.snapshot,f,'in');
    s.component.setEntry(f,'Empresa, Lda.'); s.component.apply(); expect(s.emitted).toEqual([]);
    s.component.addEntry(s.state.snapshot,f); s.component.setEntry(f,'Outra'); s.component.addEntry(s.state.snapshot,f);
    s.component.setOperator(s.state.snapshot,f,'eq'); expect(s.component.operator(s.state.snapshot,f)).toBe('in');
    s.component.apply(); expect(s.emitted[0]).toEqual({nome__in:['Empresa, Lda.','Outra']});
    s.component.removeEntry(s.state.snapshot,f,'Outra'); s.component.setOperator(s.state.snapshot,f,'eq'); s.component.apply();
    expect(s.emitted[1]).toEqual({nome__eq:'Empresa, Lda.'});
  });
  it('refreshes after a rejected filter, retains incompatible selections and requires explicit correction',()=>{
    s.component.setChoice(field('tipoSVA'),'Apoio Luz +'); s.component.apply();
    s.respond(provider=>of({...catalogue,provider,filters:fields.filter(f=>f.key!=='tipoSVA')}));
    expect(s.state.reject({status:400,error:{code:'INVALID_CONTRACT_FILTER'}})).toBeTrue();
    expect(s.calls).toEqual(['repsol']); expect(s.state.appliedQuery).toBeNull();
    expect(s.state.snapshot.draft.map(f=>f.key)).toEqual(['tipoSVA']);
    expect(s.state.snapshot.validation.valid).toBeFalse(); s.component.apply(); expect(s.emitted.length).toBe(1);
    s.component.remove('tipoSVA'); s.component.apply(); expect(s.emitted[1]).toEqual({});
  });
  it('revalidates selections when switching providers and cancels outdated catalogue requests',()=>{
    s.component.setChoice(field('tipoSVA'),'Apoio Dual'); s.component.apply();
    const old = new Subject<ContractTableCatalogue>(); s.respond(()=>old); s.state.load('edp');
    expect(s.state.appliedQuery).toBeNull(); s.state.load('portulogos-b2b',{...catalogue,provider:'portulogos-b2b',filters:[]});
    old.next({...catalogue,provider:'edp'}); expect(s.state.snapshot.provider).toBe('portulogos-b2b');
    expect(s.state.snapshot.validation.valid).toBeFalse(); expect(s.state.appliedQuery).toBeNull();
  });
  it('clears catalogue, applied filters and transient inputs on account change',()=>{
    s.component.setChoice(field('tipoSVA'),'Apoio Dual'); s.component.apply(); s.component.entries['nome']='confidencial';
    s.session$.next({userId:'usr_b',revision:2}); expect(s.state.snapshot.status).toBe('idle');
    expect(s.state.snapshot.draft).toEqual([]); expect(s.state.appliedQuery).toBeNull(); expect(s.component.entries).toEqual({});
  });
  it('fails closed with an unsupported catalogue and allows an explicit retry',()=>{
    s.state.load('repsol',{...catalogue,filterVersion:1}); expect(s.state.snapshot.status).toBe('error'); expect(s.state.appliedQuery).toBeNull();
    s.respond(()=>throwError(()=>new Error('Offline'))); s.state.refresh(); expect(s.state.snapshot.status).toBe('error');
    s.respond(provider=>of({...catalogue,provider})); s.state.refresh(); expect(s.state.snapshot.status).toBe('ready'); expect(s.state.appliedQuery).toBeNull();
    s.component.apply(); expect(s.state.appliedQuery?.filters).toEqual({});
  });
  it('does not expose a supplied catalogue after logout and ignores a pending response',()=>{
    const pending = new Subject<ContractTableCatalogue>(); s.respond(()=>pending); s.state.refresh();
    s.session$.next(null); pending.next(catalogue); s.state.load('repsol',catalogue);
    expect(s.state.snapshot.status).toBe('idle'); expect(s.state.appliedQuery).toBeNull();
  });
  it('requires explicit application when a new catalogue changes an already applied alias',()=>{
    s.component.scalarInput(s.state.snapshot,field('contacto'),'0912'); s.component.apply();
    s.state.load('repsol',{...catalogue,filters:fields.map(f=>f.key==='contacto'?{...f,filterKey:'telefoneResponsavel'}:f)});
    expect(s.state.appliedQuery).toBeNull(); expect(s.state.snapshot.requiresApply).toBeTrue();
    s.component.apply(); expect(s.emitted[1]).toEqual({telefoneResponsavel__contains:'0912'});
  });
  it('returns copies of compiled queries so a consumer cannot mutate the applied state',()=>{
    s.component.booleanInput(field('indexed'),'false'); s.component.apply();
    s.state.appliedQuery!.filters['indexed__eq']=true;
    expect(s.state.appliedQuery?.filters).toEqual({indexed__eq:false});
  });
  it('resets explicitly and preserves all filters until the user applies',()=>{
    s.component.booleanInput(field('indexed'),'false'); s.component.apply(); s.component.reset();
    expect(s.emitted).toEqual([{indexed__eq:false}]); expect(s.state.snapshot.draft).toEqual([]);
    expect(s.state.appliedQuery?.filters).toEqual({indexed__eq:false});
    s.component.apply(); expect(s.emitted).toEqual([{indexed__eq:false},{}]);
  });
  it('starts with no editor cards and keeps all authorized fields available',()=>{
    const state=s.state.snapshot;
    expect(s.component.selectedFields(state)).toEqual([]);
    expect(s.component.visibleFields(state).length).toBe(fields.length);
    expect(s.component.groups(state).every(g=>!s.component.groupExpanded(g))).toBeTrue();
  });
  it('opens the searchable picker with collapsed categories and expands matching groups',()=>{
    s.component.togglePicker(); expect(s.component.pickerOpen).toBeTrue();
    s.component.toggleGroup('Cliente'); expect(s.component.groupExpanded('Cliente')).toBeTrue();
    expect(s.component.groupExpanded('Contrato')).toBeFalse();
    s.component.search='RESPONSAVEL';
    expect(s.component.groups(s.state.snapshot)).toEqual(['Cliente']);
    expect(s.component.groupFields(s.state.snapshot,'Cliente').map(f=>f.key)).toEqual(['contacto']);
    s.component.addField('contacto'); expect(s.component.pickerOpen).toBeFalse();
    expect(s.component.search).toBe(''); expect(s.component.groupExpanded('Cliente')).toBeFalse();
  });
  it('adds only authorized fields once, without changing filters or issuing requests',()=>{
    s.component.addField('nif'); s.component.addField('nif'); s.component.addField('not-authorized');
    expect(s.component.selectedFields(s.state.snapshot).map(f=>f.key)).toEqual(['nif']);
    expect(s.component.visibleFields(s.state.snapshot).some(f=>f.key==='nif')).toBeFalse();
    expect(s.state.snapshot.draft).toEqual([]); expect(s.calls).toEqual([]); expect(s.emitted).toEqual([]);
  });
  it('keeps an empty editor visible after its value is cleared and blocks incomplete application',()=>{
    s.component.addField('nif'); s.component.scalarInput(s.state.snapshot,field('nif'),'123');
    s.component.addField('indexed'); s.component.apply(); expect(s.emitted).toEqual([]);
    s.component.booleanInput(field('indexed'),'false'); s.component.apply();
    expect(s.emitted).toEqual([{nif__contains:'123',indexed__eq:false}]);
    s.component.scalarInput(s.state.snapshot,field('nif'),'');
    expect(s.component.selectedCount(s.state.snapshot)).toBe(2); expect(s.component.hasIncompleteFields(s.state.snapshot)).toBeTrue();
    s.component.apply(); expect(s.emitted.length).toBe(1);
    s.component.remove('nif'); s.component.apply(); expect(s.emitted[1]).toEqual({indexed__eq:false});
    expect(s.component.visibleFields(s.state.snapshot).some(f=>f.key==='nif')).toBeTrue();
  });
  it('preserves insertion order of editor cards while values are updated',()=>{
    s.component.addField('nif'); s.component.addField('indexed');
    s.component.booleanInput(field('indexed'),'false'); s.component.scalarInput(s.state.snapshot,field('nif'),'123');
    s.component.scalarInput(s.state.snapshot,field('nif'),'456');
    expect(s.component.selectedFields(s.state.snapshot).map(f=>f.key)).toEqual(['nif','indexed']);
  });
  it('cancels draft edits and transient input without changing the applied query',()=>{
    s.component.booleanInput(field('indexed'),'false'); s.component.apply();
    s.component.remove('indexed'); s.component.addField('nome');
    s.component.setOperator(s.state.snapshot,field('nome'),'in'); s.component.setEntry(field('nome'),'Empresa');
    s.component.cancel();
    expect(s.component.selectedFields(s.state.snapshot).map(f=>f.key)).toEqual(['indexed']);
    expect(s.component.entries).toEqual({}); expect(s.component.hasDraftChanges(s.state.snapshot)).toBeFalse();
    expect(s.state.appliedQuery?.filters).toEqual({indexed__eq:false}); expect(s.emitted.length).toBe(1);
  });
  it('closes the editor without applying pending changes',()=>{
    let closed=0; s.component.closed.subscribe(()=>closed++);
    s.component.scalarInput(s.state.snapshot,field('nif'),'123'); s.component.apply();
    s.component.scalarInput(s.state.snapshot,field('nif'),'456'); s.component.addField('indexed');
    s.component.close(); expect(closed).toBe(1); expect(s.emitted.length).toBe(1);
    expect(s.state.snapshot.draft).toEqual(s.state.snapshot.applied);
    expect(s.state.appliedQuery?.filters).toEqual({nif__contains:'123'});
  });
  it('reopens with the applied criteria even after external toolbar closure',()=>{
    s.component.scalarInput(s.state.snapshot,field('nif'),'123'); s.component.apply();
    s.component.scalarInput(s.state.snapshot,field('nif'),'456'); s.component.ngOnDestroy();
    const reopened=new ContractCatalogueFiltersComponent(); reopened.state=s.state;
    reopened.ngOnChanges({state:new SimpleChange(undefined,s.state,true)});
    expect(reopened.textValue(s.state.snapshot,field('nif'))).toBe('123');
    expect(reopened.selectedCount(s.state.snapshot)).toBe(1); reopened.ngOnDestroy();
  });
  it('retains a rejected applied criterion for explicit removal, not as an authorized editor',()=>{
    s.component.setChoice(field('tipoSVA'),'Apoio Luz +'); s.component.apply(); s.component.addField('nome');
    s.respond(provider=>of({...catalogue,provider,filters:fields.filter(f=>!['tipoSVA','nome'].includes(f.key))}));
    s.state.reject({status:400,error:{code:'INVALID_CONTRACT_FILTER'}});
    expect(s.component.selectedFields(s.state.snapshot)).toEqual([]);
    expect(s.component.unavailableKeys(s.state.snapshot)).toEqual(['tipoSVA']);
    s.component.cancel(); expect(s.state.appliedQuery).toBeNull();
    expect(s.component.unavailableKeys(s.state.snapshot)).toEqual(['tipoSVA']);
    s.component.remove('tipoSVA'); s.component.apply(); expect(s.emitted[1]).toEqual({});
  });
  it('clears empty cards, search and expanded categories on session changes',()=>{
    s.component.addField('nif'); s.component.togglePicker(); s.component.toggleGroup('Cliente'); s.component.search='nif';
    s.session$.next({userId:'usr_other',revision:2});
    expect(s.component.pickerOpen).toBeFalse(); expect(s.component.search).toBe('');
    expect(s.component.expandedGroups.size).toBe(0);
    s.state.load('repsol',catalogue); expect(s.component.selectedCount(s.state.snapshot)).toBe(0);
  });

  it('only offers quick shortcuts from the authorized catalogue, including entity aliases',()=>{
    const quick=s.component.quickFields(s.state.snapshot);
    expect(quick.map(f=>f.key)).toEqual(['nomeRegistoCE','codigoRegistoCE','cpe','cui','tipoProduto','nif']);
    const alias=def('registo','string',['contains'],{filterKey:'nomeRegistoCE'});
    expect(quickContractFilters([field('userId'), def('CPE','identifier',['eq']), alias]).map(f=>f.key)).toEqual(['registo','CPE']);
    expect(quickContractFilters([])).toEqual([]);
    s.component.addField('nif'); s.component.addField('nif');
    expect(s.component.isSelected('nif')).toBeTrue();
    expect(s.state.appliedQuery?.filters).toEqual({}); expect(s.calls).toEqual([]);
  });
  it('tracks only applied fields, never fixed shortcuts, cancelled drafts or customer values',()=>{
    const recent = () => s.component.recentFields(s.state.snapshot).map(f=>f.key);
    s.component.addField('estado'); s.component.apply();
    expect(recent()).toEqual([]);
    s.component.setChoice(field('estado'),'Ativo'); s.component.cancel();
    expect(recent()).toEqual([]); expect(localStorage.getItem(historyKey())).toBeNull();
    s.component.setChoice(field('estado'),'Ativo');
    s.component.booleanInput(field('indexed'),'false');
    s.component.scalarInput(s.state.snapshot,field('nif'),'123456789');
    s.component.apply();
    expect(recent()).toEqual(['indexed','estado']);
    expect(JSON.parse(localStorage.getItem(historyKey())!)).toEqual(['indexed','estado']);
    expect(s.emitted.length).toBe(1);
    s.component.reset(); s.component.apply();
    expect(recent()).toEqual(['indexed','estado']);
    s.component.addField('estado',true);
    expect(s.component.choiceValues(s.state.snapshot,field('estado'))).toEqual([]);
    expect(s.state.appliedQuery?.filters).toEqual({});
    expect(s.calls).toEqual([]); expect(s.emitted.length).toBe(2);
  });
  it('limits, deduplicates and reorders recent shortcuts using only authorized fields',()=>{
    const used = ['nome','teamId','userId','estado','tipoSVA','potencia','escalao','indexed','nif']
      .map(key=>({key,value:'example'}));
    expect(rememberRecentContractFilterKeys('usr_a','repsol',fields,used)).toEqual(['indexed','escalao','potencia','tipoSVA','estado','userId']);
    expect(rememberRecentContractFilterKeys('usr_a','repsol',fields,[{key:'estado',value:'Baixa'}])).toEqual(['estado','indexed','escalao','potencia','tipoSVA','userId']);
    expect(recentContractFilters(fields,['estado','estado','nif','not-authorized',null,'indexed']).map(f=>f.key)).toEqual(['estado','indexed']);
  });
  it('restores shortcuts after reopening, isolates users and providers, and hides revoked fields',()=>{
    s.component.setChoice(field('estado'),'Ativo'); s.component.apply();
    const reopened=setup();
    try {
      reopened.state.load('repsol',catalogue);
      expect(reopened.state.snapshot.recentFilterKeys).toEqual(['estado']);
      reopened.state.load('edp',{...catalogue,provider:'edp'});
      expect(reopened.state.snapshot.recentFilterKeys).toEqual([]);
      reopened.state.load('repsol',catalogue);
      expect(reopened.state.snapshot.recentFilterKeys).toEqual(['estado']);
      reopened.session$.next({userId:'usr_b',revision:2});
      expect(reopened.state.snapshot.recentFilterKeys).toEqual([]);
      reopened.state.load('repsol',catalogue);
      expect(reopened.state.snapshot.recentFilterKeys).toEqual([]);
      reopened.session$.next({userId:'usr_a',revision:3});
      reopened.state.load('repsol',{...catalogue,filters:fields.filter(f=>f.key!=='estado')});
      expect(reopened.state.snapshot.recentFilterKeys).toEqual([]);
      reopened.session$.next(null);
      expect(reopened.state.snapshot.recentFilterKeys).toEqual([]);
    } finally { reopened.destroy(); }
  });
  it('handles malformed or obsolete storage without exposing unauthorized shortcuts',()=>{
    localStorage.setItem(historyKey(),'{bad json');
    expect(loadRecentContractFilterKeys('usr_a','repsol',fields)).toEqual([]);
    localStorage.setItem(historyKey(),JSON.stringify(['nif','missing','estado','estado',123]));
    expect(loadRecentContractFilterKeys('usr_a','repsol',fields)).toEqual(['estado']);
  });
  it('shows only applied chips, preserves zero, false, identifier zeros and actual operators',()=>{
    s.component.scalarInput(s.state.snapshot,field('nif'),'001');
    s.component.booleanInput(field('indexed'),'false');
    s.component.setOperator(s.state.snapshot,field('escalao'),'gte');
    s.component.scalarInput(s.state.snapshot,field('escalao'),'0');
    expect(appliedFilterChips(s.state.snapshot)).toEqual([]);
    s.component.apply();
    expect(appliedFilterChips(s.state.snapshot)).toEqual([
      {key:'nif',label:'NIF',value:'Contém 001'}, {key:'indexed',label:'Tarifa',value:'Fixo'},
      {key:'escalao',label:'escalao',value:'Superior ou igual a 0'},
    ]);
    s.component.scalarInput(s.state.snapshot,field('nif'),'012345678');
    expect(appliedFilterChips(s.state.snapshot)[0].value).toBe('Contém 001');
    s.component.apply(); expect(appliedFilterChips(s.state.snapshot).find(c=>c.key==='nif')?.value).toBe('012345678');
  });
  it('formats dates, selections and authorized entity labels without changing filter payloads',()=>{
    s.component.setDay(field('agendamento'),'2026-03-29');
    s.component.toggleChoice(s.state.snapshot,field('estado'),'Ativo');
    s.component.toggleChoice(s.state.snapshot,field('estado'),'Baixa');
    s.component.setChoice(field('teamId'),'tea_1'); s.component.apply();
    expect(appliedFilterChips(s.state.snapshot,{teamId:[{value:'tea_1',label:'Equipa Norte'}]}).map(c=>c.value)).toEqual(['29/03/2026','Ativo, Baixa','Equipa Norte']);
    expect(s.state.appliedQuery?.filters['teamId__eq']).toBe('tea_1');
    s.component.changeDateMode(s.state.snapshot,field('agendamento'),'range');
    s.component.setDate(s.state.snapshot,field('agendamento'),'to','2026-03-31'); s.component.apply();
    expect(appliedFilterChips(s.state.snapshot).find(c=>c.key==='agendamento')?.value).toBe('29/03/2026 – 31/03/2026');
  });
  it('hides applied chips while permissions or catalogue are invalid',()=>{
    s.component.setChoice(field('tipoSVA'),'Apoio Luz +'); s.component.apply();
    s.respond(provider=>of({...catalogue,provider,filters:fields.filter(f=>f.key!=='tipoSVA')}));
    s.state.reject({status:400,error:{code:'INVALID_CONTRACT_FILTER'}});
    expect(appliedFilterChips(s.state.snapshot)).toEqual([]);
    expect(s.state.snapshot.draft.map(f=>f.key)).toEqual(['tipoSVA']);
  });
  it('searches local entity options accent-insensitively and chooses single values without requests',()=>{
    s.component.entityOptions={teamId:[{value:'tea_1',label:'Equipa João'}],userId:[{value:'usr_a',label:'Álvaro'},{value:'usr_b',label:'Bruno'}]};
    s.component.addField('userId'); s.component.toggleMenu('userId',{stopPropagation() {}} as Event);
    s.component.optionSearch='alvaro'; expect(s.component.filteredOptions(field('userId')).map(o=>o.value)).toEqual(['usr_a']);
    s.component.chooseOption(s.state.snapshot,field('userId'),'usr_a');
    expect(s.component.menuKey).toBe(''); expect(s.component.optionSearch).toBe('');
    expect(s.state.appliedQuery?.filters).toEqual({}); expect(s.calls).toEqual([]);
    s.component.apply(); expect(s.state.appliedQuery?.filters).toEqual({userId__eq:'usr_a'});
  });
  it('accepts a one-shot focus request without applying criteria or modifying unrelated drafts',()=>{
    s.component.scalarInput(s.state.snapshot,field('nif'),'123'); s.component.apply();
    s.component.scalarInput(s.state.snapshot,field('nif'),'456');
    s.component.focusRequest={key:'nif'};
    s.component.ngOnChanges({focusRequest:new SimpleChange(undefined,s.component.focusRequest,true)});
    expect(s.component.textValue(s.state.snapshot,field('nif'))).toBe('456');
    s.component.ngAfterViewChecked(); expect(s.component.focusRequest.handled).toBeTrue();
    expect(s.state.appliedQuery?.filters).toEqual({nif__contains:'123'}); expect(s.emitted.length).toBe(1);
  });

  it('keeps focus requests pending while the catalogue is loading and consumes them after readiness',()=>{
    const response=new Subject<ContractTableCatalogue>(); s.respond(()=>response);
    s.state.load('edp',undefined,true);
    s.component.focusRequest={key:'nif'};
    s.component.ngOnChanges({focusRequest:new SimpleChange(undefined,s.component.focusRequest,true)});
    s.component.ngAfterViewChecked(); expect(s.component.focusRequest.handled).toBeUndefined();
    response.next({...catalogue,provider:'edp'}); response.complete();
    s.component.ngAfterViewChecked(); expect(s.component.focusRequest.handled).toBeTrue();
    expect(s.component.isSelected('nif')).toBeTrue(); expect(s.emitted).toEqual([]);
  });
  it('closes the field picker on Escape without applying or dropping the draft',()=>{
    s.component.addField('nif'); s.component.scalarInput(s.state.snapshot,field('nif'),'001');
    s.component.togglePicker(); s.component.search='nome';
    const event={preventDefault:jasmine.createSpy(),stopPropagation:jasmine.createSpy()} as unknown as Event;
    s.component.closePopup(event); expect(s.component.pickerOpen).toBeFalse();
    expect(event.preventDefault).toHaveBeenCalled(); expect(event.stopPropagation).toHaveBeenCalled();
    expect(s.component.textValue(s.state.snapshot,field('nif'))).toBe('001'); expect(s.emitted).toEqual([]);
  });
  it('closes only the option picker, respecting Escape already handled by a native control',()=>{
    s.component.addField('estado'); s.component.toggleMenu('estado',{stopPropagation(){}} as Event);
    s.component.closePopup({defaultPrevented:true} as Event); expect(s.component.menuKey).toBe('estado');
    s.component.closePopup({target:{matches:()=>true}} as unknown as Event); expect(s.component.menuKey).toBe('estado');
    s.component.closePopup(); expect(s.component.menuKey).toBe('');
    expect(s.component.isSelected('estado')).toBeTrue(); expect(s.emitted).toEqual([]);
  });
  it('focuses the value control after adding a field, rather than its operator or remove button',()=>{
    const focus=jasmine.createSpy(), scrollIntoView=jasmine.createSpy();
    const control={focus,scrollIntoView,matches:()=>false};
    const card={dataset:{filterKey:'nif'},querySelector:jasmine.createSpy().and.returnValue(control)};
    (s.component as any).filterCards=[{nativeElement:card}];
    s.component.addField('nif',true); s.component.ngAfterViewChecked();
    expect(card.querySelector).toHaveBeenCalledWith('.catalogue-value-control, .status-select-trigger');
    expect(focus).toHaveBeenCalledOnceWith({preventScroll:true});
    expect(scrollIntoView).toHaveBeenCalledOnceWith({block:'nearest',inline:'nearest'});
    s.component.ngAfterViewChecked(); expect(focus.calls.count()).toBe(1);
    expect(s.emitted).toEqual([]);
  });
  it('returns focus to the add button on removal of a selected field',()=>{
    const focus=jasmine.createSpy(), scrollIntoView=jasmine.createSpy();
    const button={focus,scrollIntoView,matches:()=>false};
    const root={ownerDocument:{activeElement:null,body:{}},querySelector:jasmine.createSpy().and.returnValue(button)};
    (s.component as any).editorRoot={nativeElement:root};
    s.component.addField('nif'); s.component.remove('nif',true); s.component.ngAfterViewChecked();
    expect(root.querySelector).toHaveBeenCalledWith('.catalogue-add-button');
    expect(focus).toHaveBeenCalled(); expect(s.emitted).toEqual([]);
  });

});
