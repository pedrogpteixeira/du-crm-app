import { Routes } from '@angular/router';

import { autosLandingGuard, individualCommissionAdminGuard, individualCommissionScopeGuard } from './core/guards/individual-commission-scope.guard';
import { supplyPointReentryGuard } from './core/guards/supply-point-reentry.guard';
import { authGuard } from './core/guards/auth-guard';
import { dashboardLandingGuard } from './core/guards/dashboard-landing-guard';
import { repsolBrokerAccessGuard } from './core/guards/repsol-broker-access-guard';
import { guestGuard } from './core/guards/guest-guard';
import { roleIncludesGuard } from './core/guards/role-includes-guard';
import { emailFeatureGuard } from './core/guards/email-feature-guard';
import { portulogosB2BAccessGuard } from './core/guards/portulogos-b2b-access-guard';
import { edpAccessGuard } from './core/guards/edp-access-guard';
import { companyActiveCreateGuard } from './core/guards/company-active-create-guard';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login/login').then((m) => m.Login),
  },
  {
    path: 'signup',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/signup/signup').then((m) => m.Signup),
  },
  {
    path: 'forgot-password',
    loadComponent: () =>
      import('./features/auth/forgot-password/forgot-password').then((m) => m.ForgotPassword),
  },
  {
    path: 'reset-password',
    loadComponent: () =>
      import('./features/auth/reset-password/reset-password').then((m) => m.ResetPassword),
  },
  {
    path: 'change-password',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/auth/change-password/change-password').then((m) => m.ChangePassword),
  },
  {
    path: 'home',
    canActivate: [authGuard],
    loadComponent: () => import('./layout/home-layout/home-layout').then((m) => m.HomeLayout),
    children: [
      {
        path: '',
        pathMatch: 'full',
        canActivate: [dashboardLandingGuard],
        children: [],
      },
      {
        path: 'dashboard',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU'],
        },
        loadComponent: () => import('./features/home/dashboard/dashboard').then((m) => m.Dashboard),
      },
      {
        path: 'my-dashboard',
        loadComponent: () =>
          import('./features/home/my-dashboard/my-dashboard').then((m) => m.MyDashboard),
      },
      {
        path: 'autos/individual',
        loadComponent: () => import('./features/individual-commission-autos/individual-commission-shell').then(m => m.IndividualCommissionShell),
        children: [
          {
            path: '',
            pathMatch: 'full',
            canActivate: [individualCommissionScopeGuard],
            loadComponent: () => import('./features/individual-commission-autos/individual-commission-autos').then(m => m.IndividualCommissionAutos),
          },
          {
            path: 'agreements',
            canActivate: [individualCommissionScopeGuard],
            loadComponent: () => import('./features/individual-commission-agreements/individual-commission-agreements').then(m => m.IndividualCommissionAgreements),
          },
          {
            path: 'access',
            canActivate: [individualCommissionAdminGuard],
            loadComponent: () => import('./features/admin/individual-commission-access/individual-commission-access').then(m => m.IndividualCommissionAccess),
          },
        ],
      },
      {
        path: 'autos',
        pathMatch: 'full',
        canActivate: [autosLandingGuard],
        loadComponent: () => import('./features/autos/autos').then((m) => m.Autos),
      },
      {
        path: 'autos/:autoId',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin'],
        },
        loadComponent: () =>
          import('./features/autos/auto-detail/auto-detail').then((m) => m.AutoDetail),
      },
      {
        path: 'users',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin'],
        },
        loadComponent: () => import('./features/users/users').then((m) => m.Users),
      },
      {
        path: 'teams',
        loadComponent: () => import('./features/teams/teams').then((m) => m.Teams),
      },
      {
        path: 'teams/:id/wallet',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin'],
        },
        loadComponent: () =>
          import('./features/teams/team-wallet-statement/team-wallet-statement').then(
            (m) => m.TeamWalletStatementPage,
          ),
      },
      {
        path: 'teams/:id',
        loadComponent: () =>
          import('./features/teams/team-detail/team-detail').then((m) => m.TeamDetail),
      },
      {
        path: 'users/:id',
        loadComponent: () =>
          import('./features/users/user-detail/user-detail').then((m) => m.UserDetail),
      },
      {
        path: 'clients/:clientId',
        loadComponent: () =>
          import('./features/clients/client-detail/client-detail').then((m) => m.ClientDetail),
      },
      {
        path: 'tickets',
        loadComponent: () => import('./features/tickets/tickets/tickets').then((m) => m.Tickets),
      },
      {
        path: 'tickets/:id',
        loadComponent: () =>
          import('./features/tickets/ticket-detail/ticket-detail').then((m) => m.TicketDetail),
      },
      {
        path: 'email',
        canActivate: [emailFeatureGuard],
        loadComponent: () => import('./features/email/mailbox/mailbox').then((m) => m.Mailbox),
      },
      {
        path: 'email/templates',
        canActivate: [emailFeatureGuard],
        loadComponent: () =>
          import('./features/email/email-templates/email-templates').then((m) => m.EmailTemplates),
      },
      {
        path: 'email/admin',
        canActivate: [emailFeatureGuard, roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin'],
        },
        loadComponent: () =>
          import('./features/email/email-admin/email-admin').then((m) => m.EmailAdmin),
      },
      {
        path: 'contracts/bulk-update-history/:id',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU'],
        },
        loadComponent: () =>
          import('./features/contracts/bulk-update-history-detail/bulk-update-history-detail').then(
            (m) => m.BulkUpdateHistoryDetail,
          ),
      },
      {
        path: 'contracts/bulk-update-history',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU'],
        },
        loadComponent: () =>
          import('./features/contracts/bulk-update-history/bulk-update-history').then(
            (m) => m.BulkUpdateHistory,
          ),
      },
      {
        path: 'contracts/repsol',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Repsol'],
        },
        loadComponent: () =>
          import('./features/contracts/repsol-contracts/repsol-contracts').then(
            (m) => m.RepsolContracts,
          ),
      },
      {
        path: 'contracts/repsol/create',
        canActivate: [roleIncludesGuard, companyActiveCreateGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Repsol'],
        },
        loadComponent: () =>
          import('./features/contracts/repsol-contract-create/repsol-contract-create').then(
            (m) => m.RepsolContractCreate,
          ),
      },
      {
        path: 'contracts/repsol/:id',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Repsol'],
        },
        loadComponent: () =>
          import('./features/contracts/repsol-contract-detail/repsol-contract-detail').then(
            (m) => m.RepsolContractDetail,
          ),
      },
      {
        path: 'contracts/portulogos',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Portulogos'],
        },
        loadComponent: () =>
          import('./features/contracts/portulogos-contracts/portulogos-contracts').then(
            (m) => m.PortulogosContracts,
          ),
      },
      {
        path: 'contracts/portulogos/create',
        canActivate: [roleIncludesGuard, companyActiveCreateGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Portulogos'],
        },
        loadComponent: () =>
          import('./features/contracts/portulogos-contract-create/portulogos-contract-create').then(
            (m) => m.PortulogosContractCreate,
          ),
      },
      {
        path: 'contracts/portulogos/:id',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Portulogos'],
        },
        loadComponent: () =>
          import('./features/contracts/portulogos-contract-detail/portulogos-contract-detail').then(
            (m) => m.PortulogosContractDetail,
          ),
      },
      {
        path: 'contracts/portulogos-b2b',
        canActivate: [portulogosB2BAccessGuard],
        loadComponent: () =>
          import('./features/contracts/portulogos-b2b-contracts/portulogos-b2b-contracts').then(
            (m) => m.PortulogosB2BContracts,
          ),
      },
      {
        path: 'contracts/portulogos-b2b/create',
        canActivate: [portulogosB2BAccessGuard, companyActiveCreateGuard],
        loadComponent: () =>
          import('./features/contracts/portulogos-b2b-contract-create/portulogos-b2b-contract-create').then(
            (m) => m.PortulogosB2BContractCreate,
          ),
      },
      {
        path: 'contracts/portulogos-b2b/:id',
        canActivate: [portulogosB2BAccessGuard],
        loadComponent: () =>
          import('./features/contracts/portulogos-b2b-contract-detail/portulogos-b2b-contract-detail').then(
            (m) => m.PortulogosB2BContractDetail,
          ),
      },
      {
        path: 'contracts/ezu-b2b',
        canActivate: [portulogosB2BAccessGuard],
        loadComponent: () =>
          import('./features/contracts/ezu-b2b-contracts/ezu-b2b-contracts').then(
            (m) => m.EzuB2BContracts,
          ),
      },
      {
        path: 'contracts/ezu-b2b/create',
        canActivate: [portulogosB2BAccessGuard, companyActiveCreateGuard],
        loadComponent: () =>
          import('./features/contracts/ezu-b2b-contract-create/ezu-b2b-contract-create').then(
            (m) => m.EzuB2BContractCreate,
          ),
      },
      {
        path: 'contracts/ezu-b2b/:id',
        canActivate: [portulogosB2BAccessGuard],
        loadComponent: () =>
          import('./features/contracts/ezu-b2b-contract-detail/ezu-b2b-contract-detail').then(
            (m) => m.EzuB2BContractDetail,
          ),
      },
      {
        path: 'contracts/nossa-energia-b2b',
        canActivate: [portulogosB2BAccessGuard],
        loadComponent: () =>
          import('./features/contracts/nossa-energia-b2b-contracts/nossa-energia-b2b-contracts').then(
            (m) => m.NossaEnergiaB2BContracts,
          ),
      },
      {
        path: 'contracts/nossa-energia-b2b/create',
        canActivate: [portulogosB2BAccessGuard, companyActiveCreateGuard],
        loadComponent: () =>
          import('./features/contracts/nossa-energia-b2b-contract-create/nossa-energia-b2b-contract-create').then(
            (m) => m.NossaEnergiaB2BContractCreate,
          ),
      },
      {
        path: 'contracts/nossa-energia-b2b/:id',
        canActivate: [portulogosB2BAccessGuard],
        loadComponent: () =>
          import('./features/contracts/nossa-energia-b2b-contract-detail/nossa-energia-b2b-contract-detail').then(
            (m) => m.NossaEnergiaB2BContractDetail,
          ),
      },
      {
        path: 'contracts/audax-b2b',
        canActivate: [portulogosB2BAccessGuard],
        loadComponent: () =>
          import('./features/contracts/audax-b2b-contracts/audax-b2b-contracts').then(
            (m) => m.AudaxB2BContracts,
          ),
      },
      {
        path: 'contracts/audax-b2b/create',
        canActivate: [portulogosB2BAccessGuard, companyActiveCreateGuard],
        loadComponent: () =>
          import('./features/contracts/audax-b2b-contract-create/audax-b2b-contract-create').then(
            (m) => m.AudaxB2BContractCreate,
          ),
      },
      {
        path: 'contracts/audax-b2b/:id',
        canActivate: [portulogosB2BAccessGuard],
        loadComponent: () =>
          import('./features/contracts/audax-b2b-contract-detail/audax-b2b-contract-detail').then(
            (m) => m.AudaxB2BContractDetail,
          ),
      },
      {
        path: 'contracts/plenitude-b2b',
        canActivate: [portulogosB2BAccessGuard],
        loadComponent: () =>
          import('./features/contracts/plenitude-b2b-contracts/plenitude-b2b-contracts').then(
            (m) => m.PlenitudeB2BContracts,
          ),
      },
      {
        path: 'contracts/plenitude-b2b/create',
        canActivate: [portulogosB2BAccessGuard, companyActiveCreateGuard],
        loadComponent: () =>
          import('./features/contracts/plenitude-b2b-contract-create/plenitude-b2b-contract-create').then(
            (m) => m.PlenitudeB2BContractCreate,
          ),
      },
      {
        path: 'contracts/plenitude-b2b/:id',
        canActivate: [portulogosB2BAccessGuard],
        loadComponent: () =>
          import('./features/contracts/plenitude-b2b-contract-detail/plenitude-b2b-contract-detail').then(
            (m) => m.PlenitudeB2BContractDetail,
          ),
      },
      {
        path: 'contracts/endesa-b2b',
        canActivate: [portulogosB2BAccessGuard],
        loadComponent: () =>
          import('./features/contracts/endesa-b2b-contracts/endesa-b2b-contracts').then(
            (m) => m.EndesaB2BContracts,
          ),
      },
      {
        path: 'contracts/endesa-b2b/create',
        canActivate: [portulogosB2BAccessGuard, companyActiveCreateGuard],
        loadComponent: () =>
          import('./features/contracts/endesa-b2b-contract-create/endesa-b2b-contract-create').then(
            (m) => m.EndesaB2BContractCreate,
          ),
      },
      {
        path: 'contracts/endesa-b2b/:id',
        canActivate: [portulogosB2BAccessGuard],
        loadComponent: () =>
          import('./features/contracts/endesa-b2b-contract-detail/endesa-b2b-contract-detail').then(
            (m) => m.EndesaB2BContractDetail,
          ),
      },
      {
        path: 'contracts/galp-power-gas',
        canActivate: [roleIncludesGuard],
        data: { allowedRoles: ['Super Admin', 'DU', 'Galp'] },
        loadComponent: () =>
          import('./features/contracts/galp-power-gas-contracts/galp-power-gas-contracts').then(
            (m) => m.GalpPowerGasContracts,
          ),
      },
      {
        path: 'contracts/galp-power-gas/create',
        canActivate: [roleIncludesGuard, companyActiveCreateGuard],
        data: { allowedRoles: ['Super Admin', 'DU', 'Galp'] },
        loadComponent: () =>
          import('./features/contracts/galp-power-gas-contract-create/galp-power-gas-contract-create').then(
            (m) => m.GalpPowerGasContractCreate,
          ),
      },
      {
        path: 'contracts/galp-power-gas/:id',
        canActivate: [roleIncludesGuard],
        data: { allowedRoles: ['Super Admin', 'DU', 'Galp'] },
        loadComponent: () =>
          import('./features/contracts/galp-power-gas-contract-detail/galp-power-gas-contract-detail').then(
            (m) => m.GalpPowerGasContractDetail,
          ),
      },
      {
        path: 'contracts/galp-solar',
        canActivate: [roleIncludesGuard],
        data: { allowedRoles: ['Super Admin', 'DU', 'Galp'] },
        loadComponent: () =>
          import('./features/contracts/galp-solar-contracts/galp-solar-contracts').then(
            (m) => m.GalpSolarContracts,
          ),
      },
      {
        path: 'contracts/galp-solar/create',
        canActivate: [roleIncludesGuard, companyActiveCreateGuard],
        data: { allowedRoles: ['Super Admin', 'DU', 'Galp'] },
        loadComponent: () =>
          import('./features/contracts/galp-solar-contract-create/galp-solar-contract-create').then(
            (m) => m.GalpSolarContractCreate,
          ),
      },
      {
        path: 'contracts/galp-solar/:id',
        canActivate: [roleIncludesGuard],
        data: { allowedRoles: ['Super Admin', 'DU', 'Galp'] },
        loadComponent: () =>
          import('./features/contracts/galp-solar-contract-detail/galp-solar-contract-detail').then(
            (m) => m.GalpSolarContractDetail,
          ),
      },
      {
        path: 'contracts/edp',
        canActivate: [edpAccessGuard],
        loadComponent: () =>
          import('./features/contracts/edp-power-gas-contracts/edp-power-gas-contracts').then(
            (m) => m.EdpPowerGasContracts,
          ),
      },
      {
        path: 'contracts/edp/create',
        canActivate: [edpAccessGuard, companyActiveCreateGuard],
        loadComponent: () =>
          import('./features/contracts/edp-power-gas-contract-create/edp-power-gas-contract-create').then(
            (m) => m.EdpPowerGasContractCreate,
          ),
      },
      {
        path: 'contracts/edp/:id',
        canActivate: [edpAccessGuard],
        loadComponent: () =>
          import('./features/contracts/edp-power-gas-contract-detail/edp-power-gas-contract-detail').then(
            (m) => m.EdpPowerGasContractDetail,
          ),
      },
      {
        path: 'contracts/edp-solar',
        canActivate: [edpAccessGuard],
        loadComponent: () =>
          import('./features/contracts/edp-solar-contracts/edp-solar-contracts').then(
            (m) => m.EdpSolarContracts,
          ),
      },
      {
        path: 'contracts/edp-solar/create',
        canActivate: [edpAccessGuard, companyActiveCreateGuard],
        loadComponent: () =>
          import('./features/contracts/edp-solar-contract-create/edp-solar-contract-create').then(
            (m) => m.EdpSolarContractCreate,
          ),
      },
      {
        path: 'contracts/edp-solar/:id',
        canActivate: [edpAccessGuard],
        loadComponent: () =>
          import('./features/contracts/edp-solar-contract-detail/edp-solar-contract-detail').then(
            (m) => m.EdpSolarContractDetail,
          ),
      },
      {
        path: 'contracts/wallbox',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin'],
        },
        loadComponent: () =>
          import('./features/contracts/wallbox-contracts/wallbox-contracts').then(
            (m) => m.WallboxContracts,
          ),
      },
      {
        path: 'contracts/wallbox/create',
        canActivate: [roleIncludesGuard, companyActiveCreateGuard],
        data: {
          allowedRoles: ['Super Admin'],
        },
        loadComponent: () =>
          import('./features/contracts/wallbox-contract-create/wallbox-contract-create').then(
            (m) => m.WallboxContractCreate,
          ),
      },
      {
        path: 'contracts/wallbox/:id',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin'],
        },
        loadComponent: () =>
          import('./features/contracts/wallbox-contract-detail/wallbox-contract-detail').then(
            (m) => m.WallboxContractDetail,
          ),
      },
      {
        path: 'contracts/yes-energy',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Yes Energy'],
        },
        loadComponent: () =>
          import('./features/contracts/yes-energy-contracts/yes-energy-contracts').then(
            (m) => m.YesEnergyContracts,
          ),
      },
      {
        path: 'contracts/yes-energy/create',
        canActivate: [roleIncludesGuard, companyActiveCreateGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Yes Energy'],
        },
        loadComponent: () =>
          import('./features/contracts/yes-energy-contract-create/yes-energy-contract-create').then(
            (m) => m.YesEnergyContractCreate,
          ),
      },
      {
        path: 'contracts/yes-energy/:id',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Yes Energy'],
        },
        loadComponent: () =>
          import('./features/contracts/yes-energy-contract-detail/yes-energy-contract-detail').then(
            (m) => m.YesEnergyContractDetail,
          ),
      },
      {
        path: 'contracts/iberdrola',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Iberdrola'],
        },
        loadComponent: () =>
          import('./features/contracts/iberdrola-contracts/iberdrola-contracts').then(
            (m) => m.IberdrolaContracts,
          ),
      },
      {
        path: 'contracts/iberdrola/create',
        canActivate: [roleIncludesGuard, companyActiveCreateGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Iberdrola'],
        },
        loadComponent: () =>
          import('./features/contracts/iberdrola-contract-create/iberdrola-contract-create').then(
            (m) => m.IberdrolaContractCreate,
          ),
      },
      {
        path: 'contracts/iberdrola/:id',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Iberdrola'],
        },
        loadComponent: () =>
          import('./features/contracts/iberdrola-contract-detail/iberdrola-contract-detail').then(
            (m) => m.IberdrolaContractDetail,
          ),
      },
      {
        path: 'profile',
        loadComponent: () => import('./features/profile/profile').then((m) => m.Profile),
      },
      {
        path: 'contracts/iberdrola-solar',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Iberdrola'],
        },
        loadComponent: () =>
          import('./features/contracts/iberdrola-solar-contracts/iberdrola-solar-contracts').then(
            (m) => m.IberdrolaSolarContracts,
          ),
      },
      {
        path: 'contracts/iberdrola-solar/create',
        canActivate: [roleIncludesGuard, companyActiveCreateGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Iberdrola'],
        },
        loadComponent: () =>
          import('./features/contracts/iberdrola-solar-contract-create/iberdrola-solar-contract-create').then(
            (m) => m.IberdrolaSolarContractCreate,
          ),
      },
      {
        path: 'contracts/iberdrola-solar/:id',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Iberdrola'],
        },
        loadComponent: () =>
          import('./features/contracts/iberdrola-solar-contract-detail/iberdrola-solar-contract-detail').then(
            (m) => m.IberdrolaSolarContractDetail,
          ),
      },
      {
        path: 'contracts/meo-energias',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Meo Energia'],
        },
        loadComponent: () =>
          import('./features/contracts/meo-energias-contracts/meo-energias-contracts').then(
            (m) => m.MeoEnergiasContracts,
          ),
      },
      {
        path: 'contracts/meo-energias/create',
        canActivate: [roleIncludesGuard, companyActiveCreateGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Meo Energia'],
        },
        loadComponent: () =>
          import('./features/contracts/meo-energias-contract-create/meo-energias-contract-create').then(
            (m) => m.MeoEnergiasContractCreate,
          ),
      },
      {
        path: 'contracts/meo-energias/:id',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Meo Energia'],
        },
        loadComponent: () =>
          import('./features/contracts/meo-energias-contract-detail/meo-energias-contract-detail').then(
            (m) => m.MeoEnergiasContractDetail,
          ),
      },
      {
        path: 'contracts/vodafone',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Vodafone'],
        },
        loadComponent: () =>
          import('./features/contracts/vodafone-contracts/vodafone-contracts').then(
            (m) => m.VodafoneContracts,
          ),
      },
      {
        path: 'contracts/vodafone/create',
        canActivate: [roleIncludesGuard, companyActiveCreateGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Vodafone'],
        },
        loadComponent: () =>
          import('./features/contracts/vodafone-contract-create/vodafone-contract-create').then(
            (m) => m.VodafoneContractCreate,
          ),
      },
      {
        path: 'contracts/vodafone/:id',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin', 'DU', 'Vodafone'],
        },
        loadComponent: () =>
          import('./features/contracts/vodafone-contract-detail/vodafone-contract-detail').then(
            (m) => m.VodafoneContractDetail,
          ),
      },
      {
        path: 'profile',
        loadComponent: () => import('./features/profile/profile').then((m) => m.Profile),
      },
      {
        path: 'profile',
        loadComponent: () => import('./features/profile/profile').then((m) => m.Profile),
      },
      {
        path: 'preferences',
        loadComponent: () =>
          import('./features/preferences/preferences').then((m) => m.Preferences),
      },
      {
        path: 'knowledge-base',
        loadComponent: () =>
          import('./features/knowledge-base/knowledge-base-home/knowledge-base-home').then(
            (m) => m.KnowledgeBaseHome,
          ),
      },
      {
        path: 'admin/supply-point-reentry',
        canActivate: [supplyPointReentryGuard],
        loadComponent: () => import('./features/admin/supply-point-reentry/supply-point-reentry').then(m => m.SupplyPointReentry),
      },
      {
        path: 'companies',
        canActivate: [roleIncludesGuard],
        canDeactivate: [(component: import('./features/admin/companies/companies').Companies) => component.canLeaveChargeback()],
        data: {
          allowedRoles: ['Super Admin'],
        },
        loadComponent: () =>
          import('./features/admin/companies/companies').then((m) => m.Companies),
      },
      {
        path: 'system-notice',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin'],
        },
        loadComponent: () =>
          import('./features/admin/system-notice-admin/system-notice-admin').then(
            (m: any) => m.SystemNoticeAdmin ?? m.SystemNoticeAdminComponent,
          ),
      },
      {
        path: 'knowledge-base/folders/:id',
        loadComponent: () =>
          import('./features/knowledge-base/knowledge-folder/knowledge-folder').then(
            (m) => m.KnowledgeFolder,
          ),
      },
      {
        path: 'knowledge-base/articles/:id',
        loadComponent: () =>
          import('./features/knowledge-base/knowledge-article/knowledge-article').then(
            (m) => m.KnowledgeArticle,
          ),
      },
      {
        path: 'knowledge-base/campaigns/:companyId',
        loadComponent: () =>
          import('./features/knowledge-base/knowledge-campaigns/knowledge-campaigns').then(
            (m) => m.KnowledgeCampaigns,
          ),
      },
      {
        path: 'simulator/proposal-preview',
        loadComponent: () =>
          import('./features/simulator/proposal-preview/proposal-preview').then(
            (m) => m.ProposalPreview,
          ),
      },
      {
        path: 'admin/integrations',
        canActivate: [repsolBrokerAccessGuard],
        canActivateChild: [repsolBrokerAccessGuard],
        children: [
          {
            path: '',
            pathMatch: 'full',
            loadComponent: () =>
              import('./features/admin/integrations/integrations').then((m) => m.Integrations),
          },
          {
            path: 'repsol-broker/settings',
            loadComponent: () =>
              import('./features/admin/integrations/repsol-broker/settings/broker-settings').then(
                (m) => m.BrokerSettingsPage,
              ),
          },
          {
            path: 'repsol-broker/history',
            loadComponent: () =>
              import('./features/admin/integrations/repsol-broker/history/broker-history').then(
                (m) => m.BrokerHistory,
              ),
          },
          {
            path: 'repsol-broker',
            loadComponent: () =>
              import('./features/admin/integrations/repsol-broker/repsol-broker').then(
                (m) => m.RepsolBroker,
              ),
          },
        ],
      },
      { path: 'individual-commissions/autos', redirectTo: 'autos/individual', pathMatch: 'full' },
      { path: 'individual-commissions/agreements', redirectTo: 'autos/individual/agreements', pathMatch: 'full' },
      { path: 'admin/individual-commissions', redirectTo: 'autos/individual/access', pathMatch: 'full' },
      {
        path: 'admin/backups',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin'],
        },
        loadComponent: () => import('./features/admin/backups/backups').then((m) => m.Backups),
      },
      {
        path: 'admin/market-regulatory-data',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin'],
        },
        loadComponent: () =>
          import('./features/admin/market-regulatory-data/market-regulatory-data').then(
            (m) => m.MarketRegulatoryData,
          ),
      },
      {
        path: 'admin/omie-averages',
        pathMatch: 'full',
        redirectTo: 'admin/market-regulatory-data',
      },
      {
        path: 'tariffs/create',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin'],
        },
        loadComponent: () =>
          import('./features/simulator/tariff-create/tariff-create').then((m) => m.TariffCreate),
      },
      {
        path: 'tariffs/edit',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin'],
        },
        loadComponent: () =>
          import('./features/simulator/tariff-edit/tariff-edit').then((m) => m.TariffEdit),
      },
      {
        path: 'tariffs/calculation-profiles',
        canActivate: [roleIncludesGuard],
        data: {
          allowedRoles: ['Super Admin'],
        },
        loadComponent: () =>
          import('./features/simulator/calculation-profiles/calculation-profiles').then(
            (m) => m.CalculationProfiles,
          ),
      },
      {
        path: 'simulator',
        loadComponent: () => import('./features/simulator/simulator').then((m) => m.Simulator),
      },
      {
        path: 'invoice-compare',
        loadComponent: () =>
          import('./features/simulator/invoice-compare/invoice-compare').then(
            (m) => m.InvoiceCompare,
          ),
      },
    ],
  },
  {
    path: 'error',
    loadComponent: () => import('./features/not-found/not-found').then((m) => m.NotFound),
  },
  {
    path: '',
    redirectTo: 'home',
    pathMatch: 'full',
  },
  {
    path: '**',
    loadComponent: () => import('./features/not-found/not-found').then((m) => m.NotFound),
  },
];
