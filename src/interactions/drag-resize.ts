/**
 * Box drag/resize gestures (Layer 4 — interactions).
 *
 * One pointer interaction at a time, serialized via `setPointerCapture`.
 * Move math is "from start" (each frame computes next state from
 * `dragState.startState` + cumulative delta) rather than "from prev",
 * so the gesture is stateless across frames and immune to subpixel
 * drift. A resize keeps the opposite corner (or side) pinned by
 * adjusting both the position and size of the box together.
 *
 * Handles (v6.1 Task 7.11): with a fine pointer (a mouse) all four
 * corners and the middle of each side resize toward where they sit; a
 * side handle changes one dimension only. With a coarse one only the
 * corners show, NW/SE resizing and NE/SW moving the box, as before.
 *
 * Module-private state:
 *   - `dragState`: the in-flight gesture (null when idle)
 *   - `suppressNextBoxClick`: set on a drag-with-movement's pointerup;
 *     consumed (and reset) by `consumeBoxClickSuppression()` so a
 *     finished drag doesn't also re-activate the box via the trailing
 *     emulated click. Released by the next pointerdown (a touch drag
 *     usually ends without a click, and the next tap must not be
 *     eaten) and after 500 ms as a safety net. A mouse press that
 *     picks a note for Presets › Copy sets it too, with no time limit:
 *     its click comes whenever the button is let go.
 *
 * Public surface (matches `ui/note-box.NoteBoxHooks` contract — wired
 * by main.ts at boot):
 *   - `attachHandleListeners(handle, corner, noteId)`
 *   - `attachBodyDragListener(bodyEl, noteId)`
 *   - `consumeBoxClickSuppression()`
 *
 * Pinch-zoom-aware resize floor: the box's on-screen device-px
 * footprint stays ≥ MIN_BOX_SIZE_DISPLAY device px while the IMAGE-
 * space floor shrinks with pinch zoom — letting users mark
 * progressively smaller image features by pinching in. The image-
 * space safety floor is MIN_BOX_SIZE_IMG.
 *
 * Rotated notes (v6.0 Task 6.25): a note whose box settings rotate it
 * is also kept where Danbooru leaves it alone — rotated corners inside
 * the image with its right and bottom margin (`rotatedPositionRange`).
 * A move clamps its position into that range; a resize stops growing
 * (or shrinking) where the next step would leave it, the pinned corner
 * staying put. A note that already starts outside is only clamped.
 *
 * Modifier keys (v6.1 Task 7.9), for a mouse or pen only: Shift keeps a
 * resize's aspect ratio (a side handle then grows the other dimension
 * around the middle) and keeps a move to one axis; Alt (Option)
 * resizes around the box's center. They combine, and a press or release
 * mid-gesture applies at once, from the pointer's last position. The
 * image edge and the resize floor bound the ratio as a whole, the edge
 * still winning.
 */

import {
  DRAG_THRESHOLD_PX,
  FINE_POINTER_QUERY,
  MIN_BOX_SIZE_DISPLAY,
  MIN_BOX_SIZE_IMG,
} from '../config';
import {NoteId, NoteState} from '../types';
import {DisplayRect, getImageDisplayRect} from '../utils/coords';
import {getImageElement} from '../utils/dom';
import {
  PositionRange,
  boundsRotation,
  clampToPositionRange,
  inPositionRange,
  boundsPxPerDisplayPx,
  rotatedPositionRange,
} from '../utils/embed-geometry';
import {getOriginalHeight, getOriginalWidth} from '../state/image-state';
import {
  getActiveNoteId,
  getMode,
  isPickingNote,
  notes,
  pushAction,
  setActiveNote,
} from '../state/notes-store';
import {HandlePosition, renderNoteBox} from '../ui/note-box';
import {setPopoverInteracting, updatePopoverPosition} from '../ui/popover';
import {refreshEmbedRowsAfterGesture} from '../ui/popover-embed';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

/** A resize, named by the handle that is dragged. */
type ResizeKind = `resize-${HandlePosition}`;

