/**
 * Unit tests for dragging an Order row to its place (src/ui/order-drag.ts,
 * v6.1 Task 7.4).
 *
 * The e2e scenario `order-row-drag` drives it with a real finger on a
 * phone; these pin the branches a real browser can't easily reach on
 * purpose: the hold that turns into a scroll, the mouse slop, presses
 * that don't count, a lift that is refused, the gap moving both ways,
 * the edge scroll and its limits, the swallowed click, and a settle
 * that a new drag overtakes.
 *
 * Layout is faked: four rows 40 px high at content tops 0/40/80/120 in
 * a list whose box is client y 100–180 (two rows show at a time).
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

import type {Mock} from 'vitest';

type OrderDrag = typeof import('../src/ui/order-drag');

const ROW_H = 40;
const LIST_TOP = 100;
const LIST_BOTTOM = 180;
const EDGE_PX = 24;
const MAX_SCROLL = 4 * ROW_H - (LIST_BOTTOM - LIST_TOP);

let mod: OrderDrag;
let list: HTMLElement;
let rows: HTMLElement[];
let hooks: {
  rows: Mock<() => HTMLElement[]>;
  canDrag: Mock<(row: HTMLElement) => boolean>;
  drop: Mock<(row: HTMLElement, from: number, to: number) => void>;
  settled: Mock<() => void>;
};
let rafQueue: Map<number, FrameRequestCallback>;
let nextFrame: number;
let now: number;
let scrollTop: number;

function runFrame(): void {
  const pending = [...rafQueue.entries()];
  rafQueue.clear();
  for (const [, cb] of pending) {
    cb(now);
  }
}

function pointer(
  type: string,
  init: {
    x?: number;
    y?: number;
    id?: number;
    kind?: 'touch' | 'mouse' | 'pen';
    button?: number;
  } = {},
): PointerEvent {
  return new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: init.x ?? 50,
    clientY: init.y ?? 0,
    pointerId: init.id ?? 1,
    pointerType: init.kind ?? 'touch',
    button: init.button ?? 0,
  });
}

/** Presses on row `i` at its middle on screen. */
function press(
  i: number,
  init: Parameters<typeof pointer>[1] = {},
  target: Element = rows[i],
): void {
  const y = LIST_TOP + i * ROW_H + ROW_H / 2 - scrollTop;
  target.dispatchEvent(pointer('pointerdown', {y, ...init}));
}

function move(y: number, init: Parameters<typeof pointer>[1] = {}): void {
  document.dispatchEvent(pointer('pointermove', {y, ...init}));
}

function up(y: number, init: Parameters<typeof pointer>[1] = {}): void {
  document.dispatchEvent(pointer('pointerup', {y, ...init}));
}

function cancel(init: Parameters<typeof pointer>[1] = {}): void {
  document.dispatchEvent(pointer('pointercancel', init));
}

/** A finger held on row `i` until it lifts. */
function liftTouch(i: number): number {
  press(i);
  vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
  return LIST_TOP + i * ROW_H + ROW_H / 2 - scrollTop;
}

const shifts = () => rows.map(r => r.style.transform);

