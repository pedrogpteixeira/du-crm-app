import { EnterActionDirective } from '../../directives/enter-action.directive';
import { LoadingSkeleton } from '../loading-skeleton/loading-skeleton';
import { contractFilterPayload } from '../../../core/utils/contract-filter-transport';
import { isInvalidContractFilter } from '../../../core/services/contract-filter-state';
import { isMeoRemovedGasField } from '../../../core/utils/meo-electricity';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse, HttpResponse } from '@angular/common/http';
import { ChangeDetectorRef, Component, EventEmitter, Input, OnInit, Output, DestroyRef, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Observable, finalize, skip } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { ContractExportService, ExportTemplate } from '../../../core/services/contract-export';
import { ToastService } from '../../../core/services/toast';
import {
  ContractExportField,
  ContractExportMode,
  ContractExportProvider,
  ContractExportRequest,
} from '../../../core/utils/contract-export';
import { ContractApiFilters } from '../../../core/utils/contract-kanban';

/** Read-only reports reuse the same modal without contacting the contract catalogue
 * or creating contract-provider templates. */
export interface ReportExportAdapter {
  fields: readonly ContractExportField[];
  label: string;
  filename: string;
  export: (fields: string[]) => Observable<HttpResponse<Blob>>;
  getPreference?: () => readonly string[] | undefined;
  setPreference?: (fields: string[]) => void;
}

interface ContractExportFieldGroup {
  label: string;
  fields: ContractExportField[];
}

@Component({
  selector: 'app-contract-export-modal',
  imports: [EnterActionDirective, LoadingSkeleton, CommonModule, FormsModule],
  templateUrl: './contract-export-modal.html',
  styleUrl: './contract-export-modal.scss',
})
export class ContractExportModalComponent implements OnInit {
  @Input() provider!: ContractExportProvider;
  @Input({ required: true }) supplierLabel = '';
  @Input() manualSelectedIds: readonly string[] = [];
  @Input() filteredTotal = 0;
  @Input() filters: ContractApiFilters = {};
  @Input() initialMode: ContractExportMode = 'filtered';
  @Input() report?: ReportExportAdapter;

  @Output() readonly close = new EventEmitter<void>();
  @Output() readonly exported = new EventEmitter<void>();
  @Output() readonly invalidFilters = new EventEmitter<unknown>();

  private readonly exportService = inject(ContractExportService);
  private readonly toast = inject(ToastService);
  private readonly destroyRef = inject(DestroyRef);

  fields: ContractExportField[] = [];
  selectedFieldKeys = new Set<string>();
  exportMode: ContractExportMode = 'filtered';
  searchTerm = '';

  isLoadingFields = true;
  isExporting = false;
  fieldsError = '';
  exportError = '';

  private readonly changeDetector = inject(ChangeDetectorRef);
  templates: ExportTemplate[] = [];
  activeTemplate?: ExportTemplate;
  templateAction: 'create' | 'update' | 'delete' | null = null;
  templateName = '';
  templateError = '';
  loadingTemplates = false;
  savingTemplate = false;
  private manualFields?: Set<string>;

  draggingKey: string | null = null;
  dropIndex: number | null = null;

  // Set preserves insertion order. Use the same sequence for templates and Excel.
  get orderedFields(): ContractExportField[] {
    const catalogue = new Map(this.fields.map(field => [field.key, field]));
    return Array.from(this.selectedFieldKeys, key => catalogue.get(key))
      .filter((field): field is ContractExportField => !!field);
  }

  moveColumn(from: number, to: number): void {
    const keys = [...this.selectedFieldKeys];
    if (this.isExporting || this.savingTemplate || from === to ||
        from < 0 || from >= keys.length || to < 0 || to >= keys.length) return;
    const [key] = keys.splice(from, 1);
    keys.splice(to, 0, key);
    this.selectedFieldKeys = new Set(keys);
  }

  startColumnDrag(event: DragEvent, key: string): void {
    if (!event.dataTransfer || this.isExporting || this.savingTemplate) return;
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', key);
    this.draggingKey = key;
  }

  overColumn(event: DragEvent, index: number): void {
    if (!this.draggingKey) return;
    event.preventDefault();
    this.dropIndex = index;
  }

  dropColumn(event: DragEvent, index: number): void {
    event.preventDefault();
    if (this.draggingKey) this.moveColumn([...this.selectedFieldKeys].indexOf(this.draggingKey), index);
    this.endColumnDrag();
  }

  endColumnDrag(): void {
    this.draggingKey = null;
    this.dropIndex = null;
  }

  get templateChanged(): boolean {
    const keys = this.activeTemplate?.fields;
    if (!keys) return false;
    const selected = [...this.selectedFieldKeys];
    return keys.length !== selected.length || keys.some((key, index) => selected[index] !== key);
  }

