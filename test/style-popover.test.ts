/**
 * Unit tests for src/ui/style-popover.ts beyond the tag and font cases
 * in popover.test.ts: the link and ruby buttons with their modals, the
 * Text / Strk / BG buttons, the Size select, the font list's keys and
 * outside presses, Preview, the auto-hide that waits for a sub-modal
 * (Task 5.31), what the swatches read, the stroke edge cases, and
 * where the panel sits.
 */

vi.mock('../src/api/posts', () => ({
  fetchPostMeta: vi.fn(() => Promise.resolve({width: 1000, height: 750})),
}));
vi.mock('../src/api/notes', () => ({
  fetchServerNotes: vi.fn(() => Promise.resolve([])),
  apiPreviewNote: vi.fn(),
}));
vi.mock('../src/ui/embed-preview', () => ({
  flushPreviewRequest: vi.fn(),
  setPreviewOriginal: vi.fn(),
}));

import {restorePointer, stubPointer} from './pointer-media';
import {
  NotesStoreHooks,
  clearTextActionsForNote,
  initNotesStore,
  notes,
  popoverUndo,
  setActiveNote,
} from '../src/state/notes-store';
import {setPostMeta} from '../src/state/image-state';
import {NoteState, asTempNoteId} from '../src/types';
import {apiPreviewNote} from '../src/api/notes';
import {POPOVER_OFFSET} from '../src/config';
import {computePopoverPlacement} from '../src/utils/popover-placement';
import {createPopover, hidePopover, showPopover} from '../src/ui/popover';
import {
  getColorPickerTarget,
  hideColorPicker,
  isColorPickerShown,
} from '../src/ui/color-picker';
import {hideLinkPopover, isLinkPopoverShown} from '../src/ui/link-popover';
import {hideRubyPopover, isRubyPopoverShown} from '../src/ui/ruby-popover';
import {hideStrokePicker, isStrokePickerShown} from '../src/ui/stroke-picker';
import {
  applyStrokePick,
  getActiveStyleSnapshot,
  removeSpanStyle,
} from '../src/ui/style-edits';
import {isFontListShown} from '../src/ui/style-font-list';
import {pressStyleShortcut} from '../src/ui/popover-side-stack';
import {
  hideStylePopover,
  isStylePopoverShown,
  refreshStylePopoverState,
  showStylePopover,
  snapToStylableSelection,
  toggleStylePopover,
  updateStylePopoverPosition,
} from '../src/ui/style-popover';

const ST: NoteState = {x: 0, y: 0, w: 100, h: 50, text: ''};
const id = asTempNoteId('temp-sp-1');
/** A four-sided 1 px stroke in `color`, as the Strk picker writes it. */
const stroke = (color: string): string =>
  `1px 1px 0 ${color}, -1px -1px 0 ${color}, 1px -1px 0 ${color}, -1px 1px 0 ${color}`;

let h: NotesStoreHooks;

function hooks(): NotesStoreHooks {
  return {
    onActiveChanged: vi.fn(),
    onNoteRenderRequested: vi.fn(),
    onNoteVisualsChanged: vi.fn(),
    onNoteRemoved: vi.fn(),
    onModeChanged: vi.fn(),
    onViewChanged: vi.fn(),
    onToast: vi.fn(),
    onReopenMenuRequested: vi.fn(),
    hasPendingChanges: vi.fn(() => false),
    onTextUndo: vi.fn(),
    onNotesAdded: vi.fn(),
  };
}

const input = (): HTMLTextAreaElement =>
  document.getElementById('dmna-popover-input') as HTMLTextAreaElement;
const panel = (): HTMLElement => document.getElementById('dmna-style-popover')!;
const q = <T extends HTMLElement>(selector: string): T =>
  document.querySelector<T>(selector)!;
const tagButton = (tag: string): HTMLButtonElement =>
  q(`#dmna-style-popover .dmna-style-btn[data-tag="${tag}"]`);
const colorButton = (which: 'text' | 'stroke' | 'bg'): HTMLButtonElement =>
  q(`#dmna-style-popover .dmna-style-color-${which}`);
const swatch = (which: 'text' | 'stroke' | 'bg'): HTMLElement =>
  q(`#dmna-style-popover .dmna-style-color-${which} .dmna-style-color-swatch`);
const sizeSelect = (): HTMLSelectElement =>
  q('#dmna-style-popover .dmna-style-select[data-control="size"]');
