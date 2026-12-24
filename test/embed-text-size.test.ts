/**
 * Unit tests for src/ui/embed-text-size.ts — the Embed popover's Text ›
 * Size and Shape sliders (v6.0 Task 6.20, a line each since v6.9 Task
 * 7.62), driven through the popover.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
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
  setPreviewPatch: vi.fn(),
  setPreviewWholePatch: vi.fn(),
}));
vi.mock('../src/ui/toast', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/ui/toast')>()),
  showToast: vi.fn(),
}));

import {restorePointer, stubPointer} from './pointer-media';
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
  flushPreviewRequest,
  setPreviewWholePatch,
} from '../src/ui/embed-preview';
import {
  applyTextUndoSnapshot,
  createPopover,
  hidePopover,
  showPopover,
} from '../src/ui/popover';
import {selectEmbedRow} from '../src/ui/popover-tabs';
import {readWholeNoteStyle} from '../src/utils/note-box-attrs';

const A = asServerNoteId('1');
const B = asServerNoteId('2');
const ATTRS =
  '<div class="note-box-attributes" style="background-color: #ffffff"></div>';

const root = () => document.getElementById('dmna-popover')!;
const q = <T extends HTMLElement>(s: string) => root().querySelector<T>(s)!;
/** The line the helpers below look at. */
let at = 'size';
const inLine = <T extends HTMLElement>(sel: string) =>
  q<T>(`.dmna-measure-line[data-measure="${at}"] ${sel}`);
const slider = () => inLine<HTMLInputElement>('.dmna-measure-slider');
const field = () => inLine<HTMLInputElement>('.dmna-measure-field');
const note = () => inLine<HTMLElement>('.dmna-measure-note').textContent;
/** Goes to a measure's line, in the row it is in. */
function pick(m: string): void {
  at = m;
  selectEmbedRow(m === 'height' || m === 'slant' ? 'shape' : 'size');
}
const textarea = () => q<HTMLTextAreaElement>('#dmna-popover-input');
const text = (id: NoteId = A) => notes.get(id)!.current.text;
const whole = (id: NoteId = A) => readWholeNoteStyle(text(id));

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

/** Selects `part` of the note's text in the textarea. */
function select(part: string): void {
  const at = textarea().value.indexOf(part);
  textarea().setSelectionRange(at, at + part.length);
  selectEmbedRow('text');
  selectEmbedRow('size');
}

function slide(value: number): void {
  slider().value = String(value);
  slider().dispatchEvent(new Event('input', {bubbles: true}));
}

function release(): void {
  slider().dispatchEvent(new Event('change', {bubbles: true}));
}

function type(value: string): void {
  field().focus();
  field().value = value;
  field().blur();
}

beforeAll(() => {
  createPopover();
});

beforeEach(() => {
  stubPointer('touch');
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
  setView('embed');
  pick('size');
  vi.mocked(setPreviewWholePatch).mockClear();
  vi.mocked(flushPreviewRequest).mockClear();
});

afterEach(() => {
  restorePointer();
  hidePopover();
  setActiveNote(null);
  setView('note');
});