interface DragState {
  kind: 'drag' | ResizeKind;
  noteId: NoteId;
  pointerId: number;
  startScreenX: number;
  startScreenY: number;
  startState: NoteState;
  captureTarget: HTMLElement;
  moved: boolean;
  /**
   * Image page-coord rect, read once at gesture start and reused by
   * every move, render and popover update — reading it per frame
   * interleaved layout reads with style writes (v5.1 Task 3.2).
   */
  imageRect: DisplayRect;
  /** The note's rotation and bounds scale, when its text rotates it. */
  rotated: {
    rotation: {cos: number; sin: number};
    pxPerDisplayPx: number;
  } | null;
  /** False for touch: its modifier keys are left alone (Task 7.9). */
  keysOn: boolean;
  keys: GestureKeys;
  /** The pointer's last position, for a key that changes mid-gesture. */
  lastX: number;
  lastY: number;
}

/** Modifier keys a mouse or pen gesture honours (Task 7.9). */
export interface GestureKeys {
  /** Shift: a resize keeps the aspect ratio, a move keeps to one axis. */
  shift: boolean;
  /** Alt (Option): a resize grows or shrinks around the center. */
  alt: boolean;
}

const NO_KEYS: GestureKeys = {shift: false, alt: false};

let dragState: DragState | null = null;

/**
 * Set on a drag-with-movement's pointerup; consumed (and reset) by
 * `consumeBoxClickSuppression` so a finished drag doesn't also
 * re-activate the box via the trailing emulated click.
 */
let suppressNextBoxClick = false;
let suppressionTimer: ReturnType<typeof setTimeout> | null = null;

function releaseBoxClickSuppression(): void {
  suppressNextBoxClick = false;
  if (suppressionTimer !== null) {
    clearTimeout(suppressionTimer);
    suppressionTimer = null;
  }
  document.removeEventListener('pointerdown', releaseBoxClickSuppression, true);
}

/**
 * The trailing click of a drag arrives before any new pointerdown, so a
 * pointerdown means it isn't coming: a mouse drag ends with a click, a
 * touch drag past the browser's tap slop doesn't, and the first tap
 * after it was eaten (through v5.3.2).
 */
function armBoxClickSuppression(untilNextPress = false): void {
  releaseBoxClickSuppression();
  suppressNextBoxClick = true;
  document.addEventListener('pointerdown', releaseBoxClickSuppression, true);
  if (!untilNextPress) {
    suppressionTimer = setTimeout(releaseBoxClickSuppression, 500);
  }
}

/**
 * Selects the note a mouse press landed on. False when it stays
 * unselected: the switch was refused (the open note is over the length
 * limit) or the press picked it for Copy. A pick swallows the press's
 * click however long the button is held, or the click would select
 * the note picked from.
 */
function selectOnPress(noteId: NoteId): boolean {
  const picking = isPickingNote();
  setActiveNote(noteId);
  if (getActiveNoteId() === noteId) {
    return true;
  }
  if (picking && !isPickingNote()) {
    armBoxClickSuppression(true);
  }
  return false;
}

// ---------------------------------------------------------------------------
// NoteBoxHooks impl
// ---------------------------------------------------------------------------

/**
 * Wires a handle's pointerdown. Idempotent caller pattern — the handle
 * DOM is created once and this is called once per handle.
 */
export function attachHandleListeners(
  handle: HTMLElement,
  position: HandlePosition,
  noteId: NoteId,
): void {
  handle.addEventListener('pointerdown', e => {
    if (getMode() !== 'active') {
      return;
    }
    // Soft-deleted notes are view-only until the user undoes the
    // delete via the popover ↶. Block drag/resize so the box can't
    // drift while the popover is in undo-only mode.
    const note = notes.get(noteId);
    if (note && note.isDeleted) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    // Activate this note if it isn't already, so the handle is even
    // visible (CSS only shows handles on `.is-active`). Also any
    // popover swap happens before the gesture begins.
    if (getActiveNoteId() !== noteId) {
      setActiveNote(noteId);
      if (getActiveNoteId() !== noteId) {
        return;
      }
    }
    startInteraction(noteId, handleKind(position), e, handle);
  });
}

/**
 * What dragging a handle does. NE and SW are move zones while the
 * page shows the touch handles; with a fine pointer, where they are
 * drawn as resize handles, they resize like the rest.
 */
function handleKind(position: HandlePosition): DragState['kind'] {
  if (
    (position === 'ne' || position === 'sw') &&
    !window.matchMedia?.(FINE_POINTER_QUERY).matches
  ) {
    return 'drag';
  }
  return `resize-${position}`;
}