const fontTrigger = (): HTMLButtonElement =>
  q('#dmna-style-popover .dmna-font-trigger');
const fontList = (): HTMLElement => q('#dmna-style-popover .dmna-font-list');

function select(start: number, end: number): void {
  input().focus();
  input().setSelectionRange(start, end);
  document.dispatchEvent(new Event('selectionchange'));
}

/** Selects `part` (its first occurrence) in the textarea. */
function selectPart(part: string): void {
  const at = input().value.indexOf(part);
  if (at < 0) throw new Error(`"${part}" not in the text`);
  select(at, at + part.length);
}

function setText(text: string): void {
  input().value = text;
  input().dispatchEvent(new Event('input', {bubbles: true}));
}

function selected(): string {
  const ta = input();
  return ta.value.slice(ta.selectionStart, ta.selectionEnd);
}

function type(el: HTMLInputElement, value: string): void {
  el.value = value;
  el.dispatchEvent(new Event('input', {bubbles: true}));
}

/**
 * Opens the note on `text` with `part` selected and the panel up, with
 * no undo step yet (the typing that put the text there is not counted).
 */
function openOn(text: string, part: string): void {
  setText(text);
  selectPart(part);
  showStylePopover();
  clearTextActionsForNote(id);
}

/** Undo steps the note has: pops them all, then puts nothing back. */
function undoSteps(): number {
  let n = 0;
  vi.mocked(h.onToast).mockClear();
  for (; n < 10; n++) {
    popoverUndo(id);
    if (vi.mocked(h.onToast).mock.calls.length > 0) break;
  }
  return n;
}

beforeAll(() => {
  createPopover();
});

beforeEach(() => {
  stubPointer('touch');
  notes.clear();
  h = hooks();
  initNotesStore(h);
  setActiveNote(null);
  const st = {...ST, text: 'hello world'};
  notes.set(id, {
    current: {...st},
    initialState: {...st},
    confirmedState: {...st},
    isDeleted: false,
    isServerNote: false,
    everConfirmed: true,
    domElement: null,
  });
  setActiveNote(id);
  showPopover(id);
});

afterEach(() => {
  hideColorPicker();
  hideStrokePicker();
  hideLinkPopover();
  hideRubyPopover();
  hidePopover();
  hideStylePopover();
  restorePointer();
});

describe('link button', () => {
  it('opens the link modal and wraps the selection in the link', () => {
    openOn('hello world', 'hello');
    tagButton('a').click();
    expect(isLinkPopoverShown()).toBe(true);

    type(q('#dmna-link-modal-input'), 'https://example.com/x');
    q('#dmna-link-modal-confirm').click();

    expect(input().value).toBe(
      '<a href="https://example.com/x">hello</a> world',
    );
    expect(selected()).toBe('hello');
    expect(tagButton('a').classList.contains('is-active')).toBe(true);
    expect(undoSteps()).toBe(1);
    expect(notes.get(id)!.current.text).toBe('hello world');
  });

  it('a link inside the selection goes: a link in a link is no link', () => {
    openOn(
      'say <a href="https://a.b">hi</a> now',
      'say <a href="https://a.b">hi</a> now',
    );
    tagButton('a').click();
    type(q('#dmna-link-modal-input'), 'https://c.d');
    q('#dmna-link-modal-confirm').click();

    expect(input().value).toBe('<a href="https://c.d">say hi now</a>');
    expect(selected()).toBe('say hi now');
  });

  it('a second press closes the modal and writes nothing', () => {
    openOn('hello world', 'hello');
    tagButton('a').click();
    tagButton('a').click();

    expect(isLinkPopoverShown()).toBe(false);
    expect(input().value).toBe('hello world');
  });

  it('a press on a link around the selection takes it off', () => {
    openOn('say <a href="https://a.b">hi</a> now', 'hi');
    expect(tagButton('a').classList.contains('is-active')).toBe(true);
    tagButton('a').click();

    expect(isLinkPopoverShown()).toBe(false);
    expect(input().value).toBe('say hi now');
    expect(selected()).toBe('hi');
  });
});

