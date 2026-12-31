import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Route, Router, RouterLink, RouterOutlet } from '@angular/router';
import { By } from '@angular/platform-browser';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { routes } from '../../app.routes';
import { NotFound } from '../../features/not-found/not-found';
import { Auth } from '../services/auth';

@Component({ template: '<router-outlet />', imports: [RouterOutlet] })
class HomeStub {}

@Component({ template: '' })
class PageStub {}

describe('Dashboard landing navigation', () => {
  let role: string;
  let authenticated: boolean;
  let initializing: boolean;
  let expired: boolean;

  beforeEach(() => {
    role = 'Comercial';
    authenticated = true;
    initializing = false;
    expired = false;

    const home = routes.find(route => route.path === 'home')!;
    const stub = (route: Route): Route => ({
      ...route, loadComponent: undefined, component: PageStub,
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            ...home, loadComponent: undefined, component: HomeStub,
            children: home.children!.filter(route =>
              ['', 'dashboard', 'my-dashboard'].includes(route.path ?? ''),
            ).map(route => route.path === '' ? route : stub(route)),
          },
          { path: 'login', component: PageStub },
          { path: 'change-password', component: PageStub },
          { path: 'error', component: NotFound },
          routes.find(route => route.path === '')!,
          { path: '**', component: NotFound },
        ]),
        {
          provide: Auth,
          useValue: {
            getAuthenticationState: () => initializing ? 'initializing' :
              authenticated ? 'authenticated' : 'anonymous',
            getAccessToken: () => authenticated ? 'token' : null,
            isPasswordExpired: () => expired,
            initializeAuthentication: () => {
              initializing = false;
              return of(true);
            },
            roleIncludes: (roles: string | string[]) =>
              [roles].flat().some(value => role.toLowerCase().includes(value.toLowerCase())),
          },
        },
      ],
    });
  });

  for (const [userRole, expected] of [
    ['Manutenção CRM - Super Admin', '/home/dashboard'],
    ['DU - Backoffice', '/home/dashboard'],
    ['DU - Admin', '/home/dashboard'],
    ['Comercial', '/home/my-dashboard'],
    ['Equipa - Admin', '/home/my-dashboard'],
    ['Equipa - Coordenador', '/home/my-dashboard'],
  ]) {
    it(`returns ${userRole} from the 404 page to their dashboard`, async () => {
      role = userRole;
      const harness = await RouterTestingHarness.create('/error');
      const router = TestBed.inject(Router);
      const link = harness.routeDebugElement!.query(By.directive(RouterLink)).injector.get(RouterLink);
      expect(router.serializeUrl(link.urlTree!)).toBe('/home');
      await router.navigateByUrl(link.urlTree!);
      expect(router.url).toBe(expected);
    });
  }

  it('resolves the landing page after session initialization', async () => {
    initializing = true;
    role = 'DU - Backoffice';
    await RouterTestingHarness.create('/');
    expect(TestBed.inject(Router).url).toBe('/home/dashboard');
  });

  it('redirects an anonymous visitor to login with a safe return URL', async () => {
    authenticated = false;
    await RouterTestingHarness.create('/home');
    const router = TestBed.inject(Router);
    expect(router.parseUrl(router.url).queryParams['returnUrl']).toBe('/home');
    expect(router.url.startsWith('/login?')).toBeTrue();
  });

  it('preserves the password-expiration redirect', async () => {
    expired = true;
    await RouterTestingHarness.create('/home');
    expect(TestBed.inject(Router).url).toBe('/change-password');
  });
});
