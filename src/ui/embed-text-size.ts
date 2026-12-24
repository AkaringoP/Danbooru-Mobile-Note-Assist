/**
 * Embed view: the Text tab's Size & align row (Layer 3 — ui, v6.0,
 * TASK 3.2, D20, D23–D25).
 *
 * Across the top, five buttons pick what the stepper (`−` · the value ·
 * `+`) and the slider under it set (v6.8, Task 7.61): the font size,
 * the letters' height, the space between them, the line height or the
 * slant of the lines (`embed-text-measure`). Left, those two, then the line alignment (Left · Center ·
 * Right) and `No wrap`. Right, a 3 × 3 grid that puts the text in the
 * box. The button stays as picked for every note, like the open row.
 *
 * The font size acts on the textarea's selection when one can be
 * styled (the value's cell says so), through the style popover's span path:
 * that changes the HTML, so it shows once the server has answered, and
 * the slider writes only on release. Without one it is the size of the
 * whole note (`readWholeNoteStyle().fontPercent`, the size the text is
 * shown at), written to the `div` that holds all of it: like Corners
 * and Rotate, the slider shows on the image while it moves
 * (`setPreviewWholePatch`) and writes once on release. The others
 * are always the whole note's and work the same way. Alignment and
 * `No wrap` are also whole-note values on that `div`; the grid writes
 * `justify-content` / `align-items` on the attribute element. Each of
 * those is one ↶ step through the popover's `write` and shows on the
 * image at once. Center, wrapping and each measure's `normal` take the
 * declaration out: they are Danbooru's defaults.
 */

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
import {setPreviewWholePatch} from './embed-preview';
import {MEASURES, Measure, MeasureId} from './embed-text-measure';
import {getEmbedRow} from './popover-tabs';
import {SlideTracker, listenForFieldCommit, listenForSlide} from './slider-row';
import {
  applySpanStyle,
  getActiveStyleSnapshot,
  removeSpanStyle,
} from './style-edits';
import {snapToStylableSelection} from './style-popover';

type Align = 'left' | 'center' | 'right';
const ALIGNS: readonly Align[] = ['left', 'center', 'right'];
const SVG_NS = 'http://www.w3.org/2000/svg';
const NOTE_NO_TEXT = 'no text';
const NOTE_CUSTOM = 'custom';
const NOTE_WHOLE = 'whole note';
/** The tooltip: `custom` has no room for more. */
const NOTE_CUSTOM_LONG = 'Set in the text in a way this can’t change';

interface RowElements {
  picks: Map<MeasureId, HTMLButtonElement>;
  value: HTMLElement;
  target: HTMLElement;
  note: HTMLElement;
  minus: HTMLButtonElement;
  plus: HTMLButtonElement;
  field: HTMLInputElement;
  unit: HTMLElement;
  slider: HTMLInputElement;
  aligns: Map<Align, HTMLButtonElement>;
  nowrap: HTMLButtonElement;
  cells: HTMLButtonElement[];
}

let els: RowElements | null = null;
let measure: Measure = MEASURES[0];
let writeText: ((next: string) => boolean) | null = null;
let readInput: (() => HTMLTextAreaElement | null) | null = null;
/** The note the slider is moving for. A selection's size isn't previewed. */
const slide = new SlideTracker(id => setPreviewWholePatch(id, null));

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
  const head = div('dmna-measure-picks');
  head.setAttribute('role', 'group');
  head.setAttribute('aria-label', 'What the slider sets');
  const picks = new Map<MeasureId, HTMLButtonElement>();
  for (const each of MEASURES) {
    const b = button('dmna-measure-btn', each.label, each.name);
    b.dataset.measure = each.id;
    onTap(b, () => pickMeasure(each));
    picks.set(each.id, b);
    head.appendChild(b);
  }
  const target = document.createElement('span');
  target.className = 'dmna-size-target';
  target.textContent = 'Selection';
  target.hidden = true;
  // Why the value is off, or that it isn't the selection's.
  const note = document.createElement('span');
  note.className = 'dmna-size-note';

  const line = div('dmna-size-line');
  const minus = button('dmna-size-step', '−', '');
  minus.dataset.step = '-1';
  const plus = button('dmna-size-step', '+', '');
  plus.dataset.step = '1';
  for (const b of [minus, plus]) {
    onTap(b, () => stepValue(Number(b.dataset.step)));
  }
  const label = document.createElement('label');
  label.className = 'dmna-size-value';
  const field = document.createElement('input');
  field.type = 'number';
  field.className = 'dmna-size-field';
  field.step = '1';
  field.autocomplete = 'off';
  field.setAttribute('enterkeyhint', 'done');
  listenForFieldCommit(field, commitField);
  const unit = document.createElement('span');
  unit.className = 'dmna-size-unit';
  label.append(target, note, field, unit);
  line.append(minus, label, plus);

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.className = 'dmna-size-slider';
  listenForSlide(slider, {
    snap: () => measure.snap,
    onSlide,
    onRelease,
  });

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
  left.append(line, slider, alignLine);

  const right = div('dmna-size-right');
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
  right.append(grid);
  const body = div('dmna-size-body');
  body.append(left, right);
  pane.append(head, body);

  els = {
    picks,
    value: label,
    target,
    note,
    minus,
    plus,
    field,
    unit,
    slider,
    aligns,
    nowrap,
    cells,
  };
  showMeasure(els);
}