/**
 * Wires the box body's pointerdown for body-drag (move). Stops at
 * the body — handles have their own pointerdown that stopPropagation
 * before reaching here.
 *
 * Touch and pen only drag the box that is already selected (v5.1 Task
 * 2.5, pen included). On any other box the gesture is left to the
 * browser, so a swipe that happens to start on someone's note scrolls
 * the page instead of moving the note; a plain tap still selects it
 * via the box's click handler. Only a mouse keeps activate-and-drag in
 * one gesture — unselected boxes are `touch-action: manipulation`, so
 * a pen drag there would be taken over by panning mid-gesture.
 */
export function attachBodyDragListener(
  bodyEl: HTMLElement,
  noteId: NoteId,
): void {
  bodyEl.addEventListener('pointerdown', e => {
    if (getMode() !== 'active') {
      return;
    }
    if (e.pointerType !== 'mouse' && getActiveNoteId() !== noteId) {
      return;
    }
    const note = notes.get(noteId);
    // Soft-deleted notes: still selectable (so the user can reach the
    // popover ↶) but not draggable. Activate without starting a drag
    // so a tap on a red-dashed box opens the undo-only popover.
    if (note && note.isDeleted) {
      if (getActiveNoteId() !== noteId) {
        selectOnPress(noteId);
      }
      return;
    }
    // Mouse: activate and drag in one gesture.
    if (getActiveNoteId() !== noteId && !selectOnPress(noteId)) {
      return;
    }
    e.preventDefault();
    startInteraction(noteId, 'drag', e, bodyEl);
  });
}

/**
 * Returns true if the next box click should be suppressed (the
 * trailing click after a drag-with-movement). Consumes + resets the
 * flag in one call. Wired into `ui/note-box.NoteBoxHooks` so the box
 * click handler can short-circuit cleanly without exposing the flag.
 */
