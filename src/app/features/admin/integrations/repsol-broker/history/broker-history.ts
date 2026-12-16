import { NgTemplateOutlet } from "@angular/common";
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Observable, finalize } from 'rxjs';
import type { BrokerAuditEvent, BrokerDecisionSnapshot, BrokerHistoryFilters, BrokerHistoryRun, BrokerJobDetail, BrokerRunDetail, BrokerRunSummary } from '../../../../../core/models/repsol-broker-history.model';
import { RepsolBrokerService } from '../../../../../core/services/repsol-broker';
import { LoadingSkeleton } from '../../../../../shared/components/loading-skeleton/loading-skeleton';
import { durationLabel, modeLabel, runLabels } from '../broker-dashboard-display';
import { auditLabel, civilDate, coveredMetric, dateFieldLabel, emptyDraft, historyFilters, publicationLabel, simulationLabel } from './broker-history-display';

@Component({ selector: 'app-broker-history', standalone: true, imports: [RouterLink, FormsModule, LoadingSkeleton, NgTemplateOutlet], templateUrl: './broker-history.html', styleUrl: './broker-history.scss', changeDetection: ChangeDetectionStrategy.OnPush })
export class BrokerHistory implements OnInit {
  private readonly broker = inject(RepsolBrokerService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly filterError = signal('');
  draft = emptyDraft();
  private applied: BrokerHistoryFilters = {limit: 20};
  readonly rows = signal<BrokerRunSummary[]>([]);
  readonly page = signal(1);
  readonly nextBefore = signal<string | null>(null);
  private cursors: (string | undefined)[] = [undefined];
  readonly run = signal<BrokerRunDetail | null>(null);
  readonly job = signal<BrokerJobDetail | null>(null);
  readonly simulations = signal<BrokerDecisionSnapshot[] | null>(null);
  readonly comparisonView = signal<'attention' | 'all'>('attention');
  readonly simulationNext = signal<string | null>(null);
  readonly audit = signal<BrokerAuditEvent[] | null>(null);
  readonly auditNext = signal<string | null>(null);
  readonly runLabels = runLabels;
  readonly modeLabel = modeLabel;
  readonly durationLabel = durationLabel;
  readonly publicationLabel = publicationLabel;
  readonly simulationLabel = simulationLabel;
  readonly coveredMetric = coveredMetric;
  readonly auditLabel = auditLabel;
  readonly dateFieldLabel = dateFieldLabel;
  readonly civilDate = civilDate;
  readonly statuses = ['pending','running','waiting_auth','completed','partial','failed','cancelled'] as const;
  readonly dateActionLabels: Record<string,string> = { propose:'Proposta', unchanged:'Coincidente', preserve:'Preservar CRM', review:'Revisão', 'not-applicable':'Não aplicável' };
  private readonly nf = new Intl.NumberFormat('pt-PT');
  private readonly df = new Intl.DateTimeFormat('pt-PT', {dateStyle:'short',timeStyle:'medium',timeZone:'Europe/Lisbon'});
  number(value: number | null | undefined): string { return value == null ? '—' : this.nf.format(value); }
  formatDate(value: string | null | undefined): string { const d = new Date(value ?? ''); return Number.isFinite(+d) ? this.df.format(d) : '—'; }
  period(year: number, month: number): string { return `${String(month).padStart(2,'0')}/${year}`; }
  runKind(run: BrokerHistoryRun): string { return run.kind === 'regular' ? 'Regular' : run.kind === 'full' ? 'Integral' : run.manualScope === 'regular' ? 'Manual · Regular' : run.manualScope === 'full' ? 'Manual · Integral' : 'Manual · Períodos'; }
  ngOnInit(): void {
    const id = this.route.snapshot.queryParamMap.get('run');
    if (id && /^run_[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)) this.openRun(id);
    else this.applyFilters();
  }
  private request<T>(source: Observable<T>, accept: (result:T)=>void): void {
    if (this.loading()) return;
    this.error.set(''); this.loading.set(true);
    source.pipe(takeUntilDestroyed(this.destroyRef),finalize(()=>this.loading.set(false))).subscribe({next:accept,error:(e:HttpErrorResponse)=>{
      if(e.status===403 || e.status===401){ this.rows.set([]);this.run.set(null);this.job.set(null);this.resetRelated();this.nextBefore.set(null); }
      if(e.status===410&&this.job()){this.simulations.set(null);this.simulationNext.set(null);this.job.update(job=>job?{...job,simulation:{...job.simulation,availability:'expired'}}:null);}
      this.error.set(e.status===403 || e.status===401?'Não tem permissão para consultar esta informação.':e.status===410?'Os detalhes temporários expiraram. O resumo e a auditoria permanecem disponíveis.':e.status===409?'Os detalhes ainda não estão disponíveis ou não foram gerados.':e.status===404?'O registo já não está disponível.':'Não foi possível concluir a consulta. Tente novamente.');
    }});
  }
  applyFilters(): void {
    if (this.loading()) return;
    try { const filters = historyFilters(this.draft); this.filterError.set(''); this.loadPage(1, undefined, filters, true); }
    catch(e) { this.filterError.set(e instanceof Error ? e.message : 'Filtros inválidos.'); }
  }
  clearFilters(): void { if (!this.loading()) { this.draft=emptyDraft(); this.applyFilters(); } }
  private loadPage(page:number, before:string|undefined, filters:BrokerHistoryFilters, reset=false): void {
    this.request(this.broker.getRuns({...filters,...(before?{before}:{})}), result=>{
      if (reset) { this.applied=filters; this.cursors=[undefined]; }
      this.cursors[page-1]=before; this.page.set(page); this.rows.set(result.items); this.nextBefore.set(result.nextBefore);
    });
  }
  previous(): void { if(this.page()>1) this.loadPage(this.page()-1,this.cursors[this.page()-2],this.applied); }
  next(): void { const next=this.nextBefore(); if(next) this.loadPage(this.page()+1,next,this.applied); }
  refreshPage(): void { this.loadPage(this.page(),this.cursors[this.page()-1],this.applied); }
  private resetRelated(): void { this.comparisonView.set('attention');this.simulations.set(null);this.simulationNext.set(null);this.audit.set(null);this.auditNext.set(null); }
  openRun(id:string): void {
    this.request(this.broker.getRunDetail(id),result=>{this.run.set(result);this.job.set(null);this.resetRelated();});
  }
  backToList(): void { if(this.loading())return;this.run.set(null);this.job.set(null);this.resetRelated();
    if(this.route.snapshot.queryParamMap.has('run')) void this.router.navigate([], {relativeTo:this.route,queryParams:{run:null},queryParamsHandling:'merge',replaceUrl:true});
    this.refreshPage(); }
  openJob(id:string): void {
    this.request(this.broker.getJobDetail(id),result=>{this.job.set(result);this.resetRelated();});
  }
  backToRun(): void { if(this.loading())return;this.job.set(null);this.resetRelated();this.error.set(''); }
  changeComparisonView(view: 'attention' | 'all'): void {
    if(this.loading() || this.comparisonView() === view || this.job()?.simulation.availability !== 'available') return;
    this.comparisonView.set(view);this.simulations.set(null);this.simulationNext.set(null);
    this.loadSimulations();
  }
  comparisonSummary(item: BrokerDecisionSnapshot): string {
    if(item.status === 'duplicate') return 'Identificação duplicada';
    if(item.status === 'review') return 'Revisão necessária';
    if(item.currentState !== item.recommendedState) return `${item.currentState || '—'} → ${item.recommendedState || 'Revisão'}`;
    if(item.dates.some(d=>d.action==='propose')) return `${item.currentState || '—'} · Datas propostas`;
    if(item.dates.some(d=>d.action==='review') || item.dateWarnings.length) return `${item.currentState || '—'} · Datas a rever`;
    return `${item.currentState || '—'} · Coincidente`;
  }
  loadSimulations(more=false): void {
    const j=this.job();const cursor=more?this.simulationNext():null;
    if(!j||j.simulation.availability!=='available'||(more&&!cursor))return;
    this.request(this.broker.getJobRecommendations(j.job.id,cursor??undefined,this.comparisonView()),result=>{
      this.simulations.set(more?[...(this.simulations()??[]),...result.items]:result.items);this.simulationNext.set(result.nextAfter);
    });
  }
  loadAudit(more=false): void {
    const run=this.run();const cursor=more?this.auditNext():null;
    if(!run||(more&&!cursor))return;
    this.request(this.broker.getRecommendationAudit(run.run.id,this.job()?.job.id,cursor??undefined),result=>{
      this.audit.set(more?[...(this.audit()??[]),...result.items]:result.items);this.auditNext.set(result.nextBefore);
    });
  }
}
