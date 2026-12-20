/**
 * Embed view: the Box tab's Color row (Layer 3 — ui, v6.0, TASK 3.2).
 *
 * A chip showing the box color, a HEX field, and a strip of swatches:
 * the color of the cover the note sits on (when there is one), white,
 * black, the colors other notes of the post use (most used first) and
 * Danbooru's default note color, which takes the declaration out — the
 * seventh, the last one shown before the strip is scrolled sideways
 * (v6.3; two rows of seven until then). The Edge slider
 * (`embed-box-edge`) sits under it, or, with the Gradient switch on,
 * the gradient's controls (`embed-box-gradient`, v6.4): the chip, the
 * HEX field, the swatches and the eyedropper then show and change the
 * gradient color picked there, and the default swatch is off (a box
 * without a color has no gradient).
 * There is no transparent choice: Danbooru draws a translucent
 * background as its default color (TASK 1.1).
 *
 * A choice rewrites the note's attribute element (`patchBoxAttrs`)
 * through the popover's `write`, which makes it one ↶ step; the image
 * shows it at once (`embed-preview`). The HEX field takes six digits
 * (`normalizeHex`) on Enter or when it loses the focus; until then only
 * the chip follows the typing.
 *
 * The eyedropper beside the field (point pick, v6.0.1 — Task 7.1):
 * pressing it waits for one tap on the image. Meanwhile the note is
 * shown as the original (the image under it shows), a layer over the
 * image takes the tap (`#dmna-eyedrop-layer`, above the boxes, so a
 * tap inside the note reads the image there), and a toast says so. The
 * tap reads a small circle around the spot from the image file (the
 * CORS copy, loaded on the first press: `loadCorsImage`,
 * `readCoverPixels`, `readPointColor`) and the color goes in like a
 * swatch. A second press, another row or note, Esc and closing the
 * popover end the wait. Without the image only the eyedropper is off.
 *
 * A spot that is mostly see-through (v6.5, Task 7.23) gives the box
 * the page's background (`PAGE_BACKGROUND`): Danbooru draws nothing
 * behind a transparent image, so the page shows there, in each
 * viewer's theme. The HEX field then reads `page` and the chip shows
 * the theme's color; the Edge slider and the Gradient switch are off
 * (NoteSanitizer allows no `var()` in either) and the text takes the
 * page's text color (`patchBoxAttrs`). A swatch or a typed color
 * leaves it, all of that in one ↶ step.
 */

import {
  COLOR_SWATCH_MAX,
  DEFAULT_NOTE_BACKGROUND,
  EYEDROP_POINT_RADIUS_PX,
} from '../config';
import {Note, NoteId} from '../types';
import {getActiveNoteId, notes} from '../state/notes-store';
import {getOriginalHeight, getOriginalWidth} from '../state/image-state';
import {
  corsImageFailed,
  loadCorsImage,
  readCoverPixels,
} from '../api/image-pixels';
import {cssColorToHex, normalizeHex} from '../utils/color';
import {CLEAR_SPOT, readPointColor} from '../utils/cover-color';
import {getImageElement} from '../utils/dom';
import {listenForStripScroll} from '../utils/strip-scroll';
import {
  PAGE_BACKGROUND,
  isPageBackground,
  patchBoxAttrs,
  readBoxSettings,
  readGradient,
} from '../utils/note-box-attrs';
import {gradientStopColor, withStopColor} from './embed-box-gradient';
import {getEmbedRow} from './popover-tabs';
import {showToast} from './toast';

/** The default swatch's place in the strip: the last of the first seven. */
const DEFAULT_SWATCH_AT = 6;

const WHITE = '#ffffff';
const BLACK = '#000000';

const MSG_EYEDROP_TAP = 'Tap a spot to pick its color — note hidden';
const MSG_EYEDROP_NO_IMAGE = "⚠️ Couldn't read the image — use HEX or a swatch";
const MSG_EYEDROP_CLEAR = 'Clear spot — page background, Edge & Gradient off';
const MSG_EYEDROP_CLEAR_CUSTOM =
  '⚠️ Clear spot — take the custom gradient out first';

