/**
 * Unit tests for the style panel's four sub-modals: link, ruby, color
 * and stroke pickers (src/ui/{link-popover,ruby-popover,color-picker,
 * stroke-picker}.ts).
 *
 * Covers what CLAUDE.md fixes as rules: the IME guard on Enter
 * (`isComposing` and Safari's keyCode 229), the outside-tap close with
 * its paired click suppression and 500 ms TTL, and the link filter
 * that keeps only what Danbooru's NoteSanitizer keeps.
 */

vi.mock('../src/ui/popover', () => ({
  getPopoverInputElement: () =>
    document.getElementById('test-ta') as HTMLTextAreaElement | null,
}));
vi.mock('../src/ui/popover-embed', () => ({
  getEyedropOriginalView: () => null,
}));
// The eyedropper's copy of the image never loads here: a failed load
// would turn it off for the tests after.
vi.mock('../src/api/image-pixels', () => ({
  corsImageFailed: () => false,
  loadCorsImage: () => new Promise(() => {}),
  readCoverPixels: () => null,
}));

import {
  getColorPickerTarget,
  hideColorPicker,
  isColorPickerShown,
  showColorPicker,
} from '../src/ui/color-picker';
import {isImageEyedropWaiting} from '../src/ui/image-eyedrop';
import {
  isLinkPopoverShown,
  normalizeUrl,
  showLinkPopover,
} from '../src/ui/link-popover';
import {isRubyPopoverShown, showRubyPopover} from '../src/ui/ruby-popover';
import {
  closeStrokePicker,
  isStrokePickerShown,
  showStrokePicker,
  StrokePick,
} from '../src/ui/stroke-picker';

let textarea: HTMLTextAreaElement;
let outside: HTMLElement;

beforeAll(() => {
  // One host for the whole file: the modules keep their DOM once built.
  document.body.innerHTML = `
    <div id="dmna-popover"><textarea id="test-ta">some text</textarea></div>
    <div id="dmna-style-popover">
      <button class="dmna-style-btn-link"></button>
      <button class="dmna-style-color-text"></button>
      <button class="dmna-style-color-bg"></button>
      <button class="dmna-style-color-stroke"></button>
    </div>
    <div id="outside"></div>`;
  textarea = document.getElementById('test-ta') as HTMLTextAreaElement;
  outside = document.getElementById('outside') as HTMLElement;
});

afterEach(() => {
  vi.useRealTimers();
});

function el<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`#${id} missing`);
  return found as T;
}

function enter(
  target: HTMLElement,
  ime: 'none' | 'composing' | 'safari' = 'none',
): void {
  const e = new KeyboardEvent('keydown', {
    key: 'Enter',
    bubbles: true,
    cancelable: true,
    isComposing: ime === 'composing',
  });
  if (ime === 'safari') {
    Object.defineProperty(e, 'keyCode', {value: 229});
  }
  target.dispatchEvent(e);
}

function type(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input', {bubbles: true}));
}

function click(target: Element): boolean {
  return target.dispatchEvent(
    new MouseEvent('click', {bubbles: true, cancelable: true}),
  );
}

/** A tap: pointerdown + pointerup at one spot (what listenDocumentTap reads). */
function tap(target: Element): void {
  const opts = {bubbles: true, cancelable: true, clientX: 5, clientY: 5};
  target.dispatchEvent(new PointerEvent('pointerdown', opts));
  target.dispatchEvent(new PointerEvent('pointerup', opts));
}

describe('normalizeUrl', () => {
  it.each([
    ['https://example.com/a', 'https://example.com/a'],
    ['HTTP://example.com', 'HTTP://example.com'],
    ['  https://example.com/a b  ', 'https://example.com/a b'],
    ['https://danbooru.donmai.us/posts/1', '/posts/1'],
    ['http://DANBOORU.donmai.us/wiki_pages/tn', '/wiki_pages/tn'],
    ['/posts?tags=a&b', '/posts?tags=a&b'],
    ['posts/1', 'posts/1'],
    ['#top', '#top'],
    ['https://example.com/?q=a:b', 'https://example.com/?q=a:b'],
    ['https://example.com/"onmouseover=x', 'https://example.com/onmouseover=x'],
    ['https://example.com/<b>', 'https://example.com/b'],
  ])('keeps %j as %j', (input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });

  it.each([
    ['javascript:alert(1)'],
    ['  JavaScript:alert(1)'],
    ['java\tscript:alert(1)'],
    ['java\nscript:alert(1)'],
    ['\u0001javascript:alert(1)'],
    ['javascript\u007f:alert(1)'],
    ['javascript&#58;alert(1)'],
    ['javascript&colon;alert(1)'],
    ['data:text/html,<script>alert(1)</script>'],
    ['vbscript:msgbox(1)'],
    ['file:///etc/passwd'],
    ['mailto:someone@example.com'],
    ['https://danbooru.donmai.usjavascript:alert(1)'],
    // Danbooru drops any scheme but http(s); a bare host:port reads as one.
    ['example.com:8080/x'],
  ])('refuses %j', input => {
    expect(normalizeUrl(input)).toBe('');
  });
});

