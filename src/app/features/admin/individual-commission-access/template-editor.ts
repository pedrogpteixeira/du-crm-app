import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { IndividualCommissionTemplateService, TemplateOverview, SplitExample } from '../../../core/services/individual-commission-template';
import { ToastService } from '../../../core/services/toast';
import { LoadingSkeleton } from '../../../shared/components/loading-skeleton/loading-skeleton';

@Component({
  selector: 'app-commission-template-editor',
  imports: [DatePipe, FormsModule, LoadingSkeleton],
  templateUrl: './template-editor.html',
  styleUrl: './template-editor.scss',
})
export class TemplateEditor {
  private readonly api = inject(IndividualCommissionTemplateService);
  private readonly destroy = inject(DestroyRef);
  private readonly toast = inject(ToastService);
  private readonly euros = new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR' });
  readonly data = signal<TemplateOverview | null>(null);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly conflict = signal(false);
  readonly calculating = signal(false);
  readonly result = signal<SplitExample | null>(null);
  readonly exampleError = signal('');
  name = '';
  enabled = false;
  consumption = '86000';
  go = '10';
  reference = '40';
  percentage = '90';
  own = false;

  ngOnInit() { this.request(false); }

  format(cents: number) { return this.euros.format(cents / 100); }

  get dirty() {
    const current = this.data()?.current;
    return !!current && (this.name.trim() !== current.name || this.enabled !== current.enabled);
  }

  request(save: boolean) {
    const current = this.data()?.current;
    if (this.busy() || (save && (!current || !this.name.trim() || !this.dirty || this.conflict()))) return;
    this.busy.set(true);
    this.error.set('');
    const call = save ? this.api.save(current!.revision, this.name.trim(), this.enabled) : this.api.get();
    call.pipe(takeUntilDestroyed(this.destroy), finalize(() => this.busy.set(false))).subscribe({
      next: response => {
        this.data.set(response);
        this.name = response.current.name;
        this.enabled = response.current.enabled;
        this.conflict.set(false);
        if (save) this.toast.success('Template guardado.');
      },
      error: e => {
        if (e.status === 409) this.conflict.set(true);
        this.error.set(e.error?.message || 'Não foi possível comunicar com o servidor.');
      },
    });
  }

  clear() { this.result.set(null); this.exampleError.set(''); }

  calculate() {
    if (this.calculating()) return;
    this.clear();
    const parse=(s:string)=>/^\d{1,3}(?:[.,]\d{1,2})?$/.test(s.trim())?Math.round(Number(s.replace(',','.'))*100):NaN;
    const reference=parse(this.reference),payment=this.own?5000:parse(this.percentage);
    if(![reference,payment].every(v=>Number.isInteger(v)&&v>=0&&v<=10000)){this.exampleError.set('Indica os fatores entre 0 e 100%.');return;}
    this.calculating.set(true);
    this.api.example(this.consumption.trim().replace(/[\s\u00a0]/g, ''), this.go.trim(),
      reference,payment,this.own)
      .pipe(takeUntilDestroyed(this.destroy), finalize(() => this.calculating.set(false)))
      .subscribe({
        next: result => this.result.set(result),
        error: e => this.exampleError.set(e.error?.message || 'Não foi possível calcular a comissão.'),
      });
  }
}
