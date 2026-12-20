/**
 * Branch tests for `ui/color-picker` (Task 7.43), a fresh module per
 * test with the other sub-modals, the eyedropper and the document tap
 * mocked. `test/sub-modals.test.ts` and `test/style-popover.test.ts`
 * drive the picker through the style panel; these cover the picker on
 * its own: no note popover to live in, black on Text and on BG, the
 * HEX field and its Enter, an outside tap in every place it can land,
 * the click it swallows, and the eyedropper's wait.
 */

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

type EyedropRequest = {
  message: string;
  button: HTMLButtonElement;
  originalView: boolean;
  stillWanted: () => boolean;
  onColor: (color: string) => void;
  onEnd: () => void;
};

const m = vi.hoisted(() => ({
  tap: null as ((e: PointerEvent) => void) | null,
  canEyedrop: true,
  started: true,
  request: null as unknown,
  originalView: false,
  textarea: null as HTMLTextAreaElement | null,
  startImageEyedrop: vi.fn(),
  endImageEyedrop: vi.fn(),
  hideLinkPopover: vi.fn(),
  hideStrokePicker: vi.fn(),
  hideRubyPopover: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../src/ui/image-eyedrop', () => ({
  canEyedropImage: () => m.canEyedrop,
  createEyedropIcon: () => document.createElement('span'),
  endImageEyedrop: m.endImageEyedrop,
  isEyedropTarget: (t: Element) => t.id === 'eyedrop-layer',
  startImageEyedrop: (r: unknown) => {
    m.startImageEyedrop(r);
    m.request = r;
    return m.started;
  },
}));
vi.mock('../src/ui/link-popover', () => ({hideLinkPopover: m.hideLinkPopover}));
vi.mock('../src/ui/stroke-picker', () => ({
  hideStrokePicker: m.hideStrokePicker,
}));
vi.mock('../src/ui/ruby-popover', () => ({hideRubyPopover: m.hideRubyPopover}));
vi.mock('../src/ui/popover', () => ({
  getPopoverInputElement: () => m.textarea,
}));
vi.mock('../src/ui/popover-embed', () => ({
  getEyedropOriginalView: () => m.originalView,
}));
vi.mock('../src/ui/toast', () => ({showToast: m.showToast}));
vi.mock('../src/utils/pointer-tap', () => ({
  listenDocumentTap: (h: (e: PointerEvent) => void) => {
    m.tap = h;
    return () => {};
  },
}));

type Picker = typeof import('../src/ui/color-picker');

let picker: Picker;
let host: HTMLElement;
let onConfirm: ReturnType<typeof vi.fn<(color: string) => void>>;

const $ = <T extends HTMLElement>(sel: string): T =>
  document.querySelector<T>(sel)!;
const swatch = (hex: string): HTMLButtonElement =>
  $(`.dmna-color-swatch[data-color="${hex}"]`);
const hex = (): HTMLInputElement => $('#dmna-color-hex');
const apply = (): HTMLButtonElement => $('#dmna-color-apply');
const eye = (): HTMLButtonElement => $('#dmna-color-eyedrop');
const request = (): EyedropRequest => m.request as EyedropRequest;

function type(value: string): void {
  hex().value = value;
  hex().dispatchEvent(new Event('input'));
}

function enter(init: KeyboardEventInit = {}): KeyboardEvent {
  const e = new KeyboardEvent('keydown', {
    key: 'Enter',
    cancelable: true,
    ...init,
  });
  hex().dispatchEvent(e);
  return e;
}

function tapOn(target: Element | null): PointerEvent {
  const e = new Event('pointerdown', {cancelable: true}) as PointerEvent;
  Object.defineProperty(e, 'target', {value: target});
  m.tap!(e);
  return e;
}

