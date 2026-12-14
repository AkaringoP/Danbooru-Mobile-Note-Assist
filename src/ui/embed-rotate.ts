/**
 * Embed view: the Box tab's Rotate row (Layer 3 — ui, v6.0, TASK 3.2,
 * 3.6).
 *
 * A `−1°` · angle · `+1°` stepper and the three flips, then a slider
 * from −180° to 180° in whole degrees, then `Move note to fit` and
 * `Reset` — the same stepper-over-slider as the Size row. The slider's
 * thumb catches every 45° (`listenForSliderSnap`). The angle is the first `rotate()` of
 * the box's transform, the one Danbooru uses (`readRotation`); a value
 * beyond the slider's reach shows in the field with the slider at its
 * end, and one the row can't read (`calc()`) turns the row off and is
 * kept.
 *
 * Like the Corners row, the slider shows on the image only while it
 * moves (`setPreviewPatch`) and writes the text once on release; the
 * buttons and the field write at once. Every write goes through the
 * popover's `write` (one ↶ step). 0° takes the rotation out instead of
 * writing `rotate(0deg)`, which Danbooru treats as a rotation (3.6).
 *
 * An angle is written so that Danbooru leaves the note where it is
 * (Task 6.25): when the turned box would reach past the image's edge
 * (or its right and bottom margin) the note moves in, in the same ↶
 * step; when no place in the image fits it, the angle is refused. The
 * note moves from where it stood before the row first moved it (its
 * home, `homes`), not from where the last angle left it: turning back
 * brings it back, and turning on doesn't walk it across the image.
 * With `Move note to fit` off (Task 6.32) the note stays where it is
 * and any angle goes in; Danbooru, and the preview, then move it in and
 * mark it out of bounds, or show it unturned when it is too large — the
 * row says which under the checkbox.
 *
 * The flips (Task 6.32) mirror the box's look, not its text, which a
 * `scaleX(-1)` would mirror too: the corners swap sides, the angle
 * turns the other way and the text's place in the box swaps ends
 * (`mirrorBoxPatch`). Flipping both ways is a half turn of the shape.
 */

import {
  MSG_FLIP_SAME,
  MSG_FLIP_UNREADABLE,
  MSG_ROTATE_SHOWN_UNTURNED,
  MSG_ROTATE_TOO_LARGE,
  ROTATE_INPUT_MAX,
  ROTATE_SLIDER_MAX,
  ROTATE_SNAP_POINTS,
  ROTATE_SNAP_REACH,
} from '../config';
import {getOriginalHeight, getOriginalWidth} from '../state/image-state';
import {getActiveNoteId, notes} from '../state/notes-store';
import {
  getKeepRotatedInside,
  setKeepRotatedInside,
} from '../state/rotate-bounds';
import {NoteId, NoteState} from '../types';
import {getImageDisplayRect} from '../utils/coords';
import {getImageElement} from '../utils/dom';
import {
  PositionRange,
  boundsRotation,
  clampToPositionRange,
  boundsPxPerDisplayPx,
  rotatedPositionRange,
} from '../utils/embed-geometry';
import {
  MirrorAxis,
  mirrorBoxPatch,
  patchBoxAttrs,
  readRotation,
} from '../utils/note-box-attrs';
import {listenForSliderSnap} from '../utils/slider-snap';
import {setPreviewPatch} from './embed-preview';
import {getEmbedRow} from './popover-tabs';
import {showToast} from './toast';

const MSG_ANGLE_RANGE = `⚠️ Angle must be from −${ROTATE_INPUT_MAX} to ${ROTATE_INPUT_MAX}`;

interface RowElements {
  minus: HTMLButtonElement;
  plus: HTMLButtonElement;
  slider: HTMLInputElement;
  field: HTMLInputElement;
  reset: HTMLButtonElement;
  flips: HTMLButtonElement[];
  keep: HTMLElement;
  keepBox: HTMLInputElement;
  keepNote: HTMLElement;
  custom: HTMLElement;
}

/** Under the checkbox while it is off and Danbooru will step in. */
const NOTE_MOVED = 'Danbooru will move it';
const NOTE_UNTURNED = 'Danbooru won’t turn it';

