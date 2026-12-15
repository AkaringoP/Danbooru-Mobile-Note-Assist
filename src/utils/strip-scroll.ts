/**
 * A sideways strip that a mouse can scroll (Layer 1 — utils, Task 7.10).
 *
 * The Embed rows' strips (Text › Font, the Presets slot line) scroll on their own with a finger or a
 * trackpad, but hide their scroll bar, and a mouse wheel turns only
 * up and down: with a mouse they didn't move at all. Here the wheel's
 * up and down scroll the strip sideways, and a press-and-drag with the
 * mouse pulls it along. A drag past `DRAG_THRESHOLD_PX` is a scroll,
 * not a press: the click it ends in is swallowed, so a button the
 * drag began on isn't pressed. Touch and pen are left to the browser.
 */

import {DRAG_THRESHOLD_PX} from '../config';

/** A wheel line (`deltaMode` 1) in px, as browsers scroll it. */
const WHEEL_LINE_PX = 40;
/** How long a finished drag's click may take to arrive. */
const CLICK_GUARD_MS = 500;

/** The class the strip has while a mouse drag scrolls it. */
export const STRIP_DRAGGING_CLASS = 'is-drag-scrolling';

/**
 * Wires `strip` for the mouse wheel and a mouse drag. `onDragStart`
 * runs when a press turns into a drag, for a row that gives a held
 * press a meaning of its own (a Presets slot held asks to delete it).
 */
export function listenForStripScroll(
  strip: HTMLElement,
  onDragStart?: () => void,
): void {
  let swallowClick = false;
  let guardTimer: ReturnType<typeof setTimeout> | null = null;
  const releaseGuard = (): void => {
    swallowClick = false;
    if (guardTimer !== null) {
      clearTimeout(guardTimer);
      guardTimer = null;
    }
  };

  const room = (): number => strip.scrollWidth - strip.clientWidth;

  strip.addEventListener(
    'wheel',
    e => {
      // Ctrl is the browser's zoom (and a trackpad's pinch); a sideways
      // swipe already scrolls the strip by itself.
      if (e.ctrlKey || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) {
        return;
      }
      if (room() <= 0) {
        return;
      }
      const unit =
        e.deltaMode === 1
          ? WHEEL_LINE_PX
          : e.deltaMode === 2
            ? strip.clientWidth
            : 1;
      e.preventDefault();
      strip.scrollLeft = Math.max(
        0,
        Math.min(room(), strip.scrollLeft + e.deltaY * unit),
      );
    },
    {passive: false},
  );

  strip.addEventListener('pointerdown', down => {
    releaseGuard();
    if (down.pointerType !== 'mouse' || down.button !== 0 || room() <= 0) {
      return;
    }
    const startX = down.clientX;
    const startLeft = strip.scrollLeft;
    let dragging = false;

    const move = (e: PointerEvent): void => {
      if (e.pointerId !== down.pointerId) {
        return;
      }
      const dx = e.clientX - startX;
      if (!dragging) {
        if (Math.abs(dx) <= DRAG_THRESHOLD_PX) {
          return;
        }
        dragging = true;
        strip.classList.add(STRIP_DRAGGING_CLASS);
        onDragStart?.();
      }
      strip.scrollLeft = Math.max(0, Math.min(room(), startLeft - dx));
    };
    const end = (e: PointerEvent): void => {
      if (e.pointerId !== down.pointerId) {
        return;
      }
      window.removeEventListener('pointermove', move, true);
      window.removeEventListener('pointerup', end, true);
      window.removeEventListener('pointercancel', end, true);
      if (dragging) {
        strip.classList.remove(STRIP_DRAGGING_CLASS);
        swallowClick = e.type === 'pointerup';
        guardTimer = setTimeout(releaseGuard, CLICK_GUARD_MS);
      }
    };
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', end, true);
    window.addEventListener('pointercancel', end, true);
  });

  strip.addEventListener(
    'click',
    e => {
      if (swallowClick) {
        releaseGuard();
        e.preventDefault();
        e.stopPropagation();
      }
    },
    true,
  );
}
