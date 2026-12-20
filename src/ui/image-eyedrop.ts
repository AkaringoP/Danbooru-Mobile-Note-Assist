/**
 * The eyedropper's wait for a tap on the image (Layer 3 — ui; v6.6,
 * Task 7.28: taken out of `embed-color` so the style panel's color and
 * stroke pickers share it).
 *
 * `startImageEyedrop` lays a transparent layer over the image
 * (`#dmna-eyedrop-layer`, in `.note-container` at `EYEDROP_LAYER_Z`,
 * above every box and under the popovers) and waits for one tap. The
 * tap reads the image *file*, never the screen: a square around the
 * spot `EYEDROP_POINT_RADIUS_PX` on-screen px wide each way, kept on
 * the image (`readCoverPixels`), whose circle's per-channel median is
 * the color (`readPointColor`; a spot mostly see-through is
 * `CLEAR_SPOT`). The CORS copy of the file is loaded on the press, so a
 * failure is a toast before any tap; it turns only the eyedropper off
 * (`corsImageFailed`).
 *
 * One wait at a time: starting one ends the last. The layer takes the
 * press and the click, so neither the image's handlers nor the
 * pickers' outside-tap listeners (which skip it, `isEyedropTarget`)
 * see them, and its `mousedown` keeps the focus where it is (a picker's
 * HEX field). A tap beside the image keeps waiting.
 */

import {EYEDROP_POINT_RADIUS_PX} from '../config';
import {getOriginalHeight, getOriginalWidth} from '../state/image-state';
import {
  corsImageFailed,
  loadCorsImage,
  readCoverPixels,
} from '../api/image-pixels';
import {readPointColor} from '../utils/cover-color';
import {getImageElement} from '../utils/dom';
import {showToast} from './toast';

export const MSG_EYEDROP_NO_IMAGE =
  "⚠️ Couldn't read the image — use HEX or a swatch";

const LAYER_ID = 'dmna-eyedrop-layer';
const SVG_NS = 'http://www.w3.org/2000/svg';

/** The popover's original-view toggle, as an eyedropper uses it. */
export interface OriginalView {
  isOn(): boolean;
  set(on: boolean): void;
}

export interface EyedropRequest {
  /** The toast shown while it waits. */
  message: string;
  /** Marked `is-on` while it waits and `is-busy` while it reads. */
  button?: HTMLElement | null;
  /**
   * Turned on while it waits (the note isn't drawn, the image shows)
   * and back off after, unless it was on before.
   */
  originalView?: OriginalView | null;
  /** Checked when the read is done: false drops it. */
  stillWanted?(): boolean;
  /**
   * What the tap read: `#rrggbb`, or `CLEAR_SPOT` for a spot mostly
   * see-through. Not called when the wait ends otherwise.
   */
  onColor(color: string): void;
  /** The wait ended, whatever ended it (after `onColor` for a read). */
  onEnd?(): void;
}

let waiting: {
  request: EyedropRequest;
  src: string;
  layer: HTMLElement;
  originalWas: boolean;
} | null = null;
let busy = false;

/** The URL of the file `#image` shows; null when it is not an image. */
export function imageSource(): string | null {
  const img = getImageElement();
  return img instanceof HTMLImageElement
    ? img.currentSrc || img.src || null
    : null;
}

/** Whether there is an image an eyedropper could read. */
export function canEyedropImage(): boolean {
  const src = imageSource();
  return src !== null && !corsImageFailed(src);
}

/** Whether a wait for a tap is on. */
export function isImageEyedropWaiting(): boolean {
  return waiting !== null;
}

/** Whether a tap's read is still on its way. */
export function isImageEyedropBusy(): boolean {
  return busy;
}

/** Whether `target` is the eyedropper's layer (a tap it takes). */
export function isEyedropTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.id === LAYER_ID;
}

/**
 * Waits for a tap on the image. False, with a toast, when the image
 * can't be read; false and silent while a read is on its way.
 */
