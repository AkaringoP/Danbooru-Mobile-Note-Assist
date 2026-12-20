/**
 * Embed view: the Edge slider under the Box tab's Color swatches
 * (Layer 3 — ui, v6.3, Task 7.17).
 *
 * It softens the box's edge: the box's color fades out past its
 * outline, so a cover over the picture's own text doesn't end in a
 * hard line — most visible on a small image drawn large. The value is
 * in pixels of the original image (0–`EDGE_MAX_PX`), like the Soften
 * slider, and is written as a soft edge element after the box settings
 * element (`utils/note-box-attrs/feather`), in `em` so it grows with
 * the note; its color and corners follow the box from then on. Inside
 * the box nothing changes: what the cover hides stays hidden.
 *
 * The slider previews while it moves (`setPreviewFeather`, drawn on the
 * box at once) and writes once on release for the note its drag began
 * on, one ↶ step; 0 takes the edge out. A box without a color has no
 * edge to give (the slider is off), and an edge element with a shadow
 * of another shape turns it off and is kept.
 */

import {getActiveNoteId, notes} from '../state/notes-store';
import {featherBlock, patchFeather, readFeather} from '../utils/note-box-attrs';
import {imagePxPerNoteEm, setPreviewFeather} from './embed-preview';
import {getEmbedRow} from './popover-tabs';
import {SlideTracker, listenForSlide} from './slider-row';

/** The slider's range and step, in pixels of the original image. */
export const EDGE_MAX_PX = 3;
export const EDGE_STEP_PX = 0.25;

const NOTE_OFF = 'off';
const NOTE_NO_COLOR = 'no box color';
const NOTE_PAGE = 'page background';
const NOTE_CUSTOM = 'custom edge';

interface RowElements {
  slider: HTMLInputElement;
  note: HTMLElement;
}

let els: RowElements | null = null;
let writeText: ((next: string) => boolean) | null = null;
const slide = new SlideTracker(id => setPreviewFeather(id, null));

/**
 * Builds the slider line in `pane`. `write` replaces the active note's
 * text as one undo step and returns whether it did.
 */
export function createBoxEdgeRow(
  pane: HTMLElement,
  write: (next: string) => boolean,
): void {
  writeText = write;

  const line = document.createElement('div');
  line.className = 'dmna-edge-line';
  const title = document.createElement('div');
  title.className = 'dmna-edge-title';
  const name = document.createElement('span');
  name.className = 'dmna-edge-name';
  name.textContent = 'Edge';
  const note = document.createElement('span');
  note.className = 'dmna-edge-note';
  title.append(name, note);
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = 'dmna-edge-slider';
  slider.min = '0';
  slider.max = String(EDGE_MAX_PX);
  slider.step = String(EDGE_STEP_PX);
  slider.value = '0';
  slider.title = "Soften the box's edge, in pixels of the image";
  slider.setAttribute('aria-label', "Soften the box's edge");
  listenForSlide(slider, {onSlide, onRelease});
  line.append(title, slider);
  pane.appendChild(line);

  els = {slider, note};
}

/** The active note's edge in image pixels; `undefined`: not one to touch. */
function currentPx(text: string): number | null | undefined {
  const width = readFeather(text);
  return width ? width * imagePxPerNoteEm() : width;
}

/** Where the slider stands for `px`: its nearest step, at most the end. */
function toSlider(px: number | null): number {
  const steps = Math.round(Math.min(EDGE_MAX_PX, px ?? 0) / EDGE_STEP_PX);
  return steps * EDGE_STEP_PX;
}

function formatPx(px: number): string {
  return `${Math.round(px * 100) / 100} px`;
}

/** Shows the active note's edge. `noteChanged`: another note was bound. */
export function refreshBoxEdgeRow(noteChanged = false): void {
  if (noteChanged) {
    slide.cancel();
  }
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!els || !note || getEmbedRow() !== 'color') {
    return;
  }
  const text = note.current.text;
  const block = featherBlock(text);
  const px = currentPx(text);
  els.slider.disabled = note.isDeleted || block !== null;
  els.slider.value = String(toSlider(px ?? null));
  els.note.textContent =
    block === 'custom'
      ? NOTE_CUSTOM
      : block === 'page'
        ? NOTE_PAGE
        : block
          ? NOTE_NO_COLOR
          : px
            ? formatPx(px)
            : NOTE_OFF;
  els.note.classList.toggle('is-warn', block === 'custom');
  // The note is one short line; the reason in full is the tooltip.
  els.note.title =
    block === 'custom'
      ? 'An edge written another way — edit it in the text'
      : block === 'page'
        ? 'Not with the page background: pick a box color first'
        : block
          ? 'Pick a box color first: the edge takes it'
          : '';
}

/** The `em` width the slider stands at; `null` at 0. */
function sliderWidth(): number | null {
  const px = Number(els?.slider.value ?? 0);
  return px > 0 ? px / imagePxPerNoteEm() : null;
}

function onSlide(): void {
  const id = getActiveNoteId();
  if (!els || !id) {
    return;
  }
  slide.moved(id);
  const px = Number(els.slider.value);
  els.note.textContent = px ? formatPx(px) : NOTE_OFF;
  setPreviewFeather(id, sliderWidth() ?? 0);
}

function onRelease(cancelled = false): void {
  // A release with no move of its own (the popover closed or moved on
  // mid-drag) writes nothing; nor does a drag the browser took over.
  const slid = slide.end() === true;
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!els || !note || note.isDeleted) {
    return;
  }
  const text = note.current.text;
  const px = currentPx(text);
  if (
    !slid ||
    cancelled ||
    featherBlock(text) !== null ||
    // Back where it started: a value off the slider's steps stays.
    toSlider(px ?? null) === Number(els.slider.value)
  ) {
    refreshBoxEdgeRow();
    return;
  }
  const next = patchFeather(text, sliderWidth());
  if (next === text || !writeText?.(next)) {
    refreshBoxEdgeRow();
  }
}

/** The popover closed mid-drag: the image goes back to the text. */
export function cancelBoxEdgeMove(): void {
  slide.cancel();
}
