/**
 * Scroll fade (Layer 4 — interactions; v6.3, Task 7.18).
 *
 * The note popover sits on the image, so it covers what the user
 * scrolls to look at. While the page scrolls under a gesture that
 * began outside it — a finger on the image or the page, the wheel, a
 * mouse on the scroll bar — `body.dmna-page-scrolling` is on and the
 * popover and the style panel are nearly transparent (the styles);
 * they come back when the scrolling stops.
 *
 * Only a gesture starts it: the scroll a browser makes to bring a
 * focused field above the keyboard, or one that starts on the popover
 * itself (its header scrolls the page), leaves the popover as it is.
 * Once started, every scroll keeps it going, so a fling fades until
 * it comes to rest.
 */

const FADE_CLASS = 'dmna-page-scrolling';
const PANELS = '#dmna-popover, #dmna-style-popover';
const SHOWN_PANEL = '#dmna-popover.show';

/** No scroll for this long: it stopped. */
const SETTLE_MS = 160;
/** With the finger still down a pause in the drag is not the end. */
const HELD_SETTLE_MS = 600;
/** How long after a wheel tick or a lifted finger a scroll is its. */
const GESTURE_GRACE_MS = 300;

let bound = false;
let touchOutside = false;
let mouseOutside = false;
let lastOutsideAt = -Infinity;
let fading = false;
let timer: ReturnType<typeof setTimeout> | null = null;

const isOutside = (target: EventTarget | null): boolean =>
  !(target instanceof Element && target.closest(PANELS));

function setFading(on: boolean): void {
  if (fading !== on) {
    fading = on;
    document.body.classList.toggle(FADE_CLASS, on);
  }
}

function settleAfter(ms: number): void {
  if (timer !== null) {
    clearTimeout(timer);
  }
  timer = setTimeout(() => {
    timer = null;
    setFading(false);
  }, ms);
}

function onScroll(): void {
  if (!fading) {
    const byGesture =
      touchOutside ||
      mouseOutside ||
      performance.now() - lastOutsideAt < GESTURE_GRACE_MS;
    if (!byGesture || !document.querySelector(SHOWN_PANEL)) {
      return;
    }
    setFading(true);
  }
  settleAfter(touchOutside ? HELD_SETTLE_MS : SETTLE_MS);
}

function onTouchStart(e: TouchEvent): void {
  // A second finger joins the first: the gesture stays what it was.
  if (e.touches.length === 1) {
    touchOutside = isOutside(e.target);
  }
}

function onTouchEnd(e: TouchEvent): void {
  if (e.touches.length > 0) {
    return;
  }
  if (touchOutside) {
    touchOutside = false;
    lastOutsideAt = performance.now();
  }
  if (fading) {
    settleAfter(SETTLE_MS);
  }
}

function onWheel(e: WheelEvent): void {
  if (isOutside(e.target)) {
    lastOutsideAt = performance.now();
  }
}

function onPointerDown(e: PointerEvent): void {
  if (e.pointerType === 'mouse') {
    mouseOutside = isOutside(e.target);
  }
}

function onPointerUp(e: PointerEvent): void {
  if (e.pointerType === 'mouse' && mouseOutside) {
    mouseOutside = false;
    lastOutsideAt = performance.now();
  }
}

/** Idempotent. Every listener is passive: nothing here stops a scroll. */
export function bindScrollFade(): void {
  if (bound) {
    return;
  }
  bound = true;
  const opts = {capture: true, passive: true} as const;
  window.addEventListener('touchstart', onTouchStart, opts);
  window.addEventListener('touchend', onTouchEnd, opts);
  window.addEventListener('touchcancel', onTouchEnd, opts);
  window.addEventListener('wheel', onWheel, opts);
  window.addEventListener('pointerdown', onPointerDown, opts);
  window.addEventListener('pointerup', onPointerUp, opts);
  window.addEventListener('pointercancel', onPointerUp, opts);
  // Not captured: a scroll inside an element (the note text, a list)
  // doesn't bubble, so only the page's own scrolling arrives.
  window.addEventListener('scroll', onScroll, {passive: true});
  window.visualViewport?.addEventListener('scroll', onScroll, {
    passive: true,
  });
}

/** Test seam. */
export function resetScrollFadeForTest(): void {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  touchOutside = false;
  mouseOutside = false;
  lastOutsideAt = -Infinity;
  fading = false;
  document.body.classList.remove(FADE_CLASS);
}
