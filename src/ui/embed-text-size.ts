/**
 * Embed view: the Text tab's Size & align row (Layer 3 — ui, v6.0,
 * TASK 3.2, D20, D23–D25).
 *
 * Left, the font size: `−` · the size in % · `+`, a slider from 50 to
 * 300% under it (its thumb catches at 100, 150 and 200%), then the line alignment (Left · Center · Right) and
 * `No wrap`. Right, a 3 × 3 grid that puts the text in the box.
 *
 * The font size acts on the textarea's selection when one can be
 * styled (the label says so), through the style popover's span path:
 * that changes the HTML, so it shows once the server has answered, and
 * the slider writes only on release. Without one it is the size of the
 * whole note (`readWholeNoteStyle().fontPercent`, the size the text is
 * shown at), written to the `div` that holds all of it: like Corners
 * and Rotate, the slider shows on the image while it moves
 * (`setPreviewWholePatch`) and writes once on release. Alignment and
 * `No wrap` are also whole-note values on that `div`; the grid writes
 * `justify-content` / `align-items` on the attribute element. Each of
 * those is one ↶ step through the popover's `write` and shows on the
 * image at once. Center, 100% and wrapping take the declaration out:
 * they are Danbooru's defaults.
 */

import {
  FONT_INPUT_MAX,
  FONT_INPUT_MIN,
  FONT_SLIDER_MAX,
  FONT_SLIDER_MIN,
  FONT_SLIDER_STEP,
  FONT_SNAP_POINTS,
  FONT_SNAP_REACH,
} from '../config';
import {NoteId} from '../types';
import {getActiveNoteId, notes} from '../state/notes-store';
import {
  BoxPlace,
  boxPositionPatch,
  fontSizePercent,
  patchBoxAttrs,
  patchWholeNoteStyle,
  readBoxPosition,
  readWholeNoteStyle,
} from '../utils/note-box-attrs';
import {hasNoteText} from '../utils/box-look';
import {stylableRange} from '../utils/note-markup';
import {listenForSliderSnap} from '../utils/slider-snap';
import {setPreviewWholePatch} from './embed-preview';
import {getEmbedRow} from './popover-tabs';
import {
  applySpanStyle,
  getActiveStyleSnapshot,
  removeSpanStyle,
  snapToStylableSelection,
} from './style-popover';

type Align = 'left' | 'center' | 'right';
const ALIGNS: readonly Align[] = ['left', 'center', 'right'];
const SVG_NS = 'http://www.w3.org/2000/svg';

interface RowElements {
  target: HTMLElement;
  minus: HTMLButtonElement;
  plus: HTMLButtonElement;
  field: HTMLInputElement;
  slider: HTMLInputElement;
  aligns: Map<Align, HTMLButtonElement>;
  nowrap: HTMLButtonElement;
  cells: HTMLButtonElement[];
}

let els: RowElements | null = null;
let writeText: ((next: string) => boolean) | null = null;
let readInput: (() => HTMLTextAreaElement | null) | null = null;
/** The note the slider is moving for (its preview shows the override). */
let movingFor: NoteId | null = null;
let snapSlider: (() => void) | null = null;
/** The note the slider last moved for, previewed or not. */
let slidFor: NoteId | null = null;

/**
 * Builds the row in `pane`. `write` replaces the active note's text as
 * one undo step and returns whether it did; `input` is the popover's
 * textarea, whose selection the font size may act on.
 */
