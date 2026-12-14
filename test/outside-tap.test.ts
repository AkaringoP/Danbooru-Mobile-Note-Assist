/**
 * Unit tests for an outside tap on the image while a note is open
 * (v6.0.1): it keeps the note's edits as ✔ would; Esc still reverts.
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
vi.mock('../src/ui/embed-layer', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/ui/embed-layer')>()),
  readPaintOrder: vi.fn(() => new Map()),
  readRadiusMetrics: vi.fn(() => ({width: 100, height: 100, fontPx: 14})),
}));
vi.mock('../src/ui/toast', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/ui/toast')>()),
  showToast: vi.fn(),
}));

import {NOTE_BODY_MAX_LENGTH} from '../src/config';
import {
  getRecentLook,
  resetPresetCacheForTest,
} from '../src/state/embed-presets';
import {
  NotesStoreHooks,
  createNewNote,
  getActiveNoteId,
  initNotesStore,
  notes,
  actionLog,
  popoverUndo,
  setActiveNote,
  setMode,
} from '../src/state/notes-store';
import {setView} from '../src/state/post-embed';
import {NoteId, NoteState, Rect, asServerNoteId} from '../src/types';
import {
  applyTextUndoSnapshot,
  createPopover,
  hidePopover,
  keepActivePopover,
  refreshActivePopover,
  showPopover,
} from '../src/ui/popover';
import {selectEmbedRow} from '../src/ui/popover-tabs';

const A = asServerNoteId('1');
const ATTRS = (style: string) =>
  `<div class="note-box-attributes" style="${style}"></div>`;
const WHITE = ATTRS('background-color: #ffffff');
const RECT: Rect = {x: 0, y: 0, w: 100, h: 100};

const root = () => document.getElementById('dmna-popover')!;
const q = <T extends HTMLElement>(s: string) => root().querySelector<T>(s)!;
const input = () => q<HTMLTextAreaElement>('#dmna-popover-input');
const onToast = vi.fn();

function addNote(id: NoteId, body: string, at: Rect = RECT): void {
  const s: NoteState = {...at, text: body};
  notes.set(id, {
    current: {...s},
    initialState: {...s},
    confirmedState: {...s},
    isDeleted: false,
    isServerNote: true,
    everConfirmed: true,
    domElement: null,
  });
}

/** A new note away from note A. */
function create(at: Rect = {x: 500, y: 500, w: 100, h: 100}): NoteId {
  const id = createNewNote(at);
  expect(id).not.toBeNull();
  return id!;
}

function type(value: string): void {
  input().value = value;
  input().dispatchEvent(new Event('input', {bubbles: true}));
}

beforeAll(() => {
  createPopover();
});

beforeEach(() => {
  notes.clear();
  actionLog.clear();
  localStorage.clear();
  resetPresetCacheForTest();
  initNotesStore({
    // As main.ts wires it.
    onActiveChanged: (_prev, next) => {
      if (next !== null) {
        showPopover(next);
      } else {
        hidePopover();
      }
    },
    onNoteRenderRequested: () => refreshActivePopover(),
    onNoteVisualsChanged: vi.fn(),
    onNoteRemoved: vi.fn(),
    onModeChanged: vi.fn(),
    onViewChanged: vi.fn(),
    onToast,
    onReopenMenuRequested: vi.fn(),
    hasPendingChanges: vi.fn(() => false),
    onTextUndo: applyTextUndoSnapshot,
    onNotesAdded: vi.fn(),
  } as NotesStoreHooks);
  setActiveNote(null);
  setView('embed');
  selectEmbedRow('color');
  onToast.mockClear();
});

afterEach(() => {
  setActiveNote(null);
  setMode('idle');
  setView('note');
});

describe.each(['note', 'embed'] as const)(
  'an outside tap keeps the edits (%s view, v6.0.1)',
  view => {
    beforeEach(() => setView(view));

    it('keeps typed text as a checkpoint ↶ can take back', () => {
      addNote(A, 'hello');
      setActiveNote(A);
      type('hello world');
      keepActivePopover();
      const note = notes.get(A)!;
      expect(getActiveNoteId()).toBeNull();
      expect(note.current.text).toBe('hello world');
      expect(note.confirmedState.text).toBe('hello world');
      expect(actionLog.get(A)!.at(-1)!.type).toBe('edit');
      popoverUndo(A);
      expect(notes.get(A)!.current.text).toBe('hello');
    });

    it('keeps a move', () => {
      addNote(A, 'hello');
      setActiveNote(A);
      notes.get(A)!.current.x = 40;
      keepActivePopover();
      expect(notes.get(A)!.current.x).toBe(40);
      expect(notes.get(A)!.confirmedState.x).toBe(40);
    });

    it('adds no step when nothing changed', () => {
      addNote(A, 'hello');
      setActiveNote(A);
      type('hello!');
      type('hello');
      keepActivePopover();
      expect(getActiveNoteId()).toBeNull();
      expect(actionLog.get(A) ?? []).toEqual([]);
    });

    it('a note over the length limit stays open', () => {
      addNote(A, 'hello');
      setActiveNote(A);
      type('x'.repeat(NOTE_BODY_MAX_LENGTH + 1));
      keepActivePopover();
      expect(getActiveNoteId()).toBe(A);
      expect(onToast).toHaveBeenCalledWith(
        expect.stringContaining('Over 5000 characters'),
        'warning',
      );
      expect(notes.get(A)!.confirmedState.text).toBe('hello');
    });
  },
);

describe('a new note on an outside tap (v6.0.1)', () => {
  it('Edit view: a text box with text is kept', () => {
    setView('note');
    const id = create();
    type('new text');
    keepActivePopover();
    expect(notes.get(id)?.confirmedState.text).toBe('new text');
    expect(notes.get(id)?.everConfirmed).toBe(true);
  });

  it('Edit view: a blank text box goes away', () => {
    setView('note');
    const id = create();
    keepActivePopover();
    expect(notes.has(id)).toBe(false);
  });

  it('Embed view: an untouched cover goes away, a changed one stays', () => {
    const untouched = create();
    keepActivePopover();
    expect(notes.has(untouched)).toBe(false);
    const changed = create();
    notes.get(changed)!.current.x += 10;
    keepActivePopover();
    expect(notes.get(changed)?.everConfirmed).toBe(true);
  });
});

describe('Recent after an outside tap in the Embed view (v6.0.1)', () => {
  it('takes the look of a note kept with box settings', () => {
    addNote(A, `hello${WHITE}`);
    setActiveNote(A);
    type(`hello${ATTRS('background-color: #ff0000')}`);
    keepActivePopover();
    expect(getRecentLook()?.backgroundColor).toBe('#ff0000');
  });
});
