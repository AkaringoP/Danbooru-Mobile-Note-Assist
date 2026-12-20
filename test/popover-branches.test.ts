/**
 * Branch tests for src/ui/popover.ts that the feature tests don't reach
 * (Task 7.35): the Cancel / Delete / History buttons, the touch-zone and
 * ↶ buttons, the IME guard on Ctrl+Enter, the selectionchange filter,
 * placement with and without a visual viewport, the refresh and undo
 * paths for a note the popover isn't bound to, and calls with no note
 * open.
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
}));

import {restorePointer, stubPointer} from './pointer-media';
import {
  NotesStoreHooks,
  actionLog,
  getActiveNoteId,
  initNotesStore,
  notes,
  setActiveNote,
} from '../src/state/notes-store';
import {
  Note,
  NoteId,
  NoteState,
  asServerNoteId,
  asTempNoteId,
} from '../src/types';
import {
  applyTextUndoSnapshot,
  createPopover,
  dismissActivePopover,
  hidePopover,
  isPopoverInput,
  keepActivePopover,
  refreshActivePopover,
  setPopoverInteracting,
  showPopover,
  updatePopoverForActiveNote,
  updatePopoverPosition,
} from '../src/ui/popover';
import {computePopoverPlacement} from '../src/utils/popover-placement';

const ST: NoteState = {x: 10, y: 20, w: 40, h: 30, text: 'saved'};

function hooks(): NotesStoreHooks {
  return {
    onActiveChanged: vi.fn(),
    onNoteRenderRequested: vi.fn(),
    onNoteVisualsChanged: vi.fn(),
    onNoteRemoved: vi.fn(),
    onModeChanged: vi.fn(),
    onViewChanged: vi.fn(),
    onToast: vi.fn(),
    onReopenMenuRequested: vi.fn(),
    hasPendingChanges: vi.fn(() => false),
    onTextUndo: vi.fn(),
    onNotesAdded: vi.fn(),
  };
}

const pop = () => document.getElementById('dmna-popover')!;
const textarea = () =>
  document.getElementById('dmna-popover-input') as HTMLTextAreaElement;
const actionBtn = (action: string) =>
  pop().querySelector<HTMLButtonElement>(
    `.dmna-popover-btn[data-action="${action}"]`,
  )!;
const eye = () => document.getElementById('dmna-popover-eye')!;
const undo = () => document.getElementById('dmna-popover-undo')!;
const aa = () => document.getElementById('dmna-popover-style-toggle')!;

function seed(id: NoteId, over: Partial<Note> = {}): Note {
  const note: Note = {
    current: {...ST},
    initialState: {...ST},
    confirmedState: {...ST},
    isDeleted: false,
    isServerNote: false,
    everConfirmed: true,
    domElement: null,
    ...over,
  };
  notes.set(id, note);
  return note;
}

function open(id: NoteId): void {
  setActiveNote(id);
  showPopover(id);
  updatePopoverForActiveNote();
}

function type(text: string): void {
  textarea().value = text;
  textarea().dispatchEvent(new Event('input', {bubbles: true}));
}

function pointer(type: string): PointerEvent {
  const e = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    pointerId: 7,
    button: 0,
  });
  eye().dispatchEvent(e);
  return e;
}

let storeHooks: NotesStoreHooks;

beforeAll(() => {
  createPopover();
});

beforeEach(() => {
  stubPointer('touch');
  notes.clear();
  actionLog.clear();
  storeHooks = hooks();
  initNotesStore(storeHooks);
  setActiveNote(null);
  hidePopover();
});

afterEach(() => {
  restorePointer();
  vi.restoreAllMocks();
});

describe('Cancel, Delete and History', () => {
  it('Cancel takes a committed note back to its committed state', () => {
    const id = asTempNoteId('temp-br-1');
    const note = seed(id);
    open(id);
    type('typed, not committed');
    actionBtn('cancel').click();
    expect(note.current).toEqual(ST);
    expect(getActiveNoteId()).toBeNull();
    expect(storeHooks.onNoteRenderRequested).toHaveBeenCalledWith(id);
  });

  it('Cancel throws a fresh note away', () => {
    const id = asTempNoteId('temp-br-2');
    seed(id, {everConfirmed: false});
    open(id);
    actionBtn('cancel').click();
    expect(notes.has(id)).toBe(false);
  });

  it('Delete marks a committed note deleted, keeping it for ↶', () => {
    const id = asTempNoteId('temp-br-3');
    const note = seed(id);
    open(id);
    actionBtn('delete').click();
    expect(note.isDeleted).toBe(true);
    expect(notes.has(id)).toBe(true);
    expect(getActiveNoteId()).toBeNull();
  });

  it('Delete throws a fresh note away', () => {
    const id = asTempNoteId('temp-br-4');
    seed(id, {everConfirmed: false});
    open(id);
    actionBtn('delete').click();
    expect(notes.has(id)).toBe(false);
  });

  it("History opens a server note's versions in a new tab", () => {
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    const id = asServerNoteId('321');
    seed(id, {isServerNote: true});
    open(id);
    expect(actionBtn('history').disabled).toBe(false);
    actionBtn('history').click();
    expect(opened).toHaveBeenCalledWith(
      'https://danbooru.donmai.us/note_versions?search[note_id]=321',
      '_blank',
    );
    expect(getActiveNoteId()).toBe(id);
  });

  it('History is off for a new note, and does nothing if pressed', () => {
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    const id = asTempNoteId('temp-br-5');
    seed(id);
    open(id);
    expect(actionBtn('history').disabled).toBe(true);
    actionBtn('history').disabled = false;
    actionBtn('history').click();
    expect(opened).not.toHaveBeenCalled();
  });

  it('with no note open the buttons do nothing', () => {
    const opened = vi.spyOn(window, 'open').mockReturnValue(null);
    const id = asTempNoteId('temp-br-6');
    const note = seed(id);
    open(id);
    setActiveNote(null);
    for (const a of ['confirm', 'cancel', 'delete', 'history']) {
      actionBtn(a).disabled = false;
      actionBtn(a).click();
    }
    expect(opened).not.toHaveBeenCalled();
    expect(note.isDeleted).toBe(false);
    expect(notes.has(id)).toBe(true);
  });
});

describe('Ctrl+Enter in the textarea', () => {
  function ctrlEnter(init: KeyboardEventInit): KeyboardEvent {
    const e = new KeyboardEvent('keydown', {
      key: 'Enter',
      ctrlKey: true,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    textarea().dispatchEvent(e);
    return e;
  }

  it('commits, with Ctrl or Cmd', () => {
    for (const mod of [{ctrlKey: true}, {ctrlKey: false, metaKey: true}]) {
      const id = asTempNoteId(`temp-ce-${mod.ctrlKey}`);
      const note = seed(id);
      open(id);
      type('committed');
      const e = ctrlEnter(mod);
      expect(e.defaultPrevented).toBe(true);
      expect(note.confirmedState.text).toBe('committed');
      expect(getActiveNoteId()).toBeNull();
    }
  });

  it('does not commit half-typed IME text', () => {
    const id = asTempNoteId('temp-ce-ime');
    const note = seed(id);
    open(id);
    type('한글');
    for (const init of [{isComposing: true}, {keyCode: 229}]) {
      const e = ctrlEnter(init);
      expect(e.defaultPrevented).toBe(false);
      expect(note.confirmedState.text).toBe('saved');
      expect(getActiveNoteId()).toBe(id);
    }
  });

  it('a bare Enter is a line break', () => {
    const id = asTempNoteId('temp-ce-bare');
    seed(id);
    open(id);
    expect(ctrlEnter({ctrlKey: false}).defaultPrevented).toBe(false);
    expect(getActiveNoteId()).toBe(id);
  });
});

describe('typing', () => {
  it('for a note that left the store still counts the length', () => {
    const id = asTempNoteId('temp-ty-1');
    seed(id);
    open(id);
    notes.delete(id);
    expect(() => type('abcd')).not.toThrow();
    expect(pop().querySelector('.dmna-popover-count')?.textContent).toBe(
      '4 / 5000',
    );
  });

  it('with no note open changes no note', () => {
    const id = asTempNoteId('temp-ty-2');
    const note = seed(id);
    open(id);
    setActiveNote(null);
    type('stray');
    expect(note.current.text).toBe('saved');
  });
});

describe('selectionchange', () => {
  it('only counts while the textarea has the focus', () => {
    const id = asTempNoteId('temp-sel-1');
    seed(id, {current: {...ST, text: 'select me'}});
    open(id);
    const other = document.createElement('input');
    document.body.appendChild(other);
    other.focus();
    textarea().setSelectionRange(0, 6);
    document.dispatchEvent(new Event('selectionchange'));
    expect(aa().classList.contains('is-empty')).toBe(true);

    textarea().focus();
    textarea().setSelectionRange(0, 6);
    document.dispatchEvent(new Event('selectionchange'));
    expect(aa().classList.contains('is-empty')).toBe(false);
    other.remove();
  });
});

describe('touch-zone button', () => {
  it('shows the zones while held, on release and on cancel takes them away', () => {
    const id = asTempNoteId('temp-eye-1');
    seed(id);
    open(id);
    for (const end of ['pointerup', 'pointercancel']) {
      const down = pointer('pointerdown');
      expect(down.defaultPrevented).toBe(true);
      expect(document.body.classList.contains('dmna-show-debug-zones')).toBe(
        true,
      );
      expect(eye().classList.contains('is-pressed')).toBe(true);
      pointer(end);
      expect(document.body.classList.contains('dmna-show-debug-zones')).toBe(
        false,
      );
      expect(eye().classList.contains('is-pressed')).toBe(false);
    }
  });

  it('keeps working when pointer capture is refused', () => {
    const id = asTempNoteId('temp-eye-2');
    seed(id);
    open(id);
    vi.spyOn(eye(), 'setPointerCapture').mockImplementation(() => {
      throw new DOMException('no', 'NotFoundError');
    });
    vi.spyOn(eye(), 'releasePointerCapture').mockImplementation(() => {
      throw new DOMException('no', 'NotFoundError');
    });
    pointer('pointerdown');
    expect(document.body.classList.contains('dmna-show-debug-zones')).toBe(
      true,
    );
    pointer('pointerup');
    expect(document.body.classList.contains('dmna-show-debug-zones')).toBe(
      false,
    );
  });

  it('is off for a deleted note', () => {
    const id = asTempNoteId('temp-eye-3');
    seed(id, {isDeleted: true});
    open(id);
    expect((eye() as HTMLButtonElement).disabled).toBe(true);
    const down = pointer('pointerdown');
    expect(down.defaultPrevented).toBe(false);
    expect(document.body.classList.contains('dmna-show-debug-zones')).toBe(
      false,
    );
  });
});

describe('↶ button', () => {
  it('takes back the last step of the open note', () => {
    const id = asTempNoteId('temp-undo-1');
    const note = seed(id);
    open(id);
    actionBtn('delete').click();
    expect(note.isDeleted).toBe(true);
    open(id);
    expect(undo().classList.contains('is-highlighted')).toBe(true);
    undo().click();
    expect(note.isDeleted).toBe(false);
  });

  it('with no note open does nothing', () => {
    const id = asTempNoteId('temp-undo-2');
    const note = seed(id);
    open(id);
    actionBtn('delete').click();
    expect(() => undo().click()).not.toThrow();
    expect(note.isDeleted).toBe(true);
  });
});

describe('placement', () => {
  const RECT = {left: 100, top: 200, width: 500, height: 400};

  it('sits under the box, in window coordinates without a visual viewport', () => {
    const id = asTempNoteId('temp-pl-1');
    seed(id);
    open(id);
    window.scrollTo(0, 0);
    updatePopoverPosition(RECT);
    const {left, fit, arrowLeft} = computePopoverPlacement({
      boxCenterX: 110 + 20,
      visW: window.innerWidth,
    });
    expect(pop().style.transform).toBe(
      `translate(${left}px, ${220 + 30 + 12}px) scale(${fit})`,
    );
    expect(document.getElementById('dmna-popover-arrow')!.style.left).toBe(
      `${arrowLeft}px`,
    );
  });

  it('is counter-scaled in a pinch-zoomed visual viewport', () => {
    const id = asTempNoteId('temp-pl-2');
    seed(id);
    open(id);
    Object.defineProperty(window, 'visualViewport', {
      value: {scale: 2, width: 300, height: 500, pageLeft: 50, pageTop: 100},
      configurable: true,
    });
    try {
      updatePopoverPosition(RECT);
    } finally {
      delete (window as {visualViewport?: unknown}).visualViewport;
    }
    // Box at page (110, 220), 40 × 30; on screen ((110-50)·2, (220-100)·2).
    const {left, fit} = computePopoverPlacement({
      boxCenterX: 120 + 40,
      visW: 600,
    });
    expect(pop().style.transform).toBe(
      `translate(${50 + left / 2}px, ${100 + (240 + 60 + 12) / 2}px) scale(${fit / 2})`,
    );
  });

  it('stays put with no note open, or one that left the store', () => {
    const id = asTempNoteId('temp-pl-3');
    seed(id);
    open(id);
    pop().style.transform = 'none';
    setActiveNote(null);
    updatePopoverPosition(RECT);
    expect(pop().style.transform).toBe('none');
    setActiveNote(id);
    notes.delete(id);
    updatePopoverPosition(RECT);
    expect(pop().style.transform).toBe('none');
  });
});

describe('refreshing', () => {
  it('rewrites the text of the bound note, a missing text as empty', () => {
    const id = asTempNoteId('temp-rf-1');
    const note = seed(id);
    open(id);
    note.current = {...ST, text: 'from ↶'};
    refreshActivePopover();
    expect(textarea().value).toBe('from ↶');
    note.current = {...ST, text: undefined as unknown as string};
    refreshActivePopover();
    expect(textarea().value).toBe('');
  });

  it("leaves the text alone for a note it isn't bound to", () => {
    const a = asTempNoteId('temp-rf-2');
    const b = asTempNoteId('temp-rf-3');
    seed(a);
    seed(b, {current: {...ST, text: 'other'}});
    open(a);
    setActiveNote(b);
    refreshActivePopover();
    expect(textarea().value).toBe('saved');
  });

  it('does nothing with no note open, or one that left the store', () => {
    const id = asTempNoteId('temp-rf-4');
    const note = seed(id);
    open(id);
    note.current.text = 'changed';
    setActiveNote(null);
    refreshActivePopover();
    expect(textarea().value).toBe('saved');
    setActiveNote(id);
    notes.delete(id);
    refreshActivePopover();
    expect(textarea().value).toBe('saved');
  });

  it('the buttons stay as they were with no note open', () => {
    const id = asTempNoteId('temp-rf-5');
    seed(id, {isDeleted: true});
    open(id);
    expect(actionBtn('cancel').disabled).toBe(true);
    setActiveNote(null);
    updatePopoverForActiveNote();
    expect(actionBtn('cancel').disabled).toBe(true);
    setActiveNote(id);
    notes.delete(id);
    updatePopoverForActiveNote();
    expect(actionBtn('cancel').disabled).toBe(true);
  });

  it('showPopover for a note that is not there shows nothing', () => {
    showPopover(asTempNoteId('temp-none'));
    expect(pop().classList.contains('show')).toBe(false);
    expect(textarea().dataset.boundNoteId).toBeUndefined();
  });
});

describe('text undo snapshot', () => {
  it('puts back the text and selection of the bound note', () => {
    const id = asTempNoteId('temp-sn-1');
    seed(id);
    open(id);
    const input = vi.fn();
    textarea().addEventListener('input', input);
    applyTextUndoSnapshot(id, {
      text: 'before',
      selectionStart: 1,
      selectionEnd: 4,
    });
    expect(textarea().value).toBe('before');
    expect([textarea().selectionStart, textarea().selectionEnd]).toEqual([
      1, 4,
    ]);
    expect(input).toHaveBeenCalledTimes(1);
    textarea().removeEventListener('input', input);
  });

  it('is skipped for a note the popover is not bound to', () => {
    const id = asTempNoteId('temp-sn-2');
    seed(id);
    open(id);
    applyTextUndoSnapshot(asTempNoteId('temp-sn-other'), {
      text: 'before',
      selectionStart: 0,
      selectionEnd: 0,
    });
    expect(textarea().value).toBe('saved');
  });
});

describe('small calls', () => {
  it('isPopoverInput is true only for the textarea', () => {
    expect(isPopoverInput(textarea())).toBe(true);
    expect(isPopoverInput(null)).toBe(false);
    expect(isPopoverInput(document.body)).toBe(false);
  });

  it('isPopoverInput is false for null before the popover exists', async () => {
    vi.resetModules();
    const fresh = await import('../src/ui/popover');
    expect(fresh.isPopoverInput(null)).toBe(false);
  });

  it('setPopoverInteracting dims the popover and takes the dim off', () => {
    setPopoverInteracting(true);
    expect(pop().style.opacity).toBe('0.25');
    setPopoverInteracting(false);
    expect(pop().style.opacity).toBe('');
  });

  it('keep and dismiss with no note open do nothing', () => {
    expect(() => keepActivePopover()).not.toThrow();
    expect(() => dismissActivePopover()).not.toThrow();
    expect(getActiveNoteId()).toBeNull();
  });

  it('dismiss for a note that left the store clears the selection', () => {
    const id = asTempNoteId('temp-dm-1');
    seed(id);
    open(id);
    notes.delete(id);
    dismissActivePopover();
    expect(getActiveNoteId()).toBeNull();
  });
});

describe('with a mouse, a note that shows no text', () => {
  it('opens without taking the focus', async () => {
    stubPointer('mouse');
    const id = asTempNoteId('temp-mouse-1');
    seed(id, {current: {...ST, text: '<b></b>\n'}});
    document.body.focus();
    open(id);
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    expect(document.activeElement).not.toBe(textarea());
  });

  it('one that does takes it, the caret before the text', async () => {
    stubPointer('mouse');
    const id = asTempNoteId('temp-mouse-2');
    seed(id, {current: {...ST, text: '<b></b>\n hi'}});
    open(id);
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    expect(document.activeElement).toBe(textarea());
    expect(textarea().selectionStart).toBe(9);
  });
});
