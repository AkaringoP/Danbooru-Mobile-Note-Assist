/**
 * Branch tests for src/ui/stroke-picker.ts (Task 7.50): the Advanced
 * toggle, the HEX field's validity, presses that must keep the
 * textarea's focus, taps that are not outside taps, a stroke filled in
 * without a color, a late click after the picker closed, and a page
 * without the note popover. Each test loads fresh modules: the picker
 * keeps its DOM and state once built.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

export {};

vi.mock('../src/ui/popover', () => ({
  getPopoverInputElement: () =>
    document.getElementById('test-ta') as HTMLTextAreaElement | null,
}));
vi.mock('../src/ui/popover-embed', () => ({
  getEyedropOriginalView: () => null,
}));
vi.mock('../src/api/image-pixels', () => ({
  corsImageFailed: () => false,
  loadCorsImage: () => new Promise(() => {}),
  readCoverPixels: () => null,
}));

type Picker = typeof import('../src/ui/stroke-picker');

let picker: Picker;
let textarea: HTMLTextAreaElement;

beforeEach(async () => {
  vi.resetModules();
  document.body.innerHTML = `
    <div id="dmna-popover"><textarea id="test-ta">some text</textarea></div>
    <div id="dmna-style-popover">
      <button class="dmna-style-color-stroke"></button>
    </div>
    <div id="outside"></div>`;
  textarea = document.getElementById('test-ta') as HTMLTextAreaElement;
  picker = await import('../src/ui/stroke-picker');
});

afterEach(() => {
  picker.hideStrokePicker();
  vi.useRealTimers();
});

const q = <T extends HTMLElement>(sel: string): T =>
  document.querySelector<T>(sel)!;
const hex = () => q<HTMLInputElement>('#dmna-stroke-hex');
const apply = () => q<HTMLButtonElement>('#dmna-stroke-apply');
const toggle = () => q<HTMLButtonElement>('#dmna-stroke-advanced-toggle');
const advanced = () => q('#dmna-stroke-advanced');
const custom = () => q('.dmna-stroke-custom');
const thickness = (t: number) =>
  q<HTMLButtonElement>(`.dmna-stroke-thickness-btn[data-thickness="${t}"]`);

function click(target: Element): boolean {
  return target.dispatchEvent(
    new MouseEvent('click', {bubbles: true, cancelable: true}),
  );
}

function tap(target: Element): void {
  const opts = {bubbles: true, cancelable: true, clientX: 5, clientY: 5};
  target.dispatchEvent(new PointerEvent('pointerdown', opts));
  target.dispatchEvent(new PointerEvent('pointerup', opts));
}

function type(value: string): void {
  hex().value = value;
  hex().dispatchEvent(new Event('input', {bubbles: true}));
}

function enter(): void {
  hex().dispatchEvent(
    new KeyboardEvent('keydown', {
      key: 'Enter',
      bubbles: true,
      cancelable: true,
    }),
  );
}

describe('a page without the note popover', () => {
  it('gets no picker, and closing it does nothing', () => {
    document.getElementById('dmna-popover')!.remove();
    const cb = vi.fn();

    picker.showStrokePicker(cb);

    expect(picker.isStrokePickerShown()).toBe(false);
    expect(document.getElementById('dmna-stroke-modal')).toBeNull();
    expect(() => picker.closeStrokePicker()).not.toThrow();
    expect(() => picker.hideStrokePicker()).not.toThrow();
    expect(cb).not.toHaveBeenCalled();
  });

  it('is built once', () => {
    picker.createStrokePicker();
    picker.createStrokePicker();
    expect(document.querySelectorAll('#dmna-stroke-modal')).toHaveLength(1);
  });
});

describe('the Advanced toggle', () => {
  it('opens and closes the thickness and sides, and says which', () => {
    picker.showStrokePicker(vi.fn());
    expect(toggle().textContent).toBe('Advanced ▾');

    click(toggle());
    expect(advanced().classList.contains('is-open')).toBe(true);
    expect(toggle().textContent).toBe('Advanced ▴');

    click(toggle());
    expect(advanced().classList.contains('is-open')).toBe(false);
    expect(toggle().textContent).toBe('Advanced ▾');
    expect(picker.isStrokePickerShown()).toBe(true);
  });
});

describe('the HEX field', () => {
  it('marks a bad color, not an empty field, and keeps ✔ off for both', () => {
    picker.showStrokePicker(vi.fn());

    type('#12');
    expect(hex().classList.contains('is-invalid')).toBe(true);
    expect(apply().disabled).toBe(true);

    type('');
    expect(hex().classList.contains('is-invalid')).toBe(false);
    expect(apply().disabled).toBe(true);

    type('#123456');
    expect(hex().classList.contains('is-invalid')).toBe(false);
    expect(apply().disabled).toBe(false);
  });

  it('✔ writes the typed color', () => {
    const cb = vi.fn();
    picker.showStrokePicker(cb);
    type('#00acc1');

    click(apply());

    expect(cb).toHaveBeenCalledOnce();
    expect(cb.mock.calls[0][0]).toMatchObject({color: '#00acc1'});
    expect(picker.isStrokePickerShown()).toBe(false);
  });

  it('Enter on a bad color does nothing and leaves the picker up', () => {
    const cb = vi.fn();
    picker.showStrokePicker(cb);
    type('#zzzzzz');

    enter();

    expect(cb).not.toHaveBeenCalled();
    expect(picker.isStrokePickerShown()).toBe(true);
  });
});

describe('presses keep the textarea’s focus', () => {
  it('on every control but the HEX field', () => {
    picker.showStrokePicker(vi.fn());
    const controls = [
      q('#dmna-stroke-modal [data-color="#000000"]'),
      q('#dmna-stroke-modal [data-color="transparent"]'),
      apply(),
      toggle(),
      thickness(2),
      q('#dmna-stroke-advanced [data-side="top"]'),
    ];
    for (const c of controls) {
      const down = new MouseEvent('mousedown', {
        bubbles: true,
        cancelable: true,
      });
      c.dispatchEvent(down);
      expect(down.defaultPrevented).toBe(true);
    }
  });

  it('a press on the dim overlay goes no further than it', () => {
    picker.showStrokePicker(vi.fn());
    const above = vi.fn();
    document
      .getElementById('dmna-popover')!
      .addEventListener('mousedown', above);
    const down = new MouseEvent('mousedown', {bubbles: true, cancelable: true});

    q('#dmna-stroke-overlay').dispatchEvent(down);

    expect(down.defaultPrevented).toBe(true);
    expect(above).not.toHaveBeenCalled();
  });
});

describe('taps that are not outside taps', () => {
  it('a tap inside the picker leaves it up', () => {
    picker.showStrokePicker(vi.fn());
    tap(hex());
    tap(advanced());
    expect(picker.isStrokePickerShown()).toBe(true);
  });

  it('a tap on a color button is the button’s', () => {
    picker.showStrokePicker(vi.fn());
    tap(q('.dmna-style-color-stroke'));
    expect(picker.isStrokePickerShown()).toBe(true);
  });

  it('a tap while it is closed does nothing', () => {
    vi.useFakeTimers();
    picker.createStrokePicker();
    const behind = vi.fn();
    const outside = q('#outside');
    outside.addEventListener('click', behind);

    tap(outside);
    click(outside);

    expect(behind).toHaveBeenCalledOnce();
  });

  it('a tap in the style panel closes it but lets the click through', () => {
    const cb = vi.fn();
    picker.showStrokePicker(cb);
    const panel = q('#dmna-style-popover');
    const inside = vi.fn();
    panel.addEventListener('click', inside);

    tap(panel);
    click(panel);

    expect(picker.isStrokePickerShown()).toBe(false);
    expect(inside).toHaveBeenCalledOnce();
    expect(cb).not.toHaveBeenCalled();
  });
});

describe('the stroke it opens on', () => {
  it('a shape without a color: the shape shown, the field empty', () => {
    picker.showStrokePicker(vi.fn(), {
      color: null,
      shape: {thickness: 3, sides: ['top', 'right', 'bottom', 'left']},
    });

    expect(hex().value).toBe('');
    expect(apply().disabled).toBe(true);
    expect(thickness(3).classList.contains('is-active')).toBe(true);
    expect(advanced().classList.contains('is-open')).toBe(true);
  });

  it('a 1 px stroke on all four sides leaves Advanced closed', () => {
    picker.showStrokePicker(vi.fn(), {
      color: '#000000',
      shape: {thickness: 1, sides: ['top', 'right', 'bottom', 'left']},
    });
    expect(advanced().classList.contains('is-open')).toBe(false);
  });

  it('a custom stroke: no thickness lit and a note, until one is picked', () => {
    picker.showStrokePicker(vi.fn(), {color: '#000000', shape: null});
    expect(custom().hidden).toBe(false);
    expect(
      document.querySelectorAll('.dmna-stroke-thickness-btn.is-active'),
    ).toHaveLength(0);
    expect(advanced().classList.contains('is-open')).toBe(true);

    click(thickness(2));

    expect(custom().hidden).toBe(true);
    expect(thickness(2).classList.contains('is-active')).toBe(true);
  });

  it('the next opening starts without the note', () => {
    picker.showStrokePicker(vi.fn(), {color: '#000000', shape: null});
    picker.hideStrokePicker();
    picker.showStrokePicker(vi.fn());
    expect(custom().hidden).toBe(true);
  });
});

describe('after it closed', () => {
  it('a late click on a swatch or the transparent tile writes nothing', () => {
    const cb = vi.fn();
    picker.showStrokePicker(cb);
    click(q('#dmna-stroke-modal [data-color="transparent"]'));
    expect(cb).toHaveBeenCalledExactlyOnceWith(null);
    textarea.blur();

    click(q('#dmna-stroke-modal [data-color="transparent"]'));
    click(q('#dmna-stroke-modal [data-color="#000000"]'));

    expect(cb).toHaveBeenCalledOnce();
    // The selection comes back to the textarea instead.
    expect(document.activeElement).toBe(textarea);
  });

  it('closing without a textarea to give back is quiet', () => {
    picker.showStrokePicker(vi.fn());
    textarea.remove();
    expect(() => picker.closeStrokePicker()).not.toThrow();
    expect(picker.isStrokePickerShown()).toBe(false);
  });
});
