/**
 * Unit tests for src/ui/embed-text-size.ts — the Embed popover's Text ›
 * Size & align row (v6.0 Task 6.20), driven through the popover.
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
import {readBoxPosition, readWholeNoteStyle} from '../src/utils/note-box-attrs';

const A = asServerNoteId('1');
const B = asServerNoteId('2');
const ATTRS =
  '<div class="note-box-attributes" style="background-color: #ffffff"></div>';

const root = () => document.getElementById('dmna-popover')!;
const q = <T extends HTMLElement>(s: string) => root().querySelector<T>(s)!;
const slider = () => q<HTMLInputElement>('.dmna-size-slider');
const field = () => q<HTMLInputElement>('.dmna-size-field');
const step = (s: 1 | -1) =>
  q<HTMLButtonElement>(`.dmna-size-step[data-step="${s}"]`);
const target = () => q<HTMLElement>('.dmna-size-target');
const align = (a: string) =>
  q<HTMLButtonElement>(`.dmna-align-btn[data-align="${a}"]`);
const nowrap = () => q<HTMLButtonElement>('.dmna-nowrap-btn');
const cell = (h: number, v: number) =>
  q<HTMLButtonElement>(`.dmna-pos-cell[data-h="${h}"][data-v="${v}"]`);
const pressed = (b: HTMLElement) => b.getAttribute('aria-pressed') === 'true';
const measure = (m: string) =>
  q<HTMLButtonElement>(`.dmna-measure-btn[data-measure="${m}"]`);
const note = () => q<HTMLElement>('.dmna-size-note').textContent;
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
  selectEmbedRow('size');
  vi.mocked(setPreviewWholePatch).mockClear();
  vi.mocked(flushPreviewRequest).mockClear();
});

afterEach(() => {
  measure('size').click();
  restorePointer();
  hidePopover();
  setActiveNote(null);
  setView('note');
});

describe('showing the values', () => {
  it('a plain note: 100%, centered, wrapping, in the middle', () => {
    addNote(A, 'Hi');
    open();
    expect(field().value).toBe('100');
    expect(slider().value).toBe('100');
    expect(target().hidden).toBe(true);
    expect(pressed(align('center'))).toBe(true);
    expect(pressed(nowrap())).toBe(false);
    expect(pressed(cell(1, 1))).toBe(true);
  });

  it('reads the size the text is shown at, alignment, wrapping and place', () => {
    addNote(
      A,
      '<div style="font-size: 21px; text-align: right; white-space: nowrap">Hi</div>' +
        '<div class="note-box-attributes" style="justify-content: flex-end; align-items: flex-start"></div>',
    );
    open();
    expect(field().value).toBe('150');
    expect(slider().value).toBe('150');
    expect(pressed(align('right'))).toBe(true);
    expect(pressed(align('center'))).toBe(false);
    expect(pressed(nowrap())).toBe(true);
    expect(pressed(cell(2, 0))).toBe(true);
  });

  it('past the slider: the field shows it, the slider sits at its end', () => {
    addNote(A, '<div style="font-size: 450%">Hi</div>');
    open();
    expect(field().value).toBe('450');
    expect(slider().value).toBe('300');
    expect(slider().classList.contains('is-beyond')).toBe(true);
  });

  it('values without a button light none and stay', () => {
    addNote(
      A,
      '<div style="text-align: justify; white-space: pre">Hi</div>' +
        '<div class="note-box-attributes" style="justify-content: space-between"></div>',
    );
    open();
    expect(['left', 'center', 'right'].some(a => pressed(align(a)))).toBe(
      false,
    );
    expect(pressed(nowrap())).toBe(false);
    expect([0, 1, 2].some(h => [0, 1, 2].some(v => pressed(cell(h, v))))).toBe(
      false,
    );
  });

  it('a size it can’t work out: −/+ off, the field empty', () => {
    addNote(A, '<div style="font-size: 2rem">Hi</div>');
    open();
    expect(field().value).toBe('');
    expect(step(1).disabled).toBe(true);
    expect(slider().disabled).toBe(false);
  });

  it('a deleted note: everything off', () => {
    addNote(A, 'Hi', true);
    open();
    expect(slider().disabled).toBe(true);
    expect(align('left').disabled).toBe(true);
    expect(nowrap().disabled).toBe(true);
    expect(cell(0, 0).disabled).toBe(true);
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

  it('−/+ move 1% from the size shown, past the slider too', () => {
    addNote(A, '<div style="font-size: 300%">Hi</div>');
    open();
    step(1).click();
    expect(whole().fontSize).toBe('301%');
    step(-1).click();
    step(-1).click();
    expect(whole().fontSize).toBe('299%');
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
    expect(target().hidden).toBe(false);
    expect(field().value).toBe('100');
  });

  it('a selection that cuts into a tag is not', () => {
    addNote(A, '<b>Hello</b> world');
    open();
    select('ello</b> w');
    expect(target().hidden).toBe(true);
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

  it('reads the span’s size; −/+ and 100% change it', () => {
    addNote(A, 'Hello <span style="font-size: 150%">world</span>');
    open();
    select('world');
    expect(field().value).toBe('150');
    step(1).click();
    expect(text()).toBe('Hello <span style="font-size: 151%">world</span>');
    type('100');
    expect(text()).toBe('Hello world');
  });
});

describe('alignment, No wrap and position', () => {
  it('Left and Right write text-align, Center takes it out', () => {
    addNote(A, `Hi${ATTRS}`);
    open();
    align('left').click();
    expect(text()).toBe(`<div style="text-align: left">Hi</div>${ATTRS}`);
    expect(pressed(align('left'))).toBe(true);
    align('right').click();
    expect(whole().textAlign).toBe('right');
    align('center').click();
    expect(text()).toBe(`Hi${ATTRS}`);
  });

  it('each press is one ↶ step and asks nothing at once', () => {
    addNote(A, 'Hi');
    open();
    align('left').click();
    nowrap().click();
    expect(flushPreviewRequest).not.toHaveBeenCalled();
    popoverUndo(A);
    expect(whole()).toMatchObject({textAlign: 'left', whiteSpace: null});
    popoverUndo(A);
    expect(text()).toBe('Hi');
  });

  it('No wrap joins the font size on its div and comes off again', () => {
    addNote(A, '<div style="font-size: 140%">Hi</div>');
    open();
    nowrap().click();
    expect(text()).toBe(
      '<div style="font-size: 140%; white-space: nowrap">Hi</div>',
    );
    expect(pressed(nowrap())).toBe(true);
    nowrap().click();
    expect(text()).toBe('<div style="font-size: 140%">Hi</div>');
  });

  it('the grid writes the attribute element; the middle takes it out', () => {
    addNote(A, `Hi${ATTRS}`);
    open();
    cell(0, 2).click();
    expect(readBoxPosition(text())).toEqual({h: 0, v: 2});
    expect(text()).toContain('justify-content: flex-start');
    expect(text()).toContain('align-items: flex-end');
    expect(pressed(cell(0, 2))).toBe(true);
    cell(1, 1).click();
    expect(text()).toBe(
      '<div class="note-box-attributes" style="background-color: #ffffff"></div>'.replace(
        /^/,
        'Hi',
      ),
    );
  });

  it('pressing what is on writes nothing', () => {
    addNote(A, 'Hi');
    open();
    align('center').click();
    cell(1, 1).click();
    expect(text()).toBe('Hi');
    expect(notes.get(A)!.current.text).toBe('Hi');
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
    align('left').click();
    expect(whole().textAlign).toBe('left');
    expect(field().value).toBe('123');
  });

  it('a note deleted under the row: −/+, the field, alignment, No wrap and the pad write nothing', () => {
    addNote(A, 'Hi');
    open();
    notes.get(A)!.isDeleted = true;
    step(1).click();
    step(-1).click();
    align('left').click();
    nowrap().click();
    cell(0, 0).click();
    // The field last: its blur redraws the row, which turns all of it off.
    type('150');
    expect(text()).toBe('Hi');
    expect(align('left').disabled).toBe(true);
  });

  it('−/+ on a size that can no longer be told write nothing', () => {
    addNote(A, 'Hi');
    open();
    const body = '<div style="font-size: 2rem">Hi</div>';
    notes.get(A)!.current.text = body;
    step(1).click();
    step(-1).click();
    expect(text()).toBe(body);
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
  it('the four buttons pick what the controls set', () => {
    addNote(
      A,
      '<div style="transform: scaleY(1.6); letter-spacing: 0.1em; line-height: 1; font-size: 120%">Hi</div>',
    );
    open();
    for (const [id, value, min, max, name] of [
      ['height', '160', '50', '300', 'Letter height'],
      ['spacing', '10', '-20', '50', 'Letter spacing'],
      ['line', '100', '60', '250', 'Line height'],
      ['size', '120', '50', '300', 'Font size'],
    ]) {
      measure(id).click();
      expect(pressed(measure(id))).toBe(true);
      expect(field().value).toBe(value);
      expect(slider().value).toBe(value);
      expect([slider().min, slider().max]).toEqual([min, max]);
      expect(slider().getAttribute('aria-label')).toBe(name);
      expect(step(1).title).toBe(`${name} 1% larger`);
    }
    expect(root().querySelectorAll('.dmna-measure-btn.is-on')).toHaveLength(1);
  });

  it('a plain note: 100, 0 and 125, and back there takes them out', () => {
    addNote(A, 'Hi');
    open();
    for (const [id, normal, other] of [
      ['height', '100', '150'],
      ['spacing', '0', '-5'],
      ['line', '125', '90'],
    ]) {
      measure(id).click();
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
      measure(id).click();
      slide(to);
      expect(vi.mocked(setPreviewWholePatch).mock.lastCall).toEqual([A, patch]);
      expect(text()).toBe('Hi');
      release();
      expect(text()).not.toBe('Hi');
      popoverUndo(A);
      expect(text()).toBe('Hi');
    }
  });

  it('the thumb catches where the picked measure has its marks', () => {
    addNote(A, 'Hi');
    open();
    measure('spacing').click();
    slider().dispatchEvent(new Event('pointerdown'));
    slide(2);
    expect(field().value).toBe('0');
    slide(3);
    expect(field().value).toBe('3');
    release();
    measure('line').click();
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
    measure('height').click();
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
      measure(id).click();
      expect(note()).toBe('custom');
      expect(field().value).toBe('');
      expect(field().disabled).toBe(true);
      expect(slider().disabled).toBe(true);
      expect(align('left').disabled).toBe(false);
    }
    measure('size').click();
    expect(note()).toBe('');
    expect(slider().disabled).toBe(false);
  });

  it('a selection: only the size is its own', () => {
    addNote(A, 'Hello world');
    open();
    select('world');
    expect(target().hidden).toBe(false);
    measure('height').click();
    expect(target().hidden).toBe(true);
    expect(note()).toBe('whole note');
    type('150');
    expect(text()).toBe(
      '<div style="transform: scaleY(1.5)">Hello world</div>',
    );
  });

  it('a number being typed goes to the measure it was typed for', () => {
    addNote(A, 'Hi');
    open();
    field().focus();
    field().value = '140';
    measure('height').click();
    expect(whole().fontSize).toBe('140%');
    expect(whole().stretch.y).toBe(1);
    expect(field().value).toBe('100');
  });

  it('Slant: degrees, both ways, with the height and the mirror', () => {
    const unit = () => q<HTMLElement>('.dmna-size-unit').textContent;
    addNote(A, '<div style="transform: scale(-1, 1.5)">Hi</div>');
    open();
    expect(unit()).toBe('%');
    measure('slant').click();
    expect(unit()).toBe('°');
    expect(field().value).toBe('0');
    expect([slider().min, slider().max]).toEqual(['-45', '45']);
    expect(field().getAttribute('aria-label')).toBe('Slant in degrees');
    expect(step(-1).title).toBe('Slant 1° smaller');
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
    measure('size').click();
    expect(unit()).toBe('%');
  });

  it('Slant reads one written by hand and is off for a turned text', () => {
    addNote(A, '<div style="transform: skewY(16deg)">Hi</div>');
    addNote(B, '<div style="transform: rotate(3deg)">Hi</div>');
    open();
    measure('slant').click();
    expect(field().value).toBe('16');
    step(1).click();
    expect(text()).toBe('<div style="transform: skewY(17deg)">Hi</div>');
    open(B);
    expect(note()).toBe('custom');
    expect(slider().disabled).toBe(true);
  });

  it('the picked measure stays for the next note', () => {
    addNote(A, 'Hi');
    addNote(B, '<div style="line-height: 1">Yo</div>');
    open();
    measure('line').click();
    open(B);
    expect(pressed(measure('line'))).toBe(true);
    expect(field().value).toBe('100');
  });

  it('−/+ stop at the field’s ends', () => {
    addNote(A, '<div style="letter-spacing: -0.5em">Hi</div>');
    open();
    measure('spacing').click();
    expect(step(-1).disabled).toBe(true);
    step(1).click();
    expect(whole().letterSpacing).toBe(-0.49);
  });
});
