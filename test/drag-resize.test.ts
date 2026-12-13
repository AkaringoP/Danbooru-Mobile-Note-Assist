/**
 * Unit tests for src/interactions/drag-resize.ts.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

import {NoteState, asServerNoteId} from '../src/types';

const img = vi.hoisted(() => ({
  rectCalls: 0,
  rect: {left: 0, top: 0, width: 1000, height: 1400},
}));

vi.mock('../src/utils/dom', () => ({
  getImageElement: () => ({
    getBoundingClientRect: () => {
      img.rectCalls++;
      return {...img.rect, right: 0, bottom: 0, x: 0, y: 0, toJSON() {}};
    },
  }),
}));
vi.mock('../src/state/image-state', () => ({
  getOriginalWidth: () => 2000,
  getOriginalHeight: () => 2800,
}));
vi.mock('../src/ui/note-box', () => ({
  renderNoteBox: vi.fn(),
}));
vi.mock('../src/ui/popover', () => ({
  setPopoverInteracting: vi.fn(),
  updatePopoverPosition: vi.fn(),
}));
vi.mock('../src/api/posts', () => ({
  fetchPostMeta: vi.fn(() => Promise.resolve({width: 2000, height: 2800})),
}));
vi.mock('../src/api/notes', () => ({
  fetchServerNotes: vi.fn(() => Promise.resolve([])),
}));

import {
  attachBodyDragListener,
  attachHandleListeners,
} from '../src/interactions/drag-resize';
import {renderNoteBox} from '../src/ui/note-box';
import {updatePopoverPosition} from '../src/ui/popover';
import {
  NotesStoreHooks,
  actionLog,
  getActiveNoteId,
  initNotesStore,
  notes,
  setActiveNote,
  setMode,
} from '../src/state/notes-store';

const START: NoteState = {x: 100, y: 100, w: 200, h: 200, text: 'theirs'};
const ID = asServerNoteId('7');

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

function pointer(
  type: string,
  pointerType: string,
  x: number,
  y: number,
): PointerEvent {
  return new PointerEvent(type, {
    pointerType,
    pointerId: 1,
    button: 0,
    clientX: x,
    clientY: y,
    bubbles: true,
    cancelable: true,
  });
}

/** pointerdown at (50,50), `moves` steps of (+5,+5), pointerup. */
function drag(el: HTMLElement, pointerType: string, moves = 10): PointerEvent {
  const down = pointer('pointerdown', pointerType, 50, 50);
  el.dispatchEvent(down);
  for (let i = 1; i <= moves; i++) {
    el.dispatchEvent(
      pointer('pointermove', pointerType, 50 + i * 5, 50 + i * 5),
    );
  }
  el.dispatchEvent(
    pointer('pointerup', pointerType, 50 + moves * 5, 50 + moves * 5),
  );
  return down;
}

let el: HTMLElement;

beforeEach(() => {
  notes.clear();
  actionLog.clear();
  initNotesStore(hooks());
  setActiveNote(null);
  setMode('active');
  notes.set(ID, {
    current: {...START},
    initialState: {...START},
    confirmedState: {...START},
    isDeleted: false,
    isServerNote: true,
    everConfirmed: false,
    domElement: null,
  });
  el = document.createElement('div');
  document.body.appendChild(el);
  attachBodyDragListener(el, ID);
  img.rectCalls = 0;
});

afterEach(() => {
  el.remove();
  setMode('idle');
});

describe('body drag — touch only drags the selected box (Task 2.5)', () => {
  it('a touch swipe on an unselected box neither moves nor selects it', () => {
    const down = drag(el, 'touch');
    expect(notes.get(ID)!.current).toEqual(START);
    expect(actionLog.has(ID)).toBe(false);
    expect(getActiveNoteId()).toBeNull();
    expect(down.defaultPrevented).toBe(false);
  });

  it('a touch drag on the selected box moves it', () => {
    setActiveNote(ID);
    const down = drag(el, 'touch');
    expect(down.defaultPrevented).toBe(true);
    // 50 display px at 0.5 display px per image px = 100 image px.
    expect(notes.get(ID)!.current.x).toBe(200);
    expect(notes.get(ID)!.current.y).toBe(200);
    expect(actionLog.get(ID)!.map(e => e.type)).toEqual(['transform']);
  });

  it('a mouse drag selects and moves an unselected box (unchanged)', () => {
    drag(el, 'mouse');
    expect(getActiveNoteId()).toBe(ID);
    expect(notes.get(ID)!.current.x).toBe(200);
  });

  it('a soft-deleted box is never dragged', () => {
    notes.get(ID)!.isDeleted = true;
    setActiveNote(ID);
    drag(el, 'touch');
    drag(el, 'mouse');
    expect(notes.get(ID)!.current).toEqual(START);
  });
});