describe('ruby button', () => {
  it('wraps the selection with its reading and selects the whole ruby content', () => {
    openOn('漢字 です', '漢字');
    tagButton('ruby').click();
    expect(isRubyPopoverShown()).toBe(true);

    type(q('#dmna-ruby-modal-input'), 'か<b>ん"じ');
    q('#dmna-ruby-modal-confirm').click();

    expect(input().value).toBe('<ruby>漢字<rt>かbんじ</rt></ruby> です');
    expect(selected()).toBe('漢字<rt>かbんじ</rt>');
    expect(tagButton('ruby').classList.contains('is-active')).toBe(true);
    expect(undoSteps()).toBe(1);
  });

  it('a second press closes the modal and writes nothing', () => {
    openOn('漢字 です', '漢字');
    tagButton('ruby').click();
    tagButton('ruby').click();

    expect(isRubyPopoverShown()).toBe(false);
    expect(input().value).toBe('漢字 です');
  });

  it('taking a ruby off drops every reading in it (Task 5.28)', () => {
    const text = '<ruby>漢<rt>かん</rt>字<rt>じ</rt></ruby>!';
    openOn(text, '漢<rt>かん</rt>字<rt>じ</rt>');
    expect(tagButton('ruby').classList.contains('is-active')).toBe(true);
    tagButton('ruby').click();

    expect(input().value).toBe('漢字!');
    expect(selected()).toBe('漢字');
  });
});

describe('Text and BG buttons', () => {
  it('Text opens the picker, a swatch colors the text, a second press closes it', () => {
    openOn('hello world', 'hello');
    colorButton('text').click();
    expect(getColorPickerTarget()).toBe('text');

    q('#dmna-color-modal .dmna-color-swatch[data-color="#E53935"]').click();
    expect(input().value).toBe(
      '<span style="color: #E53935">hello</span> world',
    );
    expect(colorButton('text').classList.contains('is-active')).toBe(true);
    expect(swatch('text').style.background).toBe('#E53935');

    colorButton('text').click();
    expect(isColorPickerShown()).toBe(true);
    colorButton('text').click();
    expect(isColorPickerShown()).toBe(false);
  });

  it('black on Text takes the color off', () => {
    openOn('<span style="color: #E53935">hello</span> world', 'hello');
    colorButton('text').click();
    q('#dmna-color-modal .dmna-color-swatch[data-color="#000000"]').click();

    expect(input().value).toBe('hello world');
    expect(swatch('text').style.background).toBe('#000');
  });

  it('BG colors the background, Text while BG is open switches the picker, and no color takes it off', () => {
    openOn('hello world', 'hello');
    colorButton('bg').click();
    expect(getColorPickerTarget()).toBe('bg');
    q('#dmna-color-modal .dmna-color-swatch[data-color="#5C6BC0"]').click();

    expect(input().value).toBe(
      '<span style="background-color: #5C6BC0">hello</span> world',
    );
    expect(colorButton('bg').classList.contains('is-active')).toBe(true);
    expect(swatch('bg').style.background).toBe('#5C6BC0');
    expect(
      swatch('bg').classList.contains('dmna-style-color-transparent'),
    ).toBe(false);

    colorButton('bg').click();
    colorButton('text').click();
    expect(getColorPickerTarget()).toBe('text');
    colorButton('bg').click();
    expect(getColorPickerTarget()).toBe('bg');
    q('#dmna-color-modal .dmna-color-swatch-transparent').click();

    expect(input().value).toBe('hello world');
    expect(
      swatch('bg').classList.contains('dmna-style-color-transparent'),
    ).toBe(true);

    selectPart('hello');
    colorButton('bg').click();
    expect(getColorPickerTarget()).toBe('bg');
    colorButton('bg').click();
    expect(isColorPickerShown()).toBe(false);
  });
});

