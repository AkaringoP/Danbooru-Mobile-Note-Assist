/**
 * Unit tests for src/ui/embed-text-mirror.ts — the Embed popover's
 * Text › Mirror row (v6.0 Task 6.32), driven through the popover it
 * lives in. vitest globals: describe/it/expect/beforeEach/afterEach/vi.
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

const A = asServerNoteId('1');
const B = asServerNoteId('2');
const ATTRS =
  '<div class="note-box-attributes" style="background-color: #ffffff"></div>';

const root = () => document.getElementById('dmna-popover')!;
const button = (flip: 'h' | 'v' | 'both') =>
  root().querySelector<HTMLButtonElement>(
    `.dmna-mirror-btn[data-flip="${flip}"]`,
  )!;
const lit = () =>
  [...root().querySelectorAll<HTMLButtonElement>('.dmna-mirror-btn')]
    .filter(b => b.classList.contains('is-on'))
    .map(b => b.dataset.flip);
const hint = () => root().querySelector<HTMLElement>('.dmna-mirror-note')!;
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
  it('three buttons, none lit for plain text', () => {
    addNote(A, 'Hi');
    open();
    expect(
      [...root().querySelectorAll<HTMLElement>('.dmna-mirror-btn')].map(
        b => b.dataset.flip,
      ),
    ).toEqual(['h', 'v', 'both']);
    expect(lit()).toEqual([]);
    expect(button('h').getAttribute('aria-pressed')).toBe('false');
    expect(hint().textContent).toBe('');
    expect(hint().classList.contains('is-warn')).toBe(false);
    // The buttons say where the box is flipped instead.
    expect(button('h').title).toMatch(/Box › Rotate/);
  });

  it('the lit button is how the text is mirrored now', () => {
    addNote(A, `<div style="transform: scale(-1)">Hi</div>${ATTRS}`);
    open();
    expect(lit()).toEqual(['both']);
    expect(button('both').getAttribute('aria-pressed')).toBe('true');
  });

  it('a note without text has nothing to mirror', () => {
    addNote(A, ATTRS);
    open();
    expect(button('h').disabled).toBe(true);
    expect(hint().textContent).toBe('no text');
    button('h').click();
    expect(text()).toBe(ATTRS);
  });

  it('a div turned some other way turns the row off and is kept', () => {
    const body = '<div style="transform: rotate(6deg)">Hi</div>';
    addNote(A, body);
    open();
    expect(button('v').disabled).toBe(true);
    expect(hint().textContent).toBe('custom transform');
    expect(hint().title).toBe('custom transform — edit in the text');
    expect(hint().classList.contains('is-warn')).toBe(true);
    button('v').click();
    expect(text()).toBe(body);
  });

  it('a deleted note: off', () => {
    addNote(A, 'Hi', true);
    open();
    expect(button('h').disabled).toBe(true);
  });

  it('another note shows its own', () => {
    addNote(A, '<div style="transform: scaleX(-1)">Hi</div>');
    addNote(B, 'Hi');
    open();
    expect(lit()).toEqual(['h']);
    open(B);
    expect(lit()).toEqual([]);
  });
});

describe('pressing', () => {
  it('writes the mirror on the div that holds the text, one ↶ step', () => {
    addNote(A, `Hi${ATTRS}`);
    open();
    button('h').click();
    expect(text()).toBe(`<div style="transform: scaleX(-1)">Hi</div>${ATTRS}`);
    expect(lit()).toEqual(['h']);
    popoverUndo(A);
    expect(text()).toBe(`Hi${ATTRS}`);
    expect(lit()).toEqual([]);
  });

  it('another button replaces it, the lit one takes it out', () => {
    addNote(A, 'Hi');
    open();
    button('h').click();
    button('v').click();
    expect(text()).toBe('<div style="transform: scaleY(-1)">Hi</div>');
    expect(lit()).toEqual(['v']);
    button('both').click();
    expect(text()).toBe('<div style="transform: scale(-1)">Hi</div>');
    button('both').click();
    expect(text()).toBe('Hi');
    expect(lit()).toEqual([]);
  });

  it('keeps the size and alignment already on the div', () => {
    addNote(A, '<div style="font-size: 140%; text-align: left">Hi</div>');
    open();
    button('h').click();
    expect(text()).toBe(
      '<div style="font-size: 140%; text-align: left; transform: scaleX(-1)">Hi</div>',
    );
    button('h').click();
    expect(text()).toBe(
      '<div style="font-size: 140%; text-align: left">Hi</div>',
    );
  });

  it('a mirror written another way is taken over', () => {
    addNote(A, '<div style="transform: scale(-1, 1)">Hi</div>');
    open();
    expect(lit()).toEqual(['h']);
    button('h').click();
    expect(text()).toBe('Hi');
  });
});

describe('a shadow turns with the text', () => {
  it('mirrored upside down, only the vertical offset changes sign', () => {
    addNote(A, '<div style="text-shadow: 0.07em 0.07em #000000">Hi</div>');
    open();
    button('v').click();
    expect(text()).toBe(
      '<div style="text-shadow: 0.07em -0.07em #000000; transform: scaleY(-1)">Hi</div>',
    );
  });

  it('the offset that does not turn stays as it was, 0 included', () => {
    addNote(A, '<div style="text-shadow: 0 0.07em #000000">Hi</div>');
    open();
    button('h').click();
    expect(text()).toBe(
      '<div style="text-shadow: 0 0.07em #000000; transform: scaleX(-1)">Hi</div>',
    );
    addNote(B, '<div style="text-shadow: 0.07em 0 #000000">Hi</div>');
    open(B);
    button('v').click();
    expect(text(B)).toBe(
      '<div style="text-shadow: 0.07em 0 #000000; transform: scaleY(-1)">Hi</div>',
    );
  });
});

describe('a press the note no longer fits', () => {
  it('writes nothing once the note is closed or deleted under the row', () => {
    addNote(A, 'Hi');
    open();
    setActiveNote(null);
    button('h').click();
    expect(text()).toBe('Hi');

    open();
    notes.get(A)!.isDeleted = true;
    button('h').click();
    expect(text()).toBe('Hi');
  });

  it('text changed under the row to a mirror of its own: nothing written, the row turns off', () => {
    addNote(A, 'Hi');
    open();
    notes.get(A)!.current.text =
      '<div style="transform: rotate(10deg)">Hi</div>';
    button('h').click();
    expect(text()).toBe('<div style="transform: rotate(10deg)">Hi</div>');
    expect(button('h').disabled).toBe(true);
  });

  it('text taken out under the row: nothing written, the row turns off', () => {
    addNote(A, 'Hi');
    open();
    notes.get(A)!.current.text = ATTRS;
    button('h').click();
    expect(text()).toBe(ATTRS);
    expect(button('h').disabled).toBe(true);
  });

  it('a mirror that would pass 5000 characters is refused and stays unlit', () => {
    const long = 'a'.repeat(4990);
    addNote(A, long);
    open();
    button('h').click();
    expect(text()).toBe(long);
    expect(lit()).toEqual([]);
    expect(button('h').disabled).toBe(false);
  });
});