beforeEach(async () => {
  document.body.innerHTML =
    '<div id="dmna-popover"><textarea></textarea></div>' +
    '<div id="dmna-style-popover"><button class="dmna-style-color-text"></button><button class="other"></button></div>' +
    '<div id="eyedrop-layer"></div><div id="image"></div>';
  host = $('#dmna-popover');
  m.textarea = host.querySelector('textarea');
  m.tap = null;
  m.canEyedrop = true;
  m.started = true;
  m.request = null;
  m.originalView = false;
  for (const f of [
    m.startImageEyedrop,
    m.endImageEyedrop,
    m.hideLinkPopover,
    m.hideStrokePicker,
    m.hideRubyPopover,
    m.showToast,
  ]) {
    f.mockReset();
  }
  vi.useFakeTimers();
  vi.resetModules();
  picker = await import('../src/ui/color-picker');
  onConfirm = vi.fn<(color: string) => void>();
});

afterEach(() => {
  picker.hideColorPicker();
  // Earlier modules' capture click listeners stay on the document: let
  // their swallow flags run out.
  vi.advanceTimersByTime(600);
  vi.useRealTimers();
});

describe('opening', () => {
  it('needs the note popover to live in', () => {
    host.remove();
    picker.showColorPicker('text', onConfirm);
    expect(picker.isColorPickerShown()).toBe(false);
    expect(document.getElementById('dmna-color-modal')).toBeNull();
    expect(m.tap).toBeNull();
  });

  it('closes the other sub-modals, and is built once', () => {
    picker.showColorPicker('text', onConfirm);
    picker.showColorPicker('bg', onConfirm);
    expect(m.hideLinkPopover).toHaveBeenCalledTimes(2);
    expect(m.hideStrokePicker).toHaveBeenCalledTimes(2);
    expect(m.hideRubyPopover).toHaveBeenCalledTimes(2);
    expect(document.querySelectorAll('#dmna-color-modal')).toHaveLength(1);
    expect(picker.getColorPickerTarget()).toBe('bg');
    expect($('#dmna-color-modal').dataset.target).toBe('bg');
  });

  it('shows the transparent swatch for BG only', () => {
    picker.showColorPicker('text', onConfirm);
    expect(swatch('transparent').style.display).toBe('none');
    picker.showColorPicker('bg', onConfirm);
    expect(swatch('transparent').style.display).toBe('');
  });

  it('turns the eyedropper off when the image cannot be read', () => {
    m.canEyedrop = false;
    picker.showColorPicker('text', onConfirm);
    expect(eye().disabled).toBe(true);
    m.canEyedrop = true;
    picker.showColorPicker('text', onConfirm);
    expect(eye().disabled).toBe(false);
  });

  it('starts with an empty HEX field and ✔ off', () => {
    picker.showColorPicker('text', onConfirm);
    type('zz');
    picker.hideColorPicker();
    picker.showColorPicker('text', onConfirm);
    expect(hex().value).toBe('');
    expect(hex().classList.contains('is-invalid')).toBe(false);
    expect(apply().disabled).toBe(true);
    expect(document.activeElement).toBe(hex());
  });

  it('has no target while closed', () => {
    expect(picker.getColorPickerTarget()).toBeNull();
    picker.showColorPicker('text', onConfirm);
    picker.hideColorPicker();
    expect(picker.getColorPickerTarget()).toBeNull();
    expect(picker.isColorPickerShown()).toBe(false);
  });
});

describe('swatches', () => {
  it('takes black off on Text and keeps it on BG', () => {
    picker.showColorPicker('text', onConfirm);
    swatch('#000000').click();
    expect(onConfirm).toHaveBeenLastCalledWith('');
    expect(picker.isColorPickerShown()).toBe(false);
    picker.showColorPicker('bg', onConfirm);
    swatch('#000000').click();
    expect(onConfirm).toHaveBeenLastCalledWith('#000000');
    picker.showColorPicker('text', onConfirm);
    swatch('#E53935').click();
    expect(onConfirm).toHaveBeenLastCalledWith('#E53935');
  });

  it('the transparent swatch removes the color', () => {
    picker.showColorPicker('bg', onConfirm);
    swatch('transparent').click();
    expect(onConfirm).toHaveBeenCalledWith('');
  });

  it('a press after it closed only gives the text its selection back', () => {
    picker.showColorPicker('text', onConfirm);
    picker.hideColorPicker();
    m.textarea!.value = 'hello';
    m.textarea!.setSelectionRange(1, 3);
    // Set again, so a phone paints the selection after the focus.
    const reselect = vi.spyOn(m.textarea!, 'setSelectionRange');
    swatch('#E53935').click();
    expect(reselect).toHaveBeenCalledWith(1, 3);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(m.textarea);
    expect([m.textarea!.selectionStart, m.textarea!.selectionEnd]).toEqual([
      1, 3,
    ]);
  });

  it('without a textarea a late press does nothing', () => {
    picker.showColorPicker('text', onConfirm);
    picker.hideColorPicker();
    m.textarea = null;
    expect(() => swatch('#E53935').click()).not.toThrow();
  });
});