beforeEach(async () => {
  vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']});
  rafQueue = new Map();
  nextFrame = 1;
  now = 1000;
  scrollTop = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = nextFrame++;
    rafQueue.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => rafQueue.delete(id));
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  Object.defineProperty(navigator, 'vibrate', {
    configurable: true,
    value: vi.fn(() => true),
  });

  document.body.innerHTML = '';
  list = document.createElement('div');
  list.className = 'dmna-order-list';
  rows = [0, 1, 2, 3].map(i => {
    const row = document.createElement('div');
    row.className = 'dmna-order-row';
    row.innerHTML = `<span class="label">Note ${i}</span><button>▲</button>`;
    Object.defineProperty(row, 'offsetTop', {value: i * ROW_H});
    Object.defineProperty(row, 'offsetHeight', {value: ROW_H});
    list.appendChild(row);
    return row;
  });
  list.getBoundingClientRect = () =>
    ({top: LIST_TOP, bottom: LIST_BOTTOM}) as DOMRect;
  Object.defineProperty(list, 'scrollTop', {
    configurable: true,
    get: () => scrollTop,
    set: (v: number) => {
      scrollTop = Math.max(0, Math.min(MAX_SCROLL, v));
    },
  });
  list.setPointerCapture = vi.fn();
  document.body.appendChild(list);

  hooks = {
    rows: vi.fn<() => HTMLElement[]>(() => [...rows]),
    canDrag: vi.fn<(row: HTMLElement) => boolean>(() => true),
    drop: vi.fn<(row: HTMLElement, from: number, to: number) => void>(),
    settled: vi.fn<() => void>(),
  };
  vi.resetModules();
  mod = await import('../src/ui/order-drag');
  mod.listenForRowDrag(list, hooks);
});

afterEach(() => {
  mod.cancelRowDrag();
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a finger or pen lifts a row after resting on it', () => {
  it('lifts after DRAG_HOLD_MS, with a buzz', () => {
    press(1);
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS - 1);
    expect(mod.isRowDragging()).toBe(false);
    vi.advanceTimersByTime(1);
    expect(mod.isRowDragging()).toBe(true);
    expect(rows[1].classList.contains('is-lifted')).toBe(true);
    expect(list.classList.contains('is-sorting')).toBe(true);
    expect(list.setPointerCapture).toHaveBeenCalledWith(1);
    expect(navigator.vibrate).toHaveBeenCalledWith(30);
  });

  it('a pen holds the same way', () => {
    press(1, {kind: 'pen'});
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
    expect(mod.isRowDragging()).toBe(true);
  });

  it('small moves while resting still lift', () => {
    press(1);
    const y = LIST_TOP + 60;
    move(y + 6);
    move(y + 9);
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
    expect(mod.isRowDragging()).toBe(true);
  });

  it('the slop counts from where the finger last rested, and so does the lift', () => {
    press(1);
    const y = LIST_TOP + 60;
    move(y + 8);
    move(y + 16);
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
    expect(mod.isRowDragging()).toBe(true);
    move(y + 16);
    expect(rows[1].style.transform).toBe('translateY(0px)');
  });

  it('a move past the slop is a scroll: the row never lifts', () => {
    press(1);
    move(LIST_TOP + 60 + 11);
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
    expect(mod.isRowDragging()).toBe(false);
    expect(navigator.vibrate).not.toHaveBeenCalled();
  });

  it('the browser taking the touch for a scroll (pointercancel) drops the hold', () => {
    press(1);
    cancel();
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
    expect(mod.isRowDragging()).toBe(false);
  });

  it('a release before the hold is a tap', () => {
    press(1);
    up(LIST_TOP + 60);
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
    expect(mod.isRowDragging()).toBe(false);
  });

  it('moves of another pointer are not this hold', () => {
    press(1);
    move(LIST_TOP + 200, {id: 2});
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
    expect(mod.isRowDragging()).toBe(true);
  });

  it('works without navigator.vibrate (iOS)', () => {
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: undefined,
    });
    liftTouch(1);
    expect(mod.isRowDragging()).toBe(true);
  });

  it('a row that may no longer be dragged when the hold ends stays put', () => {
    press(1);
    hooks.canDrag.mockReturnValue(false);
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
    expect(mod.isRowDragging()).toBe(false);
    expect(navigator.vibrate).not.toHaveBeenCalled();
  });

  it('a row taken out of the list while held stays put', () => {
    press(1);
    rows[1].remove();
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
    expect(mod.isRowDragging()).toBe(false);
  });
});

