import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import type { BrokerSettingsResponse } from '../../../../../core/models/repsol-broker-settings.model';
import { RepsolBrokerService } from '../../../../../core/services/repsol-broker';
import { BrokerSettingsPage } from './broker-settings';
import { buildManualRequest, buildSettingsPatch, canPublish, currentLisbonMonth, manualDraft, settingsDraft } from './broker-settings-display';

const cfg:BrokerSettingsResponse={settings:{_id:'repsol-broker',revision:3,updatedAt:null,updatedBy:null,mode:'preview',timezone:'Europe/Lisbon',regularSync:{enabled:false,lookbackDays:90,intervalMinutes:30},fullSync:{enabled:false,frequency:'weekly',dayOfWeek:0,dayOfMonth:1,time:'03:00'}},capabilities:{applySupported:false,contractWritesSupported:false,manualApplyPurpose:'publish-recommendations',manualPublicationAllScopes:true,manualApplySupported:true,manualApplyMaxMatches:200,minIntervalMinutes:15,maxIntervalMinutes:10080}};
describe('Broker settings payload',()=>{
  it('only sends changed settings with the original revision',()=>{
    const d=settingsDraft(cfg.settings);expect(buildSettingsPatch(cfg.settings,cfg.capabilities,d)).toBeNull();
    d.interval=45;d.frequency='monthly';d.dayOfMonth=28;expect(buildSettingsPatch(cfg.settings,cfg.capabilities,d)).toEqual({revision:3,regularSync:{intervalMinutes:45},fullSync:{frequency:'monthly',dayOfMonth:28}});
  });
  it('blocks new schedule activation but permits disabling',()=>{
    const d=settingsDraft(cfg.settings);d.regularEnabled=true;expect(()=>buildSettingsPatch(cfg.settings,cfg.capabilities,d)).toThrow();
    const enabled={...cfg.settings,regularSync:{...cfg.settings.regularSync,enabled:true}};expect(buildSettingsPatch(enabled,cfg.capabilities,settingsDraft(cfg.settings))).toEqual({revision:3,regularSync:{enabled:false}});
  });
  it('permits regular activation with safe capability; full requires configured history',()=>{
    const c={...cfg.capabilities,scheduledPublicationSupported:true,fullHistoryConfigured:false};
    const d={...settingsDraft(cfg.settings),regularEnabled:true};
    expect(buildSettingsPatch(cfg.settings,c,d)).toEqual({revision:3,regularSync:{enabled:true}});
    expect(()=>buildSettingsPatch(cfg.settings,c,{...d,fullEnabled:true})).toThrow();
    expect(buildSettingsPatch(cfg.settings,{...c,fullHistoryConfigured:true},{...d,fullEnabled:true})).toEqual({revision:3,regularSync:{enabled:true},fullSync:{enabled:true}});
    expect(()=>buildSettingsPatch(cfg.settings,{...c,contractWritesSupported:true},d)).toThrow();
  });
  it('validates interval, day and time',()=>{
    for(const d of [{interval:14},{interval:null},{interval:30.5},{dayOfMonth:29},{time:'24:00'}])expect(()=>buildSettingsPatch(cfg.settings,cfg.capabilities,{...settingsDraft(cfg.settings),...d})).toThrow();
  });
  it('never sends periods for regular and full scopes',()=>{
    expect(buildManualRequest(manualDraft(),cfg.capabilities,'request1','2026-12')).toEqual({requestId:'request1',scope:'regular',mode:'apply'});
    expect(buildManualRequest({...manualDraft(),scope:'full'},cfg.capabilities,'request1','2026-12').periods).toBeUndefined();
  });
  it('sorts selected months, rejects duplicates, invalid or future months',()=>{
    const d={...manualDraft(),scope:'periods' as const,months:['2026-12','2026-09']};expect(buildManualRequest(d,cfg.capabilities,'request1','2026-12').periods).toEqual([{year:2026,month:9},{year:2026,month:12}]);
    for(const months of [['2026-12','2026-12'],['2026-13'],['2027-01'],[''],[]])expect(()=>buildManualRequest({...d,months},cfg.capabilities,'request1','2026-12')).toThrow();
  });
  it('allows publication across scopes only with explicit no-write capability',()=>{
    const d={scope:'periods' as const,months:['2026-12']};expect(buildManualRequest(d,cfg.capabilities,'request1','2026-12').mode).toBe('apply');
    for(const c of [{...cfg.capabilities,contractWritesSupported:true},{...cfg.capabilities,manualApplySupported:false},{...cfg.capabilities,manualApplyPurpose:'legacy'}]){expect(canPublish(c)).toBeFalse();expect(()=>buildManualRequest(d,c,'request1','2026-12')).toThrow();}
    expect(buildManualRequest({...d,months:['2026-11','2026-12']},cfg.capabilities,'request1','2026-12').periods?.length).toBe(2);expect(buildManualRequest({...d,scope:'regular'},cfg.capabilities,'request1','2026-12').mode).toBe('apply');
    expect(()=>buildManualRequest(d,{...cfg.capabilities,manualPublicationAllScopes:undefined},'request1','2026-12')).toThrow();
  });
  it('selects current month in Lisbon across UTC boundaries',()=>expect(currentLisbonMonth(new Date('2026-06-30T23:30:00Z'))).toBe('2026-07'));
});
describe('Broker settings page',()=>{
  let api:jasmine.SpyObj<RepsolBrokerService>;
  beforeEach(()=>{api=jasmine.createSpyObj('broker',['getSettings','updateSettings','createRun','getSettingsHistory']);api.getSettings.and.returnValue(of(cfg));TestBed.configureTestingModule({imports:[BrokerSettingsPage],providers:[provideRouter([]),{provide:RepsolBrokerService,useValue:api}]});});
  it('requires explicit confirmation and retains request identity on uncertain failure',()=>{
    const fixture=TestBed.createComponent(BrokerSettingsPage);fixture.detectChanges();const c=fixture.componentInstance;
    api.createRun.and.returnValue(throwError(()=>new HttpErrorResponse({status:0})));c.prepare();expect(api.createRun).not.toHaveBeenCalled();c.submit();const original=api.createRun.calls.mostRecent().args[0];c.submit();expect(api.createRun.calls.mostRecent().args[0]).toBe(original);expect(c.pending()).toBe(original);
    c.discard();expect(c.pending()).toBe(original);
  });
  it('requires a reload after a revision conflict',()=>{
    const fixture=TestBed.createComponent(BrokerSettingsPage);fixture.detectChanges();const c=fixture.componentInstance;c.draft!.interval=45;
    api.updateSettings.and.returnValue(throwError(()=>new HttpErrorResponse({status:409})));c.save();expect(c.conflict()).toBeTrue();c.save();expect(api.updateSettings).toHaveBeenCalledTimes(1);c.reload();expect(c.conflict()).toBeFalse();
  });

  it('creates only publication requests with multiple months',()=>{
    const fixture=TestBed.createComponent(BrokerSettingsPage);fixture.detectChanges();const c=fixture.componentInstance;
    c.changeScope('periods');c.manual.months=['2026-11','2026-12'];c.prepare();expect(c.pending()?.mode).toBe('apply');expect(c.pending()?.periods?.length).toBe(2);
  });
});