describe('link popover', () => {
  it('Enter hands back the normalized URL and closes', () => {
    const cb = vi.fn();
    showLinkPopover(cb);
    const input = el<HTMLInputElement>('dmna-link-modal-input');
    expect(document.activeElement).toBe(input);
    type(input, ' https://danbooru.donmai.us/posts/7 ');
    enter(input);
    expect(cb).toHaveBeenCalledExactlyOnceWith('/posts/7');
    expect(isLinkPopoverShown()).toBe(false);
  });

  it.each(['composing', 'safari'] as const)(
    'an Enter that commits an IME candidate (%s) does nothing',
    ime => {
      const cb = vi.fn();
      showLinkPopover(cb);
      const input = el<HTMLInputElement>('dmna-link-modal-input');
      type(input, 'https://example.com');
      enter(input, ime);
      expect(cb).not.toHaveBeenCalled();
      expect(isLinkPopoverShown()).toBe(true);
    },
  );

  it('a refused URL closes without a wrap and gives the textarea back', () => {
    const cb = vi.fn();
    showLinkPopover(cb);
    type(el<HTMLInputElement>('dmna-link-modal-input'), 'java\tscript:x');
    click(el('dmna-link-modal-confirm'));
    expect(cb).not.toHaveBeenCalled();
    expect(isLinkPopoverShown()).toBe(false);
    expect(document.activeElement).toBe(textarea);
  });

  it('the dim overlay cancels', () => {
    const cb = vi.fn();
    showLinkPopover(cb);
    type(el<HTMLInputElement>('dmna-link-modal-input'), 'https://a.b');
    click(el('dmna-link-overlay'));
    expect(cb).not.toHaveBeenCalled();
    expect(isLinkPopoverShown()).toBe(false);
  });

  it('a tap on the link button leaves it to the button', () => {
    showLinkPopover(vi.fn());
    tap(document.querySelector('.dmna-style-btn-link') as Element);
    expect(isLinkPopoverShown()).toBe(true);
  });

  it('opening it closes another sub-modal', () => {
    showRubyPopover(vi.fn());
    showLinkPopover(vi.fn());
    expect(isRubyPopoverShown()).toBe(false);
    expect(isLinkPopoverShown()).toBe(true);
  });
});

describe('outside tap', () => {
  it.each([
    ['link', () => showLinkPopover(vi.fn()), isLinkPopoverShown],
    ['ruby', () => showRubyPopover(vi.fn()), isRubyPopoverShown],
    ['color', () => showColorPicker('text', vi.fn()), isColorPickerShown],
    ['stroke', () => showStrokePicker(vi.fn()), isStrokePickerShown],
  ] as const)(
    '%s: a tap off both popovers closes it and swallows its click',
    (_name, open, shown) => {
      vi.useFakeTimers();
      open();
      const behind = vi.fn();
      outside.addEventListener('click', behind);
      tap(outside);
      expect(shown()).toBe(false);
      expect(click(outside)).toBe(false);
      expect(behind).not.toHaveBeenCalled();
      // Only that one click.
      click(outside);
      expect(behind).toHaveBeenCalledTimes(1);
      outside.removeEventListener('click', behind);
    },
  );

  it.each([
    ['link', () => showLinkPopover(vi.fn())],
    ['ruby', () => showRubyPopover(vi.fn())],
    ['color', () => showColorPicker('bg', vi.fn())],
    ['stroke', () => showStrokePicker(vi.fn())],
  ] as const)(
    '%s: the suppression ends after 500 ms when no click comes',
    (_name, open) => {
      vi.useFakeTimers();
      open();
      tap(outside);
      vi.advanceTimersByTime(500);
      const behind = vi.fn();
      outside.addEventListener('click', behind);
      click(outside);
      expect(behind).toHaveBeenCalledTimes(1);
      outside.removeEventListener('click', behind);
    },
  );

  it('a tap inside the note popover closes it but lets the click through', () => {
    showRubyPopover(vi.fn());
    tap(textarea);
    expect(isRubyPopoverShown()).toBe(false);
    const inside = vi.fn();
    textarea.addEventListener('click', inside);
    click(textarea);
    expect(inside).toHaveBeenCalledTimes(1);
    textarea.removeEventListener('click', inside);
  });

  it('a drag is not a tap', () => {
    showRubyPopover(vi.fn());
    const opts = {bubbles: true, clientX: 5, clientY: 5};
    outside.dispatchEvent(new PointerEvent('pointerdown', opts));
    outside.dispatchEvent(
      new PointerEvent('pointermove', {...opts, clientX: 80}),
    );
    outside.dispatchEvent(
      new PointerEvent('pointerup', {...opts, clientX: 80}),
    );
    expect(isRubyPopoverShown()).toBe(true);
    tap(textarea);
  });
});

