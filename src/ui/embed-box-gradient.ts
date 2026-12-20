/**
 * Embed view: the gradient controls of the Box tab's Color row (Layer
 * 3 — ui, v6.4, Task 7.19).
 *
 * The row's last line starts with the Gradient switch. Off, the rest
 * of the line is the Edge slider (`embed-box-edge`); on, it is the
 * gradient's two colors — First and Second, one of them picked: the
 * swatches, the HEX field and the eyedropper above change that one
 * (`embed-color` asks `gradientStopColor` / `withStopColor`) — the
 * direction and a swap. The direction button opens a 3 × 3 pad over
 * the row: a side or a corner is the way to the second color, the
 * middle is from the middle out; a tap picks and closes it.
 *
 * Every change is one ↶ step through `write` (`patchBoxAttrs`, which
 * keeps the box color the first color and drops the soft edge). A
 * gradient written another way in the text turns the switch off with
 * a note and is left as it is.
 */

import {getActiveNoteId, notes} from '../state/notes-store';
import {cssColorToHex} from '../utils/color';
import {
  BoxGradient,
  GradientStep,
  GradientToward,
  gradientBlock,
  gradientImage,
  patchBoxAttrs,
  readBoxSettings,
  readGradient,
} from '../utils/note-box-attrs';
import {getEmbedRow} from './popover-tabs';

/** Which of the gradient's colors the swatches and HEX field change. */
export type GradientStop = 'from' | 'to';

const DEFAULT_FROM = '#ffffff';
/** How far toward black (or white) the second color starts. */
const SECOND_COLOR_MIX = 0.35;

const PAD: readonly {h: GradientStep; v: GradientStep; glyph: string}[] = [
  {h: -1, v: -1, glyph: '↖'},
  {h: 0, v: -1, glyph: '↑'},
  {h: 1, v: -1, glyph: '↗'},
  {h: -1, v: 0, glyph: '←'},
  {h: 0, v: 0, glyph: '◎'},
  {h: 1, v: 0, glyph: '→'},
  {h: -1, v: 1, glyph: '↙'},
  {h: 0, v: 1, glyph: '↓'},
  {h: 1, v: 1, glyph: '↘'},
];

const NOTE_CUSTOM = 'custom gradient';

const TOGGLE_TITLE = 'Gradient: two colors across the box';
const TOGGLE_TITLE_PAGE =
  'Not with the page background: pick a box color first';

interface RowElements {
  pane: HTMLElement;
  toggle: HTMLButtonElement;
  from: HTMLButtonElement;
  to: HTMLButtonElement;
  direction: HTMLButtonElement;
  swap: HTMLButtonElement;
  note: HTMLElement;
  pad: HTMLElement;
}

let els: RowElements | null = null;
let writeText: ((next: string) => boolean) | null = null;
let onStopChanged: (() => void) | null = null;
let stop: GradientStop = 'from';

/**
 * Builds the switch at the start of `line` and the gradient controls
 * after what `line` holds (the Edge slider), and the pad in `pane`.
 * `write` replaces the active note's text as one undo step and returns
 * whether it did; `stopChanged` runs when another color is picked to
 * edit.
 */
