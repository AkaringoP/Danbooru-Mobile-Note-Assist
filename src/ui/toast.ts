/**
 * Toast singleton — bottom-of-viewport status flashes.
 *
 * Layer 3 (ui). Module-private state owns:
 *   - the lazily-created `<div id="dmna-toast">` element + its
 *     `.dmna-toast-msg` / `.dmna-toast-actions` sub-elements
 *   - the auto-dismiss `setTimeout` handle
 *   - the per-type duration / className presets (`TOAST_PRESETS`)
 *
 * Public surface:
 *   - `showToast(msg, type, err?)` — display + auto-hide
 *   - `showToastWithActions(msg, actions)` — display with two-button
 *     prompt and no auto-dismiss (v4.1, restore-draft prompt). Click
 *     on a button invokes its callback and dismisses the toast.
 *   A tap on a plain toast closes it (not on the prompt, which waits
 *   for an answer).
 *   - `updateToastPosition()` — re-pin to the bottom-center of the
 *     current visualViewport, or the top-center while a popover is in
 *     the way (called inside show*, and by the viewport-update
 *     orchestrator in main.ts)
 *
 * Position update was originally part of v3.1.1's monolithic
 * `updateVisualViewportPositions`; Task 1.4 split that into per-ui-
 * module helpers so utils/visual-viewport stays pure (Z5).
 */

import {SCRIPT_NAME, TOAST_MARGIN} from '../config';
import {ToastLevel} from '../types';

export type {ToastLevel};

/**
 * One button in a `showToastWithActions` prompt. `primary` adds the
 * `.is-primary` class for a recommended-choice visual emphasis;
 * leave it unset / false for the secondary option. Callback runs
 * after the toast is dismissed so DOM cleanup doesn't race with
 * downstream state changes (e.g. a Restore handler that opens the
 * popover).
 */
export interface ToastAction {
  label: string;
  onClick: () => void;
  primary?: boolean;
}

/**
 * Per-type presets. Nothing is up for less than 4 s (the low end of
 * what Material and Spectrum ask of a message that leaves by itself);
 * `error` lingers longer. A tap closes a toast sooner.
 */
const TOAST_PRESETS: Record<ToastLevel, {className: string; duration: number}> =
  {
    info: {className: '', duration: 4000},
    success: {className: 'dmna-toast-success', duration: 4000},
    warning: {className: 'dmna-toast-warning', duration: 4000},
    error: {className: 'dmna-toast-error', duration: 4500},
  };

const READ_BASE_MS = 1000;
const READ_MS_PER_CHAR = 60;
const MAX_DURATION_MS = 8000;

/**
 * How long a toast stays: its level's time, or longer when the text
 * takes longer than that to read.
 */
export function toastDuration(msg: string, type: ToastLevel): number {
  const preset = TOAST_PRESETS[type] || TOAST_PRESETS.info;
  const readTime = READ_BASE_MS + READ_MS_PER_CHAR * [...msg].length;
  return Math.min(MAX_DURATION_MS, Math.max(preset.duration, readTime));
}

/** A vertical span of the visual viewport, in on-screen px. */
interface Span {
  top: number;
  bottom: number;
}

const OBSTACLE_GAP = 8;

/**
 * Bottom of the viewport, unless something the user is working in
 * (the note popover) is there and the top is free. With the keyboard
 * up the popover's buttons sit right where the toast would land.
 */
export function pickToastSide(layout: {
  viewportHeight: number;
  toastHeight: number;
  margin: number;
  obstacles: Span[];
}): 'bottom' | 'top' {
  const {viewportHeight, toastHeight, margin, obstacles} = layout;
  const blocked = (band: Span): boolean =>
    obstacles.some(
      o =>
        o.top < band.bottom + OBSTACLE_GAP &&
        o.bottom > band.top - OBSTACLE_GAP,
    );
  const bottom = {
    top: viewportHeight - margin - toastHeight,
    bottom: viewportHeight - margin,
  };
  if (!blocked(bottom)) {
    return 'bottom';
  }
  return blocked({top: margin, bottom: margin + toastHeight})
    ? 'bottom'
    : 'top';
}

// Looked up by id, not imported: the popover imports this module.
const OBSTACLE_SELECTOR = '#dmna-popover.show, #dmna-style-popover.show';