const SVG_NS = 'http://www.w3.org/2000/svg';
/** Each flip: its name, and its icon's shapes (filled, outlined, axis). */
const FLIPS: ReadonlyArray<{
  axis: MirrorAxis;
  label: string;
  filled: string;
  outlined: string;
  axisLine: string | null;
}> = [
  {
    axis: 'h',
    label: 'Flip left to right',
    filled: '8,4 8,16 2,16',
    outlined: '12,4 12,16 18,16',
    axisLine: 'M10 2V18',
  },
  {
    axis: 'v',
    label: 'Flip top to bottom',
    filled: '4,8 16,8 16,2',
    outlined: '4,12 16,12 16,18',
    axisLine: 'M2 10H18',
  },
  {
    axis: 'both',
    label: 'Flip both ways',
    filled: '2,2 9,2 2,9',
    outlined: '18,18 11,18 18,11',
    axisLine: null,
  },
];

let els: RowElements | null = null;
type Write = (next: string, moveTo?: {x: number; y: number}) => boolean;

let writeText: Write | null = null;
/** The note the slider is moving for (its preview shows the override). */
let movingFor: NoteId | null = null;
let snapSlider: (() => void) | null = null;

interface Point {
  x: number;
  y: number;
}
/**
 * Where a note stood before the row first moved it, and every place
 * the row has put it since (↶ takes it back to one of those). A note
 * found anywhere else was moved by the user: that place is its home
 * from then on. Kept for the page's life, not in drafts.
 */
const homes = new Map<NoteId, {home: Point; placed: Set<string>}>();
const placeKey = (p: Point): string => `${p.x},${p.y}`;

/**
 * Builds the row in `pane`. `write` replaces the active note's text as
 * one undo step, moving the note to `moveTo` in it when given, and
 * returns whether it did.
 */
export function createRotateRow(pane: HTMLElement, write: Write): void {
  writeText = write;

  const line = document.createElement('div');
  line.className = 'dmna-rotate-line';
  const minus = stepButton(-1);
  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = 'dmna-rotate-slider';
  slider.min = String(-ROTATE_SLIDER_MAX);
  slider.max = String(ROTATE_SLIDER_MAX);
  slider.step = '1';
  slider.setAttribute('aria-label', 'Rotation');
  snapSlider = listenForSliderSnap(
    slider,
    ROTATE_SNAP_POINTS,
    ROTATE_SNAP_REACH,
    onRelease,
  );
  slider.addEventListener('input', onSlide);
  slider.addEventListener('change', onRelease);
  const plus = stepButton(1);

  const label = document.createElement('label');
  label.className = 'dmna-rotate-label';
  const field = document.createElement('input');
  field.type = 'number';
  field.className = 'dmna-rotate-field';
  field.step = 'any';
  field.min = String(-ROTATE_INPUT_MAX);
  field.max = String(ROTATE_INPUT_MAX);
  field.autocomplete = 'off';
  field.setAttribute('enterkeyhint', 'done');
  field.setAttribute('aria-label', 'Rotation in degrees');
  field.addEventListener('keydown', e => {
    // e.isComposing: see ruby-popover.ts for the IME-leak rationale.
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      e.stopPropagation();
      field.blur();
    }
  });
  // Not `change`: a browser fires it on blur only after a user edit.
  field.addEventListener('blur', commitField);
  label.appendChild(field);
  const unit = document.createElement('span');
  unit.className = 'dmna-rotate-unit';
  unit.textContent = '°';
  label.appendChild(unit);
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'dmna-rotate-reset';
  reset.textContent = 'Reset';
  reset.title = 'No rotation';
  reset.addEventListener('mousedown', e => e.preventDefault());
  reset.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    writeAngle(null);
  });
  const flips = FLIPS.map(flipButton);
  const flipGroup = document.createElement('div');
  flipGroup.className = 'dmna-rotate-flips';
  flipGroup.append(...flips);
  // Like the Size row: a − · value · + stepper over its slider.
  const stepper = document.createElement('div');
  stepper.className = 'dmna-rotate-stepper';
  stepper.append(minus, label, plus);
  line.append(stepper, flipGroup);
  pane.append(line, slider);

  const keep = document.createElement('label');
  keep.className = 'dmna-rotate-keep';
  keep.title =
    'On: the note moves so its turned box fits the image. Off: it stays, and Danbooru moves it when it shows it';
  const keepBox = document.createElement('input');
  keepBox.type = 'checkbox';
  keepBox.className = 'dmna-rotate-keep-box';
  keepBox.addEventListener('mousedown', e => e.preventDefault());
  keepBox.addEventListener('change', () => {
    setKeepRotatedInside(keepBox.checked);
    refreshRotateRow(false);
  });
  const keepText = document.createElement('span');
  keepText.className = 'dmna-rotate-keep-text';
  const keepNote = document.createElement('span');
  keepNote.className = 'dmna-rotate-keep-note';
  keepNote.hidden = true;
  keepText.append(document.createTextNode('Move note to fit'), keepNote);
  keep.append(keepBox, keepText);

  const custom = document.createElement('div');
  custom.className = 'dmna-rotate-custom';
  custom.textContent = 'Custom rotation — edit it in the text';
  custom.hidden = true;
  const foot = document.createElement('div');
  foot.className = 'dmna-rotate-foot';
  foot.append(keep, custom, reset);
  pane.appendChild(foot);

  els = {
    minus,
    plus,
    slider,
    field,
    reset,
    flips,
    keep,
    keepBox,
    keepNote,
    custom,
  };
}

