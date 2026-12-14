/**
 * Box drag/resize gestures (Layer 4 — interactions).
 *
 * One pointer interaction at a time, serialized via `setPointerCapture`.
 * Move math is "from start" (each frame computes next state from
 * `dragState.startState` + cumulative delta) rather than "from prev",
 * so the gesture is stateless across frames and immune to subpixel
 * drift. NW resize keeps the SE corner pinned (and vice versa) by
 * adjusting both the position and size of the box together.
 *
 * Module-private state:
 *   - `dragState`: the in-flight gesture (null when idle)
 *   - `suppressNextBoxClick`: set on a drag-with-movement's pointerup;
 *     consumed (and reset) by `consumeBoxClickSuppression()` so a
 *     finished drag doesn't also re-activate the box via the trailing
 *     emulated click. Released by the next pointerdown (a touch drag
 *     usually ends without a click, and the next tap must not be
 *     eaten) and after 500 ms as a safety net.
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
 * With the Rotate row's Keep inside off (Task 6.32) it is moved freely.
 */

import {
  DRAG_THRESHOLD_PX,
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
import {getKeepRotatedInside} from '../state/rotate-bounds';
import {
  getActiveNoteId,
  getMode,
  notes,
  pushAction,
  setActiveNote,
} from '../state/notes-store';
import {HandleCorner, renderNoteBox} from '../ui/note-box';
import {setPopoverInteracting, updatePopoverPosition} from '../ui/popover';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

interface DragState {
  kind: 'drag' | 'resize-nw' | 'resize-se';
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
}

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
 * after it was eaten (v5.0–v6.0).
 */
function armBoxClickSuppression(): void {
  releaseBoxClickSuppression();
  suppressNextBoxClick = true;
  document.addEventListener('pointerdown', releaseBoxClickSuppression, true);
  suppressionTimer = setTimeout(releaseBoxClickSuppression, 500);
}

// ---------------------------------------------------------------------------
// NoteBoxHooks impl
// ---------------------------------------------------------------------------

/**
 * Wires a corner handle's pointerdown. Idempotent caller pattern —
 * the handle DOM is created once and this is called once per handle.
 */
export function attachHandleListeners(
  handle: HTMLElement,
  corner: HandleCorner,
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
    const isResize = corner === 'nw' || corner === 'se';
    const kind: DragState['kind'] = isResize
      ? (`resize-${corner}` as 'resize-nw' | 'resize-se')
      : 'drag';
    startInteraction(noteId, kind, e, handle);
  });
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
        setActiveNote(noteId);
      }
      return;
    }
    // Mouse: activate and drag in one gesture. The switch can be
    // refused (active note over the length limit).
    if (getActiveNoteId() !== noteId) {
      setActiveNote(noteId);
      if (getActiveNoteId() !== noteId) {
        return;
      }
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

  const rotation = getKeepRotatedInside()
    ? boundsRotation(note.current.text)
    : null;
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

  // NB: popover opacity is NOT dimmed here. Dimming is deferred to
  // onInteractionMove (first frame past DRAG_THRESHOLD_PX) so a
  // no-movement tap doesn't trigger a 100→25→100% flash that the
  // user perceives as the popover "appearing twice."
}

/**
 * Pointermove handler: recomputes the note's current geometry from
 * the start state + cumulative pointer delta. Clamps to image bounds
 * and respects MIN_BOX_SIZE_IMG / MIN_BOX_SIZE_DISPLAY (device-px).
 */
function onInteractionMove(e: PointerEvent): void {
  if (!dragState || e.pointerId !== dragState.pointerId) {
    return;
  }
  const note = notes.get(dragState.noteId);
  if (!note) {
    return;
  }

  const dx = e.clientX - dragState.startScreenX;
  const dy = e.clientY - dragState.startScreenY;
  if (!dragState.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
    dragState.moved = true;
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
  const rect = dragState.imageRect;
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

  const start = dragState.startState;
  let nx = start.x;
  let ny = start.y;
  let nw = start.w;
  let nh = start.h;

  if (dragState.kind === 'drag') {
    nx = start.x + dxImg;
    ny = start.y + dyImg;
  } else if (dragState.kind === 'resize-se') {
    // The NW corner is the pivot, so the image edge caps the size.
    // Without the cap the box kept growing and the position clamp
    // below pushed it back in: pulling down at the bottom edge grew
    // the box upward. The edge wins over the resize floor too; a box
    // that already reaches past it keeps its size.
    nw = Math.min(
      Math.max(minImg, start.w + dxImg),
      Math.max(start.w, originalWidth - start.x),
    );
    nh = Math.min(
      Math.max(minImg, start.h + dyImg),
      Math.max(start.h, originalHeight - start.y),
    );
  } else if (dragState.kind === 'resize-nw') {
    // NW pivots around the SE corner: the SE-corner image-coord
    // (start.x + start.w, start.y + start.h) stays fixed. The corner
    // stops at the image's top-left edge, as above.
    const seX = start.x + start.w;
    const seY = start.y + start.h;
    nx = Math.max(0, Math.min(start.x + dxImg, seX - minImg));
    ny = Math.max(0, Math.min(start.y + dyImg, seY - minImg));
    nw = seX - nx;
    nh = seY - ny;
  }

  // Clamp position so the box stays inside the original image.
  nx = Math.max(0, Math.min(originalWidth - nw, nx));
  ny = Math.max(0, Math.min(originalHeight - nh, ny));

  let next: Rect = {x: nx, y: ny, w: nw, h: nh};
  if (dragState.rotated) {
    next = keepRotatedInBounds(dragState.kind, start, next, (w, h) =>
      rotatedPositionRange(
        w,
        h,
        dragState!.rotated!.rotation,
        originalWidth,
        originalHeight,
        dragState!.rotated!.pxPerDisplayPx,
      ),
    );
  }

  note.current = {...next, text: note.current.text};
  renderNoteBox(dragState.noteId, rect);
  updatePopoverPosition(rect);
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * A rotated note's next geometry, kept where Danbooru leaves it: a move
 * is clamped into the position range; a resize that would leave it
 * stops short — first across, then down — with its pinned corner where
 * it was. A start that is already outside the range is only clamped
 * (there is no in-bounds size to stop at), and a size too large for
 * any position is left as it is.
 */
export function keepRotatedInBounds(
  kind: DragState['kind'],
  start: Rect,
  next: Rect,
  rangeFor: (w: number, h: number) => PositionRange | null,
): Rect {
  const fits = (g: Rect): boolean => {
    const range = rangeFor(g.w, g.h);
    return range !== null && inPositionRange(g.x, g.y, range);
  };
  const clamped = (g: Rect): Rect => {
    const range = rangeFor(g.w, g.h);
    return range ? {...g, ...clampToPositionRange(g.x, g.y, range)} : g;
  };
  if (kind === 'drag' || fits(next)) {
    return clamped(next);
  }
  if (!fits(start)) {
    return clamped(next);
  }
  const at = (w: number, h: number): Rect =>
    kind === 'resize-se'
      ? {x: start.x, y: start.y, w, h}
      : {x: start.x + start.w - w, y: start.y + start.h - h, w, h};
  const lerp = (a: number, b: number, f: number) => a + (b - a) * f;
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
    armBoxClickSuppression();
  }

  dragState = null;
}
