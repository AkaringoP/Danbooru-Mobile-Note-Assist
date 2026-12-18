/**
 * Unit tests for src/ui/embed-text-soften.ts — the Soften slider of the
 * Embed popover's Text › Font row (v6.3 Task 7.16), driven through the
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
import {setPreviewWholePatch} from '../src/ui/embed-preview';
import {selectEmbedRow} from '../src/ui/popover-tabs';

const A = asServerNoteId('1');
const B = asServerNoteId('2');
const ATTRS =
  '<div class="note-box-attributes" style="background-color: #ffffff"></div>';

const root = () => document.getElementById('dmna-popover')!;
const slider = () =>
  root().querySelector<HTMLInputElement>('.dmna-soften-slider')!;
const hint = () => root().querySelector<HTMLElement>('.dmna-soften-note')!;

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
  selectEmbedRow('font');
});

afterEach(() => {
  hidePopover();
  setActiveNote(null);
  setView('note');
});

describe('what it shows', () => {
  it('beside the Mirror buttons, at 0 for plain text', () => {
    addNote(A, 'Hi');
    open();
    const bottom = root().querySelector('.dmna-font-row-bottom')!;
    expect(
      bottom.querySelector('.dmna-mirror-col .dmna-mirror-btn'),
    ).toBeTruthy();
    expect(bottom.querySelector('.dmna-soften-col .dmna-soften-slider')).toBe(
      slider(),
    );
    expect(slider().value).toBe('0');
    expect(slider().disabled).toBe(false);
    expect(hint().textContent).toBe('off');
  });

  it('a blur in em, in pixels of the image', () => {
    // 0.025em on a div at 200%: 0.05 base em, 1.4 image px at 28 px/em.
    addNote(
      A,
      `<div style="font-size: 200%; filter: blur(0.025em)">Hi</div>${ATTRS}`,
    );
    open();
    expect(hint().textContent).toBe('1.4 px');
    expect(slider().value).toBe('1.5');
  });

  it('a note without text has nothing to soften', () => {
    addNote(A, ATTRS);
    open();
    expect(slider().disabled).toBe(true);
    expect(hint().textContent).toBe('no text');
  });

  it('a filter that is no plain blur turns it off and is kept', () => {
    const body = '<div style="filter: blur(1px)">Hi</div>';
    addNote(A, body);
    open();
    expect(slider().disabled).toBe(true);
    expect(hint().textContent).toBe('custom filter');
    expect(hint().classList.contains('is-warn')).toBe(true);
  });

  it('a deleted note: off', () => {
    addNote(A, 'Hi', true);
    open();
    expect(slider().disabled).toBe(true);
  });
});

describe('what it writes', () => {
  it('previews while moving, writes once on release, one undo step', () => {
    addNote(A, 'Hi');
    open();
    slider().value = '1';
    slider().dispatchEvent(new Event('input', {bubbles: true}));
    expect(setPreviewWholePatch).toHaveBeenLastCalledWith(A, {
      soften: 1 / 28,
    });
    expect(hint().textContent).toBe('1 px');
    expect(text()).toBe('Hi');
    slider().dispatchEvent(new Event('change', {bubbles: true}));
    expect(text()).toBe('<div style="filter: blur(0.0357em)">Hi</div>');
    expect(setPreviewWholePatch).toHaveBeenLastCalledWith(A, null);
    expect(hint().textContent).toBe('1 px');
    popoverUndo(A);
    expect(text()).toBe('Hi');
  });

  it('0 takes the blur out', () => {
    addNote(A, '<div style="filter: blur(0.0357em)">Hi</div>');
    open();
    slideTo(0);
    expect(text()).toBe('Hi');
    expect(hint().textContent).toBe('off');
  });

  it('keeps a value off its steps when let go where it started', () => {
    const body = '<div style="filter: blur(0.03em)">Hi</div>';
    addNote(A, body);
    open();
    expect(slider().value).toBe('0.75');
    slideTo(0.75);
    expect(text()).toBe(body);
  });

  it('writes nothing for a drag that began on another note', () => {
    addNote(A, 'Hi');
    addNote(B, 'There');
    open(A);
    slider().value = '1';
    slider().dispatchEvent(new Event('input', {bubbles: true}));
    open(B);
    slider().dispatchEvent(new Event('change', {bubbles: true}));
    expect(text(A)).toBe('Hi');
    expect(text(B)).toBe('There');
  });
});
