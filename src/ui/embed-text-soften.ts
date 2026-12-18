/**
 * Embed view: the Soften half of the Text tab's Font row's bottom line
 * (Layer 3 — ui, v6.3, Task 7.16), beside the Mirror buttons.
 *
 * A slider that blurs the note's letters a little, so typed text sits
 * in a picture whose own letters are soft — a small image drawn large
 * shows its pixels, and crisp text over it looks pasted on. The value
 * is in pixels of the original image (0–`SOFTEN_MAX_PX`), so a step
 * matches the softness of the picture's own lines whatever its size;
 * it is written as a `filter: blur()` in `em` on the element the
 * mirror goes on (`patchWholeNoteStyle({soften})`), which grows with
 * the note when Danbooru scales it, and keeps its size on the image
 * when the Size row changes the font size. It blurs the text and its
 * shadow and stroke, never the box's color.
 *
 * The slider previews while it moves and writes once on release, for
 * the note its drag began on (`SlideTracker`); 0 takes the blur out.
 * A note without text has nothing to soften, and a `filter` that is no
 * plain blur in `em` turns the slider off and is kept.
 */

import {getActiveNoteId, notes} from '../state/notes-store';
import {hasNoteText} from '../utils/box-look';
import {patchWholeNoteStyle, readWholeNoteStyle} from '../utils/note-box-attrs';
import {imagePxPerNoteEm, setPreviewWholePatch} from './embed-preview';
import {getEmbedRow} from './popover-tabs';
import {SlideTracker, listenForSlide} from './slider-row';

/** The slider's range and step, in pixels of the original image. */
export const SOFTEN_MAX_PX = 2;
export const SOFTEN_STEP_PX = 0.25;

const NOTE_OFF = 'off';
const NOTE_NO_TEXT = 'no text';
const NOTE_CUSTOM = 'custom filter';

interface RowElements {
  slider: HTMLInputElement;
  note: HTMLElement;
}

let els: RowElements | null = null;
let writeText: ((next: string) => boolean) | null = null;
const slide = new SlideTracker(id => setPreviewWholePatch(id, null));

/**
 * Builds the slider in `parent`. `write` replaces the active note's
 * text as one undo step and returns whether it did.
 */
export function createTextSoftenRow(
  parent: HTMLElement,
  write: (next: string) => boolean,
): void {
  writeText = write;

  const title = document.createElement('div');
  title.className = 'dmna-soften-title';
  const name = document.createElement('span');
  name.textContent = 'Soften';
  const note = document.createElement('span');
  note.className = 'dmna-soften-note';
  title.append(name, note);
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = 'dmna-soften-slider';
  slider.min = '0';
  slider.max = String(SOFTEN_MAX_PX);
  slider.step = String(SOFTEN_STEP_PX);
  slider.value = '0';
  slider.title = 'Soften the letters, in pixels of the image';
  slider.setAttribute('aria-label', 'Soften the letters');
  listenForSlide(slider, {onSlide, onRelease});
  parent.append(title, slider);

  els = {slider, note};
}

/** The active note's softening in image pixels; `undefined`: not one to touch. */
function currentPx(text: string): number | null | undefined {
  const soften = readWholeNoteStyle(text).soften;
  return soften ? soften * imagePxPerNoteEm() : soften;
}

/** Where the slider stands for `px`: its nearest step, at most the end. */
function toSlider(px: number | null): number {
  const steps = Math.round(Math.min(SOFTEN_MAX_PX, px ?? 0) / SOFTEN_STEP_PX);
  return steps * SOFTEN_STEP_PX;
}

function formatPx(px: number): string {
  return `${Math.round(px * 100) / 100} px`;
}

/** Shows the active note's softening. `noteChanged`: another note was bound. */
export function refreshTextSoftenRow(noteChanged = false): void {
  if (noteChanged) {
    slide.cancel();
  }
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!els || !note || getEmbedRow() !== 'font') {
    return;
  }
  const text = note.current.text;
  const noText = !hasNoteText(text);
  const px = currentPx(text);
  const custom = px === undefined;
  els.slider.disabled = note.isDeleted || noText || custom;
  els.slider.value = String(toSlider(px ?? null));
  els.note.textContent = noText
    ? NOTE_NO_TEXT
    : custom
      ? NOTE_CUSTOM
      : px
        ? formatPx(px)
        : NOTE_OFF;
  els.note.classList.toggle('is-warn', !noText && custom);
}

/** The base-em softening the slider stands at; `null` at 0. */
function sliderSoften(): number | null {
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
  setPreviewWholePatch(id, {soften: sliderSoften()});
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
    px === undefined ||
    !hasNoteText(text) ||
    // Back where it started: a value off the slider's steps stays.
    toSlider(px) === Number(els.slider.value)
  ) {
    refreshTextSoftenRow();
    return;
  }
  const next = patchWholeNoteStyle(text, {soften: sliderSoften()});
  if (next === text || !writeText?.(next)) {
    refreshTextSoftenRow();
  }
}

/** The popover closed mid-drag: the image goes back to the text. */
export function cancelTextSoftenMove(): void {
  slide.cancel();
}