describe('ruby popover', () => {
  it('Enter hands back the trimmed reading', () => {
    const cb = vi.fn();
    showRubyPopover(cb);
    const input = el<HTMLInputElement>('dmna-ruby-modal-input');
    type(input, '  ふりがな ');
    enter(input);
    expect(cb).toHaveBeenCalledExactlyOnceWith('ふりがな');
    expect(isRubyPopoverShown()).toBe(false);
  });

  it.each(['composing', 'safari'] as const)(
    'an Enter that commits an IME candidate (%s) does nothing',
    ime => {
      const cb = vi.fn();
      showRubyPopover(cb);
      const input = el<HTMLInputElement>('dmna-ruby-modal-input');
      type(input, 'ふり');
      enter(input, ime);
      expect(cb).not.toHaveBeenCalled();
      expect(isRubyPopoverShown()).toBe(true);
    },
  );

  it('a blank reading closes without a wrap', () => {
    const cb = vi.fn();
    showRubyPopover(cb);
    type(el<HTMLInputElement>('dmna-ruby-modal-input'), '   ');
    click(el('dmna-ruby-modal-confirm'));
    expect(cb).not.toHaveBeenCalled();
    expect(isRubyPopoverShown()).toBe(false);
  });

  it('opens empty each time', () => {
    showRubyPopover(vi.fn());
    type(el<HTMLInputElement>('dmna-ruby-modal-input'), 'old');
    showRubyPopover(vi.fn());
    expect(el<HTMLInputElement>('dmna-ruby-modal-input').value).toBe('');
  });
});

describe('taps that keep the link or ruby popover', () => {
  it.each([
    ['link', () => showLinkPopover(vi.fn()), isLinkPopoverShown],
    ['ruby', () => showRubyPopover(vi.fn()), isRubyPopoverShown],
  ] as const)('%s: a tap inside it stays open', (name, open, shown) => {
    open();
    tap(el(`dmna-${name}-modal-input`));
    expect(shown()).toBe(true);
    tap(textarea);
  });

  it('ruby: a tap on the ruby button leaves it to the button', () => {
    const btn = document.createElement('button');
    btn.className = 'dmna-style-btn-ruby';
    el('dmna-style-popover').appendChild(btn);
    showRubyPopover(vi.fn());
    tap(btn);
    expect(isRubyPopoverShown()).toBe(true);
    tap(textarea);
    btn.remove();
  });

  it.each([
    ['link', () => showLinkPopover(vi.fn()), isLinkPopoverShown],
    ['ruby', () => showRubyPopover(vi.fn()), isRubyPopoverShown],
  ] as const)(
    '%s: closes as usual when the note textarea is gone',
    (name, open, shown) => {
      open();
      textarea.id = 'test-ta-away';
      try {
        click(el(`dmna-${name}-overlay`));
        expect(shown()).toBe(false);
        expect(document.activeElement).not.toBe(textarea);
      } finally {
        textarea.id = 'test-ta';
      }
    },
  );
});

