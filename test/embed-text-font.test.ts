/**
 * Unit tests for src/ui/embed-text-font.ts — the fonts of the Embed
 * popover's Text › Font row (v6.1 Task 7.3), driven through the
 * popover. vitest globals.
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
import {selectEmbedRow} from '../src/ui/popover-tabs';
import {flushPreviewRequest} from '../src/ui/embed-preview';

const A = asServerNoteId('1');
const B = asServerNoteId('2');
const ATTRS =
  '<div class="note-box-attributes" style="background-color: #ffffff"></div>';

const root = () => document.getElementById('dmna-popover')!;
const pick = (value: string) =>
  [...root().querySelectorAll<HTMLButtonElement>('.dmna-font-pick')].find(
    b => b.dataset.value === value,
  )!;
const lit = () =>
  [...root().querySelectorAll<HTMLButtonElement>('.dmna-font-pick')]
    .filter(b => b.classList.contains('is-on'))
    .map(b => b.dataset.value);
const target = () =>
  root().querySelector<HTMLElement>('.dmna-font-row-target')!;
const input = () =>
  document.getElementById('dmna-popover-input') as HTMLTextAreaElement;
function select(start: number, end: number): void {
  input().focus();
  input().setSelectionRange(start, end);
  document.dispatchEvent(new Event('selectionchange'));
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
  it('Default and the twelve note fonts, each drawn in its font', () => {
    addNote(A, 'Hi');
    open();
    const values = [
      ...root().querySelectorAll<HTMLButtonElement>('.dmna-font-pick'),
    ].map(b => b.dataset.value);
    expect(values).toHaveLength(13);
    expect(values[0]).toBe('');
    expect(pick("'slab sans'").style.fontFamily).toBe('"slab sans"');
    expect(lit()).toEqual(['']);
    expect(target().textContent).toBe('whole note');
  });

  it('lights the whole note font however it is written', () => {
    for (const written of [
      'comic',
      '"Comic"',
      "'comic', sans-serif",
      'Comic Sans MS',
    ]) {
      addNote(
        A,
        `<div style="font-family: ${written.replace(/"/g, '&quot;')}">Hi</div>`,
      );
      open();
      expect(lit()).toEqual(['comic']);
      hidePopover();
    }
  });

  it('a font that is none of these turns the strip off and is kept', () => {
    addNote(A, '<div style="font-family: Arial">Hi</div>');
    open();
    expect(lit()).toEqual([]);
    expect(pick('comic').disabled).toBe(true);
    expect(target().textContent).toMatch(/custom font/);
    expect(target().classList.contains('is-warn')).toBe(true);
  });

  it('a note without text: off', () => {
    addNote(A, ATTRS);
    open();
    expect(pick('comic').disabled).toBe(true);
    expect(target().textContent).toBe('no text');
  });
});

describe('writing', () => {
  it('sets the whole note font as one undo step and asks at once', () => {
    addNote(A, `Hi <b>there</b>${ATTRS}`);
    open();
    vi.mocked(flushPreviewRequest).mockClear();
    pick("'formal serif'").click();
    expect(text()).toBe(
      `<div style="font-family: 'formal serif'">Hi <b>there</b></div>${ATTRS}`,
    );
    expect(lit()).toEqual(["'formal serif'"]);
    expect(flushPreviewRequest).toHaveBeenCalledWith(A);
    pick('').click();
    expect(text()).toBe(`Hi <b>there</b>${ATTRS}`);
    popoverUndo(A);
    expect(text()).toBe(
      `<div style="font-family: 'formal serif'">Hi <b>there</b></div>${ATTRS}`,
    );
  });

  it('takes the font of an element inside that holds all the text', () => {
    addNote(A, '<div style="font-family: comic"><b>Hi</b></div>');
    open();
    pick('hand').click();
    expect(text()).toBe('<div style="font-family: hand"><b>Hi</b></div>');
    addNote(B, '<p style="font-family: comic; color: red">Hi</p>');
    open(B);
    pick('mono').click();
    expect(text(B)).toBe(
      '<div style="font-family: mono"><p style="color: red">Hi</p></div>',
    );
  });

  it('a selection gets a span, and the strip says so', () => {
    addNote(A, 'Hello world');
    selectEmbedRow('text');
    open();
    select(6, 11);
    selectEmbedRow('font');
    expect(target().textContent).toBe('selection');
    pick('scary').click();
    expect(text()).toBe('Hello <span style="font-family: scary">world</span>');
    expect(lit()).toEqual(['scary']);
    pick('').click();
    expect(text()).toBe('Hello world');
  });

  it('the lit font pressed again writes nothing', () => {
    addNote(A, '<div style="font-family: comic">Hi</div>');
    open();
    pick('comic').click();
    expect(text()).toBe('<div style="font-family: comic">Hi</div>');
  });
});
