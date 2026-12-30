import { ChangeDetectorRef, Injector } from '@angular/core';
import { HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { ContractBulkUpdateModalComponent } from './contract-bulk-update-modal';
import { ContractExportModalComponent } from '../contract-export-modal/contract-export-modal';
import { ContractBulkUpdateService } from '../../../core/services/contract-bulk-update';
import { ContractExportService } from '../../../core/services/contract-export';
import { TeamService } from '../../../core/services/team';
import { UserService } from '../../../core/services/user';
import { ToastService } from '../../../core/services/toast';
import { Auth } from '../../../core/services/auth';
import type { ContractBulkUpdatePreviewResponse } from '../../../core/utils/contract-bulk-update';
const filters = () => ({nif__contains:'001',indexed__eq:false,potencia__in:['6,9','3,45'],offset:5,orderBy:'dataContrato'});
const invalid = new HttpErrorResponse({status:400,error:{code:'INVALID_CONTRACT_FILTER'}});
function setup() {
  const pending = new Subject<ContractBulkUpdatePreviewResponse>();
  const service = { preview:jasmine.createSpy('preview').and.returnValue(pending), execute:jasmine.createSpy('execute').and.returnValue(of({status:'completed'})) };
  const exporter = { exportContracts:jasmine.createSpy('exportContracts').and.returnValue(throwError(()=>invalid)) };
  const injector = Injector.create({providers:[ContractBulkUpdateModalComponent,ContractExportModalComponent,
    {provide:ChangeDetectorRef,useValue:{markForCheck:()=>{}}},
    {provide:ContractBulkUpdateService,useValue:service},{provide:ContractExportService,useValue:exporter},
    {provide:TeamService,useValue:{}},{provide:UserService,useValue:{}},{provide:Auth,useValue:{}},
    {provide:ToastService,useValue:{success:()=>{},warning:()=>{},error:()=>{}}}]});
  const component = injector.get(ContractBulkUpdateModalComponent);
  Object.assign(component,{provider:'repsol',filteredTotal:2,filters:filters(),isLoadingFields:false});
  component.fieldStates=[{field:{key:'nomeClienteEmpresa',label:'Nome',type:'string',operations:['set']},enabled:true,operation:'set',value:'Exemplo',teamIds:[]}];
  const exportModal = injector.get(ContractExportModalComponent);
  Object.assign(exportModal,{provider:'repsol',filteredTotal:2,filters:filters(),isLoadingFields:false,fields:[{key:'id',label:'ID'}],selectedFieldKeys:new Set(['id'])});
  return {component,exportModal,service,exporter,pending,destroy:()=>injector.destroy()};
}
const expected={nif__contains:'001',indexed__eq:false,potencia__in:['6,9','3,45']};
describe('Filtered operations',()=>{
  it('uses the reviewed payload for execution and strips technical parameters',()=>{const s=setup();try{
    s.component.preview(); s.pending.next({total:2});s.pending.complete();
    const request=s.service.preview.calls.mostRecent().args[1];expect(request.filters).toEqual(expected);
    s.component.execute();expect(s.service.execute).toHaveBeenCalledOnceWith('repsol',{...request,idempotencyKey:s.component.idempotencyKey});
  }finally{s.destroy();}});
  it('blocks execution if applied filters change after preview',()=>{const s=setup();try{
    s.component.preview();s.pending.next({total:2});s.pending.complete();s.component.filters={nif__contains:'123'};
    s.component.execute();expect(s.service.execute).not.toHaveBeenCalled();expect(s.component.phase).toBe('configure');
  }finally{s.destroy();}});
  it('rejects a preview that arrives after changing selected IDs',()=>{const s=setup();try{
    s.component.mode='selected';s.component.manualSelectedIds=['a'];s.component.preview();s.component.manualSelectedIds=['b'];
    s.pending.next({total:1});s.pending.complete();expect(s.component.phase).toBe('configure');expect(s.component.previewResponse).toBeNull();
  }finally{s.destroy();}});
  it('emits invalid filter errors instead of retrying a bulk preview',()=>{const s=setup();try{
    const listener=jasmine.createSpy();s.component.invalidFilters.subscribe(listener);s.component.preview();s.pending.error(invalid);
    expect(listener).toHaveBeenCalledOnceWith(invalid);expect(s.service.preview).toHaveBeenCalledTimes(1);expect(s.component.phase).toBe('configure');
  }finally{s.destroy();}});
  it('exports exactly the same filter values and handles JSON filter rejection',async()=>{const s=setup();try{
    const listener=jasmine.createSpy();s.exportModal.invalidFilters.subscribe(listener);s.exportModal.export();await Promise.resolve();
    expect(s.exporter.exportContracts).toHaveBeenCalledOnceWith('repsol',{mode:'filtered',filters:expected,fields:['id']});expect(listener).toHaveBeenCalled();
  }finally{s.destroy();}});
  it('recognizes filter rejection encoded in an Excel error Blob',async()=>{const s=setup();try{
    const listener=jasmine.createSpy();s.exportModal.invalidFilters.subscribe(listener);
    s.exporter.exportContracts.and.returnValue(throwError(()=>new HttpErrorResponse({status:400,error:new Blob([JSON.stringify({code:'INVALID_CONTRACT_FILTER'})])})));
    s.exportModal.export();await new Promise(resolve=>setTimeout(resolve,10));expect(listener).toHaveBeenCalledOnceWith({status:400,error:{code:'INVALID_CONTRACT_FILTER'}});
  }finally{s.destroy();}});
  it('uses the report catalogue locally, preserves column order and does not request contract fields/templates', () => {
    const s = setup();
    try {
      const reportExport = jasmine.createSpy().and.returnValue(of(new HttpResponse({body:new Blob(["xlsx"])})));
      const save = jasmine.createSpy();
      spyOn<any>(s.exportModal, 'downloadBlob');
      s.exportModal.report = {label:'pontos elegíveis', filename:'reentrada.xlsx',
        fields:[{key:'identifier',label:'CPE / CUI',type:'string'},{key:'nif',label:'NIF',type:'string'}],
        export:reportExport,getPreference:()=>['nif','invalid','identifier'],setPreference:save};
      s.exportModal.loadFields();
      expect(s.exportModal.orderedFields.map(f=>f.key)).toEqual(['nif','identifier']);
      s.exportModal.moveColumn(1,0);
      s.exportModal.export();
      expect(reportExport).toHaveBeenCalledOnceWith(['identifier','nif']);
      expect(save).toHaveBeenCalledOnceWith(['identifier','nif']);
      expect(s.exporter.exportContracts).not.toHaveBeenCalled();
      expect(s.exportModal.isExporting).toBeFalse();
    } finally { s.destroy(); }
  });
});
