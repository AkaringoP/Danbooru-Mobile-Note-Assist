/**
 * Unit tests for src/ui/embed-text-shadow.ts — the Embed popover's
 * Text › Shadow row (v6.0 Task 6.32), driven through the popover it
 * lives in. vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

vi.mock('../src/api/posts', () => ({
  fetchPostMeta: vi.fn(() => Promise.resolve({width: 1000, height: 750})),
}));
vi.mock('../src/api/notes', () => ({
  fetchServerNotes: vi.fn(() => Promise.resolve([])),
  apiPreviewNote: vi.fn(),
}));
vi.mock('../src/ui/embed-layer', async original => ({
  ...(await original<typeof import('../src/ui/embed-layer')>()),
  readRadiusMetrics: vi.fn(() => null),
}));
vi.mock('../src/ui/embed-preview', () => ({
  flushPreviewRequest: vi.fn(),
  setPreviewOriginal: vi.fn(),
  setPreviewPatch: vi.fn(),
  setPreviewWholePatch: vi.fn(),
}));

import {
  NotesStoreHooks,
  initNotesStore,
  notes,
  popoverUndo,
  setActiveNote,
} from '../src/state/notes-store';
import {setView} from '../src/state/post-embed';
import {NoteId, NoteState, asServerNoteId} from '../src/types';
import {
  applyTextUndoSnapshot,
  createPopover,
  hidePopover,
  showPopover,
} from '../src/ui/popover';
import {readRadiusMetrics} from '../src/ui/embed-layer';
import {flushPreviewRequest} from '../src/ui/embed-preview';
import {
  SHADOW_DISTANCE_DEFAULT,
  SHADOW_DISTANCE_MAX,
  resetTextShadowRowForTest,
} from '../src/ui/embed-text-shadow';
import {selectEmbedRow} from '../src/ui/popover-tabs';
import {hideStrokePicker} from '../src/ui/stroke-picker';
import {applyStrokePick} from '../src/ui/style-edits';
import {
  createStylePopover,
  refreshStylePopoverState,
} from '../src/ui/style-popover';

const A = asServerNoteId('1');
const B = asServerNoteId('2');

const root = () => document.getElementById('dmna-popover')!;
const cell = (dir: string) =>
  root().querySelector<HTMLButtonElement>(
    `.dmna-shadow-cell[data-dir="${dir}"]`,
  )!;
const lit = () =>
  [...root().querySelectorAll<HTMLButtonElement>('.dmna-shadow-cell')]
    .filter(b => b.classList.contains('is-on'))
    .map(b => b.dataset.dir);
const slider = (name: 'distance' | 'blur') =>
  root().querySelector<HTMLInputElement>(
    `.dmna-shadow-slider[data-slider="${name}"]`,
  )!;
const swatch = (color: string) =>
  root().querySelector<HTMLButtonElement>(
    `.dmna-shadow-swatch[data-color="${color}"]`,
  )!;
const hex = () => root().querySelector<HTMLInputElement>('.dmna-shadow-hex')!;
const note = () => root().querySelector<HTMLElement>('.dmna-shadow-note')!;
const text = (id: NoteId = A) => notes.get(id)!.current.text;
const slide = (name: 'distance' | 'blur', value: number) => {
  slider(name).value = String(value);
  slider(name).dispatchEvent(new Event('change', {bubbles: true}));
};
const STROKE = '0 -1px 0 #f00, 1px 0 0 #f00, 0 1px 0 #f00, -1px 0 0 #f00';

function addNote(id: NoteId, body: string, isDeleted = false): void {
  const s: NoteState = {x: 0, y: 0, w: 100, h: 100, text: body};
  notes.set(id, {
    current: {...s},
    initialState: {...s},
    confirmedState: {...s},
    isDeleted,
    isServerNote: true,
    everConfirmed: false,
    domElement: null,
  });
}

function open(id: NoteId = A): void {
  setActiveNote(id);
  showPopover(id);
}

beforeAll(() => {
  createPopover();
  createStylePopover();
});

beforeEach(() => {
  notes.clear();
  initNotesStore({
    onActiveChanged: vi.fn(),
    onNoteRenderRequested: vi.fn(),
    onNoteVisualsChanged: vi.fn(),
    onNoteRemoved: vi.fn(),
    onModeChanged: vi.fn(),
    onViewChanged: vi.fn(),
    onToast: vi.fn(),
    onReopenMenuRequested: vi.fn(),
    hasPendingChanges: vi.fn(() => false),
    onTextUndo: applyTextUndoSnapshot,
    onNotesAdded: vi.fn(),
  } as NotesStoreHooks);
  setActiveNote(null);
  resetTextShadowRowForTest();
  vi.mocked(flushPreviewRequest).mockClear();
  vi.mocked(readRadiusMetrics).mockReturnValue(null);
  document.querySelector('.dmna-toast-msg')?.replaceChildren();
  setView('embed');
  selectEmbedRow('shadow');
});

afterEach(() => {
  hidePopover();
  setActiveNote(null);
  setView('note');
});

describe('what it shows', () => {
  it('a 3 x 3 pad, nothing lit without a shadow, black by default', () => {
    addNote(A, 'Hi');
    open();
    expect(
      [...root().querySelectorAll<HTMLElement>('.dmna-shadow-cell')].map(
        b => b.dataset.dir,
      ),
    ).toEqual([
      '-1,-1',
      '0,-1',
      '1,-1',
      '-1,0',
      '0,0',
      '1,0',
      '-1,1',
      '0,1',
      '1,1',
    ]);
    expect(lit()).toEqual([]);
    expect(hex().value).toBe('#000000');
    expect(swatch('#000000').classList.contains('is-on')).toBe(true);
    expect(note().textContent).toBe('');
  });

  it('a shadow written by hand: its direction, distance, blur and color', () => {
    addNote(
      A,
      '<span style="text-shadow: 2.8px 2.8px 1.4px #ACACAC">Hi</span>',
    );
    open();
    expect(lit()).toEqual(['1,1']);
    expect(slider('distance').value).toBe('0.2');
    expect(slider('blur').value).toBe('0.1');
    expect(hex().value).toBe('#acacac');
  });

  it('a stroke alone is no shadow', () => {
    addNote(A, `<div style="text-shadow: ${STROKE}">Hi</div>`);
    open();
    expect(lit()).toEqual([]);
    expect(cell('1,1').disabled).toBe(false);
  });

  it('a value it can’t read turns it off', () => {
    addNote(
      A,
      '<div style="text-shadow: 0 0 1px red, 0 0 2px red, 0 0 3px red">Hi</div>',
    );
    open();
    expect(cell('1,1').disabled).toBe(true);
    expect(slider('blur').disabled).toBe(true);
    expect(note().textContent).toBe('Custom — edit in the text');
    expect(note().classList.contains('is-warn')).toBe(true);
  });

  it('a note without text, or deleted: off', () => {
    addNote(A, '<div class="note-box-attributes" style="color: red"></div>');
    open();
    expect(cell('0,0').disabled).toBe(true);
    expect(note().textContent).toBe('no text');
    addNote(B, 'Hi', true);
    open(B);
    expect(cell('0,0').disabled).toBe(true);
  });
});

describe('writing', () => {
  it('a tap writes the shadow, asks the server at once, one ↶ step', () => {
    addNote(A, 'Hi');
    open();
    cell('1,1').click();
    expect(text()).toBe(
      '<div style="text-shadow: 0.07em 0.07em #000000">Hi</div>',
    );
    expect(lit()).toEqual(['1,1']);
    expect(flushPreviewRequest).toHaveBeenCalledWith(A);
    popoverUndo(A);
    expect(text()).toBe('Hi');
  });

  it('the lit cell takes it out; another moves it', () => {
    addNote(A, 'Hi');
    open();
    cell('1,1').click();
    cell('-1,0').click();
    expect(text()).toBe('<div style="text-shadow: -0.07em 0 #000000">Hi</div>');
    cell('-1,0').click();
    expect(text()).toBe('Hi');
  });

  it('the middle is a glow: no offset, a blur, the distance off', () => {
    addNote(A, 'Hi');
    open();
    cell('0,0').click();
    expect(text()).toBe(
      '<div style="text-shadow: 0 0 0.15em #000000">Hi</div>',
    );
    expect(slider('distance').disabled).toBe(true);
    slide('blur', 0.3);
    expect(text()).toBe('<div style="text-shadow: 0 0 0.3em #000000">Hi</div>');
  });

  it('sliders and colors rewrite the shadow there is', () => {
    addNote(A, 'Hi');
    open();
    cell('1,1').click();
    slide('distance', 0.15);
    slide('blur', 0.05);
    swatch('#ffffff').click();
    expect(text()).toBe(
      '<div style="text-shadow: 0.15em 0.15em 0.05em #ffffff">Hi</div>',
    );
    hex().focus();
    hex().value = 'C24D00';
    hex().blur();
    expect(text()).toBe(
      '<div style="text-shadow: 0.15em 0.15em 0.05em #c24d00">Hi</div>',
    );
  });

  it('a blur or color change keeps a hand-written offset the sliders can’t show', () => {
    addNote(A, '<div style="text-shadow: 3px 9px #ACACAC">Hi</div>');
    open();
    expect(lit()).toEqual(['1,1']);
    expect(slider('distance').value).toBe(String(SHADOW_DISTANCE_MAX));
    swatch('#ffffff').click();
    expect(text()).toBe('<div style="text-shadow: 3px 9px #ffffff">Hi</div>');
    slide('blur', 0.1);
    expect(text()).toBe(
      '<div style="text-shadow: 3px 9px 0.1em #ffffff">Hi</div>',
    );
    // The distance is the slider's: the shadow goes where the pad says.
    slide('distance', 0.1);
    expect(text()).toBe(
      '<div style="text-shadow: 0.1em 0.1em 0.1em #ffffff">Hi</div>',
    );
  });

  it('the distance stays short: 1px on 14px text to start, 0.2em at most', () => {
    expect(SHADOW_DISTANCE_DEFAULT).toBe(0.07);
    expect(SHADOW_DISTANCE_MAX).toBe(0.2);
    addNote(A, 'Hi');
    open();
    expect(slider('distance').value).toBe('0.07');
    expect(slider('distance').max).toBe('0.2');
  });

  it('a shadow the stroke would swallow is refused with a toast', () => {
    const black = '0 -1px #000, 1px 0 #000, 0 1px #000';
    addNote(A, `<div style="text-shadow: ${black}">Hi</div>`);
    open();
    cell('-1,0').click();
    expect(text()).toBe(`<div style="text-shadow: ${black}">Hi</div>`);
    expect(document.querySelector('.dmna-toast-msg')?.textContent).toMatch(
      /Stroke would hide it/,
    );
    expect(lit()).toEqual([]);
    // Further, it reads as a shadow again.
    slide('distance', 0.15);
    cell('-1,0').click();
    expect(text()).toBe(
      `<div style="text-shadow: ${black}, -0.15em 0 #000000">Hi</div>`,
    );
    expect(lit()).toEqual(['-1,0']);
  });

  it('the pad’s arrows are drawn, not characters (no emoji)', () => {
    addNote(A, 'Hi');
    open();
    for (const b of root().querySelectorAll('.dmna-shadow-cell')) {
      expect(b.textContent).toBe('');
      expect(b.querySelector('svg')).not.toBeNull();
    }
  });

  it('a slider let go after another note opened writes nothing to it (v6.0 audit)', () => {
    const shadowed = '<div style="text-shadow: 0 0.07em #000000">Hi</div>';
    addNote(A, shadowed);
    addNote(B, shadowed);
    open(A);
    slider('distance').value = '0.15';
    slider('distance').dispatchEvent(new Event('input', {bubbles: true}));
    hidePopover();
    open(B);
    slider('distance').value = '0.15';
    slider('distance').dispatchEvent(new Event('change', {bubbles: true}));
    expect(text(B)).toBe(shadowed);
    expect(text(A)).toBe(shadowed);
    // Its own drag still writes.
    slider('distance').value = '0.12';
    slider('distance').dispatchEvent(new Event('input', {bubbles: true}));
    slider('distance').dispatchEvent(new Event('change', {bubbles: true}));
    expect(text(B)).toBe('<div style="text-shadow: 0 0.12em #000000">Hi</div>');
  });

  it('without a shadow they only set what the next tap writes', () => {
    addNote(A, 'Hi');
    open();
    slide('distance', 0.12);
    swatch('#ffffff').click();
    expect(text()).toBe('Hi');
    cell('0,1').click();
    expect(text()).toBe('<div style="text-shadow: 0 0.12em #ffffff">Hi</div>');
  });

  it('a stroke stays in front of the shadow', () => {
    addNote(A, `<div style="text-shadow: ${STROKE}">Hi</div>`);
    open();
    cell('1,1').click();
    expect(text()).toBe(
      `<div style="text-shadow: ${STROKE}, 0.07em 0.07em #000000">Hi</div>`,
    );
    cell('1,1').click();
    expect(text()).toBe(`<div style="text-shadow: ${STROKE}">Hi</div>`);
  });

  it('mirrored text: the pad is the side it shows on', () => {
    addNote(A, '<div style="transform: scaleX(-1)">Hi</div>');
    open();
    cell('1,1').click();
    expect(text()).toBe(
      '<div style="transform: scaleX(-1); text-shadow: -0.07em 0.07em #000000">Hi</div>',
    );
    expect(lit()).toEqual(['1,1']);
  });
});

describe('the Mirror row keeps the side the shadow shows on', () => {
  it('turning the text over turns the shadow back', () => {
    addNote(A, '<div style="text-shadow: 0.1em 0.1em #000000">Hi</div>');
    selectEmbedRow('shape');
    open();
    root()
      .querySelector<HTMLButtonElement>('.dmna-mirror-btn[data-flip="h"]')!
      .click();
    expect(text()).toBe(
      '<div style="text-shadow: -0.1em 0.1em #000000; transform: scaleX(-1)">Hi</div>',
    );
    popoverUndo(A);
    expect(text()).toBe(
      '<div style="text-shadow: 0.1em 0.1em #000000">Hi</div>',
    );
  });
});

describe('the style panel’s Stroke keeps the shadow', () => {
  const select = (word: string) => {
    const ta = root().querySelector<HTMLTextAreaElement>(
      '#dmna-popover-input',
    )!;
    const at = ta.value.indexOf(word);
    ta.focus();
    ta.setSelectionRange(at, at + word.length);
  };
  const pick = (color: string, shapeChanged = false) => ({
    color,
    textShadow: `0 -1px 0 ${color}, 1px 0 0 ${color}, 0 1px 0 ${color}, -1px 0 0 ${color}`,
    shapeChanged,
  });

  it('a stroke put on part of the text keeps the shadow under it', () => {
    addNote(A, '<div style="text-shadow: 0.1em 0.1em #000000">Hi there</div>');
    selectEmbedRow('text');
    open();
    select('there');
    applyStrokePick(pick('#f00'));
    expect(text()).toBe(
      `<div style="text-shadow: 0.1em 0.1em #000000">Hi <span style="text-shadow: ${STROKE}, 0.1em 0.1em #000000">there</span></div>`,
    );
  });

  it('a new color only recolors the stroke there is, its shape kept', () => {
    const thick = '0 -2px 0 #f00, 2px 0 0 #f00, 0 2px 0 #f00, -2px 0 0 #f00';
    addNote(
      A,
      `Hi <span style="text-shadow: ${thick}, 0.2em 0.2em #000000">there</span>`,
    );
    selectEmbedRow('text');
    open();
    select('there');
    applyStrokePick(pick('#00f'));
    expect(text()).toBe(
      `Hi <span style="text-shadow: ${thick.replace(/#f00/g, '#00f')}, 0.2em 0.2em #000000">there</span>`,
    );
  });

  it('a changed thickness or sides replaces the stroke, the shadow kept', () => {
    addNote(
      A,
      `Hi <span style="text-shadow: ${STROKE}, 0.2em 0.2em #000000">there</span>`,
    );
    selectEmbedRow('text');
    open();
    select('there');
    applyStrokePick({
      color: '#00f',
      textShadow: '2px 0 0 #00f, -2px 0 0 #00f',
      shapeChanged: true,
    });
    expect(text()).toBe(
      'Hi <span style="text-shadow: 2px 0 0 #00f, -2px 0 0 #00f, 0.2em 0.2em #000000">there</span>',
    );
  });

  it('Remove stroke leaves the shadow', () => {
    addNote(
      A,
      `Hi <span style="text-shadow: ${STROKE}, 0.2em 0.2em #000000">there</span>`,
    );
    selectEmbedRow('text');
    open();
    select('there');
    applyStrokePick(null);
    expect(text()).toBe(
      'Hi <span style="text-shadow: 0.2em 0.2em #000000">there</span>',
    );
  });

  it('the phone case: shadow on the note, stroke on a styled span, and back', () => {
    const SH = '0.07em 0.07em #000000';
    const body = 'It makes me happy';
    addNote(
      A,
      `<div style="text-shadow: ${SH}"><span style="font-family: comic">${body}</span></div>`,
    );
    selectEmbedRow('text');
    open();
    select(body);
    // Adding a stroke: the span takes stroke and shadow, in one value.
    applyStrokePick(pick('#f00'));
    expect(text()).toBe(
      `<div style="text-shadow: ${SH}"><span style="font-family: comic; text-shadow: ${STROKE}, ${SH}">${body}</span></div>`,
    );
    // The Shadow row moves the shadow in both places, the stroke stays.
    selectEmbedRow('shadow');
    open();
    cell('-1,1').click();
    const moved = '-0.07em 0.07em #000000';
    expect(text()).toBe(
      `<div style="text-shadow: ${moved}"><span style="font-family: comic; text-shadow: ${STROKE}, ${moved}">${body}</span></div>`,
    );
    // A new stroke color changes the color alone.
    selectEmbedRow('text');
    open();
    select(body);
    applyStrokePick(pick('#00f'));
    expect(text()).toBe(
      `<div style="text-shadow: ${moved}"><span style="font-family: comic; text-shadow: ${STROKE.replace(/#f00/g, '#00f')}, ${moved}">${body}</span></div>`,
    );
    // Remove: the span would only repeat the note's shadow, so it goes.
    applyStrokePick(null);
    expect(text()).toBe(
      `<div style="text-shadow: ${moved}"><span style="font-family: comic">${body}</span></div>`,
    );
    // Remove again, nothing to remove: nothing written.
    applyStrokePick(null);
    expect(text()).toBe(
      `<div style="text-shadow: ${moved}"><span style="font-family: comic">${body}</span></div>`,
    );
  });

  describe('the picker opens on the stroke there is', () => {
    const openPicker = () => {
      hideStrokePicker();
      refreshStylePopoverState();
      document
        .querySelector<HTMLElement>(
          '#dmna-style-popover .dmna-style-color-stroke',
        )!
        .click();
    };
    const picker = () => {
      const q = <T extends Element>(sel: string) =>
        document.querySelector<T>(sel)!;
      return {
        hex: q<HTMLInputElement>('#dmna-stroke-hex').value,
        thickness: [
          ...document.querySelectorAll<HTMLElement>(
            '.dmna-stroke-thickness-btn.is-active',
          ),
        ].map(b => b.dataset.thickness),
        sides: [
          ...document.querySelectorAll<HTMLInputElement>(
            '#dmna-stroke-advanced input[type="checkbox"]',
          ),
        ]
          .filter(c => c.checked)
          .map(c => c.dataset.side),
        advanced: q('#dmna-stroke-advanced').classList.contains('is-open'),
        custom: !q<HTMLElement>('.dmna-stroke-custom').hidden,
      };
    };

    it('color, thickness and sides of the stroke, Advanced open when not the default', () => {
      const thick = '-2px 0 0 #00f, 0 2px 0 #00f';
      addNote(
        A,
        `Hi <span style="text-shadow: ${thick}, 0.1em 0.1em #000000">there</span>`,
      );
      selectEmbedRow('text');
      open();
      select('there');
      openPicker();
      expect(picker()).toEqual({
        hex: '#0000FF',
        thickness: ['2'],
        sides: ['bottom', 'left'],
        advanced: true,
        custom: false,
      });
      // ✔ on what it opened with changes nothing.
      const before = text();
      document.querySelector<HTMLElement>('#dmna-stroke-apply')!.click();
      expect(text()).toBe(before);
      openPicker();
      // A swatch: the color changes, the filled-in shape stays.
      document
        .querySelector<HTMLElement>(
          '#dmna-stroke-swatches [data-color="#E53935"]',
        )!
        .click();
      expect(text()).toBe(
        'Hi <span style="text-shadow: -2px 0 0 #E53935, 0 2px 0 #E53935, 0.1em 0.1em #000000">there</span>',
      );
    });

    it('the default stroke: Advanced stays shut; no stroke: blank', () => {
      addNote(A, `Hi <span style="text-shadow: ${STROKE}">there</span> you`);
      selectEmbedRow('text');
      open();
      select('there');
      openPicker();
      expect(picker()).toMatchObject({
        hex: '#FF0000',
        thickness: ['1'],
        sides: ['top', 'right', 'bottom', 'left'],
        advanced: false,
      });
      document.querySelector<HTMLElement>('#dmna-stroke-overlay')!.click();
      select('you');
      openPicker();
      expect(picker()).toEqual({
        hex: '',
        thickness: ['1'],
        sides: ['top', 'right', 'bottom', 'left'],
        advanced: false,
        custom: false,
      });
    });

    it('a shape the picker can’t draw: no thickness lit, a note, kept on a new color', () => {
      const diag = '1px 1px 0 #000, -1px -1px 0 #000';
      addNote(A, `Hi <span style="text-shadow: ${diag}">there</span>`);
      selectEmbedRow('text');
      open();
      select('there');
      openPicker();
      expect(picker()).toMatchObject({
        hex: '#000000',
        thickness: [],
        advanced: true,
        custom: true,
      });
      document
        .querySelector<HTMLElement>(
          '#dmna-stroke-swatches [data-color="#FFFFFF"]',
        )!
        .click();
      expect(text()).toBe(
        'Hi <span style="text-shadow: 1px 1px 0 #FFFFFF, -1px -1px 0 #FFFFFF">there</span>',
      );
    });
  });

  it('without a shadow it writes the stroke as before', () => {
    addNote(A, 'Hi there');
    selectEmbedRow('text');
    open();
    select('there');
    applyStrokePick(pick('#f00'));
    expect(text()).toBe(`Hi <span style="text-shadow: ${STROKE}">there</span>`);
    applyStrokePick(null);
    expect(text()).toBe('Hi there');
  });
});

describe('a shadow hidden under the stroke', () => {
  /** The note's text drawn at `fontPx` (Danbooru's size on this screen). */
  const drawnAt = (fontPx: number) =>
    vi
      .mocked(readRadiusMetrics)
      .mockReturnValue({width: 300, height: 100, fontPx});
  const toast = () =>
    document.querySelector('.dmna-toast-msg')?.textContent ?? '';
  const clearToast = () =>
    document.querySelector('.dmna-toast-msg')?.replaceChildren();
  const RING =
    '0 -1px 0 #ab47bc, 1px 0 0 #ab47bc, 0 1px 0 #ab47bc, -1px 0 0 #ab47bc';

  it('a short shadow behind a 1px stroke: a toast once and the note', () => {
    drawnAt(14);
    addNote(A, `<div style="text-shadow: ${RING}">Hi</div>`);
    open();
    cell('1,1').click();
    expect(text()).toContain('0.07em 0.07em #000000');
    expect(toast()).toMatch(/Stroke hides the shadow/);
    expect(note().textContent).toBe('Hidden by the stroke');
    expect(note().classList.contains('is-warn')).toBe(true);
    // Still hidden: the note stays, no second toast.
    clearToast();
    slide('blur', 0.02);
    expect(toast()).toBe('');
    expect(note().textContent).toMatch(/Hidden by the stroke/);
    // Further out it shows past the stroke.
    slide('distance', 0.15);
    expect(note().textContent).toBe('');
  });

  it('the same text drawn bigger shows the shadow: nothing said', () => {
    drawnAt(28);
    addNote(A, `<div style="text-shadow: ${RING}">Hi</div>`);
    open();
    cell('1,1').click();
    expect(toast()).toBe('');
    expect(note().textContent).toBe('');
  });

  it('the whole note’s font size counts (200% at 14px is 28px)', () => {
    drawnAt(14);
    addNote(A, `<div style="font-size: 200%; text-shadow: ${RING}">Hi</div>`);
    open();
    cell('1,1').click();
    expect(toast()).toBe('');
  });

  it('no stroke, or no preview box drawn: nothing to say', () => {
    drawnAt(14);
    addNote(A, 'Hi');
    open();
    cell('1,1').click();
    expect(toast()).toBe('');
    vi.mocked(readRadiusMetrics).mockReturnValue(null);
    addNote(B, `<div style="text-shadow: ${RING}">Hi</div>`);
    setActiveNote(B);
    open();
    cell('1,1').click();
    expect(toast()).toBe('');
  });

  it('a stroke put over a shadow it hides says so too', () => {
    drawnAt(14);
    addNote(
      A,
      '<div style="text-shadow: 0.07em 0.07em #000000">Hi there</div>',
    );
    selectEmbedRow('text');
    open();
    const ta = root().querySelector<HTMLTextAreaElement>(
      '#dmna-popover-input',
    )!;
    const at = ta.value.indexOf('there');
    ta.focus();
    ta.setSelectionRange(at, at + 5);
    applyStrokePick({color: '#ab47bc', textShadow: RING, shapeChanged: false});
    expect(text()).toContain(`${RING}, 0.07em 0.07em #000000`);
    expect(toast()).toMatch(/Stroke hides the shadow/);
  });
});