describe('showing the values', () => {
  it('a plain note: every line at Danbooru’s own value', () => {
    addNote(A, 'Hi');
    open();
    for (const [m, value] of [
      ['size', '100'],
      ['spacing', '0'],
      ['line', '125'],
      ['height', '100'],
      ['slant', '0'],
    ]) {
      pick(m);
      expect(field().value).toBe(value);
      expect(slider().value).toBe(value);
      expect(note()).toBe('');
    }
  });

  it('three lines in Size, two and Mirror in Shape', () => {
    const names = (row: string) =>
      [
        ...root().querySelectorAll(
          `.dmna-embed-pane[data-row="${row}"] .dmna-measure-name > span:first-child`,
        ),
      ].map(e => e.textContent);
    expect(names('size')).toEqual(['Size', 'Spacing', 'Line']);
    expect(names('shape')).toEqual(['Height', 'Slant', 'Mirror']);
  });

  it('reads the size the text is shown at', () => {
    addNote(A, '<div style="font-size: 21px">Hi</div>');
    open();
    expect(field().value).toBe('150');
    expect(slider().value).toBe('150');
  });

  it('past the slider: the field shows it, the slider sits at its end', () => {
    addNote(A, '<div style="font-size: 450%">Hi</div>');
    open();
    expect(field().value).toBe('450');
    expect(slider().value).toBe('300');
    expect(slider().classList.contains('is-beyond')).toBe(true);
  });

  it('a size it can’t work out: the field empty, still to be set', () => {
    addNote(A, '<div style="font-size: 2rem">Hi</div>');
    open();
    expect(field().value).toBe('');
    expect(slider().disabled).toBe(false);
    type('120');
    expect(whole().fontPercent).toBe(120);
  });

  it('a deleted note: everything off', () => {
    addNote(A, 'Hi', true);
    open();
    for (const m of ['size', 'spacing', 'line', 'height', 'slant']) {
      pick(m);
      expect(slider().disabled).toBe(true);
      expect(field().disabled).toBe(true);
      expect(note()).toBe('');
    }
  });

  it('a note without text: off, and says why', () => {
    addNote(A, ATTRS);
    open();
    for (const m of ['size', 'slant']) {
      pick(m);
      expect(note()).toBe('no text');
      expect(slider().disabled).toBe(true);
    }
  });
});

describe('the whole-note font size', () => {
  it('while the slider moves only the preview changes', () => {
    addNote(A, 'Hi');
    open();
    slide(120);
    slide(140);
    expect(text()).toBe('Hi');
    expect(field().value).toBe('140');
    expect(vi.mocked(setPreviewWholePatch).mock.lastCall).toEqual([
      A,
      {fontSize: '140%'},
    ]);
  });

  it('a dragged thumb catches at 100, 150 and 200%', () => {
    addNote(A, 'Hi');
    open();
    slider().dispatchEvent(new Event('pointerdown'));
    for (const [at, shown] of [
      [90, 90],
      [95, 100],
      [105, 100],
      [110, 110],
      [145, 150],
      [205, 200],
      [255, 255],
    ]) {
      slide(at);
      expect(field().value).toBe(String(shown));
    }
    slide(155);
    release();
    expect(text()).toBe('<div style="font-size: 150%">Hi</div>');
    // A key press ends the catch: the arrows move a step at a time.
    slider().dispatchEvent(new Event('keydown'));
    slide(105);
    expect(field().value).toBe('105');
  });

  it('on release it is written once on the div, one ↶ step', () => {
    addNote(A, `Hi${ATTRS}`);
    open();
    slide(140);
    release();
    expect(text()).toBe(`<div style="font-size: 140%">Hi</div>${ATTRS}`);
    expect(vi.mocked(setPreviewWholePatch).mock.lastCall).toEqual([A, null]);
    expect(flushPreviewRequest).not.toHaveBeenCalled();
    popoverUndo(A);
    expect(text()).toBe(`Hi${ATTRS}`);
  });

  it('back to 100% takes the size out', () => {
    addNote(A, '<div style="font-size: 140%">Hi</div>');
    open();
    slide(100);
    release();
    expect(text()).toBe('Hi');
  });

  it('released where it started: the exact size stays', () => {
    addNote(A, '<div style="font-size: 21px">Hi</div>');
    open();
    slide(155);
    slide(150);
    release();
    expect(text()).toBe('<div style="font-size: 21px">Hi</div>');
  });

  it('the field takes 10–999 and keeps a typed size in range', () => {
    addNote(A, 'Hi');
    open();
    type('450');
    expect(whole().fontSize).toBe('450%');
    type('5000');
    expect(whole().fontSize).toBe('999%');
    type('3');
    expect(whole().fontSize).toBe('10%');
    type('abc');
    expect(whole().fontSize).toBe('10%');
    expect(field().value).toBe('10');
  });

  it('inner sizes that would win are taken off', () => {
    addNote(A, '<span style="font-size: 20px">Hi</span>');
    open();
    type('120');
    expect(text()).toBe('<div style="font-size: 120%"><span>Hi</span></div>');
    expect(whole().fontPercent).toBe(120);
  });
});

