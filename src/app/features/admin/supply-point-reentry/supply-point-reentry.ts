import { canonicalContractState } from '../../../core/config/canonical-contract-state';
import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, map, of, switchMap } from 'rxjs';
import { defaultReentryFilters, ReentryCompany, ReentryFilters, ReentryResponse, ReentryRow, SupplyPointReentryService } from '../../../core/services/supply-point-reentry';
import { getContractStatusColor } from '../../../core/config/contract-status-colors';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton/loading-skeleton';

import { Auth } from '../../../core/services/auth';
import { ContractCatalogueFiltersComponent } from '../../../shared/components/contract-catalogue-filters/contract-catalogue-filters';
import { ContractFilterSummaryComponent } from '../../../shared/components/contract-filter-summary/contract-filter-summary';
import { ContractTableSettings } from '../../../shared/components/contract-table-settings/contract-table-settings';
import { ContractExportModalComponent, ReportExportAdapter } from '../../../shared/components/contract-export-modal/contract-export-modal';
import type { ContractApiFilters } from '../../../core/utils/contract-kanban';
import type { ContractTableSort } from '../../../core/utils/contract-table';
import type { ContractTableField } from '../../../core/models/contract-table.model';
import type { FilterEditorFocusRequest } from '../../../core/utils/contract-filter-presentation';
import type { ContractExportField } from '../../../core/utils/contract-export';
import { ReentryFilterState, REENTRY_QUICK_KEYS } from './reentry-filter-state';

export const REENTRY_EXPORT_FIELDS: ContractExportField[] = [
  ['companyName','Comercializadora','string'], ['type','Tipo de ponto','string'],
  ['identifier','CPE / CUI','string'], ['clientName','Cliente / Empresa','string'],
  ['nif','NIF','string'], ['status','Estado do contrato','string'], ['team','Equipa','string'],
  ['registrationCode','Código Registo CE','string'], ['referenceDate','Data de referência','date'],
  ['source','Origem da referência','string'], ['requiredDays','Prazo (dias)','number'],
  ['eligibleAt','Elegível desde','date'], ['daysSinceEligible','Dias desde elegibilidade','number'],
  ['companyActive','Estado da comercializadora','string'], ['contractId','ID do contrato','string'],
].map(([key,label,type]) => ({key,label,type}));

interface ReentryRequest {
  filters: ReentryFilters;
  page: number;
  pageSize: number;
}

