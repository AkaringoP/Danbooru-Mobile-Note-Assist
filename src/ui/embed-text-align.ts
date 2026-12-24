/**
 * Embed view: the Text tab's Align row (Layer 3 — ui, v6.0, TASK 3.2,
 * D20, D23–D25; its own row since v6.9, Task 7.62).
 *
 * Left, the line alignment (Left · Center · Right) and `No wrap`:
 * whole-note values on the `div` that holds all of the text
 * (`patchWholeNoteStyle`). Right, a 3 × 3 grid that puts the text in
 * the box: `justify-content` / `align-items` on the attribute element.
 * Each press is one ↶ step through the popover's `write` and shows on
 * the image at once. Center, wrapping and the middle take the
 * declaration out: they are Danbooru's defaults.
 */

import {getActiveNoteId, notes} from '../state/notes-store';
import {
  BoxPlace,
  boxPositionPatch,
  patchBoxAttrs,
  patchWholeNoteStyle,
  readBoxPosition,
  readWholeNoteStyle,
} from '../utils/note-box-attrs';
import {hasNoteText} from '../utils/box-look';
import {getEmbedRow} from './popover-tabs';

type Align = 'left' | 'center' | 'right';
const ALIGNS: readonly Align[] = ['left', 'center', 'right'];
const SVG_NS = 'http://www.w3.org/2000/svg';

interface RowElements {
  note: HTMLElement;
  aligns: Map<Align, HTMLButtonElement>;
  nowrap: HTMLButtonElement;
  cells: HTMLButtonElement[];
}

let els: RowElements | null = null;
let writeText: ((next: string) => boolean) | null = null;

/**
 * Builds the row in `pane`. `write` replaces the active note's text as
 * one undo step and returns whether it did.
 */
export function createTextAlignRow(
  pane: HTMLElement,
  write: (next: string) => boolean,
): void {
  writeText = write;

  const left = div('dmna-align-left');
  const linesTitle = div('dmna-align-title');
  linesTitle.append('Lines');
  // Why the left half is off.
  const note = document.createElement('span');
  note.className = 'dmna-align-note';
  linesTitle.append(note);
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
  nowrap.append(nowrapIcon(), 'No wrap');
  onTap(nowrap, toggleNowrap);
  left.append(linesTitle, alignLine, nowrap);

  const right = div('dmna-align-right');
  const placeTitle = div('dmna-align-title');
  placeTitle.textContent = 'Position in the box';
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
  right.append(placeTitle, grid);
  pane.append(left, right);

  els = {note, aligns, nowrap, cells};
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

/** Shows the active note's alignment, wrapping and place. */
export function refreshTextAlignRow(): void {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!els || !note || getEmbedRow() !== 'align') {
    return;
  }
  const text = note.current.text;
  // The whole-note settings go on a div around the text: a note with
  // none (a cover) would get an empty div, and the text written later
  // would land outside it.
  const noText = !hasNoteText(text);
  els.note.textContent = noText && !note.isDeleted ? 'no text' : '';
  syncAlignControls(els, text, note.isDeleted || noText);
  syncPositionPad(els, text, note.isDeleted);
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

function activeText(): string | null {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  return note && !note.isDeleted ? note.current.text : null;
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
    refreshTextAlignRow();
  }
}