function flipButton(flip: (typeof FLIPS)[number]): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'dmna-rotate-flip';
  b.dataset.axis = flip.axis;
  b.title = flip.label;
  b.setAttribute('aria-label', flip.label);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  const filled = document.createElementNS(SVG_NS, 'polygon');
  filled.setAttribute('points', flip.filled);
  filled.setAttribute('fill', 'currentColor');
  const outlined = document.createElementNS(SVG_NS, 'polygon');
  outlined.setAttribute('points', flip.outlined);
  outlined.setAttribute('fill', 'none');
  outlined.setAttribute('stroke', 'currentColor');
  outlined.setAttribute('stroke-width', '1.5');
  outlined.setAttribute('stroke-linejoin', 'round');
  svg.append(filled, outlined);
  const axis = document.createElementNS(
    SVG_NS,
    flip.axisLine ? 'path' : 'circle',
  );
  if (flip.axisLine) {
    axis.setAttribute('d', flip.axisLine);
    axis.setAttribute('stroke', 'currentColor');
    axis.setAttribute('stroke-width', '1.2');
    axis.setAttribute('stroke-dasharray', '2 2');
  } else {
    axis.setAttribute('cx', '10');
    axis.setAttribute('cy', '10');
    axis.setAttribute('r', '1.6');
    axis.setAttribute('fill', 'currentColor');
  }
  svg.appendChild(axis);
  b.appendChild(svg);
  b.addEventListener('mousedown', e => e.preventDefault());
  b.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    writeFlip(flip.axis);
  });
  return b;
}

function stepButton(step: -1 | 1): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'dmna-rotate-step';
  b.dataset.step = String(step);
  b.textContent = step < 0 ? '−1°' : '+1°';
  b.setAttribute('aria-label', step < 0 ? 'Rotate 1° left' : 'Rotate 1° right');
  b.addEventListener('mousedown', e => e.preventDefault());
  b.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    const degrees = currentDegrees();
    if (degrees !== null) {
      writeAngle(degrees + step);
    }
  });
  return b;
}