describe('Strk button', () => {
  it('a second press closes the picker keeping a color typed but not applied', () => {
    openOn('hello world', 'hello');
    colorButton('stroke').click();
    expect(isStrokePickerShown()).toBe(true);
    type(q('#dmna-stroke-hex'), '#ff0000');

    colorButton('stroke').click();

    expect(isStrokePickerShown()).toBe(false);
    expect(input().value).toMatch(
      /^<span style="text-shadow: [^"]*#ff0000[^"]*">hello<\/span> world$/i,
    );
    expect(colorButton('stroke').classList.contains('is-active')).toBe(true);
  });

  it('a thickness changed with a color typed is written at once, all of it one undo step (Task 7.12)', () => {
    openOn('hello world', 'hello');
    colorButton('stroke').click();
    const hex = q<HTMLInputElement>('#dmna-stroke-hex');
    type(hex, '#ff0000');
    hex.focus();

    q(
      '#dmna-stroke-advanced .dmna-stroke-thickness-btn[data-thickness="2"]',
    ).click();
    const first = input().value;
    expect(first).toMatch(/text-shadow: [^"]*2px[^"]*#ff0000/i);
    expect(isStrokePickerShown()).toBe(true);
    expect(document.activeElement).toBe(hex);

    q(
      '#dmna-stroke-advanced .dmna-stroke-thickness-btn[data-thickness="3"]',
    ).click();
    expect(input().value).not.toBe(first);
    expect(input().value).toMatch(/text-shadow: [^"]*3px/);

    colorButton('stroke').click();
    expect(isStrokePickerShown()).toBe(false);
    expect(undoSteps()).toBe(1);
    expect(notes.get(id)!.current.text).toBe('hello world');
  });
});

describe('Size select', () => {
  it('a size wraps the selection, Default takes it off', () => {
    openOn('hello world', 'hello');
    const size = sizeSelect();
    size.value = '125%';
    size.dispatchEvent(new Event('change'));

    expect(input().value).toBe(
      '<span style="font-size: 125%">hello</span> world',
    );
    expect(sizeSelect().value).toBe('125%');

    size.value = 'normal';
    size.dispatchEvent(new Event('change'));
    expect(input().value).toBe('hello world');
    expect(sizeSelect().value).toBe('normal');
  });

  it('a size it has no option for shows Default', () => {
    openOn('<span style="font-size: 110%">hello</span> world', 'hello');
    expect(sizeSelect().value).toBe('normal');
  });

  it('leaving the select gives the textarea its focus and selection back', () => {
    openOn('hello world', 'world');
    sizeSelect().focus();
    sizeSelect().dispatchEvent(new Event('blur'));

    expect(document.activeElement).toBe(input());
    expect(selected()).toBe('world');
  });
});

describe('font list: keys and presses', () => {
  const esc = (init: KeyboardEventInit = {}): KeyboardEvent => {
    const e = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
      ...init,
    });
    input().dispatchEvent(e);
    return e;
  };

  beforeEach(() => {
    openOn('hello world', 'hello');
    fontTrigger().click();
    expect(isFontListShown()).toBe(true);
  });

  it('Esc closes the list only', () => {
    const e = esc();
    expect(e.defaultPrevented).toBe(true);
    expect(isFontListShown()).toBe(false);
    expect(fontList().hidden).toBe(true);
    expect(isStylePopoverShown()).toBe(true);
  });

  it('Esc while composing leaves it open', () => {
    esc({isComposing: true});
    expect(isFontListShown()).toBe(true);
    const safari = new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(safari, 'keyCode', {value: 229});
    input().dispatchEvent(safari);
    expect(isFontListShown()).toBe(true);
  });

  it('a press on the list keeps it, a press elsewhere closes it', () => {
    const row = q('#dmna-style-popover .dmna-font-option[data-value="comic"]');
    row.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
    expect(isFontListShown()).toBe(true);
    input().dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
    expect(isFontListShown()).toBe(false);
  });

  it('the button closes it again', () => {
    fontTrigger().click();
    expect(isFontListShown()).toBe(false);
    expect(fontTrigger().getAttribute('aria-expanded')).toBe('false');
  });
});

describe('Preview', () => {
  const toggle = (): HTMLButtonElement =>
    document.getElementById('dmna-popover-mode-toggle') as HTMLButtonElement;

  it('turns every control off, drops the highlights and closes the font list', async () => {
    vi.mocked(apiPreviewNote).mockResolvedValueOnce({
      sanitized_body: '<b>hello</b> world',
    } as Awaited<ReturnType<typeof apiPreviewNote>>);
    openOn('<b>hello</b> world', 'hello');
    expect(tagButton('b').classList.contains('is-active')).toBe(true);
    fontTrigger().click();

    toggle().click();
    await vi.waitFor(() => expect(toggle().disabled).toBe(false));

    expect(isStylePopoverShown()).toBe(true);
    expect(isFontListShown()).toBe(false);
    const controls = panel().querySelectorAll<HTMLButtonElement>(
      '.dmna-style-btn, .dmna-style-select, .dmna-font-trigger',
    );
    expect(controls.length).toBeGreaterThan(10);
    controls.forEach(c => expect(c.disabled).toBe(true));
    expect(panel().querySelectorAll('.is-active')).toHaveLength(0);

    fontTrigger().click();
    expect(isFontListShown()).toBe(false);
    toggle().click();
  });
});

