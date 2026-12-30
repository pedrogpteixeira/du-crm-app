import { EnterActionDirective } from '../../directives/enter-action.directive';
import { Component, EventEmitter, Input, Output, inject, signal, DestroyRef } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { environment } from '../../../../environments/environment';

@Component({
  selector: 'app-attachment-rename-button',
  standalone: true,
  imports: [EnterActionDirective],
  template: `
    <button #trigger class="attachment-actions-trigger" type="button" [disabled]="disabled || busy()"
      [attr.aria-label]="'Ações de ' + originalName" title="Ações do ficheiro" [attr.aria-expanded]="menuOpen()"
      (click)="toggleMenu(menu, trigger, $event)">
      <span class="material-symbols-rounded" aria-hidden="true">more_vert</span>
    </button>
    <div #menu popover="auto" class="attachment-actions-menu" role="group" aria-label="Ações do ficheiro"
      (toggle)="onMenuToggle(menu)" (keydown)="navigateMenu(menu, $event)" (click)="$event.stopPropagation()">
      @if (canPreview) {
        <button type="button" [disabled]="disabled || busy()" (click)="runAction(menu, trigger, previewRequested)"><span class="material-symbols-rounded" aria-hidden="true">visibility</span>Pré-visualizar</button>
      }
      @if (canDownload) {
        <button type="button" [disabled]="disabled || busy()" (click)="runAction(menu, trigger, downloadRequested)"><span class="material-symbols-rounded" aria-hidden="true">download</span>Descarregar</button>
      }
      @if (canRename) {
        <button type="button" [disabled]="disabled || busy() || !originalName || (!local && (!entityId || !fileName))" (click)="menu.hidePopover(); open(dialog, $event)">
          <span class="material-symbols-rounded" aria-hidden="true">edit</span>Renomear
        </button>
      }
      @if (canRemove) {
        <button type="button" class="danger" [class.separated]="canPreview || canDownload || canRename" [disabled]="disabled || busy()" (click)="runAction(menu, trigger, removeRequested)"><span class="material-symbols-rounded" aria-hidden="true">delete</span>Eliminar</button>
      }
    </div>
    <dialog #dialog class="attachment-rename-dialog" aria-label="Renomear ficheiro" (keydown.escape)="$event.stopPropagation()" (cancel)="cancel($event)" (close)="trigger.focus()" (click)="$event.stopPropagation()">
      <div class="rename-heading">
        <h3>Renomear ficheiro</h3>
        <button class="close-button" type="button" aria-label="Fechar" [disabled]="busy()" (click)="dialog.close()"><span class="material-symbols-rounded" aria-hidden="true">close</span></button>
      </div>
      <label>Nome do ficheiro
        <span class="name-field">
          <input #nameInput [value]="base()" (input)="base.set(nameInput.value)" [appEnterAction]="saveAttachmentButton" enterkeyhint="done" [disabled]="busy()" maxlength="180" required autofocus aria-label="Novo nome do ficheiro">
          @if (extension()) { <span class="extension">{{ extension() }}</span> }
        </span>
      </label>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <div class="actions">
        <button type="button" [disabled]="busy()" (click)="dialog.close()">Cancelar</button>
        <button class="primary" #saveAttachmentButton type="button" [disabled]="busy() || !base().trim()" (click)="save(dialog, $event)">{{ busy() ? 'A guardar…' : 'Guardar' }}</button>
      </div>
    </dialog>
  `,
  styles: [`
    :host { display:inline-flex; flex:0 0 auto; align-self:center; align-items:center; margin-inline-end:6px; }
    button { font:inherit; cursor:pointer; }
    button:disabled { opacity:.5; cursor:not-allowed; }
    button:focus-visible { outline:2px solid var(--app-accent); outline-offset:2px; }
    .attachment-actions-trigger, .close-button { display:grid; place-items:center; width:34px; height:34px; padding:0; border:0; border-radius:8px; background:transparent; color:var(--app-text-muted); }
    .attachment-actions-trigger:hover:not(:disabled), .attachment-actions-trigger[aria-expanded="true"], .close-button:hover:not(:disabled) { background:var(--app-surface-active); color:var(--app-accent-strong); }
    .attachment-actions-trigger span { font-size:22px; }
    .attachment-actions-menu { position:fixed; inset:auto; margin:0; width:min(190px,calc(100vw - 16px)); max-height:calc(100dvh - 16px); overflow:auto; padding:5px; border:1px solid var(--app-border); border-radius:11px; background:var(--app-surface-raised); color:var(--app-text); box-shadow:0 10px 32px rgb(15 23 42 / 18%); }
    .attachment-actions-menu button { display:flex; align-items:center; gap:9px; width:100%; min-height:36px; border:0; border-radius:6px; background:transparent; text-align:left; color:var(--app-text); font-size:12px; font-weight:600; padding:7px 9px; white-space:nowrap; }
    .attachment-actions-menu button span { font-size:18px; color:var(--app-text-muted); }
    .attachment-actions-menu button:hover:not(:disabled) { background:var(--app-surface-hover); }
    .attachment-actions-menu .danger, .attachment-actions-menu .danger span { color:var(--app-danger); }
    .attachment-actions-menu .danger:hover:not(:disabled) { background:var(--app-danger-soft); }
    .attachment-actions-menu .separated { margin-top:4px; border-top:1px solid var(--app-border); border-top-left-radius:0; border-top-right-radius:0; }
    .attachment-rename-dialog { position:fixed; inset:0; margin:auto; width:min(440px,calc(100vw - 32px)); max-height:calc(100dvh - 32px); height:fit-content; overflow:auto; padding:22px; border:1px solid var(--app-border); border-radius:16px; background:var(--app-surface-raised); color:var(--app-text); box-shadow:0 18px 60px rgb(15 23 42 / 24%); }
    .attachment-rename-dialog::backdrop { background:var(--app-overlay); }
    .rename-heading { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:18px; }
    h3 { margin:0; font-size:17px; font-weight:750; color:var(--app-text-strong); }
    .close-button span { font-size:20px; }
    label { display:grid; gap:7px; color:var(--app-text-muted); font-size:12px; font-weight:650; }
    .name-field { display:flex; align-items:stretch; min-width:0; border:1px solid var(--app-border-strong); border-radius:9px; overflow:hidden; background:var(--app-input-bg); }
    .name-field:focus-within { border-color:var(--app-accent); box-shadow:0 0 0 3px var(--app-focus-ring); }
    .name-field input { flex:1; min-width:0; width:100%; border:0; outline:0; border-radius:0; padding:11px 12px; font:inherit; font-size:13px; font-weight:500; color:var(--app-text); background:transparent; }
    .extension { display:grid; place-items:center; padding:0 12px; border-left:1px solid var(--app-border); color:var(--app-text-muted); background:var(--app-surface-muted); font-weight:500; }
    .actions { display:flex; justify-content:flex-end; flex-wrap:wrap; gap:8px; margin-top:20px; }
    .actions button { min-height:38px; padding:8px 17px; font-size:12px; font-weight:700; border:1px solid var(--app-border-strong); border-radius:10px; background:var(--app-surface-raised); color:var(--app-text); }
    .actions button:hover:not(:disabled) { background:var(--app-surface-hover); }
    .actions .primary { background:var(--app-accent); border-color:var(--app-accent); color:#fff; }
    .actions .primary:hover:not(:disabled) { background:var(--app-accent-strong); border-color:var(--app-accent-strong); }
    :host-context(html[data-theme="dark"]) .actions .primary { color:#0d1727; }
    .error { margin-top:10px; color:var(--app-danger); font-size:12px; overflow-wrap:anywhere; }
  `]

})
export class AttachmentRenameButton {
  @Input() kind = '';
  @Input() entityId: string | null | undefined;
  @Input() fileName: string | null | undefined;
  @Input() originalName: string | null | undefined;
  @Input() accountId: string | null | undefined;
  @Input() local = false;
  @Input() disabled = false;
  @Input() canPreview = false;
  @Input() canDownload = false;
  @Input() canRename = true;
  @Input() canRemove = false;
  @Output() previewRequested = new EventEmitter<void>();
  @Output() downloadRequested = new EventEmitter<void>();
  @Output() removeRequested = new EventEmitter<void>();
  readonly menuOpen = signal(false);
  private menuListeners?: AbortController;
  @Output() renamed = new EventEmitter<string>();
  readonly base = signal('');
  readonly extension = signal('');
  readonly busy = signal(false);
  readonly error = signal('');
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);
  constructor() {
    this.destroyRef.onDestroy(() => this.menuListeners?.abort());
  }
  toggleMenu(menu: HTMLElement, trigger: HTMLButtonElement, event: Event) {
    event.stopPropagation();
    if (this.disabled || this.busy()) return;
    if (menu.matches(':popover-open')) { menu.hidePopover(); return; }
    menu.showPopover({source:trigger});
    const rect = trigger.getBoundingClientRect();
    const width = menu.offsetWidth;
    const height = menu.offsetHeight;
    const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
    const below = rect.bottom + 5;
    const top = below + height <= window.innerHeight - 8
      ? below : Math.max(8, rect.top - height - 5);
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
    this.menuOpen.set(true);
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({preventScroll:true});
    this.menuListeners?.abort();
    this.menuListeners = new AbortController();
    const dismiss = (e: Event) => {
      if (e.target instanceof Node && menu.contains(e.target)) return;
      if (menu.matches(':popover-open')) menu.hidePopover();
    };
    window.addEventListener('resize', dismiss, {signal:this.menuListeners.signal});
    window.addEventListener('scroll', dismiss, {capture:true, passive:true, signal:this.menuListeners.signal});
  }
  navigateMenu(menu: HTMLElement, event: KeyboardEvent) {
    if (event.key === 'Escape') { event.stopPropagation(); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = Array.from(menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
    if (!items.length) return;
    event.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    const index = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : event.key === 'ArrowDown' ? (current + 1) % items.length : (current <= 0 ? items.length - 1 : current - 1);
    items[index].focus({preventScroll:true});
  }
  onMenuToggle(menu: HTMLElement) {
    const open = menu.matches(':popover-open');
    this.menuOpen.set(open);
    if (!open) this.menuListeners?.abort();
  }
  runAction(menu: HTMLElement, trigger: HTMLButtonElement, action: EventEmitter<void>) {
    if (this.disabled || this.busy()) return;
    menu.hidePopover();
    trigger.focus({preventScroll:true});
    action.emit();
  }
  open(dialog: HTMLDialogElement, event: Event) {
    event.stopPropagation();
    if (!this.canRename || this.disabled || this.busy() || !this.originalName) return;
    const i = this.originalName.lastIndexOf('.');
    this.base.set(i > 0 ? this.originalName.slice(0,i) : this.originalName);
    this.extension.set(i > 0 ? this.originalName.slice(i) : '');
    this.error.set('');
    dialog.showModal();
  }
  cancel(event: Event) { if (this.busy()) event.preventDefault(); }
  save(dialog: HTMLDialogElement,event: Event) {
    event.preventDefault(); event.stopPropagation();
    if (this.busy() || this.disabled) return;
    const name = this.base().trim().normalize('NFC');
    if (/[\p{Cc}\p{Cf}]/u.test(this.base()) || !name || /[<>:"/\\|?*\p{Cc}\p{Cf}]/u.test(name) || /[. ]$/.test(name) ||
      /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) || (name + this.extension()).length > 180) {
      this.error.set('Nome de ficheiro inválido ou demasiado longo.'); return;
    }
    if (this.local) { this.renamed.emit(name + this.extension()); dialog.close(); return; }
    if (!this.entityId || !this.fileName) return;
    const e = encodeURIComponent;
    const base = environment.apiUrl + '/api';
    const url = this.kind === 'email-draft'
      ? `${base}/email-accounts/${e(this.accountId || '')}/messages/drafts/${e(this.entityId)}/attachments/${e(this.fileName)}`
      : `${base}/attachment-names/${e(this.kind)}/${e(this.entityId)}/${e(this.fileName)}`;
    this.busy.set(true); this.error.set('');
    this.http.patch<{originalName:string}>(url,{name}).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: result => { this.busy.set(false); this.renamed.emit(result.originalName); dialog.close(); },
      error: err => { this.busy.set(false); this.error.set(err.error?.message || 'Não foi possível renomear o ficheiro.'); }
    });
  }
}