/** Shows the active note's angle. `noteChanged`: another note was bound. */
export function refreshRotateRow(noteChanged: boolean): void {
  if (noteChanged) {
    endMove();
  }
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!els || !note || getEmbedRow() !== 'rotate') {
    return;
  }
  const {declared, degrees} = readRotation(note.current.text);
  const off = note.isDeleted || degrees === null;
  els.custom.hidden = degrees !== null;
  els.keep.hidden = degrees === null;
  els.keepBox.checked = getKeepRotatedInside();
  els.keepBox.disabled = note.isDeleted;
  const left = getKeepRotatedInside() ? null : leftTo(note.current);
  els.keepNote.hidden = left === null;
  els.keepNote.textContent =
    left === 'unturned' ? NOTE_UNTURNED : left === 'moved' ? NOTE_MOVED : '';
  for (const b of els.flips) {
    b.disabled = note.isDeleted;
    // A flip that would leave the box as it is: dimmed, not disabled,
    // so a press can still say why.
    const patch = mirrorBoxPatch(
      note.current.text,
      b.dataset.axis as MirrorAxis,
    );
    const same =
      !note.isDeleted &&
      patch !== null &&
      patchBoxAttrs(note.current.text, patch) === note.current.text;
    b.classList.toggle('is-same', same);
    b.setAttribute('aria-disabled', String(same));
  }
  els.slider.disabled = els.field.disabled = off;
  els.reset.disabled = off || !declared;
  const shown = degrees ?? 0;
  els.minus.disabled = off || shown - 1 < -ROTATE_INPUT_MAX;
  els.plus.disabled = off || shown + 1 > ROTATE_INPUT_MAX;
  els.slider.value = String(clampToSlider(shown));
  els.slider.classList.toggle('is-beyond', Math.abs(shown) > ROTATE_SLIDER_MAX);
  if (noteChanged || document.activeElement !== els.field) {
    els.field.value = degrees === null ? '' : String(degrees);
  }
}

function clampToSlider(degrees: number): number {
  return Math.max(
    -ROTATE_SLIDER_MAX,
    Math.min(ROTATE_SLIDER_MAX, Math.round(degrees)),
  );
}

function currentDegrees(): number | null {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  return note ? readRotation(note.current.text).degrees : null;
}

function onSlide(): void {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!els || !id || !note) {
    return;
  }
  snapSlider?.();
  const value = Number(els.slider.value);
  els.slider.classList.remove('is-beyond');
  els.field.value = String(value);
  movingFor = id;
  // The image shows the note where a release would put it.
  const next = patchBoxAttrs(note.current.text, {rotate: value});
  const to = getKeepRotatedInside() ? targetFor(id, note.current, next) : null;
  setPreviewPatch(id, {rotate: value}, to === 'too-large' ? null : to);
}

function onRelease(): void {
  // A release with no move of its own (the popover closed or moved on
  // mid-drag) writes nothing.
  const slid = movingFor !== null && movingFor === getActiveNoteId();
  endMove();
  if (!els) {
    return;
  }
  if (!slid) {
    refreshRotateRow(false);
    return;
  }
  const value = Number(els.slider.value);
  const degrees = currentDegrees();
  // Back where it started: the angle keeps its decimals.
  if (degrees !== null && clampToSlider(degrees) === value) {
    refreshRotateRow(false);
    return;
  }
  writeAngle(value);
}

/** Applies the typed angle, or puts the note's angle back in the field. */
function commitField(): void {
  if (!els || els.field.disabled) {
    return;
  }
  const typed = els.field.value.trim();
  const value = Number(typed);
  if (typed === '' || !Number.isFinite(value)) {
    refreshRotateRow(false);
    return;
  }
  if (Math.abs(value) > ROTATE_INPUT_MAX) {
    showToast(MSG_ANGLE_RANGE, 'warning');
    refreshRotateRow(false);
    return;
  }
  if (value !== currentDegrees()) {
    writeAngle(value);
  }
  refreshRotateRow(false);
}

/** Sets the active note's angle (`null`: no rotation). */
function writeAngle(degrees: number | null): void {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!id || !note || note.isDeleted || !writeText) {
    return;
  }
  const text = note.current.text;
  const next = patchBoxAttrs(text, {rotate: degrees});
  if (next === text) {
    refreshRotateRow(false);
    return;
  }
  const keepInside = getKeepRotatedInside();
  const tooLarge = fitFor(note.current, next) === 'too-large';
  if (tooLarge && keepInside) {
    showToast(MSG_ROTATE_TOO_LARGE, 'warning');
    refreshRotateRow(false);
    return;
  }
  if (!writeMoved(id, note.current, next, keepInside)) {
    refreshRotateRow(false);
    return;
  }
  if (tooLarge) {
    showToast(MSG_ROTATE_SHOWN_UNTURNED, 'warning');
  }
}

/**
 * Writes `next` and, with `move`, takes the note where its turn needs
 * it (`targetFor`) in the same step. Returns whether it wrote.
 */
