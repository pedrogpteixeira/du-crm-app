import { Component, DestroyRef, Input, OnChanges, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Auth } from '../../core/services/auth';
import { TeamService } from '../../core/services/team';
import { ToastService } from '../../core/services/toast';

type Pair = {codigoRegistoCE:string; nomeRegistoCE:string};
type Source = {codigoRegistoCE?:string|null; nomeRegistoCE?:string|null};

@Component({
  selector:'app-contract-registration',
  standalone:true,
  styles:[`
    :host {display:contents}
    label {display:flex;flex-direction:column;gap:7px;min-width:0;color:#64748b;font-size:13px;font-weight:700}
    strong {color:#008db1;font-size:15px;overflow-wrap:anywhere}
    select,button {border:1px solid #cbd5e1;border-radius:12px;background:transparent;color:inherit;
      font:inherit;cursor:pointer;padding:0 12px;max-width:100%}
    select {height:42px;width:100%;font-size:14px;font-weight:500}
    option {background:Canvas;color:CanvasText}
    button {padding:8px 12px;font-size:13px;font-weight:600}
    button:hover,select:focus {border-color:#008db1}
    button:disabled {opacity:.55;cursor:default}
    .actions {display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    [role=alert] {grid-column:1/-1;font-size:13px}
  `],
  template:`
    @if (admin && (editing || local())) {
      <label>Código Registo C.E.
        <select [disabled]="busy() || !teams().length" (change)="choose($any($event.target).value)">
          @if (!matched()) {<option value="" disabled selected>{{pair.codigoRegistoCE || 'Selecionar código'}}</option>}
          @for(t of codes();track t.codigoRegistoCE){
            <option [value]="t.codigoRegistoCE" [selected]="matches(t)">{{t.codigoRegistoCE}}</option>
          }
        </select>
      </label>
      <label>Nome Registo C.E.
        <select [disabled]="busy() || !teams().length" (change)="choose($any($event.target).value)">
          @if (!matched()) {<option value="" disabled selected>{{pair.nomeRegistoCE || 'Selecionar equipa'}}</option>}
          @for(t of teams();track t.codigoRegistoCE){
            <option [value]="t.codigoRegistoCE" [selected]="matches(t)">{{t.nomeRegistoCE}}</option>
          }
        </select>
      </label>
      @if(local()){
        <div class="actions">
          <button type="button" [disabled]="busy() || !matched() || !changed()" (click)="save()">Guardar registo</button>
          <button type="button" [disabled]="busy()" (click)="cancel()">Cancelar</button>
        </div>
      }
      @if(error()){<small role="alert">{{error()}}</small>}
    } @else {
      <label>Código Registo C.E.<strong>{{contract.codigoRegistoCE || '—'}}</strong></label>
      <label>Nome Registo C.E.<strong>{{contract.nomeRegistoCE || '—'}}</strong></label>
      @if(admin && !editing && !canEdit){
        <div class="actions"><button type="button" (click)="start()">Alterar registo C.E.</button></div>
      }
    }
  `
})
export class ContractRegistration implements OnChanges {
  @Input({required:true}) contract!:Source & {id:string};
  @Input({required:true}) draft!:Pair;
  @Input({required:true}) editing=false;
  @Input({required:true}) canEdit=false;
  @Input({required:true}) provider!:string;
  readonly saved=output<void>();
  private readonly directory=inject(TeamService);
  private readonly http=inject(HttpClient);
  private readonly toast=inject(ToastService);
  private readonly destroy=inject(DestroyRef);
  readonly admin=!!inject(Auth).getCurrentUser()?.role?.split(/\s+-\s+/).some(r=>r.trim().toLowerCase()==='super admin');
  readonly teams=signal<Pair[]>([]);
  readonly codes=signal<Pair[]>([]);
  readonly busy=signal(false);
  readonly local=signal(false);
  readonly error=signal('');
  pair:Pair={codigoRegistoCE:'',nomeRegistoCE:''};
  private loading=false;
  ngOnChanges(){
    this.cancel();
    if(this.admin && this.editing)this.load();
  }
  cancel(){
    this.local.set(false);
    this.error.set('');
    this.pair=this.editing?this.draft:{codigoRegistoCE:this.contract.codigoRegistoCE??'',nomeRegistoCE:this.contract.nomeRegistoCE??''};
  }
  start(){this.cancel();this.local.set(true);this.load();}
  private load(){
    if(this.loading)return;
    this.loading=true;
    this.directory.getTeams().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next:rows=>{
        this.loading=false;
        const pairs=rows.filter(t=>t.active && Number.isSafeInteger(t.registrationNumber) && Number(t.registrationNumber)>0)
          .map(t=>({codigoRegistoCE:String(t.registrationNumber),nomeRegistoCE:t.name}));
        this.teams.set([...pairs].sort((a,b)=>a.nomeRegistoCE.localeCompare(b.nomeRegistoCE,'pt')));
        this.codes.set(pairs.sort((a,b)=>Number(a.codigoRegistoCE)-Number(b.codigoRegistoCE)));
        if(!pairs.length)this.error.set('Não há equipas ativas com código de registo.');
      },
      error:()=>{this.loading=false;this.error.set('Não foi possível carregar as equipas.');}
    });
  }
  matches(t:Pair){return t.codigoRegistoCE===this.pair.codigoRegistoCE && t.nomeRegistoCE===this.pair.nomeRegistoCE;}
  matched(){return this.teams().some(t=>this.matches(t));}
  changed(){return this.pair.codigoRegistoCE!==this.contract.codigoRegistoCE || this.pair.nomeRegistoCE!==this.contract.nomeRegistoCE;}
  choose(code:string){
    const row=this.teams().find(t=>t.codigoRegistoCE===code);
    if(!this.admin || !row || this.busy())return;
    this.pair={...row};
    if(this.editing)Object.assign(this.draft,row);
    this.error.set('');
  }
  save(){
    if(!this.admin || !this.local() || !this.matched() || !this.changed() || this.busy())return;
    this.busy.set(true);
    const id=this.contract.id;
    this.http.patch(environment.apiUrl+'/api/contracts/'+this.provider+'/'+encodeURIComponent(id),this.pair)
      .pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next:()=>{this.busy.set(false);if(this.contract.id===id){this.cancel();this.toast.success('Registo C.E. atualizado.');this.saved.emit();}},
        error:e=>{this.busy.set(false);if(this.contract.id===id)this.error.set(e.error?.message??'Não foi possível guardar o registo C.E.');}
      });
  }
}
