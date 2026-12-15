/**
 * Embed view: dragging a row of the Order list to another place
 * (Layer 3 — ui, v6.1, Task 7.4).
 *
 * A finger or pen rests on a row for `DRAG_HOLD_MS` before the row
 * lifts; one that moves `HOLD_SLOP_PX` sooner, or that the browser
 * takes for a scroll (`pointercancel`), is left to scroll the list
 * (`touch-action: pan-y`). Once lifted, the list's `touchmove` listener
 * (`passive: false`) keeps the list and the page still. A mouse lifts
 * the row when it has moved `MOUSE_SLOP_PX` with the button down, so a
 * plain click stays a click. The lifted row follows the pointer; the
 * gap opens where its center has passed a neighbour's middle (rows
 * slide by transforms only, the DOM order is left to the drop). Near
 * the list's top or bottom edge the list scrolls. Release drops the
 * row: `drop(row, from, to)` when its place changed; a `pointercancel`
 * or `cancelRowDrag` slides every row home. The click that ends a drag
 * is swallowed, so it doesn't also pick the row.
 */

/** How long a finger rests on a row before it lifts. */
export const DRAG_HOLD_MS = 300;
/** How far a finger may move before the row lifts and still lift it. */
const HOLD_SLOP_PX = 10;
/** How far a mouse moves with the button down before the row lifts. */
const MOUSE_SLOP_PX = 4;
/** Distance from the list's edge that scrolls it while dragging. */
const EDGE_PX = 24;
const SCROLL_PX = 6;
/** A little longer than the rows' slide (STYLES). */
const SETTLE_MS = 170;
/** The swallowed click comes within this time of the release. */
const CLICK_GUARD_MS = 500;

export interface RowDragHooks {
  /** The rows in their order; a row's place is its index here. */
  rows(): HTMLElement[];
  /** Whether `row` may be dragged now. */
  canDrag(row: HTMLElement): boolean;
  /** The row was let go at another place. */
  drop(row: HTMLElement, from: number, to: number): void;
  /** The drag is over: after `drop`, or once the rows are home. */
  settled(): void;
}

interface Hold {
  row: HTMLElement;
  pointerId: number;
  mouse: boolean;
  x: number;
  y: number;
  timer: ReturnType<typeof setTimeout> | null;
}

interface Drag {
  row: HTMLElement;
  rows: HTMLElement[];
  /** Each row's top in the list's content, and its height. */
  tops: number[];
  heights: number[];
  pointerId: number;
  /** Where the pointer was in the list's content when the row lifted. */
  startY: number;
  clientY: number;
  from: number;
  to: number;
  frame: number;
}

let list: HTMLElement | null = null;
let hooks: RowDragHooks | null = null;
let hold: Hold | null = null;
let drag: Drag | null = null;
let swallowClickUntil = 0;

