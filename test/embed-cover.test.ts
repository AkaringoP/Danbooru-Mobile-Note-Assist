/**
 * Unit tests for cover notes (v6.0 Task 6.31): what a tap in the Embed
 * view makes, when a new cover goes away and when it stays, where the
 * text goes, the corners it takes and the overlap notice.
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

import {restorePointer, stubPointer} from './pointer-media';
import {MSG_COVER_OVER_TEXT} from '../src/config';
import {
  getCoverRadius,
  resetPresetCacheForTest,
  setCoverRadius,
} from '../src/state/embed-presets';
import {
  NotesStoreHooks,
  areNotesLoading,
  createNewNote,
  getActiveNoteId,
  initNotesStore,
  notes,
  popoverCancel,
  popoverConfirm,
  popoverDelete,
  popoverUndo,
  selectView,
  setActiveNote,
  setMode,
} from '../src/state/notes-store';
import {hasContentToSave} from '../src/state/draft-snapshot';
import {getView, setView} from '../src/state/post-embed';
import {NoteId, NoteState, Rect, asServerNoteId} from '../src/types';
import {
  applyTextUndoSnapshot,
  createPopover,
  dismissActivePopover,
  hidePopover,
  refreshActivePopover,
  showPopover,
} from '../src/ui/popover';
import {getEmbedRow, getEmbedTab, selectEmbedRow} from '../src/ui/popover-tabs';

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

function click(selector: string): void {
  q(selector).dispatchEvent(new MouseEvent('click', {bubbles: true}));
}

function type(value: string): void {
  input().value = value;
  input().dispatchEvent(new Event('input', {bubbles: true}));
}

beforeAll(() => {
  createPopover();
});

beforeEach(() => {
  stubPointer('touch');
  notes.clear();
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

/** Edit mode on, its notes loaded (no note is made before, Task 7.14). */
async function activate(): Promise<void> {
  setMode('active');
  await vi.waitFor(() => expect(areNotesLoading()).toBe(false));
}

afterEach(() => {
  restorePointer();
  setActiveNote(null);
  setMode('idle');
  setView('note');
});

describe('what a tap makes', () => {
  it('in the Embed view, a white cover: its box settings element alone', () => {
    const id = create();
    expect(notes.get(id)!.current.text).toBe(WHITE);
    expect(getActiveNoteId()).toBe(id);
  });

  it('in the Edit view, a blank text box as before', () => {
    setView('note');
    const id = create();
    expect(notes.get(id)!.current.text).toBe('');
  });

  it('takes the corners last written in this page', () => {
    setCoverRadius('25px');
    const id = create();
    expect(notes.get(id)!.current.text).toBe(
      ATTRS('background-color: #ffffff; border-radius: 25px'),
    );
  });

  it('opens on the Box tab, even when the Text tab was last used', () => {
    selectEmbedRow('size');
    create();
    expect(getEmbedTab()).toBe('box');
    expect(getEmbedRow()).toBe('color');
  });

  it('an existing note still opens on the tab last used', () => {
    addNote(A, `Hi${WHITE}`);
    selectEmbedRow('size');
    setActiveNote(A);
    expect(getEmbedRow()).toBe('size');
  });
});

describe('the corners a new cover takes', () => {
  beforeEach(() => {
    addNote(A, `Hi${WHITE}`);
    selectEmbedRow('presets');
    setActiveNote(A);
  });

  it('are those of the last Box-tab edit that changed them', () => {
    click('.dmna-preset-slot[data-slot="1"]');
    expect(getCoverRadius()).toBe('50%');
    setActiveNote(null);
    const id = create();
    expect(notes.get(id)!.current.text).toContain('border-radius: 50%');
  });

  it('square again after an edit took them out', () => {
    click('.dmna-preset-slot[data-slot="1"]');
    click('.dmna-preset-btn[data-action="clear"]');
    expect(getCoverRadius()).toBeNull();
  });

  it('an edit that left them as they were sets nothing', () => {
    setCoverRadius('25px');
    // Square: white, no radius — this note has neither changed.
    click('.dmna-preset-slot[data-slot="2"]');
    expect(getCoverRadius()).toBe('25px');
  });
});