let toastElement: HTMLElement | null = null;
let toastMsgElement: HTMLElement | null = null;
let toastActionsElement: HTMLElement | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
/** Counts toasts shown, so a prompt can tell whether it is still up. */
let toastSerial = 0;

/**
 * Lazily builds the toast container + its two sub-elements. The
 * `.dmna-toast-msg` div carries the text; `.dmna-toast-actions` is
 * the (optionally populated) button row that `showToastWithActions`
 * fills. CSS hides the actions row by default (`display: none`) and
 * the `.has-actions` modifier on `#dmna-toast` reveals it.
 */
function ensureToastDOM(): void {
  if (toastElement) {
    return;
  }
  toastElement = document.createElement('div');
  toastElement.id = 'dmna-toast';
  toastMsgElement = document.createElement('div');
  toastMsgElement.className = 'dmna-toast-msg';
  toastActionsElement = document.createElement('div');
  toastActionsElement.className = 'dmna-toast-actions';
  toastElement.appendChild(toastMsgElement);
  toastElement.appendChild(toastActionsElement);
  document.body.appendChild(toastElement);
  listenForToastTap(toastElement);
}

/** A toast that a tap closes: up, and not the prompt with buttons. */
function isOnPlainToast(target: EventTarget | null): boolean {
  return (
    !!toastElement &&
    toastElement.classList.contains('show') &&
    !toastElement.classList.contains('has-actions') &&
    target instanceof Node &&
    toastElement.contains(target)
  );
}

/**
 * A tap on a toast closes it and does nothing else. It is caught at
 * the window, ahead of the document-level outside-tap listeners (arc
 * menu, note chooser, pickers), which would take it for a tap outside
 * them. The pointerdown is let through: nothing acts on it alone, and
 * the leave prompt reads it as "stayed". A pointerup is held back only
 * when its press began on the toast, so a drag that merely ends over
 * the toast still ends.
 */
function listenForToastTap(el: HTMLElement): void {
  let pressedOnToast = false;
  window.addEventListener(
    'pointerdown',
    e => {
      pressedOnToast = isOnPlainToast(e.target);
    },
    true,
  );
  window.addEventListener(
    'pointerup',
    e => {
      if (pressedOnToast && isOnPlainToast(e.target)) {
        e.stopPropagation();
      }
      pressedOnToast = false;
    },
    true,
  );
  window.addEventListener(
    'click',
    e => {
      if (isOnPlainToast(e.target)) {
        e.stopPropagation();
        hideToast();
      }
    },
    true,
  );
  // Keep the focus (and the keyboard) in the note's text field.
  el.addEventListener('mousedown', e => {
    if (isOnPlainToast(e.target)) {
      e.preventDefault();
    }
  });
}

/**
 * Displays a toast message. A new call cancels the previous timer and
 * replaces the text + class — no queueing.
 *
 * Error/warning toasts also log to the browser console (with the
 * optional `err` object passed to preserve the stack trace) so the
 * actionable diagnostic isn't lost when the user misses the on-screen
 * flash.
 */
export function showToast(
  msg: string,
  type: ToastLevel = 'info',
  err?: unknown,
): void {
  const preset = TOAST_PRESETS[type] || TOAST_PRESETS.info;
  ensureToastDOM();
  toastSerial++;
  setLiveRegion(type === 'error');
  toastMsgElement!.textContent = msg;
  // Clear any previously-rendered action buttons from a prior
  // showToastWithActions call (their listeners go with the nodes).
  toastActionsElement!.textContent = '';
  // Restart the fade-in transition. Without this reset, calling
  // showToast while a previous toast is still on screen would just
  // replace the text with no visual change — the user can't tell a
  // new event fired. Clearing the class first + forcing a reflow
  // makes the next class assignment re-trigger the opacity / visibility
  // transitions, so every showToast call produces a visible "flash."
  toastElement!.className = '';
  void toastElement!.offsetWidth;
  toastElement!.className = `show ${preset.className}`.trim();
  // After the text is in: the side depends on the toast's height.
  updateToastPosition();
  if (toastTimer) {
    clearTimeout(toastTimer);
  }
  toastTimer = setTimeout(
    () => {
      if (toastElement) {
        toastElement.className = '';
      }
    },
    toastDuration(msg, type),
  );

  if (type === 'error' || type === 'warning') {
    const logFn = type === 'error' ? console.error : console.warn;
    const tag = `[${SCRIPT_NAME}]`;
    if (err !== undefined) {
      logFn(tag, msg, err);
    } else {
      logFn(tag, msg);
    }
  }
}