/** What the HEX field reads for the page's background. */
const PAGE_HEX_LABEL = 'page';
const HEX_TITLE = 'Box color: six hex digits, #RRGGBB';

const SVG_NS = 'http://www.w3.org/2000/svg';

let chip: HTMLElement | null = null;
let hexInput: HTMLInputElement | null = null;
let eyedropButton: HTMLButtonElement | null = null;
let eyedropBusy = false;
let swatchRow: HTMLElement | null = null;
let defaultSwatch: HTMLButtonElement | null = null;
let writeText: ((next: string) => boolean) | null = null;
let originalView: OriginalView | null = null;

/** The popover's original-view toggle, as the eyedropper uses it. */
export interface OriginalView {
  isOn(): boolean;
  set(on: boolean): void;
}

/** The eyedropper waiting for a tap on the image. */
let picking: {
  id: NoteId;
  src: string;
  layer: HTMLElement;
  /** Whether the original view was on before the press. */
  originalWas: boolean;
} | null = null;

/**
 * Builds the row's controls in `pane`. `write` replaces the active
 * note's text as one undo step and returns whether it did.
 */
export function createColorRow(
  pane: HTMLElement,
  write: (next: string) => boolean,
  original: OriginalView,
): void {
  writeText = write;
  originalView = original;

  const line = document.createElement('div');
  line.className = 'dmna-box-color-line';

  const c = document.createElement('span');
  c.className = 'dmna-box-color-chip';
  c.setAttribute('aria-hidden', 'true');
  line.appendChild(c);

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'dmna-box-color-hex';
  input.placeholder = 'Default';
  input.maxLength = 7;
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('autocapitalize', 'none');
  input.setAttribute('enterkeyhint', 'done');
  input.setAttribute('aria-label', 'Box color (hex)');
  input.title = HEX_TITLE;
  input.addEventListener('input', onHexTyped);
  input.addEventListener('keydown', e => {
    // e.isComposing: see ruby-popover.ts for the IME-leak rationale.
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      e.stopPropagation();
      commitHex();
      input.blur();
    }
  });
  // Not `change`: a browser fires it on blur only after a user edit.
  input.addEventListener('blur', commitHex);
  line.appendChild(input);

  const eye = document.createElement('button');
  eye.type = 'button';
  eye.className = 'dmna-box-eyedrop';
  eye.setAttribute('aria-label', 'Eyedropper');
  eye.title = 'Eyedropper: tap a spot on the image to take its color';
  eye.setAttribute('aria-pressed', 'false');
  eye.appendChild(createEyedropIcon());
  // Like a swatch: the tap must not move the focus (and the keyboard).
  eye.addEventListener('mousedown', e => e.preventDefault());
  eye.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (picking) {
      endColorPick();
    } else {
      startColorPick();
    }
  });
  line.appendChild(eye);
  pane.appendChild(line);

  const row = document.createElement('div');
  row.className = 'dmna-box-swatch-row';
  const def = swatchButton(null);
  def.classList.add('dmna-box-swatch-default');
  def.setAttribute('aria-label', 'Default color');
  def.title = "Danbooru's default note color (no box color)";
  row.appendChild(def);
  pane.appendChild(row);
  listenForStripScroll(row);

  chip = c;
  hexInput = input;
  eyedropButton = eye;
  swatchRow = row;
  defaultSwatch = def;
}

/**
 * Shows the active note's color. `noteChanged` also rebuilds the
 * swatches, which depend on the other notes and on where this one is.
 */
