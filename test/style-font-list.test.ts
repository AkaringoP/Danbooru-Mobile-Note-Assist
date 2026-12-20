/**
 * Unit tests for `ui/style-font-list` (Task 7.38): the style panel's
 * Font list on its own, a fresh module per test. The panel's tests
 * (`test/style-popover.test.ts`) open it from the panel; these cover
 * what the panel never does: syncing before it is built, opening it
 * with no parent or a disabled button, and keys and presses around it.
 */

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {NOTE_FONTS} from '../src/utils/note-fonts';

type FontList = typeof import('../src/ui/style-font-list');

let fl: FontList;
let onPick: ReturnType<typeof vi.fn<(value: string) => void>>;

beforeEach(async () => {
  vi.resetModules();
  fl = await import('../src/ui/style-font-list');
  onPick = vi.fn<(value: string) => void>();
});

afterEach(() => {
  document.body.innerHTML = '';
});

/** Builds the control inside a panel-like parent, as the panel does. */
function build() {
  const parts = fl.buildFontControl(onPick);
  const inner = document.createElement('div');
  inner.appendChild(parts.trigger);
  inner.appendChild(parts.list);
  document.body.appendChild(inner);
  return parts;
}

const options = (list: HTMLElement) =>
  Array.from(list.querySelectorAll<HTMLButtonElement>('.dmna-font-option'));

function key(k: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const e = new KeyboardEvent('keydown', {
    key: k,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  document.dispatchEvent(e);
  return e;
}

describe('syncFontList', () => {
  it('before the control is built does nothing', () => {
    expect(() => fl.syncFontList('comic')).not.toThrow();
  });

  it('shows and marks the font, the default for none or one not listed', () => {
    const {trigger, list} = build();
    const pick = NOTE_FONTS[1];
    fl.syncFontList(pick.value);
    expect(trigger.textContent).toBe(pick.label);
    expect(
      options(list).filter(o => o.getAttribute('aria-selected') === 'true'),
    ).toHaveLength(1);
    fl.syncFontList('no such font');
    expect(trigger.textContent).toBe(NOTE_FONTS[0].label);
    fl.syncFontList(undefined);
    expect(trigger.textContent).toBe(NOTE_FONTS[0].label);
  });
});

describe('opening', () => {
  it('the button opens and closes the list', () => {
    const {trigger, list} = build();
    trigger.click();
    expect(fl.isFontListShown()).toBe(true);
    expect(list.hidden).toBe(false);
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    trigger.click();
    expect(fl.isFontListShown()).toBe(false);
    expect(list.hidden).toBe(true);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('opens with nothing marked yet', () => {
    const {trigger} = build();
    trigger.click();
    expect(fl.isFontListShown()).toBe(true);
  });

  it('does not open from a disabled button or outside a panel', () => {
    const {trigger} = build();
    trigger.disabled = true;
    trigger.dispatchEvent(new MouseEvent('click', {bubbles: true}));
    expect(fl.isFontListShown()).toBe(false);

    vi.resetModules();
    return import('../src/ui/style-font-list').then(fresh => {
      const loose = fresh.buildFontControl(onPick);
      loose.trigger.click();
      expect(fresh.isFontListShown()).toBe(false);
    });
  });

  it('closing a closed list is harmless', () => {
    build();
    fl.closeFontList();
    expect(fl.isFontListShown()).toBe(false);
  });
});

describe('while open', () => {
  it('a pick closes the list and passes its value', () => {
    const {trigger, list} = build();
    trigger.click();
    options(list)[1].click();
    expect(onPick).toHaveBeenCalledWith(NOTE_FONTS[1].value);
    expect(fl.isFontListShown()).toBe(false);
  });

  it('a press on the list or its button keeps it, one elsewhere closes it', () => {
    const {trigger, list} = build();
    trigger.click();
    options(list)[0].dispatchEvent(new Event('pointerdown', {bubbles: true}));
    trigger.dispatchEvent(new Event('pointerdown', {bubbles: true}));
    expect(fl.isFontListShown()).toBe(true);
    document.body.dispatchEvent(new Event('pointerdown', {bubbles: true}));
    expect(fl.isFontListShown()).toBe(false);
  });

  it('Esc closes the list and goes no further; other keys and composing pass', () => {
    const {trigger} = build();
    trigger.click();
    expect(key('a').defaultPrevented).toBe(false);
    expect(key('Escape', {isComposing: true}).defaultPrevented).toBe(false);
    expect(key('Escape', {keyCode: 229}).defaultPrevented).toBe(false);
    expect(fl.isFontListShown()).toBe(true);
    expect(key('Escape').defaultPrevented).toBe(true);
    expect(fl.isFontListShown()).toBe(false);
    // Closed: the listeners are gone.
    expect(key('Escape').defaultPrevented).toBe(false);
  });
});