function writeMoved(
  id: NoteId,
  state: NoteState,
  next: string,
  move: boolean,
): boolean {
  const home = homeOf(id, state);
  const to = move ? targetFor(id, state, next) : null;
  const moveTo =
    to && to !== 'too-large' && (to.x !== state.x || to.y !== state.y)
      ? to
      : undefined;
  if (!writeText?.(next, moveTo)) {
    return false;
  }
  if (moveTo) {
    const entry = homes.get(id) ?? {
      home,
      placed: new Set([placeKey(home)]),
    };
    entry.placed.add(placeKey(moveTo));
    homes.set(id, entry);
  }
  return true;
}

/** Mirrors the active note's box look (see the file comment). */
function writeFlip(axis: MirrorAxis): void {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!id || !note || note.isDeleted || !writeText) {
    return;
  }
  const text = note.current.text;
  const patch = mirrorBoxPatch(text, axis);
  if (!patch) {
    showToast(MSG_FLIP_UNREADABLE, 'warning');
    return;
  }
  const next = patchBoxAttrs(text, patch);
  if (next === text) {
    showToast(MSG_FLIP_SAME, 'info');
    return;
  }
  // The turned box keeps its size, so it fits where it did; a note that
  // was left outside is moved in like any other turn.
  if (!writeMoved(id, note.current, next, getKeepRotatedInside())) {
    refreshRotateRow(false);
  }
}

/**
 * Where a note may sit once its text is `next`: a range of top lefts,
 * `'too-large'` when no place in the image fits it turned, `'free'`
 * without a rotation, `null` with no image size to go by.
 */
function fitFor(
  state: NoteState,
  next: string,
): PositionRange | 'too-large' | 'free' | null {
  const rotation = boundsRotation(next);
  if (!rotation) {
    return 'free';
  }
  const imageWidth = getOriginalWidth();
  const imageHeight = getOriginalHeight();
  const img = getImageElement();
  const rect = img ? getImageDisplayRect(img) : null;
  if (!imageWidth || !imageHeight || !rect) {
    return null;
  }
  return (
    rotatedPositionRange(
      state.w,
      state.h,
      rotation,
      imageWidth,
      imageHeight,
      boundsPxPerDisplayPx(imageWidth, rect.width),
    ) ?? 'too-large'
  );
}

/** The note's home: see `homes`. Forgets one the note has left. */
function homeOf(id: NoteId, state: NoteState): Point {
  const entry = homes.get(id);
  if (entry?.placed.has(placeKey(state))) {
    return entry.home;
  }
  homes.delete(id);
  return {x: state.x, y: state.y};
}

/**
 * Where the note goes for Danbooru to leave it alone once its text is
 * `next`: the place nearest its home that fits — home itself without a
 * rotation. `'too-large'` when none does, `null` (stay) with no image
 * size to go by.
 */
function targetFor(
  id: NoteId,
  state: NoteState,
  next: string,
): Point | 'too-large' | null {
  const fit = fitFor(state, next);
  if (fit === null || fit === 'too-large') {
    return fit;
  }
  const home = homeOf(id, state);
  return fit === 'free' ? home : clampToPositionRange(home.x, home.y, fit);
}

/**
 * What Danbooru does with the note as it is, left where it is: moves
 * it in (`'moved'`), shows it unturned (`'unturned'`), or nothing.
 */
function leftTo(state: NoteState): 'moved' | 'unturned' | null {
  const fit = fitFor(state, state.text);
  if (fit === 'too-large') {
    return 'unturned';
  }
  if (fit === null || fit === 'free') {
    return null;
  }
  const to = clampToPositionRange(state.x, state.y, fit);
  return to.x === state.x && to.y === state.y ? null : 'moved';
}

/**
 * Drops the slider's override; the preview draws from the text. By the
 * note it was set for: the popover may have closed or moved on since.
 */
function endMove(): void {
  if (movingFor !== null) {
    const id = movingFor;
    movingFor = null;
    setPreviewPatch(id, null);
  }
}

/** Test-only: forget every note's home. */
export function resetRotateHomesForTest(): void {
  homes.clear();
}

/** The popover closed mid-drag: the image goes back to the text. */
export function cancelRotateMove(): void {
  endMove();
}