export function createTextSizeRow(
  pane: HTMLElement,
  write: (next: string) => boolean,
  input: () => HTMLTextAreaElement | null,
): void {
  writeText = write;
  readInput = input;

  const left = div('dmna-size-left');
  const head = div('dmna-size-head');
  const title = document.createElement('span');
  title.className = 'dmna-size-title';
  title.textContent = 'Font size';
  const target = document.createElement('span');
  target.className = 'dmna-size-target';
  target.textContent = 'Selection';
  target.hidden = true;
  head.append(title, target);

  const line = div('dmna-size-line');
  const minus = button('dmna-size-step', '−', 'Font size 1% smaller');
  minus.dataset.step = '-1';
  const plus = button('dmna-size-step', '+', 'Font size 1% larger');
  plus.dataset.step = '1';
  for (const b of [minus, plus]) {
    onTap(b, () => stepSize(Number(b.dataset.step)));
  }
  const label = document.createElement('label');
  label.className = 'dmna-size-value';
  const field = document.createElement('input');
  field.type = 'number';
  field.className = 'dmna-size-field';
  field.step = '1';
  field.min = String(FONT_INPUT_MIN);
  field.max = String(FONT_INPUT_MAX);
  field.autocomplete = 'off';
  field.setAttribute('enterkeyhint', 'done');
  field.setAttribute('aria-label', 'Font size in percent');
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
  const unit = document.createElement('span');
  unit.className = 'dmna-size-unit';
  unit.textContent = '%';
  label.append(field, unit);
  line.append(minus, label, plus);

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = 'dmna-size-slider';
  slider.min = String(FONT_SLIDER_MIN);
  slider.max = String(FONT_SLIDER_MAX);
  slider.step = String(FONT_SLIDER_STEP);
  slider.setAttribute('aria-label', 'Font size');
  snapSlider = listenForSliderSnap(
    slider,
    FONT_SNAP_POINTS,
    FONT_SNAP_REACH,
    onRelease,
  );
  slider.addEventListener('input', onSlide);
  slider.addEventListener('change', () => onRelease());

  const alignLine = div('dmna-align-line');
  const aligns = new Map<Align, HTMLButtonElement>();
  for (const align of ALIGNS) {
    const name = align[0].toUpperCase() + align.slice(1);
    const b = button('dmna-align-btn', '', `Align lines: ${name}`);
    b.dataset.align = align;
    b.appendChild(alignIcon(align));
    onTap(b, () => writeAlign(align));
    aligns.set(align, b);
    alignLine.appendChild(b);
  }
  const nowrap = button(
    'dmna-nowrap-btn',
    '',
    'No wrap — keep each line on one line',
  );
  nowrap.appendChild(nowrapIcon());
  onTap(nowrap, toggleNowrap);
  alignLine.appendChild(nowrap);
  left.append(head, line, slider, alignLine);

  const right = div('dmna-size-right');
  const posTitle = div('dmna-pos-title');
  posTitle.textContent = 'Position';
  const grid = div('dmna-pos-grid');
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', 'Position in the box');
  const cells: HTMLButtonElement[] = [];
  const names = [
    ['top', 'middle', 'bottom'],
    ['left', 'center', 'right'],
  ];
  for (let v = 0; v < 3; v++) {
    for (let h = 0; h < 3; h++) {
      const place =
        h === 1 && v === 1 ? 'center' : `${names[0][v]} ${names[1][h]}`;
      const b = button('dmna-pos-cell', '', `Position: ${place}`);
      b.dataset.h = String(h);
      b.dataset.v = String(v);
      b.appendChild(document.createElement('span')).className = 'dmna-pos-dot';
      onTap(b, () => writePosition(h as BoxPlace, v as BoxPlace));
      cells.push(b);
      grid.appendChild(b);
    }
  }
  right.append(posTitle, grid);
  pane.append(left, right);

  els = {target, minus, plus, field, slider, aligns, nowrap, cells};
}

function div(className: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  return el;
}

function button(
  className: string,
  text: string,
  label: string,
): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.textContent = text;
  b.title = label;
  b.setAttribute('aria-label', label);
  return b;
}

/** A tap that keeps the focus where it is (the keyboard stays as it is). */
function onTap(b: HTMLButtonElement, action: () => void): void {
  b.addEventListener('mousedown', e => e.preventDefault());
  b.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    action();
  });
}

function svg(): SVGSVGElement {
  const icon = document.createElementNS(SVG_NS, 'svg');
  icon.setAttribute('viewBox', '0 0 18 14');
  icon.setAttribute('width', '18');
  icon.setAttribute('height', '14');
  icon.setAttribute('aria-hidden', 'true');
  return icon;
}

function line(icon: SVGSVGElement, x1: number, y: number, x2: number): void {
  const l = document.createElementNS(SVG_NS, 'line');
  l.setAttribute('x1', String(x1));
  l.setAttribute('y1', String(y));
  l.setAttribute('x2', String(x2));
  l.setAttribute('y2', String(y));
  icon.appendChild(l);
}

