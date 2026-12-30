import { Directive, Input } from '@angular/core';

const SINGLE_LINE_TYPES = new Set(['text', 'search', 'tel', 'email', 'number', 'password', 'url']);

/**
 * An explicit, local shortcut: invoke the same button as a mouse click.
 * Never bind this to a destructive/irreversible action or a multiline editor.
 */
@Directive({
  selector: 'input[appEnterAction]',
  standalone: true,
  host: { '(keydown.enter)': 'onEnter($event)' },
})
export class EnterActionDirective {
  @Input({ required: true }) appEnterAction!: HTMLButtonElement;

  onEnter(rawEvent: Event): void {
    const event = rawEvent as KeyboardEvent;
    if (event.key !== 'Enter' || event.defaultPrevented || event.isComposing ||
        event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) {
      return;
    }

    const input = event.currentTarget as HTMLInputElement | null;
    if (!input || input.tagName !== 'INPUT' || !SINGLE_LINE_TYPES.has(input.type)) return;

    // Even when the action is unavailable, do not submit an unrelated parent form.
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat || input.readOnly || input.matches(':disabled')) return;

    const button = this.appEnterAction;
    if (!button?.isConnected || button.disabled || button.matches(':disabled') ||
        button.hidden || button.getAttribute('aria-disabled') === 'true') return;

    button.click();
  }
}
