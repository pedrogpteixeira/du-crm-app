import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Subject } from 'rxjs';
import type { RepsolBrokerDashboard, RepsolBrokerStatus } from '../../../../core/models/repsol-broker.model';
import { RepsolBrokerService } from '../../../../core/services/repsol-broker';
import { RepsolBroker } from './repsol-broker';
import { activityScale, activityTotals, modeLabel, scheduleLabel, durationLabel, runKindLabel, pacingLabel } from './broker-dashboard-display';

const worker: RepsolBrokerStatus = {
  workerId: 'repsol-broker', provider: 'repsol', connectivity: 'offline', online: false,
  state: null, authentication: 'unknown', lastHeartbeatAt: '2026-12-15T17:21:12.206Z',
  heartbeatAgeSeconds: 565, lastReportedState: 'idle', lastReportedAuthentication: 'authenticated',
  lastReportedJobId: null, version: '0.1.1', lastReportedSuccessfulExportAt: null,
  heartbeatIntervalSeconds: 60, offlineAfterSeconds: 180, serverTime: '2026-12-15T17:30:37.624Z',
};

const counts = { pending: 0, running: 0, waiting_auth: 0, completed: 30, failed: 0, cancelled: 0 };
const summary = { total: 1, sameState: 0, differentState: 1, review: 0, withDateProposals: 0, withDateReview: 0, needsAttention: 1 };
const day = { date: '2026-12-15', completed: 30, failed: 0, cancelled: 0, rows: 26017, matched: 7, recommended: 5, differentState: 5, datesProposed: 0 };
const dashboard: RepsolBrokerDashboard = {
  version: 1, generatedAt: worker.serverTime, consistency: 'independent-reads', worker,
  queue: { basis: 'all-jobs', counts, oldestPendingAt: null, expiredReservations: 0, previewPending: 0, lastCompleted: null, lastFailed: null },
  recentRuns: [], activity: { basis: 'job-finishes-not-unique-contracts', timezone: 'UTC', from: '2026-12-09T00:00:00Z', through: worker.serverTime, days: [day] },
  schedule: { schedulerEnabled: false, historyStatus: 'unconfigured', timezone: 'Europe/Lisbon', revision: 0,
    regularSync: { enabled: false, intervalMinutes: 30, lookbackDays: 90 }, fullSync: { enabled: false, frequency: 'weekly', dayOfWeek: 0, dayOfMonth: 1, time: '03:00' },
    schedules: [{kind: 'regular', enabled: false, mode: 'preview', nextCalendarAt: null, status: 'disabled'}], scheduledPublicationSupported: false, previewWorkerSupported: false,
    manualPublicationSupported: true, manualApplyMaxMatches: 200, contractWritesSupported: false },
  recommendations: { published: {basis: 'last-published-snapshot', ...summary}, live: {basis: 'published-broker-vs-current-crm', supplyIdentityBasis: 'last-published-validation', ...summary, identityReview: 0, withDateWarnings: 0} },
};