describe('presses that start nothing', () => {
  it('a button in the row (▲ ▼) is its own', () => {
    press(1, {}, rows[1].querySelector('button')!);
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
    expect(mod.isRowDragging()).toBe(false);
  });

  it("a press on a row's label counts as the row", () => {
    press(1, {}, rows[1].querySelector('.label')!);
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
    expect(mod.isRowDragging()).toBe(true);
  });

  it('a press outside any row', () => {
    list.dispatchEvent(pointer('pointerdown', {y: LIST_TOP + 5}));
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
    expect(mod.isRowDragging()).toBe(false);
  });

  it('a right or middle button', () => {
    press(1, {kind: 'mouse', button: 2});
    move(LIST_TOP + 120, {kind: 'mouse'});
    expect(mod.isRowDragging()).toBe(false);
  });

  it('a row that may not be dragged (canDrag false)', () => {
    hooks.canDrag.mockReturnValue(false);
    press(1);
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
    expect(mod.isRowDragging()).toBe(false);
  });

  it('a second finger while one is held or lifted', () => {
    press(1);
    press(2, {id: 2});
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
    expect(rows[1].classList.contains('is-lifted')).toBe(true);
    press(3, {id: 3});
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
    expect(rows[3].classList.contains('is-lifted')).toBe(false);
  });

  it('a list of one row', () => {
    hooks.rows.mockReturnValue([rows[0]]);
    liftTouch(0);
    expect(mod.isRowDragging()).toBe(false);
  });

  it('a row the hooks no longer list', () => {
    hooks.rows.mockReturnValue([rows[0], rows[2], rows[3]]);
    liftTouch(1);
    expect(mod.isRowDragging()).toBe(false);
  });
});

describe('a mouse lifts a row once it moves with the button down', () => {
  it('a click without moving stays a click', () => {
    press(1, {kind: 'mouse'});
    vi.advanceTimersByTime(1000);
    expect(mod.isRowDragging()).toBe(false);
    move(LIST_TOP + 60 + 3, {kind: 'mouse'});
    expect(mod.isRowDragging()).toBe(false);
    up(LIST_TOP + 63, {kind: 'mouse'});
    expect(mod.isRowDragging()).toBe(false);
  });

  it('past MOUSE_SLOP_PX it lifts and follows at once', () => {
    press(1, {kind: 'mouse'});
    move(LIST_TOP + 60 + 5, {kind: 'mouse'});
    expect(mod.isRowDragging()).toBe(true);
    expect(rows[1].style.transform).toBe('translateY(5px)');
    expect(navigator.vibrate).not.toHaveBeenCalled();
  });

  it('a mouse lift that is refused tracks nothing', () => {
    press(1, {kind: 'mouse'});
    hooks.canDrag.mockReturnValue(false);
    move(LIST_TOP + 60 + 20, {kind: 'mouse'});
    expect(mod.isRowDragging()).toBe(false);
    expect(rows[1].style.transform).toBe('');
  });
});