describe('without the note popover', () => {
  let host: HTMLElement;
  const modals = (name: string) =>
    document.querySelectorAll(`#dmna-${name}-modal`).length;

  beforeEach(() => {
    host = el('dmna-popover');
    host.remove();
    vi.resetModules();
  });

  afterEach(() => {
    document.body.prepend(host);
  });

  it('link: opens nothing and builds nothing', async () => {
    const fresh = await import('../src/ui/link-popover');
    const before = modals('link');
    fresh.showLinkPopover(vi.fn());
    expect(fresh.isLinkPopoverShown()).toBe(false);
    expect(modals('link')).toBe(before);
  });

  it('ruby: opens nothing and builds nothing', async () => {
    const fresh = await import('../src/ui/ruby-popover');
    const before = modals('ruby');
    fresh.showRubyPopover(vi.fn());
    expect(fresh.isRubyPopoverShown()).toBe(false);
    expect(modals('ruby')).toBe(before);
  });
});

describe('color picker', () => {
  function swatch(color: string): HTMLElement {
    return document.querySelector(
      `#dmna-color-modal [data-color="${color}"]`,
    ) as HTMLElement;
  }

  it('black on text means no color; on a background it is black', () => {
    const text = vi.fn();
    showColorPicker('text', text);
    click(swatch('#000000'));
    expect(text).toHaveBeenCalledExactlyOnceWith('');
    const bg = vi.fn();
    showColorPicker('bg', bg);
    click(swatch('#000000'));
    expect(bg).toHaveBeenCalledExactlyOnceWith('#000000');
  });

  it('shows the transparent swatch for a background only', () => {
    showColorPicker('text', vi.fn());
    expect(swatch('transparent').style.display).toBe('none');
    showColorPicker('bg', vi.fn());
    expect(swatch('transparent').style.display).toBe('');
    const bg = vi.fn();
    showColorPicker('bg', bg);
    click(swatch('transparent'));
    expect(bg).toHaveBeenCalledExactlyOnceWith('');
    // Beside the HEX field, so the fourteen colors are two full lines.
    expect(swatch('transparent').parentElement!.id).toBe(
      'dmna-color-input-row',
    );
    expect(
      document.querySelectorAll('#dmna-color-swatches .dmna-color-swatch'),
    ).toHaveLength(14);
  });

  it('applies a typed HEX only once it is valid', () => {
    const cb = vi.fn();
    showColorPicker('text', cb);
    const input = el<HTMLInputElement>('dmna-color-hex');
    const apply = el<HTMLButtonElement>('dmna-color-apply');
    type(input, '#12');
    expect(apply.disabled).toBe(true);
    expect(input.classList.contains('is-invalid')).toBe(true);
    enter(input);
    expect(cb).not.toHaveBeenCalled();
    type(input, '1e88e5');
    expect(apply.disabled).toBe(false);
    enter(input);
    expect(cb).toHaveBeenCalledExactlyOnceWith('#1e88e5');
  });

  it('a typed #000000 on text means no color', () => {
    const cb = vi.fn();
    showColorPicker('text', cb);
    type(el<HTMLInputElement>('dmna-color-hex'), '#000000');
    click(el('dmna-color-apply'));
    expect(cb).toHaveBeenCalledExactlyOnceWith('');
  });

  it.each(['composing', 'safari'] as const)(
    'an Enter that commits an IME candidate (%s) does nothing',
    ime => {
      const cb = vi.fn();
      showColorPicker('bg', cb);
      const input = el<HTMLInputElement>('dmna-color-hex');
      type(input, '#ffffff');
      enter(input, ime);
      expect(cb).not.toHaveBeenCalled();
      expect(isColorPickerShown()).toBe(true);
    },
  );

  it('knows which button opened it, and a tap on a color button is the button’s', () => {
    showColorPicker('bg', vi.fn());
    expect(getColorPickerTarget()).toBe('bg');
    tap(document.querySelector('.dmna-style-color-text') as Element);
    expect(isColorPickerShown()).toBe(true);
    click(el('dmna-color-overlay'));
    expect(getColorPickerTarget()).toBeNull();
  });
});