describe('the font size of a selection', () => {
  it('a stylable selection is the target and says so', () => {
    addNote(A, 'Hello world');
    open();
    select('world');
    expect(note()).toBe('Selection');
    expect(field().value).toBe('100');
  });

  it('a selection that cuts into a tag is not', () => {
    addNote(A, '<b>Hello</b> world');
    open();
    select('ello</b> w');
    expect(note()).toBe('');
  });

  it('the slider writes a span on release only, and asks at once', () => {
    addNote(A, 'Hello world');
    open();
    select('world');
    slide(150);
    expect(text()).toBe('Hello world');
    expect(setPreviewWholePatch).not.toHaveBeenCalled();
    release();
    expect(text()).toBe('Hello <span style="font-size: 150%">world</span>');
    expect(flushPreviewRequest).toHaveBeenCalledWith(A);
    popoverUndo(A);
    expect(text()).toBe('Hello world');
  });

  it('reads the span’s size; the field and 100% change it', () => {
    addNote(A, 'Hello <span style="font-size: 150%">world</span>');
    open();
    select('world');
    expect(field().value).toBe('150');
    type('151');
    expect(text()).toBe('Hello <span style="font-size: 151%">world</span>');
    type('100');
    expect(text()).toBe('Hello world');
  });
});

describe('another note', () => {
  it('shows its own values and drops the slider’s preview', () => {
    addNote(A, 'Hi');
    addNote(B, '<div style="font-size: 200%">Yo</div>');
    open(A);
    slide(140);
    open(B);
    expect(vi.mocked(setPreviewWholePatch).mock.lastCall).toEqual([A, null]);
    expect(field().value).toBe('200');
    expect(text(A)).toBe('Hi');
  });
});

describe('presses that come after the note moved on (Task 7.58)', () => {
  it('a typed size not yet committed stays while the row redraws', () => {
    addNote(A, 'Hi');
    open();
    field().focus();
    field().value = '123';
    at = 'line';
    slide(90);
    release();
    expect(whole().lineHeight).toBe(0.9);
    at = 'size';
    expect(field().value).toBe('123');
  });

  it('a note deleted under the row: the slider and the field write nothing', () => {
    addNote(A, 'Hi');
    open();
    notes.get(A)!.isDeleted = true;
    slide(140);
    release();
    type('150');
    expect(text()).toBe('Hi');
    expect(field().disabled).toBe(true);
  });

  it('the slider moved with no note open previews nothing', () => {
    addNote(A, 'Hi');
    open();
    setActiveNote(null);
    slide(140);
    release();
    expect(setPreviewWholePatch).not.toHaveBeenCalled();
    expect(text()).toBe('Hi');
  });

  it('a field turned off ignores its blur', () => {
    addNote(A, 'Hi', true);
    open();
    expect(field().disabled).toBe(true);
    field().value = '150';
    field().dispatchEvent(new Event('blur'));
    expect(text()).toBe('Hi');
    expect(field().value).toBe('150');
  });
});

