import { ChangeDetectionStrategy, Component, Input } from '@angular/core';

export type SkeletonLayout = 'table' | 'kanban' | 'kanban-cards' | 'detail' | 'cards' | 'list' | 'form' | 'compact';

/** Presentation only: callers retain ownership of loading, error and empty states. */
@Component({
  selector: 'app-loading-skeleton',
  templateUrl: './loading-skeleton.html',
  styleUrl: './loading-skeleton.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'status', 'aria-live': 'polite' },
})
export class LoadingSkeleton {
  @Input() layout: SkeletonLayout = 'list';
  @Input() label = 'A carregar informação...';
  @Input() rows = 5;
  @Input() columns = 4;
  @Input() gridColumns = '';
  @Input() minWidth = 0;
  @Input() showHeader = false;
  @Input() contractTable = false;
  @Input() selectionColumn = false;

  private sequence(value: number, max: number): number[] {
    const count = Number.isFinite(value) ? Math.max(1, Math.min(max, Math.floor(value))) : 1;
    return Array.from({ length: count }, (_, index) => index);
  }
  get rowIndexes(): number[] { return this.sequence(this.rows, 12); }
  get columnIndexes(): number[] { return this.sequence(this.columns, 100); }
  get tableGrid(): string {
    const columns = this.gridColumns || (this.contractTable && this.columns === 8
      ? 'minmax(130px, 0.8fr) minmax(210px, 1.45fr) minmax(100px, 0.65fr) minmax(190px, 1.15fr) minmax(135px, 0.85fr) minmax(135px, 0.85fr) minmax(145px, 0.9fr) minmax(190px, 1.15fr)'
      : `repeat(${this.columnIndexes.length}, minmax(0, 1fr))`);
    return this.selectionColumn ? `30px ${columns}` : columns;
  }
  width(row: number, column: number): string { return `${[68, 84, 52, 76, 62][(row + column * 2) % 5]}%`; }
}
