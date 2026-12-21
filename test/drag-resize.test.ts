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
vi.mock('../src/ui/popover-embed', () => ({
  refreshEmbedRowsAfterGesture: vi.fn(),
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
  consumeBoxClickSuppression,
  keepRotatedInBounds,
} from '../src/interactions/drag-resize';
import {
  boundsPxPerDisplayPx,
  rotatedPositionRange,
  rotationOf,
} from '../src/utils/embed-geometry';
import {HandlePosition, renderNoteBox} from '../src/ui/note-box';
import {updatePopoverPosition} from '../src/ui/popover';
import {refreshEmbedRowsAfterGesture} from '../src/ui/popover-embed';
import {
  NotesStoreHooks,
  actionLog,
  getActiveNoteId,
  initNotesStore,
  isPickingNote,
  notes,
  setActiveNote,
  setMode,
  setNotePick,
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
  keys: {shiftKey?: boolean; altKey?: boolean} = {},
): PointerEvent {
  return new PointerEvent(type, {
    ...keys,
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

describe('the click after a drag', () => {
  afterEach(() => {
    consumeBoxClickSuppression();
  });

  it('a mouse drag swallows its trailing click, once', () => {
    drag(el, 'mouse');
    expect(consumeBoxClickSuppression()).toBe(true);
    expect(consumeBoxClickSuppression()).toBe(false);
  });

  it('a tap right after a touch drag is not swallowed', () => {
    setActiveNote(ID);
    drag(el, 'touch');
    const other = document.createElement('div');
    document.body.appendChild(other);
    other.dispatchEvent(pointer('pointerdown', 'touch', 10, 10));
    other.remove();
    expect(consumeBoxClickSuppression()).toBe(false);
  });

  it('a press without movement swallows nothing', () => {
    drag(el, 'mouse', 0);
    expect(consumeBoxClickSuppression()).toBe(false);
  });

  it('the suppression lapses after 500 ms', () => {
    vi.useFakeTimers();
    try {
      drag(el, 'mouse');
      vi.advanceTimersByTime(500);
      expect(consumeBoxClickSuppression()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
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

describe('a mouse press that picks a note for Copy', () => {
  const open = asServerNoteId('9');
  let picked: string[];

  beforeEach(() => {
    notes.set(open, {
      current: {...START, x: 600},
      initialState: {...START, x: 600},
      confirmedState: {...START, x: 600},
      isDeleted: false,
      isServerNote: true,
      everConfirmed: false,
      domElement: null,
    });
    setActiveNote(open);
    picked = [];
    setNotePick(id => picked.push(id));
  });

  afterEach(() => {
    setNotePick(null);
    consumeBoxClickSuppression();
  });

  it('picks without selecting or moving the note', () => {
    const down = drag(el, 'mouse');
    expect(picked).toEqual([ID]);
    expect(isPickingNote()).toBe(false);
    expect(getActiveNoteId()).toBe(open);
    expect(notes.get(ID)!.current).toEqual(START);
    expect(down.defaultPrevented).toBe(false);
  });

  it('swallows its click however long the button was held', () => {
    vi.useFakeTimers();
    try {
      el.dispatchEvent(pointer('pointerdown', 'mouse', 50, 50));
      vi.advanceTimersByTime(2000);
      el.dispatchEvent(pointer('pointerup', 'mouse', 50, 50));
      expect(consumeBoxClickSuppression()).toBe(true);
      expect(picked).toEqual([ID]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('the next press ends it', () => {
    el.dispatchEvent(pointer('pointerdown', 'mouse', 50, 50));
    el.dispatchEvent(pointer('pointerup', 'mouse', 50, 50));
    const other = document.createElement('div');
    document.body.appendChild(other);
    other.dispatchEvent(pointer('pointerdown', 'mouse', 10, 10));
    other.remove();
    expect(consumeBoxClickSuppression()).toBe(false);
  });

  it('a mouse press on a box while not picking swallows no click', () => {
    setNotePick(null);
    el.dispatchEvent(pointer('pointerdown', 'mouse', 50, 50));
    el.dispatchEvent(pointer('pointerup', 'mouse', 50, 50));
    expect(getActiveNoteId()).toBe(ID);
    expect(consumeBoxClickSuppression()).toBe(false);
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

  // Task 6.33: the Order tab and list read the rectangle, not the text.
  it('a drag that moved refreshes the Embed rows once; a still press does not', () => {
    setActiveNote(ID);
    vi.mocked(refreshEmbedRowsAfterGesture).mockClear();
    el.dispatchEvent(pointer('pointerdown', 'touch', 50, 50));
    el.dispatchEvent(pointer('pointerup', 'touch', 50, 50));
    expect(refreshEmbedRowsAfterGesture).not.toHaveBeenCalled();

    el.dispatchEvent(pointer('pointerdown', 'touch', 50, 50));
    for (let i = 1; i <= 5; i++) {
      el.dispatchEvent(pointer('pointermove', 'touch', 50 + i * 5, 50));
    }
    el.dispatchEvent(pointer('pointerup', 'touch', 75, 50));
    expect(refreshEmbedRowsAfterGesture).toHaveBeenCalledTimes(1);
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

// Task 6.25. Image 2000 × 2800 at 1000 px: bounds are kept as if it
// were drawn 320 px wide, 6.25 image px per px.
describe('a rotated note stays where Danbooru leaves it', () => {
  const TURN = (deg: number) =>
    `<div class="note-box-attributes" style="transform: rotate(${deg}deg)"></div>`;
  const K = boundsPxPerDisplayPx(2000, 1000);
  const rangeAt = (deg: number, w: number, h: number) =>
    rotatedPositionRange(w, h, rotationOf(deg), 2000, 2800, K)!;

  function place(state: Partial<NoteState>): void {
    const s = {...START, ...state};
    const note = notes.get(ID)!;
    note.current = {...s};
    note.initialState = {...s};
    note.confirmedState = {...s};
  }

  function gesture(target: HTMLElement, dx: number, dy: number): NoteState {
    target.dispatchEvent(pointer('pointerdown', 'mouse', 500, 500));
    target.dispatchEvent(
      pointer('pointermove', 'mouse', 500 + dx / 2, 500 + dy / 2),
    );
    target.dispatchEvent(pointer('pointermove', 'mouse', 500 + dx, 500 + dy));
    target.dispatchEvent(pointer('pointerup', 'mouse', 500 + dx, 500 + dy));
    return notes.get(ID)!.current;
  }

  function handle(corner: 'nw' | 'se'): HTMLElement {
    const h = document.createElement('div');
    el.appendChild(h);
    attachHandleListeners(h, corner, ID);
    return h;
  }

  it('a move stops with the turned corners inside, short of the right edge', () => {
    place({x: 1500, y: 1000, w: 300, h: 100, text: TURN(30)});
    const r = rangeAt(30, 300, 100);
    const s = gesture(el, 400, 0);
    expect(s.x).toBe(r.maxX);
    expect(s.y).toBe(1000);
    expect(r.maxX).toBeLessThan(2000 - 300);
  });

  it('and at the top left', () => {
    place({x: 100, y: 100, w: 300, h: 100, text: TURN(-20)});
    const r = rangeAt(-20, 300, 100);
    const s = gesture(el, -400, -400);
    expect([s.x, s.y]).toEqual([r.minX, r.minY]);
    expect(r.minY).toBeGreaterThan(0);
  });

  it('rotate(0deg) keeps the margin, with no extra px at the top left', () => {
    place({x: 1500, y: 100, w: 300, h: 100, text: TURN(0)});
    const s = gesture(el, 400, -400);
    expect([s.x, s.y]).toEqual([2000 - 300 - 13, 0]);
  });

  it('a note without rotation still goes to the very edge', () => {
    place({x: 1500, y: 1000, w: 300, h: 100, text: 'plain'});
    expect(gesture(el, 400, 0).x).toBe(1700);
  });

  it('SE stops growing where the turned box would leave, the top left pinned', () => {
    place({x: 1300, y: 1000, w: 300, h: 100, text: TURN(30)});
    const s = gesture(handle('se'), 600, 0);
    expect([s.x, s.y]).toEqual([1300, 1000]);
    expect(s.w).toBeGreaterThan(300);
    const r = rangeAt(30, s.w, s.h);
    expect(s.x).toBeLessThanOrEqual(r.maxX);
    expect(s.x).toBeGreaterThanOrEqual(r.maxX - 1);
  });

  it('NW stops with the bottom right pinned', () => {
    place({x: 150, y: 1000, w: 300, h: 100, text: TURN(30)});
    const s = gesture(handle('nw'), -400, 0);
    expect(s.x + s.w).toBeCloseTo(450, 6);
    expect(s.y + s.h).toBeCloseTo(1100, 6);
    const r = rangeAt(30, s.w, s.h);
    expect(s.x).toBeGreaterThanOrEqual(r.minX);
    expect(s.x).toBeLessThanOrEqual(r.minX + 1);
  });

  it('a note that starts outside is clamped in', () => {
    const start = {x: 1990, y: 10, w: 300, h: 100};
    const range = {minX: 50, maxX: 1600, minY: 40, maxY: 2600};
    expect(
      keepRotatedInBounds('resize-se', start, {...start, w: 320}, () => range),
    ).toEqual({x: 1600, y: 40, w: 320, h: 100});
  });

  it('a size no place fits is left as it is', () => {
    const start = {x: 10, y: 10, w: 300, h: 100};
    expect(
      keepRotatedInBounds('drag', start, {...start, x: 20}, () => null),
    ).toEqual({...start, x: 20});
  });
});

// Task 7.9. Image 2000 × 2800 at 1000 px: one screen px is two image px,
// and the resize floor is 48 screen px = 96 image px.
describe('modifier keys shape a mouse resize or move', () => {
  type Keys = {shiftKey?: boolean; altKey?: boolean};

  function place(state: Partial<NoteState>): void {
    const s = {...START, ...state};
    const note = notes.get(ID)!;
    note.current = {...s};
    note.initialState = {...s};
    note.confirmedState = {...s};
  }

  function handle(corner: 'nw' | 'se'): HTMLElement {
    const h = document.createElement('div');
    el.appendChild(h);
    attachHandleListeners(h, corner, ID);
    return h;
  }

  /** pointerdown at (500,500), two moves to (+dx,+dy); no pointerup. */
  function press(
    target: HTMLElement,
    dx: number,
    dy: number,
    keys: Keys,
    pointerType = 'mouse',
  ): void {
    target.dispatchEvent(pointer('pointerdown', pointerType, 500, 500, keys));
    target.dispatchEvent(
      pointer('pointermove', pointerType, 500 + dx / 2, 500 + dy / 2, keys),
    );
    target.dispatchEvent(
      pointer('pointermove', pointerType, 500 + dx, 500 + dy, keys),
    );
  }

  function gesture(
    target: HTMLElement,
    dx: number,
    dy: number,
    keys: Keys,
    pointerType = 'mouse',
  ): number[] {
    press(target, dx, dy, keys, pointerType);
    target.dispatchEvent(
      pointer('pointerup', pointerType, 500 + dx, 500 + dy, keys),
    );
    return geometry();
  }

  function geometry(): number[] {
    const {x, y, w, h} = notes.get(ID)!.current;
    return [x, y, w, h];
  }

  function key(type: 'keydown' | 'keyup', name: string, keys: Keys) {
    const e = new KeyboardEvent(type, {
      key: name,
      ...keys,
      bubbles: true,
      cancelable: true,
    });
    window.dispatchEvent(e);
    return e;
  }

  it('Shift keeps the ratio, the side that changed more setting the scale', () => {
    place({x: 100, y: 100, w: 200, h: 100});

    expect(gesture(handle('se'), 100, 10, {shiftKey: true})).toEqual([
      100, 100, 400, 200,
    ]);
  });

  it('Shift on the NW handle keeps the SE corner', () => {
    place({x: 500, y: 500, w: 200, h: 100});

    expect(gesture(handle('nw'), -100, 0, {shiftKey: true})).toEqual([
      300, 400, 400, 200,
    ]);
  });

  it('Alt resizes around the center, both sides moving', () => {
    place({x: 500, y: 500, w: 200, h: 200});

    expect(gesture(handle('se'), 50, 0, {altKey: true})).toEqual([
      400, 500, 400, 200,
    ]);
    expect(gesture(handle('nw'), 50, 0, {altKey: true})).toEqual([
      500, 500, 200, 200,
    ]);
  });

  it('Shift and Alt together keep the ratio around the center', () => {
    place({x: 500, y: 500, w: 200, h: 100});

    expect(
      gesture(handle('se'), 50, 0, {shiftKey: true, altKey: true}),
    ).toEqual([400, 450, 400, 200]);
  });

  it('with Shift the image edge stops both sides, keeping the ratio', () => {
    place({x: 0, y: 2600, w: 200, h: 100});

    expect(gesture(handle('se'), 200, 0, {shiftKey: true})).toEqual([
      0, 2600, 400, 200,
    ]);
  });

  it('with Alt the nearer edge stops the size, the center staying put', () => {
    place({x: 100, y: 500, w: 200, h: 200});

    expect(gesture(handle('se'), 200, 0, {altKey: true})).toEqual([
      0, 500, 400, 200,
    ]);
  });

  it('with Shift the resize floor holds for the shorter side', () => {
    place({x: 500, y: 500, w: 200, h: 100});

    expect(gesture(handle('se'), -90, 0, {shiftKey: true})).toEqual([
      500, 500, 192, 96,
    ]);
  });

  it('with Shift the edge still wins over the floor', () => {
    // The floor would scale this 40 × 400 box ×2.4; the right edge allows ×1.
    place({x: 1960, y: 100, w: 40, h: 400});

    expect(gesture(handle('se'), 0, -50, {shiftKey: true})).toEqual([
      1960, 100, 40, 400,
    ]);
  });

  it('Shift keeps a move to the axis the pointer went further along', () => {
    expect(gesture(el, 40, 10, {shiftKey: true})).toEqual([180, 100, 200, 200]);
    expect(gesture(el, 10, -30, {shiftKey: true})).toEqual([180, 40, 200, 200]);
  });

  it('a key pressed or released mid-gesture applies at once', () => {
    place({x: 100, y: 100, w: 200, h: 100});
    const h = handle('se');
    press(h, 100, 10, {});
    expect(geometry()).toEqual([100, 100, 400, 120]);

    key('keydown', 'Shift', {shiftKey: true});
    expect(geometry()).toEqual([100, 100, 400, 200]);

    const alt = key('keydown', 'Alt', {shiftKey: true, altKey: true});
    expect(alt.defaultPrevented).toBe(true);
    expect(geometry()).toEqual([0, 50, 400, 200]);

    key('keyup', 'Shift', {altKey: true});
    key('keyup', 'Alt', {});
    expect(geometry()).toEqual([100, 100, 400, 120]);

    h.dispatchEvent(pointer('pointerup', 'mouse', 600, 510));
    expect(actionLog.get(ID)).toHaveLength(1);
  });

  it('keys before the pointer moves and after the gesture change nothing', () => {
    place({x: 100, y: 100, w: 200, h: 100});
    const h = handle('se');
    h.dispatchEvent(pointer('pointerdown', 'mouse', 500, 500));
    key('keydown', 'Shift', {shiftKey: true});
    expect(geometry()).toEqual([100, 100, 200, 100]);
    h.dispatchEvent(pointer('pointerup', 'mouse', 500, 500));

    expect(key('keydown', 'Alt', {altKey: true}).defaultPrevented).toBe(false);
    expect(geometry()).toEqual([100, 100, 200, 100]);
    expect(actionLog.get(ID) ?? []).toHaveLength(0);
  });

  it('a touch gesture leaves the modifier keys alone', () => {
    setActiveNote(ID);

    expect(gesture(el, 40, 10, {shiftKey: true}, 'touch')).toEqual([
      180, 120, 200, 200,
    ]);
    expect(key('keydown', 'Alt', {altKey: true}).defaultPrevented).toBe(false);
  });

  it('a turned note with Shift stops both sides together', () => {
    const start = {x: 1000, y: 1000, w: 200, h: 100};
    const range = (w: number) => ({
      minX: 0,
      maxX: 1400 - w,
      minY: 0,
      maxY: 2000,
    });

    const s = keepRotatedInBounds(
      'resize-se',
      start,
      {...start, w: 600, h: 300},
      range,
      {shift: true, alt: false},
    );
    expect(s.x).toBe(1000);
    expect(s.w).toBeCloseTo(400, 3);
    expect(s.w / s.h).toBeCloseTo(2, 6);
  });

  it('a turned note with Alt keeps its center', () => {
    const start = {x: 1000, y: 1000, w: 200, h: 100};
    const range = (w: number) => ({
      minX: 0,
      maxX: 1400 - w,
      minY: 0,
      maxY: 2000,
    });

    const s = keepRotatedInBounds(
      'resize-se',
      start,
      {x: 800, y: 1000, w: 600, h: 100},
      range,
      {shift: false, alt: true},
    );
    expect(s.x + s.w / 2).toBeCloseTo(1100, 6);
    expect(s.x).toBeLessThanOrEqual(1400 - s.w);
    expect(s.x).toBeGreaterThanOrEqual(1400 - s.w - 1);
  });
});

describe('eight handles with a fine pointer (Task 7.11)', () => {
  type Keys = {shiftKey?: boolean; altKey?: boolean};
  let fine = true;

  beforeEach(() => {
    fine = true;
    vi.spyOn(window, 'matchMedia').mockImplementation(
      query => ({matches: fine, media: query}) as MediaQueryList,
    );
    const s = {...START, x: 500, y: 500};
    const note = notes.get(ID)!;
    note.current = {...s};
    note.initialState = {...s};
    note.confirmedState = {...s};
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function handle(position: HandlePosition): HTMLElement {
    const h = document.createElement('div');
    el.appendChild(h);
    attachHandleListeners(h, position, ID);
    return h;
  }

  /** A mouse drag of (dx, dy) screen px; the image is drawn at ½. */
  function gesture(
    target: HTMLElement,
    dx: number,
    dy: number,
    keys: Keys = {},
  ): number[] {
    target.dispatchEvent(pointer('pointerdown', 'mouse', 500, 500, keys));
    target.dispatchEvent(
      pointer('pointermove', 'mouse', 500 + dx, 500 + dy, keys),
    );
    target.dispatchEvent(
      pointer('pointerup', 'mouse', 500 + dx, 500 + dy, keys),
    );
    const {x, y, w, h} = notes.get(ID)!.current;
    return [x, y, w, h];
  }

  it('NE resizes toward the top right, the SW corner pinned', () => {
    expect(gesture(handle('ne'), 50, -50)).toEqual([500, 400, 300, 300]);
  });

  it('SW resizes toward the bottom left, the NE corner pinned', () => {
    expect(gesture(handle('sw'), -50, 50)).toEqual([400, 500, 300, 300]);
  });

  it('NE and SW still move the box without a fine pointer', () => {
    fine = false;
    expect(gesture(handle('ne'), 50, -50)).toEqual([600, 400, 200, 200]);
  });

  it('a side handle changes one dimension, the other side pinned', () => {
    expect(gesture(handle('e'), 50, 80)).toEqual([500, 500, 300, 200]);
    expect(gesture(handle('n'), 50, -50)).toEqual([500, 400, 300, 300]);
    expect(gesture(handle('w'), 25, 0)).toEqual([550, 400, 250, 300]);
    expect(gesture(handle('s'), 0, -50)).toEqual([550, 400, 250, 200]);
  });

  it('a side handle records one transform step', () => {
    gesture(handle('e'), 50, 0);

    expect(actionLog.get(ID)).toEqual([
      {type: 'transform', noteId: ID, prevState: {...START, x: 500, y: 500}},
    ]);
  });

  it('Shift on a side handle grows the other dimension around its middle', () => {
    expect(gesture(handle('e'), 50, 0, {shiftKey: true})).toEqual([
      500, 450, 300, 300,
    ]);
  });

  it('Alt on a side handle grows that dimension around the center', () => {
    expect(gesture(handle('s'), 0, 50, {altKey: true})).toEqual([
      500, 400, 200, 400,
    ]);
  });

  it('a side handle stops at the image edge', () => {
    expect(gesture(handle('e'), 1000, 0)).toEqual([500, 500, 1500, 200]);
  });

  it('a side handle never goes under the resize floor', () => {
    const [, , w] = gesture(handle('w'), 400, 0);

    expect(w).toBeGreaterThan(0);
    expect(w).toBeLessThan(200);
    expect(gesture(handle('w'), 400, 0)[2]).toBe(w);
  });

  it('a turned note pulled out by a side handle keeps its other side', () => {
    const start = {x: 100, y: 100, w: 200, h: 100};
    const range = {minX: 0, maxX: 400, minY: 0, maxY: 2000};
    const s = keepRotatedInBounds(
      'resize-w',
      start,
      {x: -100, y: 100, w: 400, h: 100},
      (w, h) => ({...range, maxX: range.maxX - w, maxY: range.maxY - h}),
    );

    expect(s).toEqual({x: 0, y: 100, w: 300, h: 100});
  });
});

describe('presses that start nothing, and input from elsewhere', () => {
  function handleAt(position: HandlePosition, id = ID): HTMLElement {
    const h = document.createElement('div');
    el.appendChild(h);
    attachHandleListeners(h, position, id);
    return h;
  }
  const geometry = () => {
    const {x, y, w, h} = notes.get(ID)!.current;
    return [x, y, w, h];
  };
  const key = (type: 'keydown' | 'keyup', name: string, shiftKey = false) =>
    window.dispatchEvent(
      new KeyboardEvent(type, {key: name, shiftKey, bubbles: true}),
    );

  it('a handle out of active mode is left to the page', () => {
    setActiveNote(ID);
    const h = handleAt('se');
    // Leaving active mode drops the notes: only the press is left to see.
    setMode('idle');
    const down = drag(h, 'mouse');
    expect(down.defaultPrevented).toBe(false);
  });

  it('a box out of active mode is left to the page', () => {
    setMode('idle');
    const down = drag(el, 'mouse');
    expect(down.defaultPrevented).toBe(false);
  });

  it('a handle of a soft-deleted note resizes nothing', () => {
    notes.get(ID)!.isDeleted = true;
    setActiveNote(ID);
    const down = drag(handleAt('se'), 'mouse');
    expect(down.defaultPrevented).toBe(false);
    expect(notes.get(ID)!.current).toEqual(START);
  });

  it('a mouse press on an unselected soft-deleted box selects it, no drag', () => {
    notes.get(ID)!.isDeleted = true;
    drag(el, 'mouse');
    expect(getActiveNoteId()).toBe(ID);
    expect(notes.get(ID)!.current).toEqual(START);
    expect(actionLog.has(ID)).toBe(false);
  });

  it("another note's handle while the open one is over 5000: no switch, no resize", () => {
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
    drag(handleAt('se'), 'mouse');
    expect(getActiveNoteId()).toBe(other);
    expect(notes.get(ID)!.current).toEqual(START);
  });

  it('with the image laid out at no size, a press moves nothing', () => {
    const shown = img.rect;
    img.rect = {left: 0, top: 0, width: 0, height: 0};
    try {
      setActiveNote(ID);
      drag(el, 'touch');
    } finally {
      img.rect = shown;
    }
    expect(notes.get(ID)!.current).toEqual(START);
    expect(actionLog.has(ID)).toBe(false);
  });

  it("a second finger's moves and release are not the gesture's", () => {
    setActiveNote(ID);
    const other = (type: string, x: number) =>
      new PointerEvent(type, {
        pointerType: 'touch',
        pointerId: 2,
        clientX: x,
        clientY: x,
        bubbles: true,
      });
    el.dispatchEvent(pointer('pointerdown', 'touch', 50, 50));
    el.dispatchEvent(other('pointermove', 300));
    el.dispatchEvent(other('pointerup', 300));
    expect(notes.get(ID)!.current).toEqual(START);
    el.dispatchEvent(pointer('pointermove', 'touch', 100, 50));
    el.dispatchEvent(pointer('pointerup', 'touch', 100, 50));
    expect(notes.get(ID)!.current.x).toBe(200);
    expect(actionLog.get(ID)).toHaveLength(1);
  });

  it('only Shift and Alt reshape a resize; other keys do nothing', () => {
    const h = handleAt('se');
    h.dispatchEvent(pointer('pointerdown', 'mouse', 500, 500));
    h.dispatchEvent(pointer('pointermove', 'mouse', 600, 510));
    const before = geometry();
    // Typed with Shift held: not the Shift key itself.
    key('keydown', 'A', true);
    expect(geometry()).toEqual(before);
    key('keydown', 'Shift', true);
    const shifted = geometry();
    expect(shifted).not.toEqual(before);
    // The key repeating: the same keys, nothing to redo.
    key('keydown', 'Shift', true);
    expect(geometry()).toEqual(shifted);
    h.dispatchEvent(pointer('pointerup', 'mouse', 600, 510, {shiftKey: true}));
  });

  it('a key pressed during a touch drag changes nothing', () => {
    setActiveNote(ID);
    const h = handleAt('se');
    h.dispatchEvent(pointer('pointerdown', 'touch', 500, 500));
    h.dispatchEvent(pointer('pointermove', 'touch', 600, 510));
    const before = geometry();
    key('keydown', 'Shift', true);
    expect(geometry()).toEqual(before);
    h.dispatchEvent(pointer('pointerup', 'touch', 600, 510));
  });

  it('pinched in, the resize floor shrinks with the zoom', () => {
    setActiveNote(ID);
    const floorWidth = (): number => {
      notes.get(ID)!.current = {...START};
      const h = handleAt('se');
      h.dispatchEvent(pointer('pointerdown', 'mouse', 500, 500));
      h.dispatchEvent(pointer('pointermove', 'mouse', 300, 500));
      h.dispatchEvent(pointer('pointerup', 'mouse', 300, 500));
      return notes.get(ID)!.current.w;
    };
    const unzoomed = floorWidth();
    const vv = Object.getOwnPropertyDescriptor(window, 'visualViewport');
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: {scale: 2},
    });
    try {
      expect(floorWidth()).toBeCloseTo(unzoomed / 2);
    } finally {
      if (vv) {
        Object.defineProperty(window, 'visualViewport', vv);
      } else {
        delete (window as {visualViewport?: unknown}).visualViewport;
      }
    }
  });
});