export function startImageEyedrop(request: EyedropRequest): boolean {
  const src = imageSource();
  const container = document.querySelector('.note-container');
  if (busy || !src) {
    return false;
  }
  endImageEyedrop();
  if (!container || corsImageFailed(src)) {
    showToast(MSG_EYEDROP_NO_IMAGE, 'warning');
    return false;
  }
  const layer = document.createElement('div');
  layer.id = LAYER_ID;
  layer.addEventListener('pointerdown', e => e.stopPropagation());
  layer.addEventListener('mousedown', e => e.preventDefault());
  layer.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    void pickAt(e.clientX, e.clientY);
  });
  container.appendChild(layer);
  const view = request.originalView ?? null;
  waiting = {request, src, layer, originalWas: view?.isOn() ?? false};
  view?.set(true);
  setButton(request.button, 'is-on', true);
  showToast(request.message, 'info');
  void loadCorsImage(src).then(image => {
    if (!image && waiting?.src === src) {
      endImageEyedrop();
      showToast(MSG_EYEDROP_NO_IMAGE, 'warning');
    }
  });
  return true;
}

/**
 * Stops waiting: the layer goes and the original view goes back to
 * what it was. Nothing is read.
 */
export function endImageEyedrop(): void {
  const w = waiting;
  if (!w) {
    return;
  }
  waiting = null;
  w.layer.remove();
  setButton(w.request.button, 'is-on', false);
  if (!w.originalWas) {
    w.request.originalView?.set(false);
  }
  w.request.onEnd?.();
}

async function pickAt(clientX: number, clientY: number): Promise<void> {
  const w = waiting;
  const img = getImageElement();
  const postWidth = getOriginalWidth();
  const postHeight = getOriginalHeight();
  if (!w || !img || !postWidth || !postHeight) {
    return;
  }
  const rect = img.getBoundingClientRect();
  const fx = (clientX - rect.left) / rect.width;
  const fy = (clientY - rect.top) / rect.height;
  if (!(fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1)) {
    return;
  }
  const {request} = w;
  // The end comes after the read, so `onEnd` sees what was written.
  waiting = null;
  w.layer.remove();
  setButton(request.button, 'is-on', false);
  if (!w.originalWas) {
    request.originalView?.set(false);
  }
  const scale = window.visualViewport?.scale || 1;
  const radius = Math.max(
    (EYEDROP_POINT_RADIUS_PX / scale) * (postWidth / rect.width),
    0.5,
  );
  busy = true;
  setButton(request.button, 'is-busy', true);
  const image = await loadCorsImage(w.src);
  busy = false;
  setButton(request.button, 'is-busy', false);
  if (request.stillWanted && !request.stillWanted()) {
    request.onEnd?.();
    return;
  }
  // Kept on the image: off it reads as see-through, which near an edge
  // would make the spot a clear one.
  const sw = Math.min(radius * 2, postWidth);
  const sh = Math.min(radius * 2, postHeight);
  const clamp = (v: number, max: number) => Math.max(0, Math.min(v, max));
  const pixels = image
    ? readCoverPixels(
        image,
        {
          x: clamp(fx * postWidth - sw / 2, postWidth - sw),
          y: clamp(fy * postHeight - sh / 2, postHeight - sh),
          w: sw,
          h: sh,
          angle: 0,
        },
        postWidth,
        postHeight,
      )
    : null;
  const color = pixels ? readPointColor(pixels) : null;
  if (!color) {
    showToast(MSG_EYEDROP_NO_IMAGE, 'warning');
  } else {
    request.onColor(color);
  }
  request.onEnd?.();
}

function setButton(
  button: HTMLElement | null | undefined,
  state: 'is-on' | 'is-busy',
  on: boolean,
): void {
  if (!button) {
    return;
  }
  button.classList.toggle(state, on);
  button.setAttribute(
    state === 'is-on' ? 'aria-pressed' : 'aria-busy',
    String(on),
  );
}

/** A pipette, bulb up and right, drawn upright and turned 45°. */
export function createEyedropIcon(): SVGElement {
  const svg = svgEl('svg', {
    class: 'dmna-eyedrop-icon',
    viewBox: '0 0 24 24',
    width: 22,
    height: 22,
    'aria-hidden': 'true',
    focusable: 'false',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.8,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  const g = svgEl('g', {transform: 'rotate(45 12 12)'});
  g.appendChild(svgEl('path', {d: 'M9.5 7 V4.5 A2.5 2.5 0 0 1 14.5 4.5 V7'}));
  g.appendChild(svgEl('path', {d: 'M7.5 7 H16.5'}));
  g.appendChild(svgEl('path', {d: 'M10.25 7 V16.5 L12 20.5 L13.75 16.5 V7'}));
  svg.appendChild(g);
  return svg;
}

function svgEl(
  tag: string,
  attrs: Record<string, string | number>,
): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}
