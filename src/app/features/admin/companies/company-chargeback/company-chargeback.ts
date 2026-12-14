import { LoadingSkeleton } from '../../../../shared/components/loading-skeleton/loading-skeleton';
import { CommonModule } from '@angular/common';
import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  EventEmitter,
  HostListener,
  Input,
  OnInit,
  Output,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';

import type {
  ChargebackFieldValue,
  ChargebackRule,
  CompanyChargebackConfig,
} from '../../../../core/models/chargeback.model';
import { Auth } from '../../../../core/services/auth';
import { Company, CompanyService } from '../../../../core/services/company';
import { ToastService } from '../../../../core/services/toast';
import {
  chargebackPatch,
  MAX_CHARGEBACK_RULES,
  validChargebackDays,
  validateChargebackRule,
  type EditableChargebackRule,
} from './chargeback-editor.utils';

@Component({
  selector: 'app-company-chargeback',
  imports: [LoadingSkeleton, CommonModule, FormsModule],
  templateUrl: './company-chargeback.html',
  styleUrl: './company-chargeback.scss',
})
export class CompanyChargeback implements OnInit {
  @Input({ required: true }) company!: Company;
  @Output() readonly closed = new EventEmitter<void>();

  private readonly service = inject(CompanyService);
  private readonly auth = inject(Auth);
  private readonly toast = inject(ToastService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private backdropPointerId: number | null = null;

  readonly maxRules = MAX_CHARGEBACK_RULES;
  config: CompanyChargebackConfig | null = null;
  days: number | null = null;
  rules: ChargebackRule[] = [];
  editor: EditableChargebackRule | null = null;
  editingIndex: number | null = null;
  loading = false;
  saving = false;
  error = '';
  ruleError = '';

  ngOnInit(): void {
    this.load();
  }

  get canEdit(): boolean {
    return this.auth.isSuperAdmin() && this.config?.configurable === true;
  }
  get selectedField() {
    return this.config?.fields.find((field) => field.field === this.editor?.field);
  }
  get hasChanges(): boolean {
    return (
      !!this.config && Object.keys(chargebackPatch(this.config, this.days, this.rules)).length > 0
    );
  }
  get hasUnsavedChanges(): boolean {
    return this.hasChanges || this.editor !== null;
  }
  get daysValid(): boolean {
    return validChargebackDays(this.days);
  }
  get rulesError(): string | null {
    if (this.rules.length > this.maxRules) return `O máximo é de ${this.maxRules} regras.`;
    for (let index = 0; index < this.rules.length; index++) {
      const error = validateChargebackRule(
        this.rules[index],
        this.config?.fields ?? [],
        this.rules.filter((_, i) => i !== index),
      );
      if (error) return `Regra ${index + 1}: ${error}`;
    }
    return null;
  }
  get canSave(): boolean {
    if (
      !this.canEdit ||
      this.loading ||
      this.saving ||
      this.editor ||
      !this.config ||
      !this.hasChanges ||
      !this.daysValid
    )
      return false;
    const patch = chargebackPatch(this.config, this.days, this.rules);
    return patch.chargebackRules === undefined || !this.rulesError;
  }

  load(): void {
    if (this.loading || this.saving || this.hasUnsavedChanges) return;
    if (!this.auth.isSuperAdmin()) {
      this.error = 'Não tens permissão para consultar o Chargeback.';
      return;
    }
    this.loading = true;
    this.error = '';
    this.service
      .getCompanyChargeback(this.company.domainId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.loading = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (config) => this.applyConfig(config),
        error: (error) => {
          this.error = this.apiMessage(error, 'Não foi possível carregar o Chargeback.');
        },
      });
  }

  addRule(): void {
    if (
      !this.canEdit ||
      this.saving ||
      this.editor ||
      this.rules.length >= this.maxRules ||
      !this.config?.fields.length
    )
      return;
    this.editingIndex = null;
    this.editor = { field: '', value: null, chargebackDays: null };
    this.ruleError = '';
  }

  editRule(index: number): void {
    if (!this.canEdit || this.saving || this.editor || !this.rules[index]) return;
    this.editingIndex = index;
    const rule = this.rules[index];
    this.editor = { ...rule };
    if (!this.config?.fields.some((field) => field.field === rule.field)) {
      this.editor.field = '';
      this.editor.value = null;
    }
    this.ruleError = '';
  }

