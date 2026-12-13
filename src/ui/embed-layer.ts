/**
 * Embed preview layer (Layer 3 — ui, v6.0).
 *
 * In the Embed view each note is drawn the way Danbooru draws an
 * embedded note, in boxes of our own (TASK 3.4, D2). The layer sits
 * inside Danbooru's `.note-container` and the boxes carry the native
 * class names (`note-box embedded`, `note-box-inner-border`), so the
 * site's stylesheet styles them exactly like native notes and the
 * layer follows the image with no per-frame work. `.dmna-embed-box`
 * marks them as ours: the rule that hides native boxes in active mode
 * skips them, and the layer rule undoes the native `hide-notes` and
 * `editing` looks.
 *
 * The layer never gets the `embedded-notes` class — Danbooru appends
 * the boxes of notes it creates to that element. It exists only while
 * the Embed view is up: Danbooru's notes.js toggles classes on every
 * `.note-box` on the page, ours included, so outside the view none of
 * them may be in the document.
 */

import {NoteId, Rect} from '../types';
import {getOriginalHeight, getOriginalWidth} from '../state/image-state';

export const EMBED_LAYER_ID = 'dmna-embed-layer';
export const EMBED_BOX_CLASS = 'dmna-embed-box';

/** Danbooru's `Note.MIN_NOTE_SIZE` (image px). */
const NATIVE_MIN_NOTE_SIZE = 10;

let layerElement: HTMLElement | null = null;
const boxes = new Map<NoteId, HTMLElement>();

/**
 * Puts the layer into `.note-container` (once) and returns it, or null
 * on a page without one.
 */
export function showEmbedLayer(): HTMLElement | null {
  if (layerElement?.isConnected) {
    return layerElement;
  }
  const container = document.querySelector('.note-container');
  if (!container) {
    return null;
  }
  const layer = document.createElement('div');
  layer.id = EMBED_LAYER_ID;
  container.appendChild(layer);
  layerElement = layer;
  boxes.clear();
  return layer;
}

/** Takes the layer and every preview box out of the document. */
export function hideEmbedLayer(): void {
  layerElement?.remove();
  layerElement = null;
  boxes.clear();
}

export function isEmbedLayerShown(): boolean {
  return !!layerElement?.isConnected;
}

export function getPreviewBox(id: NoteId): HTMLElement | null {
  return boxes.get(id) ?? null;
}

/**
 * The preview box of `id`, created at the end of the layer when it has
 * none. Later boxes paint over earlier ones of the same level, as in
 * Danbooru, so callers add them in the page's note order. Null while
 * the layer is not shown.
 */
export function addPreviewBox(id: NoteId): HTMLElement | null {
  const existing = boxes.get(id);
  if (existing) {
    return existing;
  }
  if (!layerElement?.isConnected) {
    return null;
  }
  const box = document.createElement('div');
  box.className = `note-box embedded ${EMBED_BOX_CLASS}`;
  box.dataset.noteId = id;
  const inner = document.createElement('div');
  inner.className = 'note-box-inner-border';
  box.appendChild(inner);
  layerElement.appendChild(box);
  boxes.set(id, box);
  return box;
}

export function removePreviewBox(id: NoteId): void {
  boxes.get(id)?.remove();
  boxes.delete(id);
}

/**
 * The rectangle Danbooru's `place_note` keeps: size clamped to at
 * least `MIN_NOTE_SIZE` and at most the image, position inside the
 * image, everything rounded to whole image px.
 */
export function nativeNoteRect(
  r: Rect,
  postWidth: number,
  postHeight: number,
): Rect {
  const w = Math.round(clamp(r.w, NATIVE_MIN_NOTE_SIZE, postWidth));
  const h = Math.round(clamp(r.h, NATIVE_MIN_NOTE_SIZE, postHeight));
  return {
    x: Math.round(clamp(r.x, 0, postWidth - w)),
    y: Math.round(clamp(r.y, 0, postHeight - h)),
    w,
    h,
  };
}

/**
 * Places a preview box like `place_note`: percentages of the image, so
 * it scales with the image without being touched again. No-op until
 * the image size is known.
 */
export function placePreviewBox(box: HTMLElement, r: Rect): void {
  const postWidth = getOriginalWidth();
  const postHeight = getOriginalHeight();
  if (!postWidth || !postHeight) {
    return;
  }
  const n = nativeNoteRect(r, postWidth, postHeight);
  box.style.top = `${(100 * n.y) / postHeight}%`;
  box.style.left = `${(100 * n.x) / postWidth}%`;
  box.style.width = `${(100 * n.w) / postWidth}%`;
  box.style.height = `${(100 * n.h) / postHeight}%`;
}

/** Danbooru's `clamp`: the low bound wins when the bounds cross. */
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(v, hi));
}
