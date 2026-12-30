import { EnterActionDirective } from './enter-action.directive';

describe('EnterActionDirective', () => {
  function fixture(options: Partial<KeyboardEvent> = {}, inputOptions: Partial<HTMLInputElement> = {}, buttonOptions: Partial<HTMLButtonElement> = {}) {
    const input = {
      tagName: 'INPUT', type: 'text', readOnly: false,
      matches: jasmine.createSpy('input.matches').and.returnValue(false), ...inputOptions,
    } as unknown as HTMLInputElement;
    const button = {
      isConnected: true, disabled: false, hidden: false,
      matches: jasmine.createSpy('button.matches').and.returnValue(false),
      getAttribute: jasmine.createSpy('button.getAttribute').and.returnValue(null),
      click: jasmine.createSpy('click'), ...buttonOptions,
    } as unknown as HTMLButtonElement;
    const event = {
      key: 'Enter', currentTarget: input, preventDefault: jasmine.createSpy('preventDefault'),
      stopPropagation: jasmine.createSpy('stopPropagation'), ...options,
    } as unknown as KeyboardEvent;
    const directive = new EnterActionDirective();
    directive.appEnterAction = button;
    return { directive, event, button };
  }

  for (const type of ['text', 'search', 'tel', 'number', 'email', 'password', 'url']) {
    it('invokes the existing action once on ' + type, () => {
      const { directive, event, button } = fixture({}, { type });
      directive.onEnter(event);
      expect(button.click).toHaveBeenCalledTimes(1);
      expect(event.preventDefault).toHaveBeenCalledTimes(1);
      expect(event.stopPropagation).toHaveBeenCalledTimes(1);
    });
  }

  for (const buttonOptions of [
    { disabled: true }, { hidden: true }, { isConnected: false },
    { matches: () => true }, { getAttribute: () => 'true' },
  ]) {
    it('does not click an unavailable action: ' + Object.keys(buttonOptions).join(', '), () => {
      const { directive, event, button } = fixture({}, {}, buttonOptions);
      directive.onEnter(event);
      expect(button.click).not.toHaveBeenCalled();
      expect(event.preventDefault).toHaveBeenCalled();
    });
  }

  it('does not repeat while Enter is held down', () => {
    const { directive, event, button } = fixture({ repeat: true });
    directive.onEnter(event);
    expect(button.click).not.toHaveBeenCalled();
    expect(event.preventDefault).toHaveBeenCalled();
  });

  for (const type of ['date', 'time', 'checkbox', 'file', 'radio']) {
    it('preserves the native behavior of ' + type, () => {
      const { directive, event, button } = fixture({}, { type });
      directive.onEnter(event);
      expect(button.click).not.toHaveBeenCalled();
      expect(event.preventDefault).not.toHaveBeenCalled();
    });
  }

  for (const options of [
    { key: 'Escape' }, { isComposing: true }, { keyCode: 229 },
    { altKey: true }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true },
    { defaultPrevented: true },
  ]) {
    it('ignores ' + JSON.stringify(options), () => {
      const { directive, event, button } = fixture(options);
      directive.onEnter(event);
      expect(button.click).not.toHaveBeenCalled();
      expect(event.preventDefault).not.toHaveBeenCalled();
    });
  }

  it('does not activate while the input is read-only', () => {
    const { directive, event, button } = fixture({}, { readOnly: true });
    directive.onEnter(event);
    expect(button.click).not.toHaveBeenCalled();
  });
});