describe('a cover as it was made goes away', () => {
  it('on an outside tap', () => {
    const id = create();
    dismissActivePopover();
    expect(notes.has(id)).toBe(false);
    expect(getActiveNoteId()).toBeNull();
  });

  it('when another note is selected', () => {
    addNote(A, 'text');
    const id = create();
    setActiveNote(A);
    expect(notes.has(id)).toBe(false);
    expect(getActiveNoteId()).toBe(A);
  });

  it('on a switch to the Edit view', async () => {
    await activate();
    setView('embed');
    const id = create();
    selectView('note');
    expect(getView()).toBe('note');
    expect(notes.has(id)).toBe(false);
  });

  it('on Cancel and on Delete', () => {
    const a = create();
    popoverCancel(a);
    expect(notes.has(a)).toBe(false);
    const b = create();
    popoverDelete(b);
    expect(notes.has(b)).toBe(false);
  });

  it('after ↶ took the only change back', () => {
    const id = create();
    selectEmbedRow('presets');
    click('.dmna-preset-slot[data-slot="0"]');
    popoverUndo(id);
    expect(notes.get(id)!.current.text).toBe(WHITE);
    dismissActivePopover();
    expect(notes.has(id)).toBe(false);
  });

  it('and is not kept in a draft', async () => {
    await activate();
    setView('embed');
    create();
    expect(hasContentToSave()).toBe(false);
  });
});

describe('a changed cover stays, as a checkpoint', () => {
  function expectKept(id: NoteId): void {
    const note = notes.get(id)!;
    expect(note.everConfirmed).toBe(true);
    expect(note.confirmedState).toEqual(note.current);
    expect(getActiveNoteId()).toBeNull();
  }

  it('moved, then an outside tap', () => {
    const id = create();
    notes.get(id)!.current.x += 30;
    dismissActivePopover();
    expectKept(id);
    expect(notes.get(id)!.current.x).toBe(530);
  });

  it('resized, then an outside tap', () => {
    const id = create();
    notes.get(id)!.current.w = 160;
    dismissActivePopover();
    expectKept(id);
  });

  it('given another look, then another note selected', () => {
    addNote(A, 'text');
    const id = create();
    selectEmbedRow('presets');
    click('.dmna-preset-slot[data-slot="0"]');
    setActiveNote(A);
    expect(notes.get(id)!.everConfirmed).toBe(true);
    expect(notes.get(id)!.current.text).toContain('border-radius: 25px');
  });

  it('with text written, then an outside tap', () => {
    const id = create();
    type(`Hi${WHITE}`);
    dismissActivePopover();
    expectKept(id);
    expect(notes.get(id)!.current.text).toBe(`Hi${WHITE}`);
  });

  it('↶ takes the checkpoint back', () => {
    const id = create();
    notes.get(id)!.current.x += 30;
    dismissActivePopover();
    setActiveNote(id);
    popoverUndo(id);
    expect(notes.get(id)!.confirmedState.x).toBe(500);
  });

  it('and is kept in a draft', async () => {
    await activate();
    setView('embed');
    const id = create();
    notes.get(id)!.current.y += 10;
    expect(hasContentToSave()).toBe(true);
  });

  it('Commit keeps an untouched cover: the element alone', () => {
    const id = create();
    popoverConfirm(id);
    expect(notes.get(id)!.everConfirmed).toBe(true);
    expect(notes.get(id)!.current.text).toBe(WHITE);
  });

  it('an Edit text box with text still goes on an outside tap (v5.3.2)', () => {
    setView('note');
    const id = create();
    type('typed');
    dismissActivePopover();
    expect(notes.has(id)).toBe(false);
  });
});