/** Lets the rows of `listElement` be dragged. */
export function listenForRowDrag(
  listElement: HTMLElement,
  rowHooks: RowDragHooks,
): void {
  list = listElement;
  hooks = rowHooks;
  listElement.addEventListener('pointerdown', onPointerDown);
  listElement.addEventListener(
    'touchmove',
    e => {
      if (drag) {
        e.preventDefault();
      }
    },
    {passive: false},
  );
  // A finger resting still may otherwise get the browser's menu.
  listElement.addEventListener('contextmenu', e => {
    if (hold || drag) {
      e.preventDefault();
    }
  });
  listElement.addEventListener(
    'click',
    e => {
      if (performance.now() < swallowClickUntil) {
        swallowClickUntil = 0;
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
}

/** Whether a row is lifted now. */
export function isRowDragging(): boolean {
  return drag !== null;
}

/** Drops a waiting hold and puts a lifted row back where it was. */
export function cancelRowDrag(): void {
  endHold();
  if (drag) {
    finish(false);
  }
}

function onPointerDown(e: PointerEvent): void {
  if (hold || drag || !hooks || e.button !== 0) {
    return;
  }
  const target = e.target as Element | null;
  const row = target?.closest<HTMLElement>('.dmna-order-row');
  if (!row || target?.closest('button') || !hooks.canDrag(row)) {
    return;
  }
  const mouse = e.pointerType === 'mouse';
  hold = {
    row,
    pointerId: e.pointerId,
    mouse,
    x: e.clientX,
    y: e.clientY,
    timer: mouse
      ? null
      : setTimeout(() => {
          const h = hold!;
          endHold();
          if (lift(h.row, h.pointerId, h.y)) {
            navigator.vibrate?.(30);
          }
        }, DRAG_HOLD_MS),
  };
  document.addEventListener('pointermove', onHoldMove);
  document.addEventListener('pointerup', endHold);
  document.addEventListener('pointercancel', endHold);
}

function onHoldMove(e: PointerEvent): void {
  if (!hold || e.pointerId !== hold.pointerId) {
    return;
  }
  const moved = Math.hypot(e.clientX - hold.x, e.clientY - hold.y);
  if (hold.mouse) {
    if (moved > MOUSE_SLOP_PX) {
      const {row, pointerId, y} = hold;
      endHold();
      if (lift(row, pointerId, y)) {
        track(e.clientY);
      }
    }
    return;
  }
  if (moved > HOLD_SLOP_PX) {
    endHold();
  } else {
    hold.y = e.clientY;
  }
}

/** Lets go of a waiting hold: lifted, released early or scrolling. */
function endHold(): void {
  if (!hold) {
    return;
  }
  if (hold.timer !== null) {
    clearTimeout(hold.timer);
  }
  hold = null;
  document.removeEventListener('pointermove', onHoldMove);
  document.removeEventListener('pointerup', endHold);
  document.removeEventListener('pointercancel', endHold);
}

function lift(row: HTMLElement, pointerId: number, clientY: number): boolean {
  if (!list || !hooks || !row.isConnected || !hooks.canDrag(row)) {
    return false;
  }
  const rows = hooks.rows();
  const from = rows.indexOf(row);
  if (from < 0 || rows.length < 2) {
    return false;
  }
  try {
    list.setPointerCapture(pointerId);
  } catch {
    // The document listeners below still see the moves.
  }
  drag = {
    row,
    rows,
    tops: rows.map(r => r.offsetTop),
    heights: rows.map(r => r.offsetHeight),
    pointerId,
    startY: contentY(clientY),
    clientY,
    from,
    to: from,
    frame: 0,
  };
  list.classList.add('is-sorting');
  row.classList.add('is-lifted');
  document.addEventListener('pointermove', onDragMove);
  document.addEventListener('pointerup', onDragEnd);
  document.addEventListener('pointercancel', onDragCancel);
  drag.frame = requestAnimationFrame(autoScroll);
  return true;
}

/** A client y as a y in the list's scrolled content. */
function contentY(clientY: number): number {
  return clientY - list!.getBoundingClientRect().top + list!.scrollTop;
}

function onDragMove(e: PointerEvent): void {
  if (drag && e.pointerId === drag.pointerId) {
    track(e.clientY);
  }
}

/** Follows the pointer and opens the gap where the row's center is. */
function track(clientY: number): void {
  const d = drag!;
  d.clientY = clientY;
  const offset = contentY(clientY) - d.startY;
  const center = d.tops[d.from] + d.heights[d.from] / 2 + offset;
  let to = d.from;
  d.tops.forEach((top, i) => {
    const middle = top + d.heights[i] / 2;
    if (i > d.from && middle < center) {
      to = Math.max(to, i);
    }
    if (i < d.from && middle > center) {
      to = Math.min(to, i);
    }
  });
  d.to = to;
  const h = d.heights[d.from];
  d.rows.forEach((row, i) => {
    if (i === d.from) {
      return;
    }
    const shift = d.from < i && i <= to ? -h : to <= i && i < d.from ? h : 0;
    row.style.transform = shift ? `translateY(${shift}px)` : '';
  });
  d.row.style.transform = `translateY(${offset}px)`;
}

function autoScroll(): void {
  const d = drag;
  if (!d || !list) {
    return;
  }
  const r = list.getBoundingClientRect();
  const before = list.scrollTop;
  if (d.clientY < r.top + EDGE_PX) {
    list.scrollTop -= SCROLL_PX;
  } else if (d.clientY > r.bottom - EDGE_PX) {
    list.scrollTop += SCROLL_PX;
  }
  if (list.scrollTop !== before) {
    track(d.clientY);
  }
  d.frame = requestAnimationFrame(autoScroll);
}

function onDragEnd(e: PointerEvent): void {
  if (drag && e.pointerId === drag.pointerId) {
    finish(true);
  }
}

function onDragCancel(e: PointerEvent): void {
  if (drag && e.pointerId === drag.pointerId) {
    finish(false);
  }
}

/**
 * Ends the drag. Dropped at another place, the transforms go at once
 * and `drop` rebuilds the list in the new order; otherwise every row
 * slides home.
 */
function finish(dropped: boolean): void {
  const d = drag!;
  drag = null;
  cancelAnimationFrame(d.frame);
  document.removeEventListener('pointermove', onDragMove);
  document.removeEventListener('pointerup', onDragEnd);
  document.removeEventListener('pointercancel', onDragCancel);
  swallowClickUntil = performance.now() + CLICK_GUARD_MS;
  const moved = dropped && d.to !== d.from;
  if (moved) {
    // No transition: the rows are put in their new order at once.
    list?.classList.remove('is-sorting');
  }
  d.row.classList.remove('is-lifted');
  for (const row of d.rows) {
    row.style.transform = '';
  }
  if (moved) {
    hooks?.drop(d.row, d.from, d.to);
    hooks?.settled();
    return;
  }
  // Every row slides home under .is-sorting's transition (STYLES).
  const sorted = list;
  setTimeout(() => {
    if (!drag) {
      sorted?.classList.remove('is-sorting');
      hooks?.settled();
    }
  }, SETTLE_MS);
}