describe('RepsolBroker overview', () => {
  let response: Subject<RepsolBrokerDashboard>;
  let requests: number;
  beforeEach(() => {
    requests = 0;
    response = new Subject<RepsolBrokerDashboard>();
    TestBed.configureTestingModule({ imports: [RepsolBroker], providers: [
      provideRouter([]),
      { provide: RepsolBrokerService, useValue: { getDashboard: () => { requests++; return response; } } },
    ] });
  });
  it('does not present last reported authentication as current when offline', () => {
    const fixture = TestBed.createComponent(RepsolBroker);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.refresh();
    expect(requests).toBe(1);
    response.next(dashboard);
    response.complete();
    fixture.detectChanges();
    expect(component.loading()).toBe(false);
    expect(component.authenticationLabel(worker)).toBe('Desconhecida');
    expect(fixture.nativeElement.textContent).toContain('Offline');
    expect(fixture.nativeElement.textContent).not.toContain('Autenticado');
  });
  it('renders the live recommendation counts and accumulated activity', () => {
    const fixture = TestBed.createComponent(RepsolBroker);
    fixture.detectChanges();
    response.next({...dashboard, recommendations: {...dashboard.recommendations, live: {...dashboard.recommendations.live, differentState: 0, sameState: 1, needsAttention: 0}}});
    response.complete();
    fixture.detectChanges();
    const cards = Array.from(fixture.nativeElement.querySelectorAll('.kpi strong') as NodeListOf<HTMLElement>);
    expect(cards.map(card => card.textContent?.trim())).toEqual(['1', '0', '0', '0']);
    expect(fixture.componentInstance.totals().rows).toBe(26017);
    expect(fixture.nativeElement.textContent).toContain('Ainda não existem sincronizações');
    expect(fixture.nativeElement.textContent).toContain('Scheduler desativado');
  });
  it('renders actual occurrence coverage separately from queue eligibility', () => {
    const fixture=TestBed.createComponent(RepsolBroker);fixture.detectChanges();
    response.next({...dashboard,schedule:{...dashboard.schedule,
      scheduleV2:{daily:{enabled:true,time:'07:00'},weekly:{enabled:false,dayOfWeek:0,time:'09:00'},monthly:{enabled:false,dayOfMonth:1,time:'09:00'},minimumExportIntervalSeconds:7200},
      calendarSchedules:[{kind:'daily',enabled:true,nextCalendarAt:null,status:'scheduler-disabled',latest:{occurrenceAt:worker.serverTime,runId:null,requestedPeriods:4,createdJobs:0,reusedJobs:4,counts:{...counts,completed:2,pending:1},missingJobs:1}}],
      pacing:{minimumExportIntervalSeconds:7200,lastReleasedAt:worker.serverTime,nextClaimNotBefore:'2026-12-15T19:30:37Z',status:'cooldown'}}});
    response.complete();fixture.detectChanges();
    const content=fixture.nativeElement.textContent;
    expect(content).toContain('Diária');expect(content).toContain('2 / 4');expect(content).toContain('4 reutilizados');
    expect(content).toContain('tarefas sem estado disponível');expect(content).toContain('A aguardar intervalo mínimo');
  });
  it('removes previously displayed data if the refresh is forbidden', () => {
    const fixture = TestBed.createComponent(RepsolBroker);
    fixture.detectChanges();
    response.next(dashboard);
    response.complete();
    response = new Subject<RepsolBrokerDashboard>();
    fixture.componentInstance.refresh();
    response.error(new HttpErrorResponse({ status: 403 }));
    fixture.detectChanges();
    expect(fixture.componentInstance.status()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Não tem permissão');
    expect(fixture.nativeElement.textContent).not.toContain('Offline');
  });
});


describe('Broker dashboard display', () => {
  it('counts report observations rather than deduplicating repeated matches', () => {
    expect(activityTotals([day, day]).matched).toBe(14);
    expect(activityTotals([day, day]).rows).toBe(52034);
  });
  it('keeps chart scale nonzero and includes cancelled and failed tasks', () => {
    expect(activityScale([])).toBe(1);
    expect(activityScale([{...day, failed: 2, cancelled: 3}])).toBe(35);
  });
  it('does not present apply as recommendation-only without per-run evidence', () => {
    expect(modeLabel('apply')).toBe('Publicação / histórico');
  });
  it('labels calendar runs without mislabelling historical or manual runs',()=>{
    expect(runKindLabel({kind:'regular',calendarKind:'daily'})).toBe('Diária');
    expect(runKindLabel({kind:'regular',calendarKind:'weekly'})).toBe('Semanal');
    expect(runKindLabel({kind:'full',calendarKind:'monthly'})).toBe('Mensal');
    expect(runKindLabel({kind:'regular'})).toBe('Regular');
    expect(runKindLabel({kind:'manual',manualScope:'regular'})).toBe('Manual · Regular');
    expect(pacingLabel('eligible-by-time')).toBe('Intervalo mínimo cumprido');
  });
  it('handles unavailable duration and disabled schedule explicitly', () => {
    expect(durationLabel(null)).toBe('—');
    expect(scheduleLabel('scheduler-disabled')).toBe('Scheduler desativado');
  });
});