describe('writing on a cover', () => {
  it('the Text row opens focused, the caret before the element', () => {
    create();
    input().blur();
    selectEmbedRow('text');
    expect(document.activeElement).toBe(input());
    expect(input().selectionStart).toBe(0);
    expect(input().selectionEnd).toBe(0);
  });

  it('what is typed there goes before the element', () => {
    const id = create();
    selectEmbedRow('text');
    input().setRangeText('Hello', 0, 0, 'end');
    input().dispatchEvent(new Event('input', {bubbles: true}));
    expect(notes.get(id)!.current.text).toBe(`Hello${WHITE}`);
  });

  it('a tap that leaves the caret inside the element moves it to the start', () => {
    create();
    selectEmbedRow('text');
    input().setSelectionRange(10, 10);
    input().dispatchEvent(new MouseEvent('click', {bubbles: true}));
    expect(input().selectionStart).toBe(0);
  });

  it('a selection is left alone (editing the element by hand)', () => {
    create();
    selectEmbedRow('text');
    input().setSelectionRange(5, 20);
    input().dispatchEvent(new MouseEvent('click', {bubbles: true}));
    expect([input().selectionStart, input().selectionEnd]).toEqual([5, 20]);
  });

  it('once there is text, the caret stays where it is tapped', () => {
    create();
    selectEmbedRow('text');
    type(`Hello${WHITE}`);
    input().setSelectionRange(3, 3);
    input().dispatchEvent(new MouseEvent('click', {bubbles: true}));
    expect(input().selectionStart).toBe(3);
  });

  it('the Text row of a note with text keeps the focus as it was', () => {
    addNote(A, `Hi${WHITE}`);
    selectEmbedRow('color');
    setActiveNote(A);
    input().blur();
    selectEmbedRow('text');
    expect(document.activeElement).not.toBe(input());
  });

  it('the Edit view leaves the caret alone', () => {
    addNote(A, WHITE);
    setView('note');
    setActiveNote(A);
    input().setSelectionRange(10, 10);
    input().dispatchEvent(new MouseEvent('click', {bubbles: true}));
    expect(input().selectionStart).toBe(10);
  });

  it('the text rows keep whole-note settings off until there is text', () => {
    create();
    const pane = (row: string) =>
      root().querySelector(`.dmna-embed-pane[data-row="${row}"]`)!;
    const off = (row: 'size' | 'shape' | 'align', sel: string) => {
      selectEmbedRow(row);
      const all = pane(row).querySelectorAll<HTMLInputElement>(sel);
      expect(all.length).toBeGreaterThan(0);
      return [...all].map(el => el.disabled);
    };
    const WHOLE = [
      ['size', '.dmna-measure-slider'],
      ['shape', '.dmna-measure-slider, .dmna-mirror-btn'],
      ['align', '.dmna-align-btn, .dmna-nowrap-btn'],
    ] as const;
    for (const [row, sel] of WHOLE) {
      expect(off(row, sel)).not.toContain(false);
    }
    // The place in the box is on the element itself: it stays on.
    expect(off('align', '.dmna-pos-cell')).toEqual(Array(9).fill(false));

    type(`Hi${WHITE}`);
    for (const [row, sel] of WHOLE) {
      expect(off(row, sel)).not.toContain(true);
    }
  });
});

describe('a cover over a text note', () => {
  it('says so', () => {
    addNote(A, 'text');
    create(RECT);
    expect(onToast).toHaveBeenCalledWith(MSG_COVER_OVER_TEXT, 'info');
  });

  it('not when the text note is on a higher level', () => {
    addNote(A, 'text<div class="note-box-attributes level-1"></div>');
    create(RECT);
    expect(onToast).not.toHaveBeenCalled();
  });

  it('not over another cover, nor away from the note', () => {
    addNote(A, WHITE);
    create(RECT);
    addNote(asServerNoteId('2'), 'text', {x: 300, y: 300, w: 50, h: 50});
    setActiveNote(null);
    create({x: 0, y: 300, w: 100, h: 100});
    expect(onToast).not.toHaveBeenCalled();
  });

  it('not for a text box in the Edit view', () => {
    setView('note');
    addNote(A, 'text');
    create(RECT);
    expect(onToast).not.toHaveBeenCalled();
  });
});