describe('the HEX field', () => {
  beforeEach(() => picker.showColorPicker('text', onConfirm));

  it('marks a wrong value, not an empty one', () => {
    type('#12');
    expect(apply().disabled).toBe(true);
    expect(hex().classList.contains('is-invalid')).toBe(true);
    type('');
    expect(hex().classList.contains('is-invalid')).toBe(false);
    type('#12ab34');
    expect(apply().disabled).toBe(false);
    expect(hex().classList.contains('is-invalid')).toBe(false);
  });

  it('✔ applies it, black on Text as no color', () => {
    type('#12ab34');
    apply().click();
    expect(onConfirm).toHaveBeenLastCalledWith('#12ab34');
    picker.showColorPicker('text', onConfirm);
    type('#000000');
    apply().click();
    expect(onConfirm).toHaveBeenLastCalledWith('');
    picker.showColorPicker('bg', onConfirm);
    type('#000000');
    apply().click();
    expect(onConfirm).toHaveBeenLastCalledWith('#000000');
  });

  it('Enter applies a good value, not a wrong one or one being composed', () => {
    type('#12');
    expect(enter().defaultPrevented).toBe(true);
    expect(onConfirm).not.toHaveBeenCalled();
    type('#12ab34');
    expect(enter({isComposing: true}).defaultPrevented).toBe(false);
    expect(enter({keyCode: 229}).defaultPrevented).toBe(false);
    expect(onConfirm).not.toHaveBeenCalled();
    hex().dispatchEvent(new KeyboardEvent('keydown', {key: 'a'}));
    expect(onConfirm).not.toHaveBeenCalled();
    enter();
    expect(onConfirm).toHaveBeenCalledWith('#12ab34');
  });
});

describe('a tap outside', () => {
  beforeEach(() => picker.showColorPicker('text', onConfirm));

  it('is not read while the picker is closed', () => {
    picker.hideColorPicker();
    const e = tapOn($('#image'));
    expect(e.defaultPrevented).toBe(false);
  });

  it('keeps it open for no target, the modal, the eyedropper or a color button', () => {
    tapOn(null);
    tapOn(swatch('#E53935'));
    tapOn($('#eyedrop-layer'));
    tapOn($('.dmna-style-color-text'));
    expect(picker.isColorPickerShown()).toBe(true);
  });

  it('inside the note or style popover closes it and lets the tap through', () => {
    const e = tapOn(m.textarea);
    expect(picker.isColorPickerShown()).toBe(false);
    expect(e.defaultPrevented).toBe(false);
    picker.showColorPicker('text', onConfirm);
    expect(tapOn($('#dmna-style-popover .other')).defaultPrevented).toBe(false);
    expect(picker.isColorPickerShown()).toBe(false);
    const click = new MouseEvent('click', {bubbles: true, cancelable: true});
    $('#image').dispatchEvent(click);
    expect(click.defaultPrevented).toBe(false);
  });

  it('anywhere else closes it and swallows that tap and its click', () => {
    const e = tapOn($('#image'));
    expect(picker.isColorPickerShown()).toBe(false);
    expect(e.defaultPrevented).toBe(true);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(m.textarea);
    const onImage = vi.fn();
    $('#image').addEventListener('click', onImage);
    $('#image').click();
    expect(onImage).not.toHaveBeenCalled();
    $('#image').click();
    expect(onImage).toHaveBeenCalledTimes(1);
  });

  it('stops swallowing after 500 ms when no click came', () => {
    tapOn($('#image'));
    vi.advanceTimersByTime(500);
    const onImage = vi.fn();
    $('#image').addEventListener('click', onImage);
    $('#image').click();
    expect(onImage).toHaveBeenCalledTimes(1);
  });
});