describe('the other measures (Task 7.61)', () => {
  it('each line has its own value, range and name', () => {
    addNote(
      A,
      '<div style="transform: skewY(16deg) scaleY(1.6); letter-spacing: 0.1em; line-height: 1; font-size: 120%">Hi</div>',
    );
    open();
    for (const [id, value, min, max, name, unit] of [
      ['size', '120', '50', '300', 'Font size', 'percent'],
      ['spacing', '10', '-20', '50', 'Letter spacing', 'percent'],
      ['line', '100', '60', '250', 'Line height', 'percent'],
      ['height', '160', '50', '300', 'Letter height', 'percent'],
      ['slant', '16', '-45', '45', 'Slant', 'degrees'],
    ]) {
      pick(id);
      expect(field().value).toBe(value);
      expect(slider().value).toBe(value);
      expect([slider().min, slider().max]).toEqual([min, max]);
      expect(slider().getAttribute('aria-label')).toBe(name);
      expect(field().getAttribute('aria-label')).toBe(`${name} in ${unit}`);
      expect(inLine('.dmna-measure-unit').textContent).toBe(
        id === 'slant' ? '°' : '%',
      );
    }
  });

  it('a plain note: 100, 0 and 125, and back there takes them out', () => {
    addNote(A, 'Hi');
    open();
    for (const [id, normal, other] of [
      ['height', '100', '150'],
      ['spacing', '0', '-5'],
      ['line', '125', '90'],
    ]) {
      pick(id);
      expect(field().value).toBe(normal);
      type(other);
      expect(text()).not.toBe('Hi');
      expect(field().value).toBe(other);
      type(normal);
      expect(text()).toBe('Hi');
    }
  });

  it('the slider previews its own value and writes one ↶ step', () => {
    addNote(A, 'Hi');
    open();
    for (const [id, to, patch] of [
      ['height', 150, {stretchY: 1.5}],
      ['spacing', 12, {letterSpacing: 0.12}],
      ['line', 90, {lineHeight: 0.9}],
    ] as const) {
      pick(id);
      slide(to);
      expect(vi.mocked(setPreviewWholePatch).mock.lastCall).toEqual([A, patch]);
      expect(text()).toBe('Hi');
      release();
      expect(text()).not.toBe('Hi');
      popoverUndo(A);
      expect(text()).toBe('Hi');
    }
  });

  it('the thumb catches where its measure has its marks', () => {
    addNote(A, 'Hi');
    open();
    pick('spacing');
    slider().dispatchEvent(new Event('pointerdown'));
    slide(2);
    expect(field().value).toBe('0');
    slide(3);
    expect(field().value).toBe('3');
    release();
    pick('line');
    slider().dispatchEvent(new Event('pointerdown'));
    slide(120);
    expect(field().value).toBe('125');
    slide(135);
    expect(field().value).toBe('135');
    release();
  });

  it('height works on a mirrored note and keeps the mirror', () => {
    addNote(A, '<div style="transform: scaleX(-1)">Hi</div>');
    open();
    pick('height');
    expect(field().value).toBe('100');
    type('150');
    expect(text()).toBe('<div style="transform: scale(-1, 1.5)">Hi</div>');
  });

  it('a value written another way turns its controls off, only its', () => {
    addNote(
      A,
      '<div style="transform: rotate(3deg); letter-spacing: calc(1px * 2); line-height: normal">Hi</div>',
    );
    open();
    for (const id of ['height', 'spacing', 'line']) {
      pick(id);
      expect(note()).toBe('custom');
      expect(field().value).toBe('');
      expect(field().disabled).toBe(true);
      expect(slider().disabled).toBe(true);
    }
    pick('size');
    expect(note()).toBe('');
    expect(slider().disabled).toBe(false);
  });

  it('a selection: only the size is its own', () => {
    addNote(A, 'Hello world');
    open();
    select('world');
    expect(note()).toBe('Selection');
    pick('spacing');
    expect(note()).toBe('whole note');
    pick('height');
    expect(note()).toBe('whole note');
    type('150');
    expect(text()).toBe(
      '<div style="transform: scaleY(1.5)">Hello world</div>',
    );
  });

  it('a slide on one line leaves the others’ previews alone', () => {
    addNote(A, 'Hi');
    open();
    slide(140);
    release();
    at = 'line';
    release();
    expect(text()).toBe('<div style="font-size: 140%">Hi</div>');
  });

  it('Slant: degrees, both ways, with the height and the mirror', () => {
    addNote(A, '<div style="transform: scale(-1, 1.5)">Hi</div>');
    open();
    pick('slant');
    expect(field().value).toBe('0');
    slider().dispatchEvent(new Event('pointerdown'));
    slide(-2);
    expect(field().value).toBe('0');
    slide(-16);
    expect(vi.mocked(setPreviewWholePatch).mock.lastCall).toEqual([
      A,
      {slant: -16},
    ]);
    release();
    expect(text()).toBe(
      '<div style="transform: skewY(-16deg) scale(-1, 1.5)">Hi</div>',
    );
    type('200');
    expect(whole().slant).toBe(80);
  });

  it('Slant reads one written by hand and is off for a turned text', () => {
    addNote(A, '<div style="transform: skewY(16deg)">Hi</div>');
    addNote(B, '<div style="transform: rotate(3deg)">Hi</div>');
    open();
    pick('slant');
    expect(field().value).toBe('16');
    type('17');
    expect(text()).toBe('<div style="transform: skewY(17deg)">Hi</div>');
    open(B);
    expect(note()).toBe('custom');
    expect(slider().disabled).toBe(true);
  });
});