@Component({
  selector: 'app-supply-point-reentry',
  imports: [CommonModule, FormsModule, RouterLink, LoadingSkeleton, ContractCatalogueFiltersComponent, ContractFilterSummaryComponent, ContractTableSettings, ContractExportModalComponent],
  templateUrl: './supply-point-reentry.html',
  styleUrl: './supply-point-reentry.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplyPointReentry implements OnInit {
  private readonly service = inject(SupplyPointReentryService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly requests = new Subject<ReentryRequest>();
  readonly response = signal<ReentryResponse | null>(null);
  readonly companies = signal<ReentryCompany[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  private readonly userId = inject(Auth, {optional:true})?.getCurrentUser()?.id ?? '';
  readonly filterState = new ReentryFilterState(this.userId);
  readonly quickKeys = REENTRY_QUICK_KEYS;
  readonly filtersOpen = signal(false);
  readonly exportReport = signal<ReportExportAdapter | null>(null);
  readonly canExport = computed(() => !this.loading() && !this.exportReport() && (this.response()?.total ?? 0) > 0);
  readonly defaultSort: ContractTableSort = {orderBy:'eligibleAt', order:'desc'};
  readonly sortValue = signal<ContractTableSort>({...this.defaultSort});
  readonly sortFields: ContractTableField[] = [{key:'eligibleAt', label:'Elegível desde', type:'date', source:'summary',
    group:'Elegibilidade', defaultVisible:true, filterable:false, sortable:true}];
  focusRequest?: FilterEditorFocusRequest;
  readonly page = signal(1);
  readonly pageSize = signal(25);
  readonly totalPages = computed(() => Math.max(1, Math.ceil((this.response()?.total ?? 0) / this.pageSize())));
  readonly firstRow = computed(() => this.response()?.total ? (this.page() - 1) * this.pageSize() + 1 : 0);
  readonly lastRow = computed(() => Math.min(this.page() * this.pageSize(), this.response()?.total ?? 0));
  readonly pageSizes = [25, 50, 100];
  readonly statusColor = getContractStatusColor;
  readonly canonicalState = canonicalContractState;
  applied = defaultReentryFilters();
  get activeFilterCount() { return this.filterState.snapshot.applied.length; }

  ngOnInit(): void {
    this.requests.pipe(
      switchMap(request => this.service.list(request.filters, request.page, request.pageSize).pipe(
        map(data => ({ data, error: '' })),
        catchError(() => of({ data: null, error: 'Não foi possível consultar os pontos de fornecimento. Tenta novamente.' })),
      )),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(result => {
      if (result.data) {
        this.companies.set(result.data.companies);
        this.filterState.setCompanies(result.data.companies);
        // A refresh may shrink the result set while viewing a later page.
        const lastPage = Math.max(1, Math.ceil(result.data.total / this.pageSize()));
        if (this.page() > lastPage) {
          this.load(lastPage);
          return;
        }
      }
      this.response.set(result.data);
      this.error.set(result.error);
      this.loading.set(false);
    });
    this.load(1);
  }

  toggleFilters(): void {
    if (this.filtersOpen()) this.closeFilters();
    else this.editFilter('');
  }
  editFilter(key: string): void {
    if (!this.filtersOpen()) this.filterState.restoreAppliedDraft();
    this.focusRequest = {key};
    this.filtersOpen.set(true);
  }
  closeFilters(): void {
    this.filterState.restoreAppliedDraft();
    this.filtersOpen.set(false);
  }
  applyFilters(filters: ContractApiFilters): void {
    // The local editor emits only allow-listed, validated report fields.
    this.applied = {...defaultReentryFilters(), ...filters, order: this.applied.order} as ReentryFilters;
    this.load(1);
  }
  changeSort(sort: ContractTableSort): void {
    if (sort.orderBy !== 'eligibleAt') return;
    this.sortValue.set({...sort});
    this.applied = {...this.applied, order: sort.order === 'asc' ? 'oldest' : 'newest'};
    this.load(1);
  }
  refresh(): void { this.load(this.page()); }
  changePageSize(size: number): void { this.pageSize.set(size); this.load(1); }
  changePage(page: number): void {
    if (!this.loading() && page >= 1 && page <= this.totalPages()) this.load(page);
  }
  openExport(): void {
    if (!this.canExport()) return;
    const applied = structuredClone(this.applied);
    const key = 'crm:reentry-export-fields:v1:' + encodeURIComponent(this.userId);
    this.exportReport.set({
      fields: REENTRY_EXPORT_FIELDS, label: 'pontos elegíveis', filename: 'reentrada-cpe-cui.xlsx',
      export: fields => this.service.exportExcel(applied, fields),
      getPreference: () => {
        if (!this.userId) return undefined;
        try {
          const saved: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
          return Array.isArray(saved) ? saved.filter((v): v is string => typeof v === 'string') : undefined;
        } catch { return undefined; }
      },
      setPreference: fields => {
        if (this.userId) try { localStorage.setItem(key, JSON.stringify(fields)); } catch {}
      },
    });
  }
  closeExport(): void { this.exportReport.set(null); }

  rowKey(row: ReentryRow): string { return JSON.stringify([row.provider, row.companyId, row.type, row.identifier]); }

  private load(page: number): void {
    this.page.set(page);
    this.loading.set(true);
    this.error.set('');
    this.requests.next({ filters: { ...this.applied }, page, pageSize: this.pageSize() });
  }
}
