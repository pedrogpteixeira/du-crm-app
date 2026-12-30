import { EnterActionDirective } from '../../../shared/directives/enter-action.directive';
import { AutoFilterEditor, AutoFilterField, resetAutoFilterFields, normalizeFilterSearch } from '../auto-filter-editor/auto-filter-editor';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  AUTO_COLUMNS_BY_PROVIDER,
  AutoItem,
  AutoMovementType,
  AutoProvider,
  solarCalculationStatusLabel,
} from '../../../core/services/auto';
import {
  AutoItemFilters,
  cloneAutoItemFilters,
  countActiveAutoItemFilters,
  createEmptyAutoItemFilters,
} from '../auto-items-selection';

interface FilterOption {
  value: string;
  label: string;
}

type FilterKey = keyof AutoItemFilters;
type MultiSelectFilterKey =
  | 'states'
  | 'registrationNames'
  | 'campaigns'
  | 'tipoSegmentos'
  | 'productTypes'
  | 'movementTypes'
  | 'calculationStatuses'
  | 'powerValues';

@Component({
  selector: 'app-auto-items-filters',
  imports: [EnterActionDirective, AutoFilterEditor, AutoFilterField, CommonModule, FormsModule],
  templateUrl: './auto-items-filters.html',
  styleUrl: './auto-items-filters.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AutoItemsFilters implements OnChanges {
  @Input({ required: true }) provider!: AutoProvider;
  @Input() items: readonly AutoItem[] = [];
  @Input() disabled = false;
  @Input() label = 'Filtros';
  @Input() appliedFilters: AutoItemFilters = createEmptyAutoItemFilters();

  @Output() filtersApplied = new EventEmitter<AutoItemFilters>();

  readonly emptyFilters = createEmptyAutoItemFilters();
  optionSearch: Record<string, string> = {};
  showPanel = false;
  draftFilters = createEmptyAutoItemFilters();

  registrationNameOptions: FilterOption[] = [];
  campaignOptions: FilterOption[] = [];
  stateOptions: FilterOption[] = [];
  segmentOptions: FilterOption[] = [];
  productTypeOptions: FilterOption[] = [];
  calculationStatusOptions: FilterOption[] = [];
  powerOptions: FilterOption[] = [];

  hasRegistrationName = false;
  hasCampaign = false;
  hasState = false;
  hasSegment = false;
  hasProductType = false;
  hasCalculationStatus = false;
  hasDirectDebit = false;
  hasElectronicInvoice = false;
  hasSva = false;
  hasPel = false;
  hasPelPlus = false;
  hasMgi = false;
  hasPower = false;
  hasPreviousSettled = false;
  hasSignatureDate = false;

  private readonly allMovementOptions: ReadonlyArray<{
    value: AutoMovementType;
    label: string;
  }> = [
    { value: 'payment', label: 'Pagamento' },
    { value: 'refund', label: 'Retorno' },
    { value: 'zero', label: 'Sem movimento' },
  ];

  get movementOptions() {
    return this.provider === 'vodafone' ? this.allMovementOptions.filter(option => option.value !== 'refund') : this.allMovementOptions;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['provider'] || changes['appliedFilters']) this.optionSearch = {};
    if (changes['appliedFilters']) {
      this.draftFilters = cloneAutoItemFilters(this.appliedFilters);
    if (this.provider === 'meo-energias') this.draftFilters.productTypes = this.draftFilters.productTypes.filter(product => product === 'Luz');
    }

    if (changes['items'] || changes['provider']) {
      this.rebuildOptions();
    }
  }

  get activeFilterCount(): number {
    return countActiveAutoItemFilters(this.appliedFilters);
  }

  togglePanel(): void {
    if (this.disabled) {
      return;
    }

    this.optionSearch = {};
    this.showPanel = !this.showPanel;
    if (this.showPanel) {
      this.draftFilters = cloneAutoItemFilters(this.appliedFilters);
    if (this.provider === 'meo-energias') this.draftFilters.productTypes = this.draftFilters.productTypes.filter(product => product === 'Luz');
    }
  }

  closePanel(): void {
    this.optionSearch = {};
    this.showPanel = false;
    this.draftFilters = cloneAutoItemFilters(this.appliedFilters);
    if (this.provider === 'meo-energias') this.draftFilters.productTypes = this.draftFilters.productTypes.filter(product => product === 'Luz');
  }

  apply(): void {
    if (this.disabled) {
      return;
    }

    const normalized = this.normalizeDraftFilters();
    this.draftFilters = cloneAutoItemFilters(normalized);
    this.filtersApplied.emit(normalized);
    this.showPanel = false;
  }

  clearDraft(): void {
    if (this.disabled) return;
    this.draftFilters = createEmptyAutoItemFilters();
    this.optionSearch = {};
  }

  removeDraft(keys: readonly string[]): void {
    if (this.disabled) return;
    this.draftFilters = resetAutoFilterFields(this.draftFilters, this.emptyFilters, keys);
    for (const key of keys) delete this.optionSearch[key];
  }

  filteredOptions<T extends FilterOption>(options: readonly T[], search = ''): readonly T[] {
    const term = normalizeFilterSearch(search);
    return term ? options.filter(option => normalizeFilterSearch(option.label + ' ' + option.value).includes(term)) : options;
  }

  clear(): void {
    if (this.disabled) {
      return;
    }

    const empty = createEmptyAutoItemFilters();
    this.draftFilters = cloneAutoItemFilters(empty);
    this.filtersApplied.emit(empty);
    this.showPanel = false;
  }

  removeFilter(key: FilterKey): void {
    if (this.disabled) {
      return;
    }

    const next = cloneAutoItemFilters(this.appliedFilters);
    this.clearFilterKey(next, key);
    this.draftFilters = cloneAutoItemFilters(next);
    this.filtersApplied.emit(next);
  }

  removeFilters(keys: FilterKey[]): void {
    if (this.disabled) {
      return;
    }

    const next = cloneAutoItemFilters(this.appliedFilters);
    for (const key of keys) {
      this.clearFilterKey(next, key);
    }

    this.draftFilters = cloneAutoItemFilters(next);
    this.filtersApplied.emit(next);
  }

  trackOption(_: number, option: FilterOption): string {
    return option.value;
  }

  isMultiValueSelected(key: MultiSelectFilterKey, value: string): boolean {
    return (this.draftFilters[key] as readonly string[]).includes(value);
  }

  toggleMultiValue(key: MultiSelectFilterKey, value: string, checked: boolean): void {
    const nextValues = new Set(this.draftFilters[key] as readonly string[]);

    if (checked) {
      nextValues.add(value);
    } else {
      nextValues.delete(value);
    }

    this.assignMultiValues(key, Array.from(nextValues));
  }

  clearDraftMultiFilter(key: MultiSelectFilterKey): void {
    this.assignMultiValues(key, []);
  }

  getMultiSelectLabel(key: MultiSelectFilterKey): string {
    const values = this.draftFilters[key] as readonly string[];

    if (values.length === 0) {
      return 'Todos';
    }

    if (values.length === 1) {
      return values[0];
    }

    return `${values.length} selecionados`;
  }

  private assignMultiValues(key: MultiSelectFilterKey, values: string[]): void {
    switch (key) {
      case 'states':
        this.draftFilters.states = values;
        break;
      case 'registrationNames':
        this.draftFilters.registrationNames = values;
        break;
      case 'campaigns':
        this.draftFilters.campaigns = values;
        break;
      case 'tipoSegmentos':
        this.draftFilters.tipoSegmentos = values;
        break;
      case 'productTypes':
        this.draftFilters.productTypes = values;
        break;
      case 'movementTypes':
        this.draftFilters.movementTypes = values as AutoMovementType[];
        break;
      case 'calculationStatuses':
        this.draftFilters.calculationStatuses = values;
        break;
      case 'powerValues':
        this.draftFilters.powerValues = values;
        break;
    }
  }

  private clearFilterKey(filters: AutoItemFilters, key: FilterKey): void {
    switch (key) {
      case 'search':
      case 'signatureDateFrom':
      case 'signatureDateTo':
        filters[key] = '';
        break;
      case 'commissionMin':
      case 'commissionMax':
      case 'previousSettledMin':
      case 'previousSettledMax':
        filters[key] = null;
        break;
      case 'directDebit':
      case 'electronicInvoice':
      case 'sva':
      case 'pel':
      case 'pelPlus':
      case 'mgi':
      case 'refundOutsideChargeback':
        filters[key] = 'all';
        break;
      default:
        (filters[key] as unknown[]) = [];
    }
  }

  private rebuildOptions(): void {
    const columns = new Set(AUTO_COLUMNS_BY_PROVIDER[this.provider] ?? []);
    this.registrationNameOptions = this.buildStringOptions(
      this.items.map((item) => item.registrationName),
      this.appliedFilters.registrationNames,
    );
    this.campaignOptions = this.buildStringOptions(
      this.items.map((item) => item.campaign),
      this.appliedFilters.campaigns,
    );
    this.stateOptions = this.buildStringOptions(
      this.items.map((item) => item.state),
      this.appliedFilters.states,
    );
    this.segmentOptions = this.buildStringOptions(
      this.items.map((item) => item.tipoSegmento),
      this.appliedFilters.tipoSegmentos,
    );
    this.productTypeOptions = this.buildStringOptions(
      this.provider === 'meo-energias' ? ['Luz'] : this.items.map((item) => item.tipoProduto),
      this.provider === 'meo-energias' ? [] : this.appliedFilters.productTypes,
    );
    this.calculationStatusOptions = this.buildStringOptions(
      this.items.map((item) => item.calculationStatus),
      this.appliedFilters.calculationStatuses,
    );
    this.calculationStatusOptions = this.calculationStatusOptions.map(option => ({ ...option, label: solarCalculationStatusLabel(option.value) ?? (option.value === 'missing-contract-commission' ? 'Comissão Comercial não definida no contrato Vodafone.' : option.label) }));
    this.powerOptions = this.buildStringOptions(
      this.items.map((item) => String(item.power ?? '').trim()),
      this.appliedFilters.powerValues,
    );

    this.hasRegistrationName = columns.has('registrationName') && this.registrationNameOptions.length > 0;
    this.hasCampaign = columns.has('campaign') && this.campaignOptions.length > 0;
    this.hasState = columns.has('state') && this.stateOptions.length > 0;
    this.hasSegment = columns.has('tipoSegmento') && this.segmentOptions.length > 0;
    this.hasProductType = this.productTypeOptions.length > 0;
    this.hasCalculationStatus = this.calculationStatusOptions.length > 0;
    this.hasDirectDebit = columns.has('directDebit') && this.items.some((item) => item.directDebit !== undefined);
    this.hasElectronicInvoice = columns.has('electronicInvoice') && this.items.some((item) => item.electronicInvoice !== undefined);
    this.hasSva = columns.has('sva') && this.items.some((item) => item.sva !== undefined && item.sva !== null);
    this.hasPel = columns.has('PEL') && this.items.some((item) => item.PEL !== undefined);
    this.hasPelPlus = columns.has('PELPlus') && this.items.some((item) => item.PELPlus !== undefined);
    this.hasMgi = columns.has('MGI') && this.items.some((item) => item.MGI !== undefined);
    this.hasPower = columns.has('power') && this.powerOptions.length > 0;
    this.hasPreviousSettled = this.items.some((item) => item.previousSettledAmount !== undefined);
    this.hasSignatureDate = columns.has('signatureDate') && this.items.some((item) => Boolean(item.signatureDate));
  }

  private buildStringOptions(
    values: readonly (string | null | undefined)[],
    selected: readonly string[] = [],
  ): FilterOption[] {
    return Array.from(
      new Set(
        [...values, ...selected]
          .map((value) => String(value ?? '').trim())
          .filter(Boolean),
      ),
    )
      .sort((a, b) => a.localeCompare(b, 'pt-PT', { numeric: true }))
      .map((value) => ({ value, label: value }));
  }

  private normalizeDraftFilters(): AutoItemFilters {
    const next = cloneAutoItemFilters(this.draftFilters);
    next.search = next.search.trim();
    next.commissionMin = this.normalizeNumber(next.commissionMin);
    next.commissionMax = this.normalizeNumber(next.commissionMax);
    next.previousSettledMin = this.normalizeNumber(next.previousSettledMin);
    next.previousSettledMax = this.normalizeNumber(next.previousSettledMax);
    return next;
  }

  private normalizeNumber(value: number | null): number | null {
    if (value === null || value === undefined || value === ('' as unknown as number)) {
      return null;
    }

    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : null;
  }
}
