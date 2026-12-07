import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output, ViewChild, ElementRef, OnDestroy } from '@angular/core';

let nextSettingsId = 0;

/** Shared table toolbar. Emits the existing actions without changing filters or preferences. */
@Component({
  selector: 'app-contract-table-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './contract-table-settings.html',
  styleUrl: './contract-table-settings.scss',
})
export class ContractTableSettings implements OnDestroy {
  @Input() filtersOpen = false;
  @Input() activeFilterCount = 0;
  @Input() canCustomize = false;
  @Output() readonly filtersRequested = new EventEmitter<void>();
  @Output() readonly columnsRequested = new EventEmitter<void>();

  @ViewChild('trigger', { static: true }) private trigger!: ElementRef<HTMLButtonElement>;
  @ViewChild('panel', { static: true }) private panel!: ElementRef<HTMLElement>;
  readonly panelId = `contract-table-settings-${++nextSettingsId}`;
  expanded = false;
  private listeners?: AbortController;

  get active(): boolean {
    return this.filtersOpen || this.activeFilterCount > 0;
  }

  onToggle(): void {
    const panel = this.panel.nativeElement;
    this.expanded = panel.matches(':popover-open');
    this.listeners?.abort();
    if (!this.expanded) {
      panel.style.visibility = 'hidden';
      return;
    }
    this.positionPanel();
    panel.style.visibility = 'visible';
    panel.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
    // Native top-layer popover avoids clipping by the contracts-page overflow.
    // Close on background scrolling/resizing rather than leave a floating menu detached.
    this.listeners = new AbortController();
    const doc = panel.ownerDocument;
    const signal = this.listeners.signal;
    doc.addEventListener('scroll', this.onScroll, { capture: true, signal });
    doc.defaultView?.addEventListener('resize', this.closeMenu, { signal });
  }

  requestFilters(): void {
    this.closeMenu();
    this.trigger.nativeElement.focus({ preventScroll: true });
    this.filtersRequested.emit();
  }

  requestColumns(): void {
    if (!this.canCustomize) return;
    this.closeMenu();
    // The existing customization modal restores its previous focus when closed.
    this.trigger.nativeElement.focus({ preventScroll: true });
    this.columnsRequested.emit();
  }

  ngOnDestroy(): void {
    this.listeners?.abort();
    this.closeMenu();
  }

  private readonly closeMenu = (): void => {
    const panel = this.panel?.nativeElement;
    if (panel?.matches(':popover-open')) panel.hidePopover();
  };

  private readonly onScroll = (event: Event): void => {
    const panel = this.panel.nativeElement;
    if (!(event.target instanceof Node) || !panel.contains(event.target)) this.closeMenu();
  };

  private positionPanel(): void {
    const panel = this.panel.nativeElement;
    const trigger = this.trigger.nativeElement.getBoundingClientRect();
    const { clientWidth: width, clientHeight: height } = panel.ownerDocument.documentElement;
    const margin = 8, gap = 6;
    panel.style.maxWidth = `${Math.max(0, width - margin * 2)}px`;
    const { width: panelWidth, height: panelHeight } = panel.getBoundingClientRect();
    const left = Math.max(margin, Math.min(trigger.right - panelWidth, width - margin - panelWidth));
    const below = trigger.bottom + gap;
    const above = trigger.top - gap - panelHeight;
    const top = below + panelHeight <= height - margin ? below : Math.max(margin, above);
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
  }
}