export function refreshColorRow(noteChanged: boolean): void {
  if (
    picking &&
    (noteChanged ||
      getEmbedRow() !== 'color' ||
      getActiveNoteId() !== picking.id)
  ) {
    endColorPick();
  }
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (
    !note ||
    !chip ||
    !hexInput ||
    !eyedropButton ||
    !swatchRow ||
    !defaultSwatch
  ) {
    return;
  }
  if (noteChanged) {
    buildSwatches(note);
  }
  const stopColor = gradientStopColor(note.current.text);
  const declared = stopColor ?? boxColor(note.current.text);
  const hex = declared === null ? null : cssColorToHex(declared);
  const page = stopColor === null && isPageBackground(declared ?? undefined);
  showChip(page ? PAGE_BACKGROUND : declared);
  hexInput.value = page ? PAGE_HEX_LABEL : (hex ?? declared ?? '');
  hexInput.title = page
    ? "The page's background, in each viewer's theme — a color leaves it"
    : HEX_TITLE;
  chip.classList.toggle('is-page', page);
  hexInput.classList.remove('is-invalid');
  const disabled = note.isDeleted;
  defaultSwatch.title =
    stopColor === null
      ? "Danbooru's default note color (no box color)"
      : 'Not with a gradient: switch it off for the default color';
  hexInput.disabled = disabled;
  const src = imageSource();
  eyedropButton.disabled = disabled || src === null || corsImageFailed(src);
  for (const b of swatchRow.querySelectorAll<HTMLButtonElement>(
    '.dmna-box-swatch',
  )) {
    const current =
      b === defaultSwatch ? declared === null : b.dataset.color === hex;
    b.classList.toggle('is-current', current);
    b.setAttribute('aria-pressed', String(current));
    b.disabled = disabled || (b === defaultSwatch && stopColor !== null);
  }
}

/** The background color the note's attribute element declares. */
function boxColor(text: string): string | null {
  return readBoxSettings(text).values['background-color'] ?? null;
}

function showChip(color: string | null): void {
  if (!chip) {
    return;
  }
  chip.classList.toggle('is-default', color === null);
  chip.style.setProperty('background-color', color ?? DEFAULT_NOTE_BACKGROUND);
}

function onHexTyped(): void {
  if (!hexInput) {
    return;
  }
  const typed = normalizeHex(hexInput.value);
  hexInput.classList.toggle(
    'is-invalid',
    typed === null && hexInput.value.trim() !== '',
  );
  if (typed !== null) {
    showChip(typed);
  }
}

/** Applies the HEX field's color, or puts the note's color back in it. */
function commitHex(): void {
  if (!hexInput) {
    return;
  }
  const typed = normalizeHex(hexInput.value);
  if (typed === null || !apply(typed.toLowerCase())) {
    refreshColorRow(false);
  }
}

/**
 * Sets the active note's box color (`null`: the default). Returns
 * whether the text changed; a color the note already has, however it
 * is written, changes nothing.
 */
function apply(color: string | null): boolean {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!note || note.isDeleted || !writeText) {
    return false;
  }
  const text = note.current.text;
  const stopColor = gradientStopColor(text);
  if (stopColor !== null) {
    const next = color === null ? null : withStopColor(text, color);
    return next !== null && next !== text && writeText(next);
  }
  const declared = boxColor(text);
  if (
    color === null
      ? declared === null
      : declared !== null && cssColorToHex(declared) === color
  ) {
    return false;
  }
  const next = patchBoxAttrs(text, {backgroundColor: color});
  return next !== text && writeText(next);
}

/** The URL of the file `#image` shows; null when it is not an image. */
function imageSource(): string | null {
  const img = getImageElement();
  return img instanceof HTMLImageElement
    ? img.currentSrc || img.src || null
    : null;
}

/**
 * Waits for a tap on the image (see the module comment). The image is
 * loaded meanwhile, so the tap usually finds it ready.
 */