export function createBoxGradientRow(
  pane: HTMLElement,
  line: HTMLElement,
  write: (next: string) => boolean,
  stopChanged: () => void,
): void {
  writeText = write;
  onStopChanged = stopChanged;

  const toggle = button('dmna-gradient-toggle', 'Gradient');
  toggle.title = TOGGLE_TITLE;
  toggle.setAttribute('aria-pressed', 'false');
  const icon = document.createElement('span');
  icon.className = 'dmna-gradient-icon';
  toggle.appendChild(icon);
  toggle.addEventListener('click', onToggle);
  line.prepend(toggle);

  const group = document.createElement('div');
  group.className = 'dmna-gradient-stops';
  const from = button('dmna-gradient-stop', 'First color');
  from.dataset.stop = 'from';
  from.title = 'First color: the swatches and HEX change it';
  const to = button('dmna-gradient-stop', 'Second color');
  to.dataset.stop = 'to';
  to.title = 'Second color: the swatches and HEX change it';
  for (const b of [from, to]) {
    b.addEventListener('click', () => pickStop(b.dataset.stop as GradientStop));
  }
  const direction = button('dmna-gradient-dir', 'Direction');
  direction.title = 'Which way the second color goes';
  direction.setAttribute('aria-expanded', 'false');
  direction.addEventListener('click', () => setPadOpen(!isPadOpen()));
  const swap = button('dmna-gradient-swap', 'Swap the colors');
  swap.title = 'Swap the two colors';
  swap.textContent = '⇄';
  swap.addEventListener('click', onSwap);
  group.append(from, to, direction, swap);
  const note = document.createElement('span');
  note.className = 'dmna-gradient-note';
  note.textContent = NOTE_CUSTOM;
  note.title = 'A gradient written another way — edit it in the text';
  line.append(group, note);

  const pad = document.createElement('div');
  pad.className = 'dmna-gradient-pad';
  pad.hidden = true;
  pad.setAttribute('role', 'group');
  pad.setAttribute('aria-label', 'Gradient direction');
  for (const cell of PAD) {
    const b = button('dmna-gradient-cell', cellLabel(cell));
    b.dataset.h = String(cell.h);
    b.dataset.v = String(cell.v);
    b.textContent = cell.glyph;
    b.title = cellLabel(cell);
    b.addEventListener('click', () => onDirection({h: cell.h, v: cell.v}));
    pad.appendChild(b);
  }
  pane.appendChild(pad);

  els = {pane, toggle, from, to, direction, swap, note, pad};
}

function button(className: string, label: string): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.setAttribute('aria-label', label);
  // A tap must not move the focus (and the keyboard), as a swatch.
  b.addEventListener('mousedown', e => e.preventDefault());
  b.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
  });
  return b;
}

function cellLabel({h, v}: {h: GradientStep; v: GradientStep}): string {
  if (h === 0 && v === 0) {
    return 'From the middle out';
  }
  const words = [
    ...(v ? [v < 0 ? 'top' : 'bottom'] : []),
    ...(h ? [h < 0 ? 'left' : 'right'] : []),
  ];
  return `Toward the ${words.join(' ')}`;
}

/** The active note and its gradient as the row reads them. */
function active(): {
  text: string;
  deleted: boolean;
  gradient: BoxGradient | null | undefined;
} | null {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!note) {
    return null;
  }
  const text = note.current.text;
  return {text, deleted: note.isDeleted, gradient: readGradient(text)};
}

/**
 * The color the swatches and HEX field show and change while the
 * active note has a gradient; `null` without one (the box color is
 * theirs then).
 */
export function gradientStopColor(text: string): string | null {
  const gradient = readGradient(text);
  return gradient ? gradient[stop] : null;
}

/**
 * `text` with the picked gradient color set to `color`; `null` when
 * the note has no gradient to set it in.
 */
export function withStopColor(text: string, color: string): string | null {
  const gradient = readGradient(text);
  if (!gradient) {
    return null;
  }
  return patchBoxAttrs(text, {gradient: {...gradient, [stop]: color}});
}

