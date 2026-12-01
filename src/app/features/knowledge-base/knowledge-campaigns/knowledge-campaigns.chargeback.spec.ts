import { HttpClient } from '@angular/common/http';
import { createEnvironmentInjector, runInInjectionContext } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { Auth } from '../../../core/services/auth';
import { Campaign, CampaignService } from '../../../core/services/campaign';
import { KnowledgeBaseService } from '../../../core/services/knowledge-base';
import { ToastService } from '../../../core/services/toast';
import { KnowledgeCampaigns } from './knowledge-campaigns';

const campaign: Campaign = {
  id: 'cam_test', companyId: 'cmp_test', name: 'Campanha de teste',
  active: true, loyalty: false, chargebackDays: 180,
  startDate: '', endDate: '', createdAt: '', updatedAt: '',
};

type RequestBody = Record<string, unknown>;

function withComponent(test: (
  component: KnowledgeCampaigns,
  requests: { method: string; url: string; body: RequestBody }[],
  failNext: () => void,
) => void, canManage = true): void {
  const requests: { method: string; url: string; body: RequestBody }[] = [];
  let fail = false;
  const capture = (method: string) => (url: string, body: RequestBody) => {
    requests.push({ method, url, body });
    if (fail) {
      fail = false;
      return throwError(() => ({ error: { message: 'Erro de validação' } }));
    }
    return of({ ...campaign, ...body });
  };
  const injector = createEnvironmentInjector([
    { provide: HttpClient, useValue: { post: capture('POST'), patch: capture('PATCH') } },
    { provide: CampaignService, useFactory: () => new CampaignService() },
    { provide: Auth, useValue: { roleIncludes: (role: string) => canManage && role === 'Super Admin' } },
    { provide: ActivatedRoute, useValue: {} },
    { provide: Router, useValue: {} },
    { provide: KnowledgeBaseService, useValue: {} },
    { provide: ToastService, useValue: { success: () => {}, error: () => {} } },
  ], null!);
  try {
    const component = runInInjectionContext(injector, () => new KnowledgeCampaigns());
    component.companyId = campaign.companyId;
    test(component, requests, () => { fail = true; });
  } finally {
    injector.destroy();
  }
}

describe('KnowledgeCampaigns — chargeback', () => {
  for (const value of [null, 0, 365]) {
    it(`sends ${value} explicitly on creation`, () => {
      withComponent((component, requests) => {
        component.openCreateCampaignModal();
        component.newCampaign.name = campaign.name;
        component.newCampaign.chargebackDays = value;
        component.createCampaign();
        expect(requests.length).toBe(1);
        expect(requests[0].method).toBe('POST');
        expect(requests[0].body).toEqual({
          companyId: campaign.companyId, name: campaign.name,
          active: true, loyalty: false, chargebackDays: value,
        });
        expect(component.campaigns[0].chargebackDays).toBe(value);
      });
    });

    it(`sends ${value} explicitly when editing an existing period`, () => {
      withComponent((component, requests) => {
        component.campaigns = [campaign];
        component.openEditCampaignModal(campaign);
        expect(component.editCampaign.chargebackDays).toBe(180);
        component.editCampaign.chargebackDays = value;
        component.saveCampaignChanges();
        expect(requests.length).toBe(1);
        expect(requests[0].method).toBe('PATCH');
        expect(requests[0].body).toEqual({ active: true, loyalty: false, chargebackDays: value });
        expect(component.campaigns[0].chargebackDays).toBe(value);
      });
    });
  }

  it('preserves an existing zero and distinguishes undefined from zero', () => {
    withComponent((component, requests) => {
      component.openEditCampaignModal({ ...campaign, chargebackDays: 0 });
      expect(component.editCampaign.chargebackDays).toBe(0);
      expect(component.formatChargebackDays(0)).toBe('0 dias');
      expect(component.formatChargebackDays(null)).toBe('Não configurado');
      component.saveCampaignChanges();
      expect(requests[0].body['chargebackDays']).toBe(0);
      component.openEditCampaignModal({ ...campaign, chargebackDays: undefined });
      expect(component.editCampaign.chargebackDays).toBe(null);
    });
  });

  it('rejects negative, fractional and non-finite values on create and edit', () => {
    withComponent((component, requests) => {
      component.openCreateCampaignModal();
      component.newCampaign.name = campaign.name;
      component.openEditCampaignModal(campaign);
      for (const invalid of [-1, 1.5, NaN, Infinity]) {
        component.newCampaign.chargebackDays = invalid;
        component.editCampaign.chargebackDays = invalid;
        expect(!!component.newCampaignChargebackError).toBe(true);
        expect(!!component.editCampaignChargebackError).toBe(true);
        component.createCampaign();
        component.saveCampaignChanges();
      }
      expect(requests.length).toBe(0);
    });
  });

  it('allows retrying a cleared chargeback after a failed PATCH', () => {
    withComponent((component, requests, failNext) => {
      component.openEditCampaignModal(campaign);
      component.editCampaign.chargebackDays = null;
      failNext();
      component.saveCampaignChanges();
      expect(component.isEditingCampaign).toBe(false);
      expect(component.showEditCampaignModal).toBe(true);
      expect(component.editCampaign.chargebackDays).toBe(null);
      component.saveCampaignChanges();
      expect(requests.length).toBe(2);
      expect(requests[1].body['chargebackDays']).toBe(null);
      expect(component.showEditCampaignModal).toBe(false);
    });
  });

  it('does not permit mutations without campaign management permissions', () => {
    withComponent((component, requests) => {
      component.openCreateCampaignModal();
      component.openEditCampaignModal(campaign);
      component.newCampaign.name = campaign.name;
      component.editingCampaign = campaign;
      component.createCampaign();
      component.saveCampaignChanges();
      expect(component.showCreateCampaignModal).toBe(false);
      expect(component.showEditCampaignModal).toBe(false);
      expect(requests.length).toBe(0);
    }, false);
  });
});