/** Puts the picked measure's range and names on the shared controls. */
function showMeasure(row: RowElements): void {
  const {id, name, slider, field, unit} = measure;
  for (const [each, b] of row.picks) {
    setPressed(b, each === id);
  }
  // The ends first: a value outside the old ones would be cut to them.
  row.slider.min = String(slider.min);
  row.slider.max = String(slider.max);
  row.slider.step = String(slider.step);
  row.slider.setAttribute('aria-label', name);
  row.field.min = String(field.min);
  row.field.max = String(field.max);
  row.field.setAttribute('aria-label', `${name} in ${unit.name}`);
  row.unit.textContent = unit.sign;
  for (const [b, way] of [
    [row.minus, 'smaller'],
    [row.plus, 'larger'],
  ] as const) {
    b.title = `${name} 1${unit.sign} ${way}`;
    b.setAttribute('aria-label', b.title);
  }
}

/** A typed value still in the field is applied to the measure it was for. */
function pickMeasure(next: Measure): void {
  if (!els || next === measure) {
    return;
  }
  if (document.activeElement === els.field) {
    els.field.blur();
  }
  slide.cancel();
  measure = next;
  showMeasure(els);
  refreshTextSizeRow(true);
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

/** Whether the value acts on the selection: a size, and it can be styled. */
function selectionIsTarget(): boolean {
  return measure.id === 'size' && hasStylableSelection();
}

function hasStylableSelection(): boolean {
  const ta = readInput?.();
  return (
    !!ta &&
    ta.selectionStart !== ta.selectionEnd &&
    stylableRange(ta.value, ta.selectionStart, ta.selectionEnd) !== null
  );
}

/** The target's value in the measure's unit, `null` when it can't be worked out. */
function currentValue(text: string, selection: boolean): number | null {
  if (!selection) {
    return measure.read(readWholeNoteStyle(text));
  }
  const declared = getActiveStyleSnapshot().spanProps.get('font-size');
  return declared === undefined ? 100 : fontSizePercent(declared);
}

/**
 * Shows the active note's values. `noteChanged`: another note was bound
 * (or another measure picked): what the field holds is not for it.
 */
export function refreshTextSizeRow(noteChanged: boolean): void {
  if (noteChanged) {
    slide.cancel();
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
  const value = currentValue(text, selection);
  // A size that can't be told can still be replaced; the others are
  // written some other way, which stays as it is.
  const custom = value === null && measure.id !== 'size';
  const valueOff = selection ? off : wholeOff || custom;
  els.target.hidden = !selection;
  const noText = !off && !selection && wholeOff;
  const isWhole = !off && measure.id !== 'size' && hasStylableSelection();
  els.note.textContent = noText
    ? NOTE_NO_TEXT
    : custom
      ? NOTE_CUSTOM
      : isWhole
        ? NOTE_WHOLE
        : '';
  els.note.classList.toggle('is-warn', !noText && custom);
  els.note.title = !noText && custom ? NOTE_CUSTOM_LONG : '';
  els.value.classList.toggle(
    'has-caption',
    selection || els.note.textContent !== '',
  );
  syncValueControls(els, value, valueOff, noteChanged);
  syncAlignControls(els, text, wholeOff);
  syncPositionPad(els, text, off);
}

/** The slider, the field and −/+ on `value` (`null`: none can be told). */
function syncValueControls(
  row: RowElements,
  value: number | null,
  off: boolean,
  noteChanged: boolean,
): void {
  row.slider.disabled = row.field.disabled = off;
  row.minus.disabled =
    off || value === null || Math.round(value) - 1 < measure.field.min;
  row.plus.disabled =
    off || value === null || Math.round(value) + 1 > measure.field.max;
  row.slider.value = String(toSlider(value ?? measure.normal));
  row.slider.classList.toggle(
    'is-beyond',
    value !== null &&
      (value < measure.slider.min || value > measure.slider.max),
  );
  if (noteChanged || document.activeElement !== row.field) {
    row.field.value = value === null ? '' : String(Math.round(value));
  }
}

/** The line alignment and no-wrap buttons, from the whole-note style. */
function syncAlignControls(row: RowElements, text: string, off: boolean): void {
  const whole = readWholeNoteStyle(text);
  const align = whole.textAlign ?? 'center';
  for (const [a, b] of row.aligns) {
    setPressed(b, a === align);
    b.disabled = off;
  }
  setPressed(row.nowrap, whole.whiteSpace === 'nowrap');
  row.nowrap.disabled = off;
}

/** The pad of the text's place in the box. */
function syncPositionPad(row: RowElements, text: string, off: boolean): void {
  const {h, v} = readBoxPosition(text);
  for (const cell of row.cells) {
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

/** The slider's nearest step to `value`, within its ends. */
function toSlider(value: number): number {
  const {min, max, step} = measure.slider;
  const stepped = Math.round(value / step) * step;
  return Math.max(min, Math.min(max, stepped));
}

function activeText(): string | null {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  return note && !note.isDeleted ? note.current.text : null;
}

function stepValue(step: number): void {
  const text = activeText();
  if (text === null) {
    return;
  }
  const value = currentValue(text, selectionIsTarget());
  if (value !== null) {
    writeValue(Math.round(value) + step);
  }
}

function onSlide(): void {
  const id = getActiveNoteId();
  if (!els || !id) {
    return;
  }
  const value = Number(els.slider.value);
  els.slider.classList.remove('is-beyond');
  els.field.value = String(value);
  // A selection's size is HTML: it shows once written and answered.
  const preview = !selectionIsTarget();
  slide.moved(id, preview);
  if (preview) {
    setPreviewWholePatch(id, measure.patch(value));
  }
}

function onRelease(cancelled = false): void {
  // A release with no move of its own (the popover closed or moved on
  // mid-drag) writes nothing; nor does a drag the browser took over.
  const slid = slide.end() === true;
  const text = activeText();
  if (!els || text === null) {
    return;
  }
  if (!slid || cancelled) {
    refreshTextSizeRow(false);
    return;
  }
  const value = Number(els.slider.value);
  const now = currentValue(text, selectionIsTarget());
  // Back where it started: it keeps its exact value.
  if (now !== null && toSlider(now) === value) {
    refreshTextSizeRow(false);
    return;
  }
  writeValue(value);
}

/** Applies the typed value, kept within the field's range. */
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
  const {min, max} = measure.field;
  const wanted = Math.max(min, Math.min(max, Math.round(value)));
  const text = activeText();
  const current =
    text === null ? null : currentValue(text, selectionIsTarget());
  if (current === null || wanted !== Math.round(current)) {
    writeValue(wanted);
  }
  refreshTextSizeRow(false);
}

/** Sets the target's value, a whole number. */
function writeValue(value: number): void {
  const text = activeText();
  if (text === null || !writeText) {
    return;
  }
  if (selectionIsTarget()) {
    snapToStylableSelection();
    if (value === 100) {
      removeSpanStyle('font-size');
    } else {
      applySpanStyle('font-size', `${value}%`);
    }
    refreshTextSizeRow(false);
    return;
  }
  writeWhole(patchWholeNoteStyle(text, measure.patch(value)));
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

/** The popover closed mid-drag: the image goes back to the text. */
export function cancelTextSizeMove(): void {
  slide.cancel();
}
