import { HttpClient, HttpParams } from '@angular/common/http';
import { Injector } from '@angular/core';
import { of } from 'rxjs';
import { AdminBackupService } from './admin-backup';
import type { BackupRunSummary } from '../models/admin-backup.model';

const run: BackupRunSummary = {
  runId: '2026-12-24T12-02-48-499Z-test',
  startedAt: '2026-12-24T12:02:48.499Z',
  finishedAt: '2026-12-24T12:02:50.749Z',
  status: 'completed',
  copied: 0,
  reused: 105,
};

function setup(payloads: Record<string, unknown>) {
  const calls: { url: string; params?: HttpParams }[] = [];
  const injector = Injector.create({
    providers: [
      AdminBackupService,
      {
        provide: HttpClient,
        useValue: {
          get: (url: string, options?: { params: HttpParams }) => {
            calls.push({ url, params: options?.params });
            return of(payloads[url.split('/').at(-1)!]);
          },
        },
      },
    ],
  });
  return { calls, service: injector.get(AdminBackupService), destroy: () => injector.destroy() };
}

describe('AdminBackupService', () => {
  it('requests only 10 recent runs and preserves cache and manual refresh', () => {
    const runs = Array.from({ length: 50 }, (_, index) => ({ ...run, runId: `run-${index}` }));
    const s = setup({ history: { runs } });
    try {
      s.service.getHistory().subscribe(result => {
        expect(result.length).toBe(10);
        expect(result.map(item => item.runId)).toEqual(runs.slice(0, 10).map(item => item.runId));
        expect(result[0].durationMs).toBe(2250);
      });
      s.service.getHistory().subscribe();
      expect(s.calls.length).toBe(1);
      expect(s.calls[0].url.endsWith('/api/admin/backups/history')).toBeTrue();
      expect(s.calls[0].params?.get('limit')).toBe('10');
      s.service.getHistory(true).subscribe();
      expect(s.calls.length).toBe(2);
      expect(s.calls[1].params?.get('limit')).toBe('10');
    } finally { s.destroy(); }
  });

  it('normalizes completion and duration across overview, health and details', () => {
    const health = { status: 'unverified', fullyProtected: false, r2: { status: 'current', latest: run } };
    const s = setup({ overview: { latest: run, health }, health, [run.runId!]: run });
    try {
      s.service.getOverview().subscribe(value => {
        expect(value.latest?.completedAt).toBe(run.finishedAt);
        expect(value.latest?.durationMs).toBe(2250);
        expect(value.health?.r2?.latest?.durationMs).toBe(2250);
        expect(value.health?.fullyProtected).toBeFalse();
      });
      s.service.getHealth().subscribe(value => expect(value.r2?.latest?.durationMs).toBe(2250));
      s.service.getRunDetail(run.runId!).subscribe(value => expect(value.completedAt).toBe(run.finishedAt));
      expect(s.calls.length).toBe(3);
    } finally { s.destroy(); }
  });

  it('uses the deployed storage and cost payload field names, without manufacturing measurements', () => {
    const s = setup({
      storage: { bytes: 4200000000, objects: 150, complete: true, standardBytes: 4000000000, infrequentAccessBytes: 200000000, unknownClassBytes: 0 },
      'cost-estimate': {
        complete: true, estimatedMonthlyGrossUsd: 0.062, lowerBoundMonthlyGrossUsd: 0.062,
        classBreakdown: { standardGb: 4, infrequentAccessGb: 0.2, unknownGb: 0 },
        rateUsdPerGbMonth: { standard: 0.015, infrequentAccess: 0.01 },
      },
    });
    try {
      s.service.getStorage().subscribe(value => {
        expect(value.totalBytes).toBe(4200000000);
        expect(value.totalObjects).toBe(150);
        expect(value.classes?.length).toBe(2);
        expect(value.classes?.[0].objects).toBeUndefined();
        expect(value.measuredAt).toBeUndefined();
      });
      s.service.getCostEstimate().subscribe(value => {
        expect(value.monthlyUsd).toBe(0.062);
        expect(value.classes?.[1].pricePerGbMonth).toBe(0.01);
        expect(value.classes?.[1].gb).toBe(0.2);
      });
    } finally { s.destroy(); }
  });
});