describe('the gap follows the row', () => {
  it('down: rows the center passed slide up, the drop moves it there', () => {
    const y = liftTouch(0);
    move(y + 45);
    expect(shifts()).toEqual(['translateY(45px)', 'translateY(-40px)', '', '']);
    move(y + 85);
    expect(shifts()).toEqual([
      'translateY(85px)',
      'translateY(-40px)',
      'translateY(-40px)',
      '',
    ]);
    up(y + 85);
    expect(hooks.drop).toHaveBeenCalledExactlyOnceWith(rows[0], 0, 2);
    expect(hooks.settled).toHaveBeenCalledTimes(1);
    expect(shifts()).toEqual(['', '', '', '']);
    expect(list.classList.contains('is-sorting')).toBe(false);
    expect(rows[0].classList.contains('is-lifted')).toBe(false);
    expect(mod.isRowDragging()).toBe(false);
  });

  it('up: rows the center passed slide down', () => {
    scrollTop = MAX_SCROLL;
    const y = liftTouch(3);
    move(y - 85);
    expect(shifts()).toEqual([
      '',
      'translateY(40px)',
      'translateY(40px)',
      'translateY(-85px)',
    ]);
    up(y - 85);
    expect(hooks.drop).toHaveBeenCalledExactlyOnceWith(rows[3], 3, 1);
  });

  it("short of a neighbour's middle the row keeps its place", () => {
    const y = liftTouch(1);
    move(y + 39);
    expect(shifts()).toEqual(['', 'translateY(39px)', '', '']);
    move(y + 41);
    expect(shifts()).toEqual(['', 'translateY(41px)', 'translateY(-40px)', '']);
    move(y - 39);
    expect(shifts()).toEqual(['', 'translateY(-39px)', '', '']);
    move(y - 41);
    expect(shifts()).toEqual(['translateY(40px)', 'translateY(-41px)', '', '']);
  });

  it('going back closes the gap again', () => {
    const y = liftTouch(1);
    move(y + 45);
    move(y);
    expect(shifts()).toEqual(['', 'translateY(0px)', '', '']);
    up(y);
    expect(hooks.drop).not.toHaveBeenCalled();
  });

  it('moves and releases of another pointer are ignored', () => {
    const y = liftTouch(0);
    move(y + 85, {id: 2});
    expect(rows[0].style.transform).toBe('');
    up(y + 85, {id: 2});
    cancel({id: 2});
    expect(mod.isRowDragging()).toBe(true);
  });
});

describe('ending without a new place', () => {
  it('released where it started: rows slide home, then settled', () => {
    const y = liftTouch(1);
    move(y + 10);
    up(y + 10);
    expect(hooks.drop).not.toHaveBeenCalled();
    expect(list.classList.contains('is-sorting')).toBe(true);
    expect(hooks.settled).not.toHaveBeenCalled();
    vi.advanceTimersByTime(170);
    expect(list.classList.contains('is-sorting')).toBe(false);
    expect(hooks.settled).toHaveBeenCalledTimes(1);
  });

  it('pointercancel puts it back even past a neighbour', () => {
    const y = liftTouch(0);
    move(y + 85);
    cancel();
    expect(hooks.drop).not.toHaveBeenCalled();
    expect(shifts()).toEqual(['', '', '', '']);
    vi.advanceTimersByTime(170);
    expect(hooks.settled).toHaveBeenCalledTimes(1);
  });

  it('cancelRowDrag puts a lifted row back and drops a waiting hold', () => {
    const y = liftTouch(0);
    move(y + 85);
    mod.cancelRowDrag();
    expect(mod.isRowDragging()).toBe(false);
    expect(hooks.drop).not.toHaveBeenCalled();
    press(2);
    mod.cancelRowDrag();
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
    expect(mod.isRowDragging()).toBe(false);
  });

  it('cancelRowDrag with nothing going on does nothing', () => {
    mod.cancelRowDrag();
    expect(hooks.settled).not.toHaveBeenCalled();
  });

  it('a new drag begun during the slide home is not cut short', () => {
    const y = liftTouch(1);
    up(y);
    press(2, {kind: 'mouse', id: 2});
    move(LIST_TOP + 100 + 5, {kind: 'mouse', id: 2});
    expect(mod.isRowDragging()).toBe(true);
    vi.advanceTimersByTime(170);
    expect(hooks.settled).not.toHaveBeenCalled();
    expect(list.classList.contains('is-sorting')).toBe(true);
  });

  it('no more moves are followed after the end', () => {
    const y = liftTouch(0);
    up(y);
    move(y + 85);
    expect(shifts()).toEqual(['', '', '', '']);
    expect(rafQueue.size).toBe(0);
  });

  it('a frame already on its way when the drag ends does nothing', () => {
    const y = liftTouch(0);
    const late = [...rafQueue.values()];
    move(LIST_BOTTOM - 5);
    up(y);
    for (const cb of late) cb(now);
    expect(scrollTop).toBe(0);
    expect(rafQueue.size).toBe(0);
  });
});