describe('stroke picker', () => {
  function swatch(color: string): HTMLElement {
    return document.querySelector(
      `#dmna-stroke-modal [data-color="${color}"]`,
    ) as HTMLElement;
  }
  function side(name: string): HTMLInputElement {
    return document.querySelector(
      `#dmna-stroke-advanced [data-side="${name}"]`,
    ) as HTMLInputElement;
  }

  it('a swatch writes a 1 px stroke on all four sides', () => {
    const cb = vi.fn<(pick: StrokePick | null) => void>();
    showStrokePicker(cb);
    click(swatch('#FFFFFF'));
    expect(cb).toHaveBeenCalledExactlyOnceWith({
      color: '#FFFFFF',
      textShadow:
        '0 -1px 0 #FFFFFF, 1px 0 0 #FFFFFF, 0 1px 0 #FFFFFF, -1px 0 0 #FFFFFF',
      shapeChanged: false,
    });
  });

  it('thickness and sides change the shape', () => {
    const cb = vi.fn<(pick: StrokePick | null) => void>();
    showStrokePicker(cb);
    click(document.querySelector('[data-thickness="2"]') as HTMLButtonElement);
    side('top').checked = false;
    side('top').dispatchEvent(new Event('change'));
    type(el<HTMLInputElement>('dmna-stroke-hex'), '#000000');
    enter(el('dmna-stroke-hex'));
    expect(cb).toHaveBeenCalledExactlyOnceWith({
      color: '#000000',
      textShadow: '2px 0 0 #000000, 0 2px 0 #000000, -2px 0 0 #000000',
      shapeChanged: true,
    });
  });

  it('no side checked writes nothing', () => {
    const cb = vi.fn();
    showStrokePicker(cb);
    for (const s of ['top', 'right', 'bottom', 'left']) side(s).checked = false;
    click(swatch('#000000'));
    expect(cb).not.toHaveBeenCalled();
    expect(isStrokePickerShown()).toBe(false);
  });

  it('the transparent swatch removes the stroke', () => {
    const cb = vi.fn();
    showStrokePicker(cb);
    click(swatch('transparent'));
    expect(cb).toHaveBeenCalledExactlyOnceWith(null);
  });

  it('opens on the selection’s stroke', () => {
    showStrokePicker(vi.fn(), {
      color: '#e53935',
      shape: {thickness: 2, sides: ['left', 'right']},
    });
    const input = el<HTMLInputElement>('dmna-stroke-hex');
    expect(input.value).toBe('#E53935');
    expect(el<HTMLButtonElement>('dmna-stroke-apply').disabled).toBe(false);
    expect(el('dmna-stroke-advanced').classList.contains('is-open')).toBe(true);
    expect(side('top').checked).toBe(false);
    expect(side('left').checked).toBe(true);
    // A reopening starts over.
    showStrokePicker(vi.fn());
    expect(input.value).toBe('');
    expect(side('top').checked).toBe(true);
    expect(el('dmna-stroke-advanced').classList.contains('is-open')).toBe(
      false,
    );
  });

  describe('live and closing keeps (Task 7.12)', () => {
    const thickness = (t: number) =>
      click(document.querySelector(`[data-thickness="${t}"]`) as HTMLElement);
    const uncheck = (name: string) => {
      side(name).checked = false;
      side(name).dispatchEvent(new Event('change'));
    };
    const RED = {color: '#e53935', shape: {thickness: 1, sides: []}};

    it('a thickness or side is written at once, the picker staying open', () => {
      const done = vi.fn();
      const live = vi.fn<(pick: StrokePick | null) => void>();
      showStrokePicker(done, {...RED, shape: null}, live);
      thickness(2);
      uncheck('top');
      expect(isStrokePickerShown()).toBe(true);
      expect(live).toHaveBeenCalledTimes(2);
      expect(live).toHaveBeenLastCalledWith({
        color: '#E53935',
        textShadow: '2px 0 0 #E53935, 0 2px 0 #E53935, -2px 0 0 #E53935',
        shapeChanged: true,
      });
      // Closing keeps it: nothing left to write.
      closeStrokePicker();
      expect(isStrokePickerShown()).toBe(false);
      expect(done).not.toHaveBeenCalled();
    });

    it('no side left takes the stroke out', () => {
      const live = vi.fn();
      showStrokePicker(vi.fn(), {...RED, shape: null}, live);
      for (const s of ['top', 'right', 'bottom', 'left']) uncheck(s);
      expect(live).toHaveBeenLastCalledWith(null);
    });

    it('without a color the shape waits, and closing applies it with one', () => {
      const done = vi.fn();
      const live = vi.fn();
      showStrokePicker(done, null, live);
      thickness(3);
      expect(live).not.toHaveBeenCalled();
      type(el<HTMLInputElement>('dmna-stroke-hex'), '#000000');
      closeStrokePicker();
      expect(done).toHaveBeenCalledExactlyOnceWith({
        color: '#000000',
        textShadow:
          '0 -3px 0 #000000, 3px 0 0 #000000, 0 3px 0 #000000, -3px 0 0 #000000',
        shapeChanged: true,
      });
    });

    it('a color typed but not applied is applied by the overlay or a tap outside', () => {
      for (const close of [
        () => click(el('dmna-stroke-overlay')),
        () => tap(outside),
      ]) {
        const done = vi.fn();
        showStrokePicker(done, {...RED, shape: null}, vi.fn());
        type(el<HTMLInputElement>('dmna-stroke-hex'), '#1e88e5');
        close();
        expect(isStrokePickerShown()).toBe(false);
        expect(done).toHaveBeenCalledOnce();
        expect(done.mock.calls[0][0]).toMatchObject({
          color: '#1e88e5',
          shapeChanged: false,
        });
      }
    });

    it('closing with nothing changed writes nothing', () => {
      const done = vi.fn();
      showStrokePicker(done, {...RED, shape: null}, vi.fn());
      type(el<HTMLInputElement>('dmna-stroke-hex'), '#E53935');
      closeStrokePicker();
      showStrokePicker(done, null, vi.fn());
      closeStrokePicker();
      expect(done).not.toHaveBeenCalled();
    });
  });

  it.each(['composing', 'safari'] as const)(
    'an Enter that commits an IME candidate (%s) does nothing',
    ime => {
      const cb = vi.fn();
      showStrokePicker(cb);
      const input = el<HTMLInputElement>('dmna-stroke-hex');
      type(input, '#ffffff');
      enter(input, ime);
      expect(cb).not.toHaveBeenCalled();
      expect(isStrokePickerShown()).toBe(true);
    },
  );
});