export function consumeBoxClickSuppression(): boolean {
  if (suppressNextBoxClick) {
    releaseBoxClickSuppression();
    return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Interaction lifecycle (private)
// ---------------------------------------------------------------------------

/**
 * Common entrypoint for both handle and body interactions. Captures
 * the pointer to the target so subsequent move/up events go there
 * regardless of where the pointer travels.
 */
function startInteraction(
  noteId: NoteId,
  kind: DragState['kind'],
  e: PointerEvent,
  captureTarget: HTMLElement,
): void {
  const note = notes.get(noteId);
  if (!note) {
    return;
  }
  const img = getImageElement();
  const imageRect = img ? getImageDisplayRect(img) : null;
  if (!imageRect) {
    return;
  }

  const rotation = boundsRotation(note.current.text);
  const keysOn = e.pointerType !== 'touch';
  dragState = {
    kind,
    noteId,
    pointerId: e.pointerId,
    startScreenX: e.clientX,
    startScreenY: e.clientY,
    startState: {...note.current},
    captureTarget,
    moved: false,
    imageRect,
    rotated: rotation && {
      rotation,
      pxPerDisplayPx: boundsPxPerDisplayPx(getOriginalWidth(), imageRect.width),
    },
    keysOn,
    keys: keysOn ? {shift: e.shiftKey, alt: e.altKey} : NO_KEYS,
    lastX: e.clientX,
    lastY: e.clientY,
  };

  try {
    captureTarget.setPointerCapture(e.pointerId);
  } catch (_err) {
    // Some browsers throw if the pointer is no longer active; fall
    // back to plain doc-level listeners. Rare in practice.
  }
  captureTarget.addEventListener('pointermove', onInteractionMove);
  captureTarget.addEventListener('pointerup', onInteractionEnd);
  captureTarget.addEventListener('pointercancel', onInteractionEnd);
  window.addEventListener('keydown', onInteractionKey, true);
  window.addEventListener('keyup', onInteractionKey, true);

  // NB: popover opacity is NOT dimmed here. Dimming is deferred to
  // onInteractionMove (first frame past DRAG_THRESHOLD_PX) so a
  // no-movement tap doesn't trigger a 100→25→100% flash that the
  // user perceives as the popover "appearing twice."
}

function onInteractionMove(e: PointerEvent): void {
  if (!dragState || e.pointerId !== dragState.pointerId) {
    return;
  }
  dragState.lastX = e.clientX;
  dragState.lastY = e.clientY;
  if (dragState.keysOn) {
    dragState.keys = {shift: e.shiftKey, alt: e.altKey};
  }
  applyInteraction(dragState);
}

/**
 * Shift or Alt pressed or released mid-gesture: the box follows at once,
 * without waiting for the pointer to move. Alt's own press and release
 * are kept from the browser, which would otherwise focus its menu bar
 * (Windows) once the key goes up.
 */
function onInteractionKey(e: KeyboardEvent): void {
  if (!dragState || !dragState.keysOn) {
    return;
  }
  if (e.key !== 'Shift' && e.key !== 'Alt') {
    return;
  }
  if (e.key === 'Alt') {
    e.preventDefault();
  }
  const keys = {shift: e.shiftKey, alt: e.altKey};
  if (keys.shift === dragState.keys.shift && keys.alt === dragState.keys.alt) {
    return;
  }
  dragState.keys = keys;
  if (dragState.moved) {
    applyInteraction(dragState);
  }
}

/**
 * Recomputes the note's current geometry from the start state + the
 * cumulative pointer delta and the modifier keys. Clamps to image
 * bounds and respects MIN_BOX_SIZE_IMG / MIN_BOX_SIZE_DISPLAY
 * (device-px).
 */
function applyInteraction(state: DragState): void {
  const note = notes.get(state.noteId);
  if (!note) {
    return;
  }

  const dx = state.lastX - state.startScreenX;
  const dy = state.lastY - state.startScreenY;
  if (!state.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
    state.moved = true;
    // First frame of actual movement — dim the popover so the user
    // can see the box clearly while dragging. (No-movement taps
    // don't reach this branch, so the popover stays at 100% and the
    // box-select tap doesn't visually flicker.)
    setPopoverInteracting(true);
    // Hide the SE corner triangle for the same reason — the resize
    // affordance is irrelevant once the gesture is in progress and
    // would otherwise sit on top of the art the user is repositioning
    // the box against.
    if (note.domElement) {
      note.domElement.classList.add('is-interacting');
    }
  }

  // Convert display-space delta to image-space.
  const rect = state.imageRect;
  const originalWidth = getOriginalWidth();
  const originalHeight = getOriginalHeight();
  if (!originalWidth) {
    return;
  }
  const scale = rect.width / originalWidth;
  const dxImg = dx / scale;
  const dyImg = dy / scale;
  // Resize floor: max of the absolute image-space minimum and the
  // device-px display floor projected to image space.
  // MIN_BOX_SIZE_DISPLAY is in DEVICE px (on-screen, constant across
  // pinch zoom); dividing by vvScale gives the CSS px floor at the
  // current pinch level (CSS px = device px / vv.scale), then
  // dividing by `scale` (display CSS px per image px) gives image
  // px. Net effect: the box's on-screen footprint stays ≥
  // MIN_BOX_SIZE_DISPLAY device px while the IMAGE-space floor
  // shrinks with pinch zoom — letting users mark progressively
  // smaller image features by pinching in.
  // MIN_BOX_SIZE_IMG is the absolute image-space safety floor.
  const vv = window.visualViewport;
  const vvScale = vv ? vv.scale : 1;
  const minImg = Math.max(
    MIN_BOX_SIZE_IMG,
    MIN_BOX_SIZE_DISPLAY / vvScale / scale,
  );

  const start = state.startState;
  let next: Rect;
  if (state.kind === 'drag') {
    // Shift keeps the move to the axis the pointer went further along.
    const across = !state.keys.shift || Math.abs(dx) >= Math.abs(dy);
    const down = !state.keys.shift || Math.abs(dy) > Math.abs(dx);
    next = {
      x: start.x + (across ? dxImg : 0),
      y: start.y + (down ? dyImg : 0),
      w: start.w,
      h: start.h,
    };
  } else {
    next = resizedRect(state.kind, start, dxImg, dyImg, state.keys, {
      minImg,
      imageW: originalWidth,
      imageH: originalHeight,
    });
  }

  // Clamp position so the box stays inside the original image.
  next.x = Math.max(0, Math.min(originalWidth - next.w, next.x));
  next.y = Math.max(0, Math.min(originalHeight - next.h, next.y));

  const rotated = state.rotated;
  if (rotated) {
    next = keepRotatedInBounds(
      state.kind,
      start,
      next,
      (w, h) =>
        rotatedPositionRange(
          w,
          h,
          rotated.rotation,
          originalWidth,
          originalHeight,
          rotated.pxPerDisplayPx,
        ),
      state.keys,
    );
  }

  note.current = {...next, text: note.current.text};
  renderNoteBox(state.noteId, rect);
  updatePopoverPosition(rect);
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Which side of the box a resize moves along one axis: -1 the left (or
 * top) side, 1 the right (or bottom) side, 0 neither — a side handle
 * leaves the other dimension alone.
 */
type Reach = -1 | 0 | 1;

function reachOf(kind: ResizeKind): {x: Reach; y: Reach} {
  const at = kind.slice('resize-'.length);
  return {
    x: at.includes('w') ? -1 : at.includes('e') ? 1 : 0,
    y: at.includes('n') ? -1 : at.includes('s') ? 1 : 0,
  };
}

/**
 * The part of the box a resize keeps in place along one axis, as a
 * fraction of its size from the left (or top): 0 the left side, 1 the
 * right, ½ the middle — with Alt, and for the dimension a side handle
 * doesn't drag when Shift scales it too.
 */
function pivotOf(reach: Reach, keys: GestureKeys): number {
  if (keys.alt || reach === 0) {
    return 0.5;
  }
  return reach === 1 ? 0 : 1;
}

/**
 * The largest size along one axis that keeps the box inside the image
 * with `pivot` held where it is.
 */
function sizeCap(
  pos: number,
  size: number,
  imageSize: number,
  pivot: number,
): number {
  if (pivot === 0) {
    return imageSize - pos;
  }
  if (pivot === 1) {
    return pos + size;
  }
  const center = pos + size / 2;
  return 2 * Math.min(center, imageSize - center);
}

/**
 * A resize's geometry. The pointer moves the dragged side or corner, or
 * with Alt both opposite ones, so the size changes twice as fast; a side
 * handle changes one dimension. With Shift the dimension that changed
 * more (relative to its start) sets the scale for both — a side
 * handle's, the other growing around its middle. The image edge caps
 * the size, as if from the pivot, before any position clamp — applied
 * to an oversized resize that clamp shifts the box (v5.2) — and it wins
 * over the resize floor; a box that already reaches past it keeps its
 * size. With Shift both bounds apply to the scale, so the ratio holds
 * at the edge too.
 */
function resizedRect(
  kind: ResizeKind,
  start: Rect,
  dxImg: number,
  dyImg: number,
  keys: GestureKeys,
  limits: {minImg: number; imageW: number; imageH: number},
): Rect {
  const reach = reachOf(kind);
  const px = pivotOf(reach.x, keys);
  const py = pivotOf(reach.y, keys);
  const speed = keys.alt ? 2 : 1;
  const capW = Math.max(start.w, sizeCap(start.x, start.w, limits.imageW, px));
  const capH = Math.max(start.h, sizeCap(start.y, start.h, limits.imageH, py));
  let w = start.w + reach.x * speed * dxImg;
  let h = start.h + reach.y * speed * dyImg;
  if (keys.shift && start.w > 0 && start.h > 0) {
    const kw = w / start.w;
    const kh = h / start.h;
    const lead =
      reach.y === 0 || (reach.x !== 0 && Math.abs(kw - 1) >= Math.abs(kh - 1))
        ? kw
        : kh;
    const k = Math.min(
      Math.max(lead, limits.minImg / start.w, limits.minImg / start.h),
      capW / start.w,
      capH / start.h,
    );
    w = start.w * k;
    h = start.h * k;
  } else {
    if (reach.x !== 0) {
      w = Math.min(Math.max(limits.minImg, w), capW);
    }
    if (reach.y !== 0) {
      h = Math.min(Math.max(limits.minImg, h), capH);
    }
  }
  return {
    x: start.x + (start.w - w) * px,
    y: start.y + (start.h - h) * py,
    w,
    h,
  };
}

/**
 * A rotated note's next geometry, kept where Danbooru leaves it: a move
 * is clamped into the position range; a resize that would leave it
 * stops short — first across, then down, or both together when Shift
 * keeps the ratio — with its pivot (the pinned corner, or the center
 * with Alt) where it was. A start that is already outside the range is
 * only clamped (there is no in-bounds size to stop at), and a size too
 * large for any position is left as it is.
 */
export function keepRotatedInBounds(
  kind: DragState['kind'],
  start: Rect,
  next: Rect,
  rangeFor: (w: number, h: number) => PositionRange | null,
  keys: GestureKeys = NO_KEYS,
): Rect {
  const fits = (g: Rect): boolean => {
    const range = rangeFor(g.w, g.h);
    return range !== null && inPositionRange(g.x, g.y, range);
  };
  const clamped = (g: Rect): Rect => {
    const range = rangeFor(g.w, g.h);
    return range ? {...g, ...clampToPositionRange(g.x, g.y, range)} : g;
  };
  if (kind === 'drag' || fits(next) || !fits(start)) {
    return clamped(next);
  }
  const reach = reachOf(kind);
  const px = pivotOf(reach.x, keys);
  const py = pivotOf(reach.y, keys);
  const at = (w: number, h: number): Rect => ({
    x: start.x + (start.w - w) * px,
    y: start.y + (start.h - h) * py,
    w,
    h,
  });
  const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
  if (keys.shift) {
    const f = furthest(f =>
      fits(at(lerp(start.w, next.w, f), lerp(start.h, next.h, f))),
    );
    return at(lerp(start.w, next.w, f), lerp(start.h, next.h, f));
  }
  const w = lerp(
    start.w,
    next.w,
    furthest(f => fits(at(lerp(start.w, next.w, f), start.h))),
  );
  const h = lerp(
    start.h,
    next.h,
    furthest(f => fits(at(w, lerp(start.h, next.h, f)))),
  );
  return at(w, h);
}

/** The furthest step in [0, 1] that `ok` takes, `ok(0)` being true. */
function furthest(ok: (f: number) => boolean): number {
  if (ok(1)) {
    return 1;
  }
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return lo;
}

/**
 * Pointerup/cancel handler: releases the pointer capture, restores
 * popover opacity, and sets `suppressNextBoxClick` if the gesture
 * actually moved (so the trailing emulated click on the box doesn't
 * re-run any selection logic on top of the just-completed drag).
 */
function onInteractionEnd(e: PointerEvent): void {
  if (!dragState || e.pointerId !== dragState.pointerId) {
    return;
  }
  const target = dragState.captureTarget;
  try {
    target.releasePointerCapture(e.pointerId);
  } catch (_err) {
    // Already released or never captured — non-fatal.
  }
  target.removeEventListener('pointermove', onInteractionMove);
  target.removeEventListener('pointerup', onInteractionEnd);
  target.removeEventListener('pointercancel', onInteractionEnd);
  window.removeEventListener('keydown', onInteractionKey, true);
  window.removeEventListener('keyup', onInteractionKey, true);

  if (dragState.moved) {
    const moved = notes.get(dragState.noteId);
    if (e.type === 'pointercancel') {
      // The browser or OS took the pointer (a pan, a system gesture):
      // put the box back instead of committing a partial move (v5.1).
      if (moved) {
        const {x, y, w, h} = dragState.startState;
        moved.current = {...moved.current, x, y, w, h};
        renderNoteBox(dragState.noteId, dragState.imageRect);
        updatePopoverPosition(dragState.imageRect);
      }
    } else {
      // Record the gesture as a 'transform' entry so the popover ↶ can
      // roll the box back to its pre-gesture geometry. Captured at
      // gesture end (rather than on the first frame past the
      // threshold) so a single push covers the whole drag — chained ↶
      // presses then step back through individual gestures, not
      // individual frames.
      pushAction(dragState.noteId, 'transform', {...dragState.startState});
    }

    // Only reset opacity if we actually dimmed (matches the
    // movement-gated dim in onInteractionMove). Pure-tap gestures
    // never touch popover opacity.
    setPopoverInteracting(false);
    // Restore the SE corner triangle (set in onInteractionMove's
    // first-movement branch).
    if (moved && moved.domElement) {
      moved.domElement.classList.remove('is-interacting');
      // Frames only moved the Embed preview box; draw it for good now.
      renderNoteBox(dragState.noteId, dragState.imageRect);
    }
    refreshEmbedRowsAfterGesture();
    armBoxClickSuppression();
  }

  dragState = null;
}
