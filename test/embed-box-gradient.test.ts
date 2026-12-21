/**
 * Unit tests for src/ui/embed-box-gradient.ts — the gradient controls
 * of the Embed popover's Box › Color row (v6.4 Task 7.19), driven
 * through the popover they live in, with the swatches and HEX field of
 * `embed-color` acting on the picked color. vitest globals:
 * describe/it/expect/beforeEach/afterEach/vi.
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
  imagePxPerNoteEm: vi.fn(() => 28),
  setPreviewOriginal: vi.fn(),
  setPreviewPatch: vi.fn(),
  setPreviewWholePatch: vi.fn(),
  setPreviewFeather: vi.fn(),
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
import {secondColor, withStopColor} from '../src/ui/embed-box-gradient';
import {
  applyTextUndoSnapshot,
  createPopover,
  hidePopover,
  showPopover,
} from '../src/ui/popover';
import {selectEmbedRow} from '../src/ui/popover-tabs';
import {readGradient} from '../src/utils/note-box-attrs';

const A = asServerNoteId('1');
const B = asServerNoteId('2');
const ATTRS = (color = '#ffffff') =>
  `<div class="note-box-attributes" style="background-color: ${color}"></div>`;
const GRAD = (image: string) =>
  `<div style="position: absolute; inset: -1px; z-index: -1; background-image: ${image}"></div>`;
const DOWN = GRAD('linear-gradient(to bottom, #ffffff, #a6a6a6)');
const EDGE =
  '<div style="position: absolute; inset: 0; z-index: -1; box-shadow: 0 0 0.0238em 0.0119em #ffffff"></div>';

const root = () => document.getElementById('dmna-popover')!;
const pane = () =>
  root().querySelector<HTMLElement>('.dmna-embed-pane[data-row="color"]')!;
const q = <T extends HTMLElement = HTMLButtonElement>(sel: string) =>
  root().querySelector<T>(sel)!;
const toggle = () => q('.dmna-gradient-toggle');
const stopButton = (which: 'from' | 'to') =>
  q(`.dmna-gradient-stop[data-stop="${which}"]`);
const direction = () => q('.dmna-gradient-dir');
const swap = () => q('.dmna-gradient-swap');
const pad = () => q<HTMLElement>('.dmna-gradient-pad');
const cell = (h: number, v: number) =>
  q(`.dmna-gradient-cell[data-h="${h}"][data-v="${v}"]`);
const hex = () => q<HTMLInputElement>('.dmna-box-color-hex');
const swatch = (color: string | null) =>
  [...root().querySelectorAll<HTMLButtonElement>('.dmna-box-swatch')].find(b =>
    color === null
      ? b.classList.contains('dmna-box-swatch-default')
      : b.dataset.color === color,
  )!;
const text = (id: NoteId = A) => notes.get(id)!.current.text;
const click = (el: HTMLElement) =>
  el.dispatchEvent(new MouseEvent('click', {bubbles: true}));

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

function typeHex(value: string): void {
  hex().value = value;
  hex().dispatchEvent(new Event('input', {bubbles: true}));
  hex().dispatchEvent(
    new KeyboardEvent('keydown', {key: 'Enter', bubbles: true}),
  );
}

beforeAll(() => {
  createPopover();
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
  setView('embed');
  selectEmbedRow('color');
});

afterEach(() => {
  hidePopover();
  setActiveNote(null);
  setView('note');
});

describe('the switch', () => {
  it('starts the line under the swatches, off for a plain box', () => {
    addNote(A, `Hi${ATTRS()}`);
    open();
    const bottom = pane().querySelector('.dmna-color-bottom')!;
    expect(bottom.firstElementChild).toBe(toggle());
    expect(bottom.querySelector('.dmna-edge-slider')).not.toBeNull();
    expect(toggle().getAttribute('aria-pressed')).toBe('false');
    expect(toggle().disabled).toBe(false);
    expect(pane().classList.contains('is-gradient')).toBe(false);
    expect(stopButton('from').disabled).toBe(true);
  });

  it('on: the box color to a darker one, downward, one ↶ step; the second color picked', () => {
    addNote(A, `Hi${ATTRS()}`);
    open();
    click(toggle());
    expect(text()).toBe(`Hi${ATTRS()}${DOWN}`);
    expect(pane().classList.contains('is-gradient')).toBe(true);
    expect(toggle().getAttribute('aria-pressed')).toBe('true');
    expect(stopButton('to').classList.contains('is-current')).toBe(true);
    expect(hex().value).toBe('#a6a6a6');
    popoverUndo(A);
    expect(text()).toBe(`Hi${ATTRS()}`);
  });

  it('on for a box without a color: white first', () => {
    addNote(A, 'Hi');
    open();
    click(toggle());
    expect(text()).toBe(`Hi${ATTRS()}${DOWN}`);
  });

  it('a dark color gets a lighter second color', () => {
    expect(secondColor('#ffffff')).toBe('#a6a6a6');
    expect(secondColor('#000000')).toBe('#595959');
    expect(secondColor('#1e3a8a')).toBe('#6d7fb3');
  });

  it('on takes the soft edge out; off leaves the first color', () => {
    addNote(A, `Hi${ATTRS('#336699')}${EDGE.replace('#ffffff', '#336699')}`);
    open();
    click(toggle());
    expect(text()).not.toContain('box-shadow');
    const gradient = readGradient(text())!;
    expect(gradient.from).toBe('#336699');
    click(toggle());
    expect(text()).toBe(`Hi${ATTRS('#336699')}`);
    expect(stopButton('from').disabled).toBe(true);
  });

  it('is off for a deleted note', () => {
    addNote(A, `Hi${ATTRS()}${DOWN}`, true);
    open();
    expect(toggle().disabled).toBe(true);
    expect(stopButton('from').disabled).toBe(true);
    expect(direction().disabled).toBe(true);
  });

  it('a gradient written another way: off, with a note, kept', () => {
    const custom = `Hi${ATTRS()}${GRAD('linear-gradient(45deg, red, blue)')}`;
    addNote(A, custom);
    open();
    expect(pane().classList.contains('is-custom-gradient')).toBe(true);
    expect(toggle().disabled).toBe(true);
    expect(q<HTMLElement>('.dmna-gradient-note').textContent).toBe(
      'custom gradient',
    );
    click(toggle());
    expect(text()).toBe(custom);
  });
});

describe('the two colors', () => {
  it('show their colors; the picked one is the swatches’ and HEX field’s', () => {
    addNote(A, `Hi${ATTRS()}${DOWN}`);
    open();
    expect(stopButton('from').classList.contains('is-current')).toBe(true);
    expect(stopButton('from').style.backgroundColor).toBe('#ffffff');
    expect(stopButton('to').style.backgroundColor).toBe('#a6a6a6');
    expect(hex().value).toBe('#ffffff');
    click(stopButton('to'));
    expect(stopButton('to').getAttribute('aria-pressed')).toBe('true');
    expect(hex().value).toBe('#a6a6a6');
  });

  it('a swatch changes the picked color only; the first is the box color', () => {
    addNote(A, `Hi${ATTRS()}${DOWN}`);
    open();
    click(stopButton('to'));
    click(swatch('#000000'));
    expect(readGradient(text())).toEqual({
      from: '#ffffff',
      to: '#000000',
      toward: {h: 0, v: 1},
    });
    click(stopButton('from'));
    typeHex('ff0000');
    expect(text()).toBe(
      `Hi${ATTRS('#ff0000')}${GRAD('linear-gradient(to bottom, #ff0000, #000000)')}`,
    );
  });

  it('the default swatch is off while a gradient is on', () => {
    addNote(A, `Hi${ATTRS()}${DOWN}`);
    open();
    expect(swatch(null).disabled).toBe(true);
    click(toggle());
    expect(swatch(null).disabled).toBe(false);
  });

  it('swap trades them, one ↶ step', () => {
    addNote(A, `Hi${ATTRS()}${DOWN}`);
    open();
    click(swap());
    expect(text()).toBe(
      `Hi${ATTRS('#a6a6a6')}${GRAD('linear-gradient(to bottom, #a6a6a6, #ffffff)')}`,
    );
    popoverUndo(A);
    expect(text()).toBe(`Hi${ATTRS()}${DOWN}`);
  });

  it('another note starts on the first color again', () => {
    addNote(A, `Hi${ATTRS()}${DOWN}`);
    addNote(B, `There${ATTRS()}${DOWN}`);
    open(A);
    click(stopButton('to'));
    open(B);
    expect(stopButton('from').classList.contains('is-current')).toBe(true);
    expect(hex().value).toBe('#ffffff');
  });
});

describe('the direction pad', () => {
  it('opens from the direction button, marks the current way', () => {
    addNote(A, `Hi${ATTRS()}${DOWN}`);
    open();
    expect(pad().hidden).toBe(true);
    expect(direction().textContent).toBe('↓');
    click(direction());
    expect(pad().hidden).toBe(false);
    expect(direction().getAttribute('aria-expanded')).toBe('true');
    expect(cell(0, 1).classList.contains('is-on')).toBe(true);
    expect(pad().querySelectorAll('.is-on')).toHaveLength(1);
  });

  it('a corner writes that way and closes the pad', () => {
    addNote(A, `Hi${ATTRS()}${DOWN}`);
    open();
    click(direction());
    click(cell(1, 1));
    expect(text()).toBe(
      `Hi${ATTRS()}${GRAD('linear-gradient(to bottom right, #ffffff, #a6a6a6)')}`,
    );
    expect(pad().hidden).toBe(true);
    expect(direction().textContent).toBe('↘');
  });

  it('the middle is radial', () => {
    addNote(A, `Hi${ATTRS()}${DOWN}`);
    open();
    click(direction());
    click(cell(0, 0));
    expect(text()).toBe(
      `Hi${ATTRS()}${GRAD('radial-gradient(#ffffff, #a6a6a6)')}`,
    );
  });

  it('a press outside closes it without a write', () => {
    addNote(A, `Hi${ATTRS()}${DOWN}`);
    open();
    click(direction());
    document.body.dispatchEvent(
      new PointerEvent('pointerdown', {bubbles: true}),
    );
    expect(pad().hidden).toBe(true);
    expect(text()).toBe(`Hi${ATTRS()}${DOWN}`);
  });

  it('closes with the popover, another row and another note', () => {
    addNote(A, `Hi${ATTRS()}${DOWN}`);
    addNote(B, `There${ATTRS()}${DOWN}`);
    open(A);
    click(direction());
    open(B);
    expect(pad().hidden).toBe(true);
    click(direction());
    selectEmbedRow('corners');
    expect(pad().hidden).toBe(true);
    selectEmbedRow('color');
    click(direction());
    hidePopover();
    expect(pad().hidden).toBe(true);
  });
});

describe('presses after the note moved on, and repeats (Task 7.58)', () => {
  it('a note deleted under the row: the switch, the pad and swap write nothing', () => {
    const body = `Hi${ATTRS()}${DOWN}`;
    addNote(A, body);
    open();
    click(direction());
    notes.get(A)!.isDeleted = true;
    click(cell(1, 1));
    expect(pad().hidden).toBe(true);
    click(swap());
    click(toggle());
    expect(text()).toBe(body);
  });

  it('a gradient taken out under the row: the pad and swap write nothing', () => {
    addNote(A, `Hi${ATTRS()}${DOWN}`);
    open();
    click(direction());
    notes.get(A)!.current.text = `Hi${ATTRS()}`;
    click(cell(1, 1));
    click(swap());
    expect(text()).toBe(`Hi${ATTRS()}`);
  });

  it('the color already picked pressed again changes nothing', () => {
    addNote(A, `Hi${ATTRS()}${DOWN}`);
    open();
    expect(stopButton('from').getAttribute('aria-pressed')).toBe('true');
    click(stopButton('from'));
    expect(stopButton('from').getAttribute('aria-pressed')).toBe('true');
    expect(hex().value).toBe('#ffffff');
  });

  it('a press on the pad or its button leaves the pad open', () => {
    addNote(A, `Hi${ATTRS()}${DOWN}`);
    open();
    click(direction());
    pad().dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
    expect(pad().hidden).toBe(false);
    direction().dispatchEvent(new PointerEvent('pointerdown', {bubbles: true}));
    expect(pad().hidden).toBe(false);
  });

  it('withStopColor has nothing to set in a box without a gradient', () => {
    expect(withStopColor(`Hi${ATTRS()}`, '#000000')).toBeNull();
  });
});
