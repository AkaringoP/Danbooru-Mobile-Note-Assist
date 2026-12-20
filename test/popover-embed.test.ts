/**
 * Unit tests for src/ui/popover-embed.ts — the Embed rows' wiring in the
 * note popover (Task 7.31, moved out of ui/popover): the writes a row
 * is handed, the original view the eyedroppers hide the note with, the
 * refresh after a gesture and the flag the textarea's input handler
 * reads. The Order and Shadow rows are stand-ins that keep the write
 * they are given, so it can be called directly.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

import type {WriteBoxEdits} from '../src/ui/embed-order';

const rowWrites: {
  order: WriteBoxEdits | null;
  shadow: ((next: string) => boolean) | null;
} = {order: null, shadow: null};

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
vi.mock('../src/ui/embed-order', () => ({
  createOrderRow: vi.fn((_pane: HTMLElement, write: WriteBoxEdits) => {
    rowWrites.order = write;
  }),
  refreshOrderRow: vi.fn(),
  clearOrderPick: vi.fn(),
}));
vi.mock('../src/ui/embed-text-shadow', () => ({
  createTextShadowRow: vi.fn(
    (_pane: HTMLElement, write: (next: string) => boolean) => {
      rowWrites.shadow = write;
    },
  ),
  refreshTextShadowRow: vi.fn(),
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
import {flushPreviewRequest, setPreviewOriginal} from '../src/ui/embed-preview';
import {refreshTextShadowRow} from '../src/ui/embed-text-shadow';
import {
  applyTextUndoSnapshot,
  createPopover,
  getPopoverInputElement,
  hidePopover,
  showPopover,
} from '../src/ui/popover';
import {
  dispatchTextInput,
  getEyedropOriginalView,
  isWritingBoxEdit,
  refreshEmbedRowsAfterGesture,
} from '../src/ui/popover-embed';
import {selectEmbedRow} from '../src/ui/popover-tabs';

const A = asServerNoteId('1');
const B = asServerNoteId('2');
const ATTRS =
  '<div class="note-box-attributes" style="background-color: #ffffff"></div>';

const input = () => getPopoverInputElement()!;
const origButton = () =>
  document.getElementById('dmna-popover-orig') as HTMLButtonElement;

function addNote(id: NoteId, body: string): void {
  const s: NoteState = {x: 0, y: 0, w: 100, h: 100, text: body};
  notes.set(id, {
    current: {...s},
    initialState: {...s},
    confirmedState: {...s},
    isDeleted: false,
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
  selectEmbedRow('order');
  vi.mocked(flushPreviewRequest).mockClear();
  vi.mocked(setPreviewOriginal).mockClear();
  vi.mocked(refreshTextShadowRow).mockClear();
});

afterEach(() => {
  hidePopover();
  setActiveNote(null);
  setView('note');
});

describe('the rows are handed their writes', () => {
  it('when the popover is built', () => {
    expect(rowWrites.order).toBeTypeOf('function');
    expect(rowWrites.shadow).toBeTypeOf('function');
  });
});

describe('a write that asks the server at once (font, shadow)', () => {
  it('writes the textarea and asks for the note', () => {
    addNote(A, `${ATTRS}Hi`);
    open();
    expect(rowWrites.shadow!(`${ATTRS}Hey`)).toBe(true);
    expect(input().value).toBe(`${ATTRS}Hey`);
    expect(notes.get(A)!.current.text).toBe(`${ATTRS}Hey`);
    expect(flushPreviewRequest).toHaveBeenCalledWith(A);
  });

  it('nothing open: writes nothing, asks nothing', () => {
    expect(rowWrites.shadow!('x')).toBe(false);
    expect(flushPreviewRequest).not.toHaveBeenCalled();
  });

  it('the same text: nothing to ask about', () => {
    addNote(A, `${ATTRS}Hi`);
    open();
    expect(rowWrites.shadow!(`${ATTRS}Hi`)).toBe(false);
    expect(flushPreviewRequest).not.toHaveBeenCalled();
  });
});

describe('a write that rewrites other notes too (Order)', () => {
  it('only other notes changing: one ↶ step takes them back', () => {
    addNote(A, `${ATTRS}A`);
    addNote(B, 'B');
    open();
    const others = new Map([[B, (t: string) => `${t}!`]]);
    expect(rowWrites.order!(`${ATTRS}A`, others)).toBe(true);
    expect(notes.get(B)!.current.text).toBe('B!');
    expect(notes.get(B)!.confirmedState.text).toBe('B!');
    popoverUndo(A);
    expect(notes.get(B)!.current.text).toBe('B');
  });

  it('other notes the rewrite leaves alone: no step', () => {
    addNote(A, `${ATTRS}A`);
    addNote(B, 'B');
    open();
    const same = new Map([[B, (t: string) => t]]);
    expect(rowWrites.order!(`${ATTRS}A`, same)).toBe(false);
  });
});

describe('the original view', () => {
  it('none outside the Embed view', () => {
    setView('note');
    expect(getEyedropOriginalView()).toBeNull();
  });

  it('in the Embed view it is the side button', () => {
    addNote(A, `${ATTRS}A`);
    open();
    const view = getEyedropOriginalView()!;
    expect(view.isOn()).toBe(false);
    view.set(true);
    expect(view.isOn()).toBe(true);
    expect(origButton().getAttribute('aria-pressed')).toBe('true');
    expect(setPreviewOriginal).toHaveBeenLastCalledWith(A);
    view.set(true);
    expect(setPreviewOriginal).toHaveBeenCalledTimes(1);
    view.set(false);
    expect(setPreviewOriginal).toHaveBeenLastCalledWith(null);
  });

  it('the popover closing turns it off', () => {
    addNote(A, `${ATTRS}A`);
    open();
    origButton().click();
    expect(origButton().getAttribute('aria-pressed')).toBe('true');
    hidePopover();
    expect(origButton().getAttribute('aria-pressed')).toBe('false');
  });
});

describe('after a drag or resize', () => {
  it('the rows catch up while the popover is bound to the note', () => {
    addNote(A, `${ATTRS}A`);
    open();
    vi.mocked(refreshTextShadowRow).mockClear();
    refreshEmbedRowsAfterGesture();
    expect(refreshTextShadowRow).toHaveBeenCalledTimes(1);
  });

  it('not once the popover let it go', () => {
    addNote(A, `${ATTRS}A`);
    open();
    hidePopover();
    vi.mocked(refreshTextShadowRow).mockClear();
    refreshEmbedRowsAfterGesture();
    expect(refreshTextShadowRow).not.toHaveBeenCalled();
  });

  it('not in the Edit view', () => {
    setView('note');
    addNote(A, 'A');
    open();
    vi.mocked(refreshTextShadowRow).mockClear();
    refreshEmbedRowsAfterGesture();
    expect(refreshTextShadowRow).not.toHaveBeenCalled();
  });
});

describe('the input event a write sends', () => {
  it('is marked as a Box edit only while it is dispatched', () => {
    const seen: boolean[] = [];
    const listen = () => seen.push(isWritingBoxEdit());
    input().addEventListener('input', listen);
    dispatchTextInput(true);
    expect(isWritingBoxEdit()).toBe(false);
    dispatchTextInput(false);
    input().removeEventListener('input', listen);
    expect(seen).toEqual([true, false]);
    expect(isWritingBoxEdit()).toBe(false);
  });

  it("a Box edit waits for the pause; the script's other writes ask at once", () => {
    addNote(A, `${ATTRS}A`);
    open();
    vi.mocked(flushPreviewRequest).mockClear();
    dispatchTextInput(true);
    expect(flushPreviewRequest).not.toHaveBeenCalled();
    dispatchTextInput(false);
    expect(flushPreviewRequest).toHaveBeenCalledWith(A);
  });
});

describe('a tap in the textarea of a note with no text yet', () => {
  it('a caret already before the box settings stays', () => {
    addNote(A, ATTRS);
    open();
    input().setSelectionRange(0, 0);
    input().click();
    expect(input().selectionStart).toBe(0);
  });

  it('a caret after them moves before', () => {
    addNote(A, ATTRS);
    open();
    input().setSelectionRange(ATTRS.length, ATTRS.length);
    input().click();
    expect(input().selectionStart).toBe(0);
  });

  it('a selection is left alone', () => {
    addNote(A, ATTRS);
    open();
    input().setSelectionRange(5, 10);
    input().click();
    expect([input().selectionStart, input().selectionEnd]).toEqual([5, 10]);
  });
});