function startColorPick(): void {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  const src = imageSource();
  const container = document.querySelector('.note-container');
  if (!id || !note || note.isDeleted || !src || eyedropBusy) {
    return;
  }
  if (!container || corsImageFailed(src)) {
    showToast(MSG_EYEDROP_NO_IMAGE, 'warning');
    refreshColorRow(false);
    return;
  }
  // Half-typed hex gives way to the reading instead of becoming an
  // undo step of its own.
  if (hexInput && document.activeElement === hexInput) {
    refreshColorRow(false);
    hexInput.blur();
  }
  const layer = document.createElement('div');
  layer.id = 'dmna-eyedrop-layer';
  // The image's own handlers (create a box, close the note) never see
  // the tap.
  layer.addEventListener('pointerdown', e => e.stopPropagation());
  layer.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    void pickAt(e.clientX, e.clientY);
  });
  container.appendChild(layer);
  picking = {id, src, layer, originalWas: originalView?.isOn() ?? false};
  originalView?.set(true);
  setEyedropOn(true);
  showToast(MSG_EYEDROP_TAP, 'info');
  void loadCorsImage(src).then(image => {
    if (!image && picking?.src === src) {
      endColorPick();
      showToast(MSG_EYEDROP_NO_IMAGE, 'warning');
      refreshColorRow(false);
    }
  });
}

/** Whether the eyedropper waits for a tap on the image. */
export function isPickingColor(): boolean {
  return picking !== null;
}

/**
 * Stops waiting for a tap: the layer goes and the note is drawn again
 * (unless the original view was on before the press).
 */
export function endColorPick(): void {
  const p = picking;
  if (!p) {
    return;
  }
  picking = null;
  p.layer.remove();
  setEyedropOn(false);
  if (!p.originalWas && getActiveNoteId() === p.id) {
    originalView?.set(false);
  }
}

/**
 * The tap: reads a circle `EYEDROP_POINT_RADIUS_PX` on-screen px in
 * radius around the spot from the image file and sets its color. A tap
 * beside the image keeps waiting.
 */
async function pickAt(clientX: number, clientY: number): Promise<void> {
  const p = picking;
  const img = getImageElement();
  const postWidth = getOriginalWidth();
  const postHeight = getOriginalHeight();
  if (!p || !img || !postWidth || !postHeight) {
    return;
  }
  const rect = img.getBoundingClientRect();
  const fx = (clientX - rect.left) / rect.width;
  const fy = (clientY - rect.top) / rect.height;
  if (!(fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1)) {
    return;
  }
  endColorPick();
  const scale = window.visualViewport?.scale || 1;
  const radius = Math.max(
    (EYEDROP_POINT_RADIUS_PX / scale) * (postWidth / rect.width),
    0.5,
  );
  setEyedropBusy(true);
  const image = await loadCorsImage(p.src);
  setEyedropBusy(false);
  if (getActiveNoteId() !== p.id) {
    return;
  }
  // Kept on the image: off it reads as see-through, which near an edge
  // would make the spot a clear one.
  const w = Math.min(radius * 2, postWidth);
  const h = Math.min(radius * 2, postHeight);
  const clamp = (v: number, max: number) => Math.max(0, Math.min(v, max));
  const pixels = image
    ? readCoverPixels(
        image,
        {
          x: clamp(fx * postWidth - w / 2, postWidth - w),
          y: clamp(fy * postHeight - h / 2, postHeight - h),
          w,
          h,
          angle: 0,
        },
        postWidth,
        postHeight,
      )
    : null;
  const color = pixels ? readPointColor(pixels) : null;
  if (!color) {
    // Whichever note is open now, its eyedropper goes off.
    showToast(MSG_EYEDROP_NO_IMAGE, 'warning');
    refreshColorRow(false);
    return;
  }
  if (color === CLEAR_SPOT) {
    applyPageBackground();
    return;
  }
  apply(color);
}

/**
 * Gives the active note's box the page's background (a clear spot):
 * its gradient and soft edge go, and the text takes the page's text
 * color. A gradient written another way can't be taken out here.
 */
function applyPageBackground(): void {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!note || note.isDeleted || !writeText) {
    return;
  }
  const text = note.current.text;
  if (readGradient(text) === undefined) {
    showToast(MSG_EYEDROP_CLEAR_CUSTOM, 'warning');
    refreshColorRow(false);
    return;
  }
  const next = patchBoxAttrs(text, {backgroundColor: PAGE_BACKGROUND});
  if (next !== text) {
    writeText(next);
  }
  showToast(MSG_EYEDROP_CLEAR, 'info');
}