  changeField(field: string): void {
    if (!this.editor || !this.canEdit || this.saving) return;
    this.editor.field = field;
    this.editor.value = null;
    this.ruleError = '';
  }

  applyRule(): void {
    const rule = this.editor;
    if (!this.canEdit || this.saving || !rule) return;
    this.ruleError =
      validateChargebackRule(
        rule,
        this.config?.fields ?? [],
        this.rules.filter((_, i) => i !== this.editingIndex),
      ) ?? '';
    if (this.ruleError || rule.value === null) return;
    const next: ChargebackRule = {
      field: rule.field,
      value: rule.value,
      chargebackDays: rule.chargebackDays,
    };
    if (this.editingIndex === null) {
      if (this.rules.length >= this.maxRules) return;
      this.rules = [...this.rules, next];
    } else {
      this.rules = this.rules.map((item, index) => (index === this.editingIndex ? next : item));
    }
    this.cancelRule();
  }

  cancelRule(): void {
    this.editor = null;
    this.editingIndex = null;
    this.ruleError = '';
  }

  removeRule(index: number): void {
    if (!this.canEdit || this.saving || this.editor) return;
    this.rules = this.rules.filter((_, i) => i !== index);
  }

  moveRule(index: number, direction: -1 | 1): void {
    if (!this.canEdit || this.saving || this.editor) return;
    const next = index + direction;
    if (index < 0 || index >= this.rules.length || next < 0 || next >= this.rules.length) return;
    const ordered = [...this.rules];
    [ordered[index], ordered[next]] = [ordered[next], ordered[index]];
    this.rules = ordered;
  }

  fieldLabel(field: string): string {
    return this.config?.fields.find((item) => item.field === field)?.label ?? 'Campo indisponível';
  }
  valueLabel(value: ChargebackFieldValue): string {
    return typeof value === 'boolean' ? (value ? 'Sim' : 'Não') : String(value);
  }
  daysLabel(days: number | null): string {
    return days === null ? 'Não definido' : `${days} ${days === 1 ? 'dia' : 'dias'}`;
  }

  save(): void {
    if (!this.canSave || !this.config) return;
    const patch = chargebackPatch(this.config, this.days, this.rules);
    this.saving = true;
    this.error = '';
    this.service
      .updateCompanyChargeback(this.company.domainId, patch)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => {
          this.saving = false;
          this.cdr.markForCheck();
        }),
      )
      .subscribe({
        next: (config) => {
          this.applyConfig(config);
          this.toast.success('Configuração de Chargeback atualizada.');
          this.saving = false;
          this.closed.emit();
        },
        error: (error) => {
          this.error = this.apiMessage(error, 'Não foi possível guardar o Chargeback.');
          this.toast.error(this.error);
        },
      });
  }

  canLeave(): boolean {
    if (this.saving) return false;
    return (
      !this.hasUnsavedChanges ||
      window.confirm(
        'Existem alterações de Chargeback não guardadas. Pretendes sair e descartá-las?',
      )
    );
  }

  close(): void {
    if (this.canLeave()) this.closed.emit();
  }

  @HostListener('window:beforeunload', ['$event'])
  onBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.saving || this.hasUnsavedChanges) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: Event): void {
    event.preventDefault();
    this.close();
  }

  backdropDown(event: PointerEvent): void {
    this.backdropPointerId = event.target === event.currentTarget ? event.pointerId : null;
  }
  backdropUp(event: PointerEvent): void {
    const shouldClose =
      this.backdropPointerId === event.pointerId && event.target === event.currentTarget;
    this.backdropPointerId = null;
    if (shouldClose) this.close();
  }
  resetBackdrop(): void {
    this.backdropPointerId = null;
  }

  private applyConfig(config: CompanyChargebackConfig): void {
    this.config = config;
    this.days = config.chargebackDays;
    this.rules = config.chargebackRules.map((rule) => ({ ...rule }));
    this.cancelRule();
    this.cdr.markForCheck();
  }

  private apiMessage(error: any, fallback: string): string {
    return typeof error?.error?.message === 'string' ? error.error.message : fallback;
  }
}
