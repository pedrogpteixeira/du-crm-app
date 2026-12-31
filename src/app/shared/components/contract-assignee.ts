import { Directive, DestroyRef, Input, OnChanges, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';

type Candidate = {id:string;name:string};
type Assignment = {
  id:string;
  user?:{id:string}|null;
  codigoRegistoCE?:string|null;
  teams?:readonly {id?:string;teamId?:string}[];
};

// Keep the native select inside the detail page so it inherits the form and theme styles.
@Directive({selector:'[appContractAssignee]',exportAs:'contractAssignee',standalone:true})
export class ContractAssignee implements OnChanges {
  @Input({required:true}) appContractAssignee!:Assignment;
  @Input({required:true}) editing=false;
  private readonly http=inject(HttpClient);
  private readonly destroy=inject(DestroyRef);
  private readonly url=environment.apiUrl+'/api/users/contract-assignees';
  readonly allowed=signal(false);
  readonly limited=signal(false);
  readonly options=signal<Candidate[]>([]);
  readonly loading=signal(false);
  readonly error=signal('');
  readonly selected=signal('');
  private params={teams:'',code:''};
  private context='';
  private version=0;
  private request=0;

  ngOnChanges(){
    const contract=this.appContractAssignee;
    const teams=(contract.teams??[]).map(t=>t.teamId||t.id||'').filter(Boolean).sort().join(',');
    const code=contract.codigoRegistoCE??'';
    const signature=JSON.stringify([contract.id,contract.user?.id,teams,code]);
    if(signature===this.context){
      if(this.editing && this.allowed() && !this.loading() && !this.options().length && !this.error())this.load();
      if(!this.editing && !this.limited())this.reset();
      return;
    }
    const discarded=!!this.change();
    this.reset();
    this.context=signature;
    this.params={teams,code};
    this.allowed.set(false);
    const version=++this.version;
    this.http.get<{allowed:boolean}>(this.url,{params:{...this.params,check:'1'}})
      .pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next:result=>{
          if(version!==this.version)return;
          this.allowed.set(result.allowed);
          if(result.allowed && this.editing){
            this.load();
            if(discarded)this.error.set('A atribuição ou a equipa mudou. Confirma o responsável.');
          }
        },
        error:()=>{if(version===this.version)this.allowed.set(false);}
      });
  }
  beginLimited(){
    if(!this.allowed())return;
    this.limited.set(true);
    this.load();
  }
  reset(){
    this.request++;
    this.limited.set(false);
    this.selected.set('');
    this.options.set([]);
    this.loading.set(false);
    this.error.set('');
  }
  private load(){
    const request=++this.request;
    this.loading.set(true);
    this.http.get<Candidate[]>(this.url,{params:this.params}).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:users=>{
        if(request!==this.request)return;
        this.loading.set(false);
        this.options.set(users);
        if(!users.some(u=>u.id!==this.appContractAssignee.user?.id))
          this.error.set('Não há outros utilizadores disponíveis nesta equipa.');
      },
      error:()=>{
        if(request!==this.request)return;
        this.loading.set(false);
        this.error.set('Não foi possível carregar os utilizadores.');
      }
    });
  }
  change(){
    const id=this.selected();
    return this.allowed() && (this.editing||this.limited()) && id && id!==this.appContractAssignee.user?.id
      && this.options().some(u=>u.id===id) ? id : undefined;
  }
}