describe('the panel waits for its sub-modals before closing (Task 5.31)', () => {
  it('closes when the selection goes and no picker is up', () => {
    openOn('hello world', 'hello');
    select(2, 2);
    expect(isStylePopoverShown()).toBe(false);
  });

  it.each([
    ['Text', () => colorButton('text').click(), isColorPickerShown],
    ['Strk', () => colorButton('stroke').click(), isStrokePickerShown],
    ['link', () => tagButton('a').click(), isLinkPopoverShown],
    ['ruby', () => tagButton('ruby').click(), isRubyPopoverShown],
  ])('stays while the %s picker is up', (_name, open, shown) => {
    openOn('hello world', 'hello');
    open();
    expect(shown()).toBe(true);

    // The selection the picker's focus leaves the textarea with, read
    // by the next refresh (whichever path runs it).
    input().setSelectionRange(2, 2);
    refreshStylePopoverState();

    expect(isStylePopoverShown()).toBe(true);
    panel()
      .querySelectorAll<HTMLButtonElement>('.dmna-style-btn')
      .forEach(b => expect(b.disabled).toBe(true));
  });
});

describe('what the panel reads from the selection', () => {
  it('a text-shadow it cannot split shows its first color on Strk', () => {
    openOn(
      '<span style="text-shadow: 0 0 #ff0000, 1px 1px #00ff00">hello</span> world',
      'hello',
    );
    expect(colorButton('stroke').classList.contains('is-active')).toBe(true);
    expect(swatch('stroke').style.background).toBe('#ff0000');
  });

  it('a stroke on an element around the selection lights Strk too', () => {
    openOn(
      `<div style="text-shadow: ${stroke('#00ff00')}">hello world</div>`,
      'hello',
    );
    expect(colorButton('stroke').classList.contains('is-active')).toBe(true);
    expect(swatch('stroke').style.background).toBe('#00ff00');
  });

  it('a shadow alone is no stroke', () => {
    openOn(
      '<span style="text-shadow: 2px 2px 3px #333333">hello</span> world',
      'hello',
    );
    expect(colorButton('stroke').classList.contains('is-active')).toBe(false);
    expect(
      swatch('stroke').classList.contains('dmna-style-color-transparent'),
    ).toBe(true);
  });

  it('splits span and div styles, the closer span winning, and skips other tags', () => {
    setText(
      '<div style="text-align: center"><span style="color: red; font-size: 85%">' +
        '<b style="color: blue"><span style="color: green">hi</span></b></span></div>',
    );
    selectPart('hi');
    // The styled <b> counts for neither: its blue never shows.
    expect(Object.fromEntries(getActiveStyleSnapshot().spanProps)).toEqual({
      color: 'green',
      'font-size': '85%',
    });

    setText(
      '<div style="text-align: center"><span style="color: red; font-size: 85%">' +
        '<span style="color: green">hi</span></span></div>',
    );
    selectPart('hi');
    const snap = getActiveStyleSnapshot();
    expect(Object.fromEntries(snap.spanProps)).toEqual({
      color: 'green',
      'font-size': '85%',
    });
    expect(Object.fromEntries(snap.divProps)).toEqual({'text-align': 'center'});

    setText('<b style="color: blue">hi</b>');
    selectPart('hi');
    expect(getActiveStyleSnapshot().spanProps.size).toBe(0);
    expect(getActiveStyleSnapshot().divProps.size).toBe(0);
  });

  it('a collapsed selection reads nothing', () => {
    setText('<span style="color: red">hi</span>');
    select(input().value.indexOf('hi') + 1, input().value.indexOf('hi') + 1);
    const snap = getActiveStyleSnapshot();
    expect(snap.spanProps.size).toBe(0);
    expect(snap.divProps.size).toBe(0);
  });
});