describe('near the list edge the list scrolls', () => {
  it('scrolls down at the bottom edge and moves the gap with it', () => {
    const y = liftTouch(1);
    move(LIST_BOTTOM - 10);
    const before = shifts();
    runFrame();
    expect(scrollTop).toBe(6);
    expect(shifts()).not.toEqual(before);
    for (let i = 0; i < 20; i++) runFrame();
    expect(scrollTop).toBe(MAX_SCROLL);
    expect(rows[1].style.transform).toBe(
      `translateY(${LIST_BOTTOM - 10 - y + MAX_SCROLL}px)`,
    );
    up(LIST_BOTTOM - 10);
    expect(hooks.drop).toHaveBeenCalledExactlyOnceWith(rows[1], 1, 3);
  });

  it('scrolls up at the top edge', () => {
    scrollTop = MAX_SCROLL;
    liftTouch(3);
    move(LIST_TOP + 10);
    runFrame();
    expect(scrollTop).toBe(MAX_SCROLL - 6);
  });

  it("in the middle it doesn't scroll, and keeps checking", () => {
    scrollTop = 40;
    liftTouch(1);
    move(LIST_TOP + EDGE_PX + 1);
    runFrame();
    move(LIST_BOTTOM - EDGE_PX - 1);
    runFrame();
    expect(scrollTop).toBe(40);
    expect(rafQueue.size).toBe(1);
  });

  it("at its end a list that can't scroll further leaves the rows alone", () => {
    const y = liftTouch(1);
    move(LIST_TOP + 5);
    const before = shifts();
    runFrame();
    expect(scrollTop).toBe(0);
    expect(shifts()).toEqual(before);
    expect(y).toBeGreaterThan(LIST_TOP);
  });
});

describe('around the drag', () => {
  it('the click that ends a drag is swallowed, a later one is not', () => {
    const y = liftTouch(0);
    move(y + 45);
    up(y + 45);
    const onClick = vi.fn();
    document.addEventListener('click', onClick);
    rows[1].click();
    expect(onClick).not.toHaveBeenCalled();
    rows[1].click();
    expect(onClick).toHaveBeenCalledTimes(1);
    document.removeEventListener('click', onClick);
  });

  it('a click long after the drag is not swallowed', () => {
    const y = liftTouch(0);
    up(y);
    now += 501;
    const onClick = vi.fn();
    document.addEventListener('click', onClick);
    rows[1].click();
    expect(onClick).toHaveBeenCalledTimes(1);
    document.removeEventListener('click', onClick);
  });

  it('touchmove holds the page still only while a row is lifted', () => {
    const before = new Event('touchmove', {cancelable: true});
    list.dispatchEvent(before);
    expect(before.defaultPrevented).toBe(false);
    liftTouch(1);
    const during = new Event('touchmove', {cancelable: true});
    list.dispatchEvent(during);
    expect(during.defaultPrevented).toBe(true);
  });

  it('the long-press menu is held back while holding or lifted', () => {
    const idle = new Event('contextmenu', {cancelable: true});
    list.dispatchEvent(idle);
    expect(idle.defaultPrevented).toBe(false);
    press(1);
    const holding = new Event('contextmenu', {cancelable: true});
    list.dispatchEvent(holding);
    expect(holding.defaultPrevented).toBe(true);
    vi.advanceTimersByTime(mod.DRAG_HOLD_MS);
    const lifted = new Event('contextmenu', {cancelable: true});
    list.dispatchEvent(lifted);
    expect(lifted.defaultPrevented).toBe(true);
  });

  it('a pointer capture the browser refuses still drags', () => {
    list.setPointerCapture = vi.fn(() => {
      throw new DOMException('no', 'NotFoundError');
    });
    const y = liftTouch(0);
    move(y + 45);
    up(y + 45);
    expect(hooks.drop).toHaveBeenCalledExactlyOnceWith(rows[0], 0, 1);
  });
});