/** Four lines of text, of two lengths, lined up like `align`. */
function alignIcon(align: Align): SVGSVGElement {
  const icon = svg();
  [18, 11, 18, 11].forEach((w, i) => {
    const x = align === 'left' ? 0 : align === 'right' ? 18 - w : (18 - w) / 2;
    line(icon, x, 1 + i * 4, x + w);
  });
  return icon;
}

/** A line running out of both sides of a box, arrows at its ends. */
function nowrapIcon(): SVGSVGElement {
  const icon = svg();
  for (const x of [5, 13]) {
    const side = document.createElementNS(SVG_NS, 'line');
    side.setAttribute('x1', String(x));
    side.setAttribute('y1', '2');
    side.setAttribute('x2', String(x));
    side.setAttribute('y2', '12');
    side.setAttribute('class', 'dmna-nowrap-side');
    icon.appendChild(side);
  }
  line(icon, 1, 7, 17);
  for (const points of ['3.5,4 1,7 3.5,10', '14.5,4 17,7 14.5,10']) {
    const head = document.createElementNS(SVG_NS, 'polyline');
    head.setAttribute('points', points);
    icon.appendChild(head);
  }
  return icon;
}

/** What the font size acts on: the selection when it can be styled. */
function selectionIsTarget(): boolean {
  const ta = readInput?.();
  return (
    !!ta &&
    ta.selectionStart !== ta.selectionEnd &&
    stylableRange(ta.value, ta.selectionStart, ta.selectionEnd) !== null
  );
}

/** The size of the target in %, `null` when it can't be worked out. */
function currentSize(text: string, selection: boolean): number | null {
  if (!selection) {
    return readWholeNoteStyle(text).fontPercent;
  }
  const declared = getActiveStyleSnapshot().spanProps.get('font-size');
  return declared === undefined ? 100 : fontSizePercent(declared);
}

/** Shows the active note's values. `noteChanged`: another note was bound. */
export function refreshTextSizeRow(noteChanged: boolean): void {
  if (noteChanged) {
    endMove();
  }
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!els || !note || getEmbedRow() !== 'size') {
    return;
  }
  const text = note.current.text;
  const off = note.isDeleted;
  const selection = !off && selectionIsTarget();
  // The whole-note settings go on a div around the text: a note with
  // none (a cover) would get an empty div, and the text written later
  // would land outside it.
  const wholeOff = off || !hasNoteText(text);
  const sizeOff = selection ? off : wholeOff;
  els.target.hidden = !selection;
  const size = currentSize(text, selection);
  els.slider.disabled = els.field.disabled = sizeOff;
  els.minus.disabled =
    sizeOff || size === null || Math.round(size) - 1 < FONT_INPUT_MIN;
  els.plus.disabled =
    sizeOff || size === null || Math.round(size) + 1 > FONT_INPUT_MAX;
  els.slider.value = String(toSlider(size ?? 100));
  els.slider.classList.toggle(
    'is-beyond',
    size !== null && (size < FONT_SLIDER_MIN || size > FONT_SLIDER_MAX),
  );
  if (noteChanged || document.activeElement !== els.field) {
    els.field.value = size === null ? '' : String(Math.round(size));
  }

  const whole = readWholeNoteStyle(text);
  const align = whole.textAlign ?? 'center';
  for (const [a, b] of els.aligns) {
    setPressed(b, a === align);
    b.disabled = wholeOff;
  }
  setPressed(els.nowrap, whole.whiteSpace === 'nowrap');
  els.nowrap.disabled = wholeOff;

  const {h, v} = readBoxPosition(text);
  for (const cell of els.cells) {
    setPressed(
      cell,
      Number(cell.dataset.h) === h && Number(cell.dataset.v) === v,
    );
    cell.disabled = off;
  }
}

function setPressed(b: HTMLButtonElement, on: boolean): void {
  b.classList.toggle('is-on', on);
  b.setAttribute('aria-pressed', String(on));
}

/** The slider's nearest step to `percent`, within its ends. */
function toSlider(percent: number): number {
  const stepped = Math.round(percent / FONT_SLIDER_STEP) * FONT_SLIDER_STEP;
  return Math.max(FONT_SLIDER_MIN, Math.min(FONT_SLIDER_MAX, stepped));
}