describe('stroke picks that write nothing or replace', () => {
  it('Remove on text without a stroke writes nothing', () => {
    openOn(
      '<span style="text-shadow: 2px 2px 3px #333333">hello</span> world',
      'hello',
    );
    const before = input().value;
    applyStrokePick(null);
    expect(input().value).toBe(before);
    expect(undoSteps()).toBe(0);
  });

  it('the color the stroke already has writes nothing', () => {
    const text = `<span style="text-shadow: ${stroke('#ff0000')}">hello</span> world`;
    openOn(text, 'hello');
    applyStrokePick({
      color: '#FF0000',
      textShadow: stroke('#ff0000'),
      shapeChanged: false,
    });
    expect(input().value).toBe(text);
    expect(undoSteps()).toBe(0);
  });

  it('a value it cannot split is replaced whole by a pick, and taken out by Remove', () => {
    openOn(
      '<span style="text-shadow: 0 0 #ff0000, 1px 1px #00ff00">hello</span> world',
      'hello',
    );
    applyStrokePick({
      color: '#0000ff',
      textShadow: stroke('#0000ff'),
      shapeChanged: false,
    });
    expect(input().value).toBe(
      `<span style="text-shadow: ${stroke('#0000ff')}">hello</span> world`,
    );

    setText(
      '<span style="text-shadow: 0 0 #ff0000, 1px 1px #00ff00">hello</span> world',
    );
    selectPart('hello');
    applyStrokePick(null);
    expect(input().value).toBe('hello world');
  });
});

describe('removeSpanStyle', () => {
  it('a span with another attribute keeps it and loses the style', () => {
    openOn('<span class="x" style="color: red">hello</span> world', 'hello');
    removeSpanStyle('color');
    expect(input().value).toBe('<span class="x">hello</span> world');
    expect(selected()).toBe('hello');
  });

  it('no span carrying the property: no write, no undo step', () => {
    openOn('<span style="color: red">hello</span> world', 'hello');
    removeSpanStyle('font-size');
    expect(input().value).toBe('<span style="color: red">hello</span> world');
    expect(undoSteps()).toBe(0);
  });
});

describe('snapToStylableSelection', () => {
  it('moves the selection off the tags hanging off its ends', () => {
    setText('<b>hello</b> world');
    select(0, 6);
    expect(snapToStylableSelection()).toBe(true);
    expect(selected()).toBe('hel');
  });

  it('is false for a selection that cuts into the text, and for a disabled textarea', () => {
    setText('<b>hello</b> <i>world</i>');
    select(input().value.indexOf('llo'), input().value.indexOf('wor') + 2);
    expect(snapToStylableSelection()).toBe(false);

    selectPart('hello');
    input().disabled = true;
    try {
      expect(snapToStylableSelection()).toBe(false);
    } finally {
      input().disabled = false;
    }
  });
});

describe('toggle and placement', () => {
  let img: HTMLImageElement;
  const realVV = Object.getOwnPropertyDescriptor(window, 'visualViewport');

  function viewport(vv: Partial<VisualViewport> | null): void {
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: vv,
    });
  }
  function translate(): {x: number; y: number} {
    const m = panel().style.transform.match(
      /translate\(([-\d.]+)px, ([-\d.]+)px\)/,
    );
    if (!m) throw new Error(`no translate in "${panel().style.transform}"`);
    return {x: Number(m[1]), y: Number(m[2])};
  }

  beforeEach(() => {
    setPostMeta(1000, 500);
    img = document.createElement('img');
    img.id = 'image';
    img.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 1000,
        height: 500,
        right: 1000,
        bottom: 500,
      }) as DOMRect;
    document.body.appendChild(img);
  });

  afterEach(() => {
    img.remove();
    if (realVV) {
      Object.defineProperty(window, 'visualViewport', realVV);
    } else {
      delete (window as {visualViewport?: unknown}).visualViewport;
    }
  });

  it('toggles open and closed', () => {
    selectPart('hello');
    toggleStylePopover();
    expect(isStylePopoverShown()).toBe(true);
    expect(panel().classList.contains('show')).toBe(true);
    toggleStylePopover();
    expect(isStylePopoverShown()).toBe(false);
    expect(panel().classList.contains('show')).toBe(false);
  });

  it('on a narrow screen it sits under the note popover, as far down as that is tall', () => {
    viewport({scale: 1, pageLeft: 0, pageTop: 0, width: 360} as VisualViewport);
    const notePop = document.getElementById('dmna-popover')!;
    Object.defineProperty(notePop, 'offsetHeight', {
      configurable: true,
      value: 200,
    });
    try {
      selectPart('hello');
      showStylePopover();
      expect(panel().classList.contains('is-below')).toBe(true);

      const {fit} = computePopoverPlacement({boxCenterX: 50, visW: 360});
      expect(translate().y).toBeCloseTo(50 + POPOVER_OFFSET + 200 * fit + 8);
    } finally {
      delete (notePop as {offsetHeight?: number}).offsetHeight;
    }
  });

  it('without a visual viewport it reads the window, and beside the popover on a wide one', () => {
    viewport(null);
    selectPart('hello');
    showStylePopover();
    expect(panel().classList.contains('is-below')).toBe(false);
    expect(translate().y).toBeCloseTo(50 + POPOVER_OFFSET);
    expect(panel().style.transform).toContain('scale(1)');
  });

  it('leaves the panel where it is without a note or an image', () => {
    selectPart('hello');
    showStylePopover();
    const placed = panel().style.transform;

    img.remove();
    updateStylePopoverPosition();
    expect(panel().style.transform).toBe(placed);

    document.body.appendChild(img);
    setActiveNote(null);
    updateStylePopoverPosition();
    expect(panel().style.transform).toBe(placed);
  });
});

