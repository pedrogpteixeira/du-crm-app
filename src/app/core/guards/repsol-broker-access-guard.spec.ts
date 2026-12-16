import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { Auth } from '../services/auth';
import { repsolBrokerAccessGuard } from './repsol-broker-access-guard';

describe('repsolBrokerAccessGuard', () => {
  let user: { id: string; role: string } | null;
  const denied = {};
  beforeEach(() => {
    user = null;
    TestBed.configureTestingModule({ providers: [
      { provide: Auth, useValue: { getCurrentUser: () => user } },
      { provide: Router, useValue: { createUrlTree: () => denied } },
    ] });
  });
  function evaluate() {
    return TestBed.runInInjectionContext(() => repsolBrokerAccessGuard({} as never, {} as never));
  }
  it('allows the exact compound administrative role', () => {
    user = { id: 'usr_test', role: 'Manutenção CRM - Super Admin' };
    expect(evaluate()).toBe(true);
  });
  it('rejects non-admin roles and missing users', () => {
    expect(evaluate()).toBe(denied as never);
    user = { id: 'usr_test', role: 'Super Admin - Backoffice' };
    expect(evaluate()).toBe(denied as never);
    user = { id: 'usr_test', role: 'DU - Backoffice' };
    expect(evaluate()).toBe(denied as never);
  });
});