/** Shows the active note's gradient. `noteChanged`: another note was bound. */
export function refreshBoxGradientRow(noteChanged = false): void {
  if (noteChanged) {
    stop = 'from';
    setPadOpen(false);
  }
  const now = active();
  if (!els || !now || getEmbedRow() !== 'color') {
    setPadOpen(false);
    return;
  }
  const {gradient, deleted} = now;
  const on = !!gradient;
  const custom = gradient === undefined;
  els.pane.classList.toggle('is-gradient', on);
  els.pane.classList.toggle('is-custom-gradient', custom);
  els.toggle.classList.toggle('is-on', on);
  els.toggle.setAttribute('aria-pressed', String(on));
  const block = on ? null : gradientBlock(now.text);
  els.toggle.disabled =
    deleted || custom || block === 'custom' || block === 'page';
  els.toggle.title = block === 'page' ? TOGGLE_TITLE_PAGE : TOGGLE_TITLE;
  for (const b of [els.from, els.to, els.direction, els.swap]) {
    b.disabled = deleted || !on;
  }
  if (!gradient) {
    setPadOpen(false);
    return;
  }
  for (const b of [els.from, els.to]) {
    const which = b.dataset.stop as GradientStop;
    b.style.setProperty('background-color', gradient[which]);
    b.classList.toggle('is-current', which === stop);
    b.setAttribute('aria-pressed', String(which === stop));
  }
  els.direction.style.setProperty('background-image', gradientImage(gradient));
  els.direction.textContent = glyphOf(gradient.toward);
  els.direction.setAttribute(
    'aria-label',
    `Direction: ${cellLabel(gradient.toward)}`,
  );
  for (const cell of els.pad.querySelectorAll<HTMLButtonElement>(
    '.dmna-gradient-cell',
  )) {
    const current =
      Number(cell.dataset.h) === gradient.toward.h &&
      Number(cell.dataset.v) === gradient.toward.v;
    cell.classList.toggle('is-on', current);
    cell.setAttribute('aria-pressed', String(current));
    cell.disabled = deleted;
  }
}

function glyphOf(toward: GradientToward): string {
  return (
    PAD.find(c => c.h === toward.h && c.v === toward.v)?.glyph ?? PAD[7].glyph
  );
}

function write(next: string, text: string): boolean {
  return next !== text && !!writeText?.(next);
}

function onToggle(): void {
  const now = active();
  if (!now || now.deleted || now.gradient === undefined) {
    return;
  }
  setPadOpen(false);
  if (now.gradient) {
    stop = 'from';
    write(patchBoxAttrs(now.text, {gradient: null}), now.text);
  } else {
    const declared = readBoxSettings(now.text).values['background-color'];
    const from = (declared && cssColorToHex(declared)) || DEFAULT_FROM;
    stop = 'to';
    write(
      patchBoxAttrs(now.text, {
        gradient: {from, to: secondColor(from), toward: {h: 0, v: 1}},
      }),
      now.text,
    );
  }
  refreshBoxGradientRow();
  onStopChanged?.();
}

function pickStop(which: GradientStop): void {
  if (stop === which) {
    return;
  }
  stop = which;
  refreshBoxGradientRow();
  onStopChanged?.();
}

function onDirection(toward: GradientToward): void {
  const now = active();
  setPadOpen(false);
  if (!now?.gradient || now.deleted) {
    return;
  }
  write(
    patchBoxAttrs(now.text, {gradient: {...now.gradient, toward}}),
    now.text,
  );
}

function onSwap(): void {
  const now = active();
  if (!now?.gradient || now.deleted) {
    return;
  }
  const {from, to} = now.gradient;
  write(
    patchBoxAttrs(now.text, {gradient: {...now.gradient, from: to, to: from}}),
    now.text,
  );
  onStopChanged?.();
}

/**
 * A second color that shows the gradient at once: the first mixed
 * 35 % of the way to black, or to white when it is dark.
 */
export function secondColor(from: string): string {
  const n = parseInt(from.slice(1), 16);
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const light = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2] > 127.5;
  const target = light ? 0 : 255;
  return (
    '#' +
    rgb
      .map(c =>
        Math.round(c + (target - c) * SECOND_COLOR_MIX)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

function isPadOpen(): boolean {
  return !!els && !els.pad.hidden;
}

function setPadOpen(open: boolean): void {
  if (!els || isPadOpen() === open) {
    return;
  }
  els.pad.hidden = !open;
  els.direction.setAttribute('aria-expanded', String(open));
  if (open) {
    document.addEventListener('pointerdown', onOutsidePress, true);
  } else {
    document.removeEventListener('pointerdown', onOutsidePress, true);
  }
}

/** A press anywhere but the pad and its button closes the pad. */
function onOutsidePress(e: PointerEvent): void {
  const target = e.target as Node | null;
  if (
    !els ||
    !target ||
    els.pad.contains(target) ||
    els.direction.contains(target)
  ) {
    return;
  }
  setPadOpen(false);
}

/** The popover closed or moved on: the pad goes. */
export function closeGradientPad(): void {
  setPadOpen(false);
}