describe('style keys (Task 7.59)', () => {
  const toast = (): string =>
    document.querySelector('.dmna-toast-msg')?.textContent ?? '';
  beforeEach(() => {
    document.querySelector('.dmna-toast-msg')?.replaceChildren();
  });

  it('puts the tag on and takes it off again, one undo step each, the panel shut', () => {
    setText('hello world');
    selectPart('hello');
    clearTextActionsForNote(id);
    pressStyleShortcut('b');
    expect(input().value).toBe('<b>hello</b> world');
    expect(selected()).toBe('hello');
    expect(isStylePopoverShown()).toBe(false);
    pressStyleShortcut('b');
    expect(input().value).toBe('hello world');
    expect(selected()).toBe('hello');
    expect(undoSteps()).toBe(2);
  });

  it('each of the six tags', () => {
    for (const tag of ['b', 'i', 'u', 's', 'sub', 'sup']) {
      setText('hello world');
      selectPart('world');
      pressStyleShortcut(tag);
      expect(input().value, tag).toBe(`hello <${tag}>world</${tag}>`);
    }
  });

  it('acts on the text inside the tags at the ends of the selection', () => {
    setText('<b>hello</b> world');
    select(0, '<b>hello</b>'.length);
    pressStyleShortcut('b');
    expect(input().value).toBe('hello world');

    setText('<i>hello</i> world');
    select(2, 8);
    pressStyleShortcut('i');
    expect(input().value).toBe('hello world');
    expect(selected()).toBe('hello');
  });

  it('nothing selected, or a selection cut into a tag: says what to select', () => {
    setText('hello world');
    select(3, 3);
    pressStyleShortcut('b');
    expect(input().value).toBe('hello world');
    expect(toast()).toBe('Select the text to style first');

    setText('<b>hello</b> <i>world</i>');
    select(input().value.indexOf('llo'), input().value.indexOf('wor') + 2);
    pressStyleShortcut('b');
    expect(input().value).toBe('<b>hello</b> <i>world</i>');
    expect(toast()).toBe('Select only the note text, not part of a tag');
  });

  it('a deleted note: nothing, and nothing said', () => {
    setText('hello world');
    selectPart('hello');
    input().disabled = true;
    try {
      pressStyleShortcut('b');
    } finally {
      input().disabled = false;
    }
    expect(input().value).toBe('hello world');
    expect(toast()).toBe('');
  });

  it('Preview: nothing', async () => {
    const toggle = (): HTMLButtonElement =>
      document.getElementById('dmna-popover-mode-toggle') as HTMLButtonElement;
    vi.mocked(apiPreviewNote).mockResolvedValueOnce({
      sanitized_body: 'hello world',
    } as Awaited<ReturnType<typeof apiPreviewNote>>);
    setText('hello world');
    selectPart('hello');
    toggle().click();
    await vi.waitFor(() => expect(toggle().disabled).toBe(false));
    pressStyleShortcut('b');
    expect(input().value).toBe('hello world');
    expect(toast()).toBe('');
    toggle().click();
  });

  it('the buttons name their keys', () => {
    expect(tagButton('b').title).toBe('Bold (Ctrl+B)');
    expect(tagButton('i').title).toBe('Italic (Ctrl+I)');
    expect(tagButton('u').title).toBe('Underline (Ctrl+U)');
    expect(tagButton('s').title).toBe('Strikethrough (Ctrl+Shift+X)');
    expect(tagButton('sub').title).toBe('Subscript (Ctrl+,)');
    expect(tagButton('sup').title).toBe('Superscript (Ctrl+.)');
    expect(tagButton('tn').title).toBe('Translator note');
  });
});