  private visibleTemplate(item: ExportTemplate): ExportTemplate {
    const allowed = new Set(this.fields.map(f => f.key));
    const fields = item.fields.filter(key => allowed.has(key));
    return { ...item, fields, unavailableCount: item.unavailableCount + item.fields.length - fields.length };
  }

  loadTemplates(): void {
    this.loadingTemplates = true;
    this.cancelTemplate();
    this.activeTemplate = undefined;
    this.manualFields = undefined;
    this.templates = [];
    this.exportService.getTemplates(this.provider).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        this.loadingTemplates = false;
        this.changeDetector.markForCheck();
      }),
    ).subscribe({
      next: items => {
        this.templates = items.map(t => this.visibleTemplate(t)).sort((a, b) => a.name.localeCompare(b.name, 'pt'));
      },
      error: () => this.templateError = 'Não foi possível carregar os modelos. Pode continuar com a seleção manual.',
    });
  }

  selectTemplate(id: string): void {
    const item = this.templates.find(t => t.id === id);
    if (!this.activeTemplate) this.manualFields = new Set(this.selectedFieldKeys);
    this.activeTemplate = item;
    this.selectedFieldKeys = new Set(item?.fields ?? this.manualFields);
    this.searchTerm = '';
    this.exportError = '';
    this.cancelTemplate();
  }

  editTemplate(action: 'create' | 'update' | 'delete'): void {
    this.templateAction = action;
    this.templateName = action === 'create' ? '' : this.activeTemplate?.name ?? '';
    this.templateError = '';
  }

  cancelTemplate(): void {
    this.templateAction = null;
    this.templateError = '';
    this.templateName = '';
  }

  confirmTemplate(): void {
    const action = this.templateAction;
    const current = this.activeTemplate;
    if (!action || this.savingTemplate || this.isExporting || (action !== 'create' && !current)) return;
    if (action !== 'delete' && (!this.templateName.trim() || !this.selectedFieldCount)) return;
    const fields = this.orderedFields.map(field => field.key);
    const request: Observable<ExportTemplate | void> = action === 'delete'
      ? this.exportService.deleteTemplate(this.provider, current!)
      : this.exportService.saveTemplate(this.provider, this.templateName.trim(), fields, action === 'update' ? current : undefined);
    this.savingTemplate = true;
    this.templateError = '';
    request.pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => {
        this.savingTemplate = false;
        this.changeDetector.markForCheck();
      }),
    ).subscribe({
      next: saved => {
        if (saved) {
          if (!current) this.manualFields = new Set(fields);
          this.activeTemplate = this.visibleTemplate(saved);
          this.templates = [...this.templates.filter(t => t.id !== saved.id), this.activeTemplate]
            .sort((a, b) => a.name.localeCompare(b.name, 'pt'));
        } else {
          this.templates = this.templates.filter(t => t.id !== current?.id);
          this.activeTemplate = undefined;
          this.manualFields = undefined;
        }
        this.cancelTemplate();
        this.toast.success(saved ? 'Modelo guardado.' : 'Modelo eliminado.');
      },
      error: (error: HttpErrorResponse) => {
        this.templateError = error.error?.message || 'Não foi possível concluir a operação.';
      },
    });
  }

  ngOnInit(): void {
    this.exportService.session$.pipe(skip(1), takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.fields = [];
        this.selectedFieldKeys = new Set<string>();
        this.close.emit();
      });
    this.exportMode = this.report ? 'filtered' : this.resolveInitialMode();
    this.loadFields();
  }

  get selectedFieldCount(): number {
    return this.selectedFieldKeys.size;
  }

  get selectedContractCount(): number {
    return this.exportMode === 'selected' ? this.manualSelectedIds.length : this.filteredTotal;
  }

  get canExport(): boolean {
    if (this.isLoadingFields || this.isExporting || this.savingTemplate || this.templateAction || !this.selectedFieldKeys.size) {
      return false;
    }

    if (this.exportMode === 'selected') {
      return this.manualSelectedIds.length > 0;
    }

    return this.filteredTotal > 0;
  }

  get fieldGroups(): ContractExportFieldGroup[] {
    const query = this.normalizeText(this.searchTerm);
    const visibleFields = query
      ? this.fields.filter((field) =>
          this.normalizeText(`${field.label} ${field.key}`).includes(query),
        )
      : this.fields;
    const groups = new Map<string, ContractExportField[]>();

    visibleFields.forEach((field) => {
      const group = this.getFieldGroup(field);
      const current = groups.get(group) ?? [];
      current.push(field);
      groups.set(group, current);
    });

    return Array.from(groups.entries()).map(([label, fields]) => ({ label, fields }));
  }

  get allFieldsSelected(): boolean {
    return Boolean(this.fields.length) && this.fields.every((field) => this.selectedFieldKeys.has(field.key));
  }

  loadFields(): void {
    this.isLoadingFields = true;
    this.fieldsError = '';
    if (this.report) {
      this.fields = this.report.fields.map(field => ({...field}));
      const allowed = new Set(this.fields.map(field => field.key));
      const saved = this.report.getPreference?.()?.filter(key => allowed.has(key));
      this.selectedFieldKeys = new Set(saved?.length ? saved : allowed);
      this.isLoadingFields = false;
      if (!this.fields.length) this.fieldsError = 'Não existem campos disponíveis para exportação.';
      return;
    }

    this.exportService
      .getFields(this.provider)
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => { this.isLoadingFields = false; this.changeDetector.markForCheck(); }))
      .subscribe({
        next: (response) => {
          this.fields = (response.fields ?? []).filter(field => this.provider !== 'meo-energias' || !isMeoRemovedGasField(field.key));
          this.applyInitialFieldSelection();
          if (this.fields.length) this.loadTemplates();

          if (!this.fields.length) {
            this.fieldsError = 'Não existem campos disponíveis para exportação.';
          }
        },
        error: () => {
          this.fields = [];
          this.selectedFieldKeys.clear();
          this.fieldsError = 'Não foi possível carregar os campos disponíveis para exportação.';
        },
      });
  }

  setExportMode(mode: ContractExportMode): void {
    if (mode === 'selected' && !this.manualSelectedIds.length) {
      return;
    }

    if (mode === 'filtered' && this.filteredTotal <= 0) {
      return;
    }

    this.exportMode = mode;
    this.exportError = '';
  }

  toggleField(field: ContractExportField, event: Event): void {
    const target = event.target;

    if (!(target instanceof HTMLInputElement)) {
      return;
    }

    if (target.checked) {
      this.selectedFieldKeys.add(field.key);
    } else {
      this.selectedFieldKeys.delete(field.key);
    }

    this.selectedFieldKeys = new Set(this.selectedFieldKeys);
    this.exportError = '';
  }

  selectAllFields(): void {
    this.selectedFieldKeys = new Set([...this.selectedFieldKeys, ...this.fields.map(field => field.key)]);
  }

  clearFieldSelection(): void {
    this.selectedFieldKeys = new Set<string>();
  }

  closeModal(): void {
    if (!this.isExporting && !this.savingTemplate) {
      this.close.emit();
    }
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closeModal();
    }
  }

  export(): void {
    if (!this.canExport) {
      return;
    }

    const fields = this.orderedFields.map(field => field.key);

    const payload: ContractExportRequest =
      this.exportMode === 'selected'
        ? {
            mode: 'selected',
            ids: [...this.manualSelectedIds],
            fields,
          }
        : {
            mode: 'filtered',
            filters: contractFilterPayload(this.filters),
            fields,
          };

    this.isExporting = true;
    this.exportError = '';

    const request = this.report ? this.report.export(fields) : this.exportService.exportContracts(this.provider, payload);
    request.pipe(takeUntilDestroyed(this.destroyRef), finalize(() => { this.isExporting = false; this.changeDetector.markForCheck(); }))
      .subscribe({
        next: (response) => {
          const fallback = this.report?.filename ?? `contratos-${this.provider}-${this.todayForFilename()}.xlsx`;
          const filename = this.extractFilename(response.headers.get('Content-Disposition')) ?? fallback;

          if (!response.body?.size) {
            this.exportError = 'O ficheiro exportado não foi recebido.';
            return;
          }

          this.downloadBlob(response.body, filename);
          if (this.report) this.report.setPreference?.(fields);
          else this.exportService.setFieldPreference(this.provider, fields);
          this.toast.success('Exportação concluída com sucesso.');
          this.exported.emit();
        },
        error: (error: HttpErrorResponse) => {
          void this.handleExportError(error);
        },
      });
  }

  private resolveInitialMode(): ContractExportMode {
    if (this.initialMode === 'selected' && this.manualSelectedIds.length) {
      return 'selected';
    }

    return 'filtered';
  }

  private applyInitialFieldSelection(): void {
    const available = new Set(this.fields.map((field) => field.key));
    const preference = this.exportService
      .getFieldPreference(this.provider)
      ?.filter((key) => available.has(key));

    if (preference?.length) {
      this.selectedFieldKeys = new Set(preference);
      return;
    }

    const defaults: string[] = [];
    const addIfAvailable = (key: string): void => {
      if (available.has(key) && !defaults.includes(key)) {
        defaults.push(key);
      }
    };

    if (available.has('domainId')) {
      addIfAvailable('domainId');
    } else {
      addIfAvailable('id');
    }

    addIfAvailable('nomeClienteEmpresa');
    addIfAvailable('nif');
    addIfAvailable('estado');
    addIfAvailable('nomeRegistoCE');

    if (available.has('dataAssinatura')) {
      addIfAvailable('dataAssinatura');
    } else {
      addIfAvailable('dataContrato');
    }

    this.selectedFieldKeys = new Set(defaults.length ? [...available].filter(key => defaults.includes(key)) : [...available].slice(0, 6));
  }

  private getFieldGroup(field: ContractExportField): string {
    const key = field.key.toLocaleLowerCase('pt');
    const label = field.label.toLocaleLowerCase('pt');
    const text = `${key} ${label}`;

    if (/data|date|estado|status|created|updated|agendamento|assinatura|ativacao|baixa/.test(text)) {
      return 'Datas e estados';
    }

    if (/instala|painel|bateria|microinvers|wallbox|desloca|balanceamento/.test(text)) {
      return 'Instalação';
    }

    if (/cpe|cui|pot[eê]ncia|escalao|escal[aã]o|ciclo|tens[aã]o|tarifa|energia|g[aá]s|luz/.test(text)) {
      return 'Energia e características técnicas';
    }

    if (/campanha|registo|comercial|contrata|produto|segmento|fornecedor|provider|company/.test(text)) {
      return 'Contrato e comercializadora';
    }

    if (/nif|cliente|empresa|email|telefone|morada|iban|nib|cae|crc|cart[aã]o|nome/.test(text)) {
      return 'Identificação e cliente';
    }

    if (/d[eé]bito|fatura|sva|pagamento|qualidade|observa/.test(text)) {
      return 'Dados comerciais';
    }

    return 'Outros campos';
  }

  private normalizeText(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLocaleLowerCase('pt');
  }

  private extractFilename(contentDisposition: string | null): string | null {
    if (!contentDisposition) {
      return null;
    }

    const utfMatch = /filename\*=UTF-8''([^;]+)/i.exec(contentDisposition);
    if (utfMatch?.[1]) {
      return decodeURIComponent(utfMatch[1].replace(/["']/g, '').trim());
    }

    const match = /filename="?([^";]+)"?/i.exec(contentDisposition);
    return match?.[1]?.trim() ?? null;
  }

  private downloadBlob(blob: Blob, filename: string): void {
    const url = window.URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();

    window.setTimeout(() => window.URL.revokeObjectURL(url), 0);
  }

  private todayForFilename(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private async handleExportError(error: HttpErrorResponse): Promise<void> {
    let body = error.error;
    if (body instanceof Blob) {
      try { body = JSON.parse(await body.text()); } catch { /* retain original error */ }
    }
    if (isInvalidContractFilter({ status: error.status, error: body })) {
      this.exportError = 'A API rejeitou os filtros. Reveja a configuração e volte a aplicar.';
      this.invalidFilters.emit({ status: error.status, error: body });
      this.changeDetector.markForCheck();
      return;
    }
    this.exportError = await this.resolveExportError(error);
    this.changeDetector.markForCheck();
  }

  private async resolveExportError(error: HttpErrorResponse): Promise<string> {
    if (error.status === 413) {
      return this.report ? 'A exportação excede o limite de 50 000 pontos. Aplique filtros mais restritos.' : 'A exportação excede o limite de 50 000 contratos. Aplique filtros mais restritos.';
    }

    const backendMessage = await this.extractBlobErrorMessage(error.error);
    if (backendMessage) {
      return backendMessage;
    }

    if (error.status === 0) {
      return 'Não foi possível comunicar com a API para preparar a exportação.';
    }

    if (error.status === 401 || error.status === 403) {
      return this.report ? 'Não tem permissão para exportar estes resultados.' : 'Não tem permissão para exportar estes contratos.';
    }

    if (error.status === 400) {
      return 'Os filtros ou campos selecionados não são válidos para esta exportação.';
    }

    return 'Não foi possível gerar o ficheiro Excel. Tente novamente.';
  }

  private async extractBlobErrorMessage(value: unknown): Promise<string | null> {
    if (!(value instanceof Blob)) {
      if (value && typeof value === 'object' && 'message' in value) {
        const message = (value as { message?: unknown }).message;
        return typeof message === 'string' && message.trim() ? message.trim() : null;
      }

      return null;
    }

    try {
      const text = await value.text();
      if (!text.trim()) {
        return null;
      }

      try {
        const parsed = JSON.parse(text) as { message?: unknown };
        return typeof parsed.message === 'string' && parsed.message.trim()
          ? parsed.message.trim()
          : null;
      } catch {
        return text.trim();
      }
    } catch {
      return null;
    }
  }
}