describe('the dim overlay', () => {
  it('closes the picker and keeps its press to itself', () => {
    picker.showColorPicker('text', onConfirm);
    const overlay = $('#dmna-color-overlay');
    const onHost = vi.fn();
    host.addEventListener('mousedown', onHost);
    const down = new MouseEvent('mousedown', {bubbles: true, cancelable: true});
    overlay.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(onHost).not.toHaveBeenCalled();
    overlay.click();
    expect(picker.isColorPickerShown()).toBe(false);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(m.textarea);
  });
});

describe('the eyedropper', () => {
  beforeEach(() => picker.showColorPicker('text', onConfirm));

  it('asks for a tap, saying so when the note is hidden', () => {
    eye().click();
    expect(request().message).toBe('Tap a spot to pick its color');
    expect(request().originalView).toBe(false);
    expect(request().button).toBe(eye());
    request().onEnd();
    m.originalView = true;
    eye().click();
    expect(request().message).toBe(
      'Tap a spot to pick its color — note hidden',
    );
    expect(request().originalView).toBe(true);
  });

  it('puts the color read in the HEX field, upper case, for ✔', () => {
    eye().click();
    request().onColor('#12ab34');
    expect(hex().value).toBe('#12AB34');
    expect(apply().disabled).toBe(false);
    expect(picker.isColorPickerShown()).toBe(true);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('only says so for a see-through spot', () => {
    eye().click();
    request().onColor('clear');
    expect(hex().value).toBe('');
    expect(m.showToast).toHaveBeenCalledWith(
      'Clear spot — no color there, try another',
      'info',
    );
  });

  it('a second press ends the wait; once ended a press starts it again', () => {
    eye().click();
    eye().click();
    expect(m.endImageEyedrop).toHaveBeenCalledTimes(1);
    expect(m.startImageEyedrop).toHaveBeenCalledTimes(1);
    request().onEnd();
    eye().click();
    expect(m.startImageEyedrop).toHaveBeenCalledTimes(2);
  });

  it('closing the picker ends the wait, not when none is waiting', () => {
    picker.hideColorPicker();
    expect(m.endImageEyedrop).not.toHaveBeenCalled();
    picker.showColorPicker('text', onConfirm);
    eye().click();
    picker.hideColorPicker();
    expect(m.endImageEyedrop).toHaveBeenCalledTimes(1);
  });

  it('is wanted only while the same picker is up', () => {
    eye().click();
    const wanted = request().stillWanted;
    expect(wanted()).toBe(true);
    picker.showColorPicker('bg', onConfirm);
    expect(wanted()).toBe(false);
    picker.showColorPicker('text', onConfirm);
    expect(wanted()).toBe(true);
    picker.hideColorPicker();
    expect(wanted()).toBe(false);
  });

  it('a wait that could not start turns the button off if the image is gone', () => {
    m.started = false;
    m.canEyedrop = false;
    eye().click();
    expect(eye().disabled).toBe(true);
  });

  it('after a refused start a press tries again, not ends a wait', () => {
    m.started = false;
    eye().click();
    expect(eye().disabled).toBe(false);
    eye().click();
    expect(m.endImageEyedrop).not.toHaveBeenCalled();
    expect(m.startImageEyedrop).toHaveBeenCalledTimes(2);
  });

  it('keeps the focus where it is on a press', () => {
    const down = new MouseEvent('mousedown', {bubbles: true, cancelable: true});
    eye().dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    expect(eye().getAttribute('aria-pressed')).toBe('false');
  });
});