describe('picker eyedropper (Task 7.28)', () => {
  const pickers = [
    ['color', 'dmna-color-eyedrop', () => showColorPicker('text', vi.fn())],
    ['stroke', 'dmna-stroke-eyedrop', () => showStrokePicker(vi.fn())],
  ] as const;

  function withImage(on: boolean): void {
    document.querySelector('.note-container')?.remove();
    if (!on) return;
    const container = document.createElement('section');
    container.className = 'note-container';
    container.innerHTML =
      '<img id="image" src="https://cdn.donmai.us/original/x.jpg">';
    document.body.appendChild(container);
  }

  beforeEach(() => {
    // An earlier outside tap may have left its click suppression armed.
    click(outside);
  });

  afterEach(() => {
    hideColorPicker();
    closeStrokePicker();
    withImage(false);
  });

  it.each(pickers)('%s: off when there is no image', (_, id, show) => {
    withImage(false);
    show();
    expect(el<HTMLButtonElement>(id).disabled).toBe(true);
  });

  it.each(pickers)(
    '%s: a press waits for a tap, a second press ends it',
    (_, id, show) => {
      withImage(true);
      show();
      const button = el<HTMLButtonElement>(id);
      expect(button.disabled).toBe(false);
      click(button);
      expect(isImageEyedropWaiting()).toBe(true);
      expect(document.getElementById('dmna-eyedrop-layer')).not.toBeNull();
      expect(button.classList.contains('is-on')).toBe(true);
      expect(button.getAttribute('aria-pressed')).toBe('true');
      click(button);
      expect(isImageEyedropWaiting()).toBe(false);
      expect(document.getElementById('dmna-eyedrop-layer')).toBeNull();
      expect(button.classList.contains('is-on')).toBe(false);
    },
  );

  it.each(pickers)(
    '%s: a tap on the image is not an outside tap',
    (name, id, show) => {
      withImage(true);
      show();
      click(el(id));
      tap(el('dmna-eyedrop-layer'));
      expect(
        name === 'color' ? isColorPickerShown() : isStrokePickerShown(),
      ).toBe(true);
    },
  );

  it.each(pickers)('%s: closing the picker ends the wait', (_, id, show) => {
    withImage(true);
    show();
    click(el(id));
    expect(isImageEyedropWaiting()).toBe(true);
    hideColorPicker();
    closeStrokePicker();
    expect(isImageEyedropWaiting()).toBe(false);
    expect(document.getElementById('dmna-eyedrop-layer')).toBeNull();
    expect(el(id).classList.contains('is-on')).toBe(false);
  });
});