describe('drag reads the image rect once per gesture (Task 3.2)', () => {
  it('one getBoundingClientRect for the whole drag; render + popover reuse it', () => {
    setActiveNote(ID);
    drag(el, 'touch', 25);
    expect(img.rectCalls).toBe(1);
    const rect = {left: 0, top: 0, width: 1000, height: 1400};
    expect(vi.mocked(renderNoteBox)).toHaveBeenLastCalledWith(ID, rect);
    expect(vi.mocked(updatePopoverPosition)).toHaveBeenLastCalledWith(rect);
  });

  it('resize results are unchanged by the cache', () => {
    setActiveNote(ID);
    const handle = document.createElement('div');
    el.appendChild(handle);
    attachHandleListeners(handle, 'se', ID);
    drag(handle, 'touch', 10);
    // +50 display px → +100 image px on w and h.
    expect(notes.get(ID)!.current).toEqual({...START, w: 300, h: 300});
  });
});

describe('switch refused while the active note is over 5000', () => {
  it('a mouse drag on another box neither selects nor moves it', () => {
    const other = asServerNoteId('8');
    notes.set(other, {
      current: {...START, x: 600, text: 'x'.repeat(5001)},
      initialState: {...START, x: 600},
      confirmedState: {...START, x: 600},
      isDeleted: false,
      isServerNote: true,
      everConfirmed: false,
      domElement: null,
    });
    setActiveNote(other);

    const down = drag(el, 'mouse');

    expect(getActiveNoteId()).toBe(other);
    expect(notes.get(ID)!.current).toEqual(START);
    expect(down.defaultPrevented).toBe(false);
  });
});

describe('pen and cancelled gestures (review #3)', () => {
  it('a pen swipe on an unselected box neither moves nor selects it', () => {
    const down = drag(el, 'pen');
    expect(notes.get(ID)!.current).toEqual(START);
    expect(getActiveNoteId()).toBeNull();
    expect(down.defaultPrevented).toBe(false);
  });

  it('a pointercancel mid-drag puts the box back and records nothing', () => {
    setActiveNote(ID);
    el.dispatchEvent(pointer('pointerdown', 'touch', 50, 50));
    for (let i = 1; i <= 5; i++) {
      el.dispatchEvent(pointer('pointermove', 'touch', 50 + i * 5, 50));
    }
    expect(notes.get(ID)!.current.x).not.toBe(START.x);
    el.dispatchEvent(pointer('pointercancel', 'touch', 75, 50));

    expect(notes.get(ID)!.current).toEqual(START);
    expect(actionLog.has(ID)).toBe(false);
  });
});

// Image is 2000 × 2800, shown at 1000 × 1400: 1 screen px = 2 image px.
describe('resizing stops at the image edge', () => {
  function place(state: Partial<NoteState>): void {
    const s = {...START, ...state};
    const note = notes.get(ID)!;
    note.current = {...s};
    note.initialState = {...s};
    note.confirmedState = {...s};
  }

  function resize(corner: 'nw' | 'se', dx: number, dy: number): NoteState {
    const handle = document.createElement('div');
    el.appendChild(handle);
    attachHandleListeners(handle, corner, ID);
    handle.dispatchEvent(pointer('pointerdown', 'mouse', 500, 500));
    handle.dispatchEvent(
      pointer('pointermove', 'mouse', 500 + dx / 2, 500 + dy / 2),
    );
    handle.dispatchEvent(pointer('pointermove', 'mouse', 500 + dx, 500 + dy));
    handle.dispatchEvent(pointer('pointerup', 'mouse', 500 + dx, 500 + dy));
    return notes.get(ID)!.current;
  }

  const geometry = ({x, y, w, h}: NoteState): number[] => [x, y, w, h];

  it('SE pulled past the bottom edge leaves the box as it was', () => {
    place({x: 0, y: 2400, w: 400, h: 400});

    expect(geometry(resize('se', 0, 50))).toEqual([0, 2400, 400, 400]);
  });

  it('SE pulled past the right edge leaves the box as it was', () => {
    place({x: 1600, y: 100, w: 400, h: 400});

    expect(geometry(resize('se', 50, 0))).toEqual([1600, 100, 400, 400]);
  });

  it('SE leaves a sliver at the edge alone, however small', () => {
    place({x: 1995, y: 2795, w: 5, h: 5});

    expect(geometry(resize('se', 50, 50))).toEqual([1995, 2795, 5, 5]);
  });

  it('SE still grows along the side that has room', () => {
    place({x: 0, y: 2400, w: 400, h: 400});

    expect(geometry(resize('se', 50, 50))).toEqual([0, 2400, 500, 400]);
  });

  it('SE grows up to the edge and no further', () => {
    place({x: 0, y: 2300, w: 400, h: 400});

    expect(geometry(resize('se', 0, 200))).toEqual([0, 2300, 400, 500]);
  });

  it('NW pulled past the top-left corner leaves the box as it was', () => {
    place({x: 0, y: 0, w: 400, h: 400});

    expect(geometry(resize('nw', -50, -50))).toEqual([0, 0, 400, 400]);
  });

  it('NW grows up to the edge and keeps the SE corner in place', () => {
    place({x: 100, y: 60, w: 400, h: 400});

    expect(geometry(resize('nw', -200, -200))).toEqual([0, 0, 500, 460]);
  });

  it('a box narrower than the resize floor is not pushed off the edge', () => {
    // Floor is 48 screen px = 96 image px; only 40 are left to the edge.
    place({x: 1960, y: 100, w: 40, h: 400});

    expect(geometry(resize('se', 10, 0))).toEqual([1960, 100, 40, 400]);
  });
});
