/**
 * Unit tests for src/ui/embed-box-edge.ts — the Edge slider of the
 * Embed popover's Box › Color row (v6.3 Task 7.17), driven through the
 * popover it lives in. vitest globals: describe/it/expect/beforeEach/
 * afterEach/vi.
 */

vi.mock('../src/api/posts', () => ({
  fetchPostMeta: vi.fn(() => Promise.resolve({width: 1000, height: 750})),
}));
vi.mock('../src/api/notes', () => ({
  fetchServerNotes: vi.fn(() => Promise.resolve([])),
  apiPreviewNote: vi.fn(),
}));
// Twice Danbooru's 14 px: the original is twice as wide as the sample.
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
import {
  applyTextUndoSnapshot,
  createPopover,
  hidePopover,
  showPopover,
} from '../src/ui/popover';
import {setPreviewFeather} from '../src/ui/embed-preview';
import {selectEmbedRow} from '../src/ui/popover-tabs';

const A = asServerNoteId('1');
const B = asServerNoteId('2');
const ATTRS =
  '<div class="note-box-attributes" style="background-color: #ffffff"></div>';
// 1 image px at 28 px per em: 1/28 em, written 2/3 blur and 1/3 spread.
const EDGE_1PX =
  '<div style="position: absolute; inset: 0; z-index: -1; box-shadow: 0 0 0.0238em 0.0119em #ffffff"></div>';

const root = () => document.getElementById('dmna-popover')!;
const slider = () =>
  root().querySelector<HTMLInputElement>('.dmna-edge-slider')!;
const hint = () => root().querySelector<HTMLElement>('.dmna-edge-note')!;

/** Moves the thumb to `px` and lets it go, as a pointer would. */
function slideTo(px: number): void {
  slider().value = String(px);
  slider().dispatchEvent(new Event('input', {bubbles: true}));
  slider().dispatchEvent(new Event('change', {bubbles: true}));
}
const text = (id: NoteId = A) => notes.get(id)!.current.text;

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

describe('what it shows', () => {
  it('under the swatches, at 0 for a box with a color', () => {
    addNote(A, `Hi${ATTRS}`);
    open();
    const pane = root().querySelector('.dmna-embed-pane[data-row="color"]')!;
    expect(pane.querySelector('.dmna-edge-slider')).toBe(slider());
    expect(
      pane
        .querySelector('.dmna-box-swatch-row')!
        .compareDocumentPosition(slider()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(slider().value).toBe('0');
    expect(slider().disabled).toBe(false);
    expect(hint().textContent).toBe('off');
  });

  it('an edge in em, in pixels of the image', () => {
    addNote(A, `Hi${ATTRS}${EDGE_1PX}`);
    open();
    expect(hint().textContent).toBe('1 px');
    expect(slider().value).toBe('1');
  });

  it('a box without a color has no edge to give', () => {
    addNote(A, 'Hi');
    open();
    expect(slider().disabled).toBe(true);
    expect(hint().textContent).toBe('needs a box color');
    addNote(
      B,
      '<div class="note-box-attributes" style="border-radius: 1em"></div>',
    );
    open(B);
    expect(slider().disabled).toBe(true);
  });

  it('an edge of another shape turns it off and is kept', () => {
    addNote(
      A,
      `Hi${ATTRS}<div style="position: absolute; inset: 0; z-index: -1; box-shadow: 2px 2px red"></div>`,
    );
    open();
    expect(slider().disabled).toBe(true);
    expect(hint().textContent).toBe('custom edge');
    expect(hint().classList.contains('is-warn')).toBe(true);
  });

  it('a deleted note: off', () => {
    addNote(A, `Hi${ATTRS}`, true);
    open();
    expect(slider().disabled).toBe(true);
  });
});

describe('what it writes', () => {
  it('previews while moving, writes once on release, one undo step', () => {
    addNote(A, `Hi${ATTRS}`);
    open();
    slider().value = '1';
    slider().dispatchEvent(new Event('input', {bubbles: true}));
    expect(setPreviewFeather).toHaveBeenLastCalledWith(A, 1 / 28);
    expect(hint().textContent).toBe('1 px');
    expect(text()).toBe(`Hi${ATTRS}`);
    slider().dispatchEvent(new Event('change', {bubbles: true}));
    expect(text()).toBe(`Hi${ATTRS}${EDGE_1PX}`);
    expect(setPreviewFeather).toHaveBeenLastCalledWith(A, null);
    popoverUndo(A);
    expect(text()).toBe(`Hi${ATTRS}`);
  });

  it('0 takes the edge out', () => {
    addNote(A, `Hi${ATTRS}${EDGE_1PX}`);
    open();
    slideTo(0);
    expect(text()).toBe(`Hi${ATTRS}`);
    expect(hint().textContent).toBe('off');
  });

  it('a cover takes one too', () => {
    addNote(A, ATTRS);
    open();
    slideTo(1);
    expect(text()).toBe(`${ATTRS}${EDGE_1PX}`);
  });

  it('writes nothing for a drag that began on another note', () => {
    addNote(A, `Hi${ATTRS}`);
    addNote(B, `There${ATTRS}`);
    open(A);
    slider().value = '1';
    slider().dispatchEvent(new Event('input', {bubbles: true}));
    open(B);
    slider().dispatchEvent(new Event('change', {bubbles: true}));
    expect(text(A)).toBe(`Hi${ATTRS}`);
    expect(text(B)).toBe(`There${ATTRS}`);
  });
});