/**
 * Displays a toast with one or more action buttons (typically two —
 * primary + secondary). Auto-dismiss is disabled; the toast stays
 * up until the user chooses, at which point the matching callback
 * runs and the toast hides.
 *
 * Use case (v4.1): the force-quit restore prompt — "Saved draft
 * found. Restore?" with [Restore] / [Discard] buttons. The error
 * modal handles confirm-time send failures via its own dedicated
 * DOM (confirm/batch.ts); toast-with-actions is the lighter
 * affordance for boot-time prompts.
 *
 * Empty `actions` array would orphan the toast (no path to dismiss);
 * caller is expected to pass at least one action.
 *
 * Returns a function that takes this prompt down unanswered, and does
 * nothing once another toast has replaced it.
 */
export function showToastWithActions(
  msg: string,
  actions: ToastAction[],
): () => void {
  ensureToastDOM();
  const serial = ++toastSerial;
  setLiveRegion(false);
  toastMsgElement!.textContent = msg;
  toastActionsElement!.textContent = '';
  for (const action of actions) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `dmna-toast-btn${action.primary ? ' is-primary' : ''}`;
    btn.textContent = action.label;
    btn.addEventListener('click', () => {
      hideToast();
      action.onClick();
    });
    toastActionsElement!.appendChild(btn);
  }
  toastElement!.className = '';
  void toastElement!.offsetWidth;
  toastElement!.className = 'show has-actions';
  updateToastPosition();
  // No auto-dismiss — wait for a button press. Cancel any timer
  // left over from a prior `showToast` call.
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
  return () => {
    if (serial === toastSerial) {
      hideToast();
    }
  };
}

/**
 * Hides the toast and clears any pending auto-dismiss timer.
 * Module-internal — `showToastWithActions` button callbacks invoke
 * it before running the action callback.
 */
function hideToast(): void {
  if (toastElement) {
    toastElement.className = '';
  }
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
}

/** Errors interrupt a screen reader; everything else waits its turn. */
function setLiveRegion(urgent: boolean): void {
  toastElement!.setAttribute('role', urgent ? 'alert' : 'status');
  toastElement!.setAttribute('aria-live', urgent ? 'assertive' : 'polite');
}

/** Where the open popovers are, top to bottom, in on-screen px. */
function obstacleSpans(scale: number, offsetTop: number): Span[] {
  return Array.from(document.querySelectorAll(OBSTACLE_SELECTOR)).map(el => {
    const r = el.getBoundingClientRect();
    return {
      top: (r.top - offsetTop) * scale,
      bottom: (r.bottom - offsetTop) * scale,
    };
  });
}

/**
 * Re-pins the toast to the bottom-center of the current visualViewport
 * (or of the window when the API is unavailable), or to the top-center
 * when a popover is in the way. Counter-scaled by
 * `1 / visualViewport.scale` so the on-screen footprint stays constant
 * under pinch zoom — same trick the floating button uses. A hidden
 * toast is left alone: `show*` positions it once its text is in.
 */
export function updateToastPosition(): void {
  if (!toastElement || !toastElement.classList.contains('show')) {
    return;
  }
  const vv = window.visualViewport;
  const scale = vv ? vv.scale : 1;
  const invScale = 1 / scale;
  const left = vv ? vv.pageLeft : window.pageXOffset;
  const top = vv ? vv.pageTop : window.pageYOffset;
  const width = vv ? vv.width : window.innerWidth;
  const height = vv ? vv.height : window.innerHeight;
  const side = pickToastSide({
    viewportHeight: height * scale,
    toastHeight: toastElement.offsetHeight,
    margin: TOAST_MARGIN,
    obstacles: obstacleSpans(scale, vv ? vv.offsetTop : 0),
  });
  const tx = left + width / 2;
  const ty =
    side === 'top'
      ? top + TOAST_MARGIN * invScale
      : top + height - TOAST_MARGIN * invScale;
  toastElement.style.transform =
    `translate(${tx}px, ${ty}px) scale(${invScale}) ` +
    `translate(-50%, ${side === 'top' ? '0' : '-100%'})`;
}
