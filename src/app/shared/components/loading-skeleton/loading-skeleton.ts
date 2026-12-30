import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

export type SkeletonLayout = 'table' | 'kanban' | 'kanban-cards' | 'detail' | 'cards' | 'list' | 'form' | 'compact';

/** Presentation only: callers retain ownership of loading, error and empty states. */
@Component({
  selector: 'app-loading-skeleton',
  imports: [NgTemplateOutlet],
  templateUrl: './loading-skeleton.html',
  styleUrl: './loading-skeleton.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'status', 'aria-live': 'polite' },
})
export class LoadingSkeleton {
  @Input() layout: SkeletonLayout = 'list';
  @Input() variant: 'default' | 'contract-detail' | 'ticket-detail' | 'user-detail' | 'contract-assignment' | 'users' | 'teams' | 'tickets' | 'knowledge' | 'metrics' = 'default';
  @Input() metadataRows = 5;
  @Input() formColumns = 2;
  @Input() label = 'A carregar informação...';
  @Input() rows = 5;
  @Input() columns = 4;
  @Input() gridColumns = '';
  @Input() minWidth = 0;
  @Input() showHeader = false;
  @Input() showDetailHeader = true;
  @Input() contractTable = false;
  @Input() selectionColumn = false;

  private sequence(value: number, max: number): number[] {
    const count = Number.isFinite(value) ? Math.max(1, Math.min(max, Math.floor(value))) : 1;
    return Array.from({ length: count }, (_, index) => index);
  }
  get rowIndexes(): number[] { return this.sequence(this.rows, 12); }
  get columnIndexes(): number[] { return this.sequence(this.columns, 100); }
  get hasDetailSidebar(): boolean { return ['contract-detail', 'ticket-detail', 'user-detail'].includes(this.variant); }
  get metadataIndexes(): number[] { return this.sequence(this.metadataRows, 10); }
  get formGrid(): string { return `repeat(${this.sequence(this.formColumns, 6).length}, minmax(0, 1fr))`; }
  get dataGrid(): string {
    if (this.gridColumns) return this.gridColumns;
    if (this.variant === 'users') return 'minmax(260px, 1.15fr) minmax(260px, 1.35fr) minmax(180px, 0.8fr) 110px';
    if (this.variant === 'teams') return this.columns === 5 ? 'minmax(0, 2fr) minmax(0, 1.5fr) 64px 86px minmax(134px, auto)' : 'minmax(320px, 2fr) minmax(300px, 1.5fr) 120px 140px';
    if (this.variant === 'tickets') return 'minmax(0, .85fr) minmax(0, 1.35fr) minmax(0, .9fr) minmax(0, .75fr) minmax(0, .95fr) minmax(0, 1fr) minmax(0, 1fr)';
    return (this.contractTable && this.columns === 8
      ? 'minmax(130px, 0.8fr) minmax(210px, 1.45fr) minmax(100px, 0.65fr) minmax(190px, 1.15fr) minmax(135px, 0.85fr) minmax(135px, 0.85fr) minmax(145px, 0.9fr) minmax(190px, 1.15fr)'
      : `repeat(${this.columnIndexes.length}, minmax(0, 1fr))`);
  }
  get tableGrid(): string {
    return this.selectionColumn ? '38px minmax(0, 1fr)' : this.dataGrid;
  }
  width(row: number, column: number): string { return `${[68, 84, 52, 76, 62][(row + column * 2) % 5]}%`; }
}
