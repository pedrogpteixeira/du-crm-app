import { of, Subject } from 'rxjs';
import type { ContractTableRow, ContractTableRowsResponse } from '../models/contract-table.model';
import { canReadContractTableRows, contractTableRowsNeedRevalidation, ContractTableSyncQueue, readContractTableRows, type ContractTableSyncBatch } from './contract-table-sync';

describe('Shared contract table synchronization', () => {
  it('deduplicates IDs and gives full revalidation and authorization priority', () => {
    jasmine.clock().install(); try {
      const batches: ContractTableSyncBatch[] = [];
      const queue = new ContractTableSyncQueue(batch => batches.push(batch));
      queue.enqueue('a'); queue.enqueue('a'); queue.enqueue('b'); jasmine.clock().tick(120);
      expect(batches).toEqual([{revalidate:false,reloadCatalogue:false,ids:['a','b']}]);
      queue.enqueue('b'); queue.enqueue('c',true); queue.enqueue('d'); queue.enqueue(undefined,true,true); jasmine.clock().tick(120);
      expect(batches[1]).toEqual({revalidate:true,reloadCatalogue:true,ids:[]}); expect(queue.pending).toBeFalse();
    } finally { jasmine.clock().uninstall(); }
  });
  it('bounds continuous debounce and cancels pending work on clear', () => {
    jasmine.clock().install(); try {
      const consume = jasmine.createSpy(); const queue = new ContractTableSyncQueue(consume);
      for(let i=0;i<4;i++){queue.enqueue(String(i)); jasmine.clock().tick(100);}
      expect(consume).toHaveBeenCalledTimes(1); queue.enqueue('next'); queue.clear(); jasmine.clock().tick(1000);
      expect(consume).toHaveBeenCalledTimes(1);
    } finally { jasmine.clock().uninstall(); }
  });
  it('batches 205 unique IDs as 100, 100, 5 and rejects out-of-scope returned rows', () => {
    const ids = Array.from({length:205},(_,i)=>`rep_${i}`); const sizes:number[]=[];
    readContractTableRows([...ids,ids[0]], batch => {
      sizes.push(batch.length);
      return of({provider:'repsol',contracts:[...batch.map(id=>({id,estado:'Ativo'})),{id:'unexpected',estado:'Ativo'}],missingIds:batch.includes(ids[0])?[ids[0]]:[]});
    }).subscribe(result=>{
      expect(result.contracts.length).toBe(204); expect(result.missingIds).toEqual([ids[0]]);
      expect(result.contracts.some(row=>row.id==='unexpected')).toBeFalse();
    });
    expect(sizes).toEqual([100,100,5]);
  });
  it('does not request later batches after the active request is cancelled', () => {
    const pending = new Subject<ContractTableRowsResponse>(); const fetch = jasmine.createSpy().and.returnValue(pending);
    const subscription = readContractTableRows(Array.from({length:150},(_,i)=>String(i)),fetch).subscribe();
    expect(fetch).toHaveBeenCalledTimes(1); subscription.unsubscribe(); expect(pending.observed).toBeFalse();
    pending.next({provider:'repsol',contracts:[],missingIds:[]}); pending.complete(); expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('requires a page reload for unknown IDs, active filters, or unverified ordering', () => {
    const rows:ContractTableRow[]=[{id:'a',estado:'Ativo',updatedAt:'2026-12-04T00:00:00Z'},{id:'b',estado:'Ativo',updatedAt:'2026-12-04T00:00:00Z'}];
    expect(canReadContractTableRows(rows,['a'],2,false,['updatedAt'])).toBeTrue();
    expect(canReadContractTableRows(rows,['a'],2,false,['estado'])).toBeFalse();
    expect(canReadContractTableRows(rows,['a'],2,true,['updatedAt'])).toBeFalse();
    expect(canReadContractTableRows(rows,['c'],2,false,['updatedAt'])).toBeFalse();
    expect(canReadContractTableRows([rows[0]],['a'],1,false,['estado'])).toBeTrue();
    expect(contractTableRowsNeedRevalidation(rows,{contracts:[rows[0]],missingIds:[]},2)).toBeFalse();
    expect(contractTableRowsNeedRevalidation(rows,{contracts:[{...rows[0],updatedAt:'2026-12-05T00:00:00Z'}],missingIds:[]},2)).toBeTrue();
    expect(contractTableRowsNeedRevalidation(rows,{contracts:[{...rows[0],estado:'Baixa'}],missingIds:[]},2)).toBeTrue();
    expect(contractTableRowsNeedRevalidation(rows,{contracts:[],missingIds:['a']},2)).toBeTrue();
  });
});