function activeText(): string | null {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  return note && !note.isDeleted ? note.current.text : null;
}

function stepSize(step: number): void {
  const text = activeText();
  if (text === null) {
    return;
  }
  const size = currentSize(text, selectionIsTarget());
  if (size !== null) {
    writeSize(Math.round(size) + step);
  }
}

function onSlide(): void {
  const id = getActiveNoteId();
  if (!els || !id) {
    return;
  }
  snapSlider?.();
  const value = Number(els.slider.value);
  els.slider.classList.remove('is-beyond');
  els.field.value = String(value);
  slidFor = id;
  // A selection's size is HTML: it shows once written and answered.
  if (!selectionIsTarget()) {
    movingFor = id;
    setPreviewWholePatch(id, {fontSize: wholeSize(value)});
  }
}

function onRelease(cancelled = false): void {
  // A release with no move of its own (the popover closed or moved on
  // mid-drag) writes nothing; nor does a drag the browser took over.
  const slid = slidFor !== null && slidFor === getActiveNoteId();
  slidFor = null;
  endMove();
  const text = activeText();
  if (!els || text === null) {
    return;
  }
  if (!slid || cancelled) {
    refreshTextSizeRow(false);
    return;
  }
  const value = Number(els.slider.value);
  const size = currentSize(text, selectionIsTarget());
  // Back where it started: the size keeps its exact value.
  if (size !== null && toSlider(size) === value) {
    refreshTextSizeRow(false);
    return;
  }
  writeSize(value);
}

/** Applies the typed size, kept within the field's range. */
function commitField(): void {
  if (!els || els.field.disabled) {
    return;
  }
  const typed = els.field.value.trim();
  const value = Number(typed);
  if (typed === '' || !Number.isFinite(value)) {
    refreshTextSizeRow(false);
    return;
  }
  const size = Math.max(
    FONT_INPUT_MIN,
    Math.min(FONT_INPUT_MAX, Math.round(value)),
  );
  const text = activeText();
  const current = text === null ? null : currentSize(text, selectionIsTarget());
  if (current === null || size !== Math.round(current)) {
    writeSize(size);
  }
  refreshTextSizeRow(false);
}

/** The whole-note `font-size` for `percent` (100: none). */
function wholeSize(percent: number): string | null {
  return percent === 100 ? null : `${percent}%`;
}

/** Sets the target's size, in whole %. */
function writeSize(percent: number): void {
  const text = activeText();
  if (text === null || !writeText) {
    return;
  }
  if (selectionIsTarget()) {
    snapToStylableSelection();
    if (percent === 100) {
      removeSpanStyle('font-size');
    } else {
      applySpanStyle('font-size', `${percent}%`);
    }
    refreshTextSizeRow(false);
    return;
  }
  writeWhole(patchWholeNoteStyle(text, {fontSize: wholeSize(percent)}));
}

function writeAlign(align: Align): void {
  const text = activeText();
  if (text !== null) {
    writeWhole(
      patchWholeNoteStyle(text, {
        textAlign: align === 'center' ? null : align,
      }),
    );
  }
}

function toggleNowrap(): void {
  const text = activeText();
  if (text !== null) {
    const on = readWholeNoteStyle(text).whiteSpace === 'nowrap';
    writeWhole(patchWholeNoteStyle(text, {whiteSpace: on ? null : 'nowrap'}));
  }
}

function writePosition(h: BoxPlace, v: BoxPlace): void {
  const text = activeText();
  if (text !== null) {
    writeWhole(patchBoxAttrs(text, boxPositionPatch(h, v)));
  }
}

function writeWhole(next: string): void {
  const text = activeText();
  if (
    text === null ||
    next === text ||
    !hasNoteText(text) ||
    !writeText?.(next)
  ) {
    refreshTextSizeRow(false);
  }
}

/** Drops the slider's override; the preview draws from the text. */
function endMove(): void {
  if (movingFor !== null) {
    const id = movingFor;
    movingFor = null;
    setPreviewWholePatch(id, null);
  }
}

/** The popover closed mid-drag: the image goes back to the text. */
export function cancelTextSizeMove(): void {
  slidFor = null;
  endMove();
}