describe('odd values and presses after the note moved on (Task 7.58)', () => {
  const RING =
    '0 -1px 0 #ab47bc, 1px 0 0 #ab47bc, 0 1px 0 #ab47bc, -1px 0 0 #ab47bc';

  it('text turned upside down: the pad is the side it shows on', () => {
    addNote(A, '<div style="transform: scaleY(-1)">Hi</div>');
    open();
    cell('1,1').click();
    expect(text()).toBe(
      '<div style="transform: scaleY(-1); text-shadow: 0.07em -0.07em #000000">Hi</div>',
    );
    expect(lit()).toEqual(['1,1']);
  });

  it('a shadow without a color keeps the color last picked', () => {
    addNote(A, 'Hi');
    open();
    swatch('#ffffff').click();
    addNote(B, '<div style="text-shadow: 0.1em 0.1em">Hi</div>');
    hidePopover();
    open(B);
    expect(lit()).toEqual(['1,1']);
    expect(hex().value).toBe('#ffffff');
  });

  it('a HEX that is no color is put back, nothing written', () => {
    const body = '<div style="text-shadow: 0.07em 0.07em #ffffff">Hi</div>';
    addNote(A, body);
    open();
    hex().focus();
    hex().value = 'nope';
    hex().blur();
    expect(hex().value).toBe('#ffffff');
    expect(text()).toBe(body);
  });

  it('a HEX being typed stays while the row redraws', () => {
    addNote(A, '<div style="text-shadow: 0.07em 0.07em #000000">Hi</div>');
    open();
    hex().focus();
    hex().value = '#12';
    swatch('#ffffff').click();
    expect(text()).toContain('#ffffff');
    expect(hex().value).toBe('#12');
    hex().blur();
  });

  it('the color it already has writes nothing and adds no step', () => {
    const body = '<div style="text-shadow: 0.07em 0.07em #000000">Hi</div>';
    addNote(A, body);
    open();
    swatch('#000000').click();
    expect(text()).toBe(body);
    expect(flushPreviewRequest).not.toHaveBeenCalled();
  });

  it('a slider moved and let go with no note open writes nothing', () => {
    const body = '<div style="text-shadow: 0.07em 0.07em #000000">Hi</div>';
    addNote(A, body);
    open();
    setActiveNote(null);
    slider('blur').value = '0.05';
    slider('blur').dispatchEvent(new Event('input', {bubbles: true}));
    slider('blur').dispatchEvent(new Event('change', {bubbles: true}));
    expect(text()).toBe(body);
  });

  it('a note deleted under the row: a tap on the pad writes nothing', () => {
    addNote(A, 'Hi');
    open();
    notes.get(A)!.isDeleted = true;
    cell('1,1').click();
    expect(text()).toBe('Hi');
  });

  it('text that lost its words or got a hand-written shadow: the row turns off', () => {
    addNote(A, 'Hi');
    open();
    notes.get(A)!.current.text = '';
    cell('1,1').click();
    expect(text()).toBe('');
    expect(cell('1,1').disabled).toBe(true);
    const custom = '<div style="text-shadow: var(--s)">Hi</div>';
    addNote(B, 'Hi');
    hidePopover();
    open(B);
    notes.get(B)!.current.text = custom;
    cell('1,1').click();
    expect(text(B)).toBe(custom);
    expect(cell('1,1').disabled).toBe(true);
  });

  it('a whole-note size it cannot read counts as 100%', () => {
    vi.mocked(readRadiusMetrics).mockReturnValue({
      width: 300,
      height: 100,
      fontPx: 28,
    });
    addNote(A, `<div style="font-size: 2rem; text-shadow: ${RING}">Hi</div>`);
    open();
    cell('1,1').click();
    expect(text()).toContain('0.07em 0.07em #000000');
    expect(note().textContent).toBe('');
  });
});