function setEyedropOn(on: boolean): void {
  eyedropButton?.classList.toggle('is-on', on);
  eyedropButton?.setAttribute('aria-pressed', String(on));
}

function setEyedropBusy(busy: boolean): void {
  eyedropBusy = busy;
  eyedropButton?.classList.toggle('is-busy', busy);
  eyedropButton?.setAttribute('aria-busy', String(busy));
}

/**
 * A pipette, bulb up and right, drawn upright and turned 45°.
 */
function createEyedropIcon(): SVGElement {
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

function buildSwatches(note: Note): void {
  if (!swatchRow || !defaultSwatch) {
    return;
  }
  for (const b of [...swatchRow.querySelectorAll('.dmna-box-swatch')]) {
    if (b !== defaultSwatch) {
      b.remove();
    }
  }
  const under = coverColorUnder(note);
  const colors = [
    ...new Set([...(under ? [under] : []), WHITE, BLACK, ...postColors(note)]),
  ].slice(0, COLOR_SWATCH_MAX);
  // The default stays the seventh, the last one shown before the
  // strip is scrolled (v6.3: one line, for the Edge slider under it).
  colors.forEach((color, i) => {
    const b = swatchButton(color);
    if (color === under) {
      b.classList.add('is-under');
      b.title = `${color} — the cover under this note`;
    }
    if (i < DEFAULT_SWATCH_AT) {
      swatchRow!.insertBefore(b, defaultSwatch);
    } else {
      swatchRow!.appendChild(b);
    }
  });
  // More than the strip holds: half of the eighth shows (the styles).
  swatchRow.classList.toggle('has-more', colors.length > DEFAULT_SWATCH_AT);
  swatchRow.scrollLeft = 0;
}

function swatchButton(color: string | null): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'dmna-box-swatch';
  if (color !== null) {
    b.dataset.color = color;
    b.style.setProperty('background-color', color);
    b.setAttribute('aria-label', `Color ${color}`);
    b.title = color;
  }
  // The HEX field keeps the focus through the tap, so the keyboard
  // doesn't drop and move the popover under the finger mid-tap.
  b.addEventListener('mousedown', e => e.preventDefault());
  b.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    apply(color);
    if (hexInput && document.activeElement === hexInput) {
      hexInput.blur();
    }
  });
  return b;
}

/**
 * The opaque colors of the post's other notes, their gradients'
 * second colors among them, most used first.
 */
function postColors(active: Note): string[] {
  const counts = new Map<string, number>();
  for (const note of notes.values()) {
    if (note === active || note.isDeleted) {
      continue;
    }
    const declared = boxColor(note.current.text);
    const second = readGradient(note.current.text)?.to ?? null;
    for (const hex of [
      declared === null ? null : cssColorToHex(declared),
      second,
    ]) {
      if (hex !== null && hex !== WHITE && hex !== BLACK) {
        counts.set(hex, (counts.get(hex) ?? 0) + 1);
      }
    }
  }
  // Stable sort: equal counts keep the order the notes come in.
  return [...counts].sort((a, b) => b[1] - a[1]).map(([hex]) => hex);
}

/**
 * The color of the cover the note sits on: of the other notes with a
 * box color whose rectangle holds this note's center, the smallest.
 */
function coverColorUnder(active: Note): string | null {
  const {x, y, w, h} = active.current;
  const cx = x + w / 2;
  const cy = y + h / 2;
  let best: {area: number; color: string} | null = null;
  for (const note of notes.values()) {
    if (note === active || note.isDeleted) {
      continue;
    }
    const r = note.current;
    if (cx < r.x || cx > r.x + r.w || cy < r.y || cy > r.y + r.h) {
      continue;
    }
    const declared = boxColor(r.text);
    const hex = declared === null ? null : cssColorToHex(declared);
    const area = r.w * r.h;
    if (hex !== null && (best === null || area < best.area)) {
      best = {area, color: hex};
    }
  }
  return best?.color ?? null;
}
