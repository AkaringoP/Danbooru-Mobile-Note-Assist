/**
 * Embed view: the Text tab's Shadow row (Layer 3 — ui, v6.0, Task
 * 6.32).
 *
 * A 3 × 3 pad picks where the shadow falls (the middle is a glow: no
 * offset, only a blur), two sliders set its distance and blur, and
 * black, white and a HEX field its color. Tapping the lit cell takes
 * the shadow out. The shadow is one `text-shadow` entry in `em`, so it
 * grows with the text when Danbooru scales a note down on a narrow
 * screen (`effectEntry`).
 *
 * It is written for all of the text (`patchTextShadow`): on the `div`
 * that holds it and on every element inside with a `text-shadow` of
 * its own, always after the stroke the style panel wrote there, which
 * is kept (`splitTextShadow`). The style panel's Stroke in turn keeps
 * this shadow (`style-popover.applyStrokePick`). A `text-shadow` that
 * can't be read as stroke and shadow turns the row off and is kept.
 *
 * The pad is the direction the shadow shows in: with the text mirrored
 * (the Mirror row) the value is written turned the other way.
 *
 * Each change is one ↶ step through the popover's `write` and asks the
 * server at once: a shadow is HTML, drawn once the preview answers.
 * The sliders write on release. With no shadow they and the color only
 * set what the next tap on the pad writes.
 */

import {getActiveNoteId, notes} from '../state/notes-store';
import {hasNoteText} from '../utils/box-look';
import {normalizeHex} from '../utils/color';
import {
  patchTextShadow,
  readTextShadow,
  readWholeNoteStyle,
} from '../utils/note-box-attrs';
import {effectEntry, entryEffect} from '../utils/text-shadow';
import {getEmbedRow} from './popover-tabs';

/** Steps of −1, 0 or 1 across and down. */
type Direction = readonly [number, number];

const CELLS: ReadonlyArray<{dir: Direction; glyph: string; label: string}> = [
  {dir: [-1, -1], glyph: '↖', label: 'Shadow up and left'},
  {dir: [0, -1], glyph: '↑', label: 'Shadow up'},
  {dir: [1, -1], glyph: '↗', label: 'Shadow up and right'},
  {dir: [-1, 0], glyph: '←', label: 'Shadow left'},
  {dir: [0, 0], glyph: '◎', label: 'Glow around the text'},
  {dir: [1, 0], glyph: '→', label: 'Shadow right'},
  {dir: [-1, 1], glyph: '↙', label: 'Shadow down and left'},
  {dir: [0, 1], glyph: '↓', label: 'Shadow down'},
  {dir: [1, 1], glyph: '↘', label: 'Shadow down and right'},
];
const SWATCHES = ['#000000', '#ffffff'] as const;

/** Slider ranges, in `em` of the text. */
export const SHADOW_DISTANCE_MIN = 0.02;
export const SHADOW_DISTANCE_MAX = 0.4;
export const SHADOW_BLUR_MAX = 0.4;
const STEP = 0.01;
/** A glow needs a blur: the one it gets when the blur is 0. */
const GLOW_BLUR = 0.15;

const NOTE_NO_TEXT = 'No text to shadow';
const NOTE_CUSTOM = 'Custom shadow — edit it in the text';

interface RowElements {
  cells: HTMLButtonElement[];
  distance: HTMLInputElement;
  blur: HTMLInputElement;
  swatches: HTMLButtonElement[];
  hex: HTMLInputElement;
  note: HTMLElement;
}

interface Look {
  distance: number;
  blur: number;
  color: string;
}

let els: RowElements | null = null;
let writeText: ((next: string) => boolean) | null = null;
/** What the next shadow gets: the shown one's, or the last one set. */
let look: Look = {distance: 0.1, blur: 0, color: '#000000'};
/** The direction shown now; `null` without a shadow. */
let shown: Direction | null = null;

/**
 * Builds the row in `pane`. `write` replaces the active note's text as
 * one undo step (asking the server at once) and returns whether it did.
 */
export function createTextShadowRow(
  pane: HTMLElement,
  write: (next: string) => boolean,
): void {
  writeText = write;

  const left = document.createElement('div');
  left.className = 'dmna-shadow-left';
  const padTitle = document.createElement('div');
  padTitle.className = 'dmna-shadow-title';
  padTitle.textContent = 'Shadow falls';
  const grid = document.createElement('div');
  grid.className = 'dmna-shadow-grid';
  const cells = CELLS.map(cell => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dmna-shadow-cell';
    b.dataset.dir = cell.dir.join(',');
    b.title = cell.label;
    b.setAttribute('aria-label', cell.label);
    b.setAttribute('aria-pressed', 'false');
    b.textContent = cell.glyph;
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      pickDirection(cell.dir);
    });
    grid.appendChild(b);
    return b;
  });
  left.append(padTitle, grid);

  const right = document.createElement('div');
  right.className = 'dmna-shadow-right';
  const note = document.createElement('div');
  note.className = 'dmna-shadow-note';
  const distance = slider(
    'Distance',
    SHADOW_DISTANCE_MIN,
    SHADOW_DISTANCE_MAX,
    right,
    value => {
      look = {...look, distance: value};
      writeShown();
    },
  );
  const blur = slider('Blur', 0, SHADOW_BLUR_MAX, right, value => {
    look = {...look, blur: value};
    writeShown();
  });
  const colorLine = document.createElement('div');
  colorLine.className = 'dmna-shadow-colors';
  const swatches = SWATCHES.map(color => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dmna-shadow-swatch';
    b.dataset.color = color;
    b.style.setProperty('--dmna-swatch', color);
    b.title = `Shadow color ${color}`;
    b.setAttribute('aria-label', `Shadow color ${color}`);
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      pickColor(color);
    });
    colorLine.appendChild(b);
    return b;
  });
  const hex = document.createElement('input');
  hex.type = 'text';
  hex.className = 'dmna-shadow-hex';
  hex.maxLength = 7;
  hex.spellcheck = false;
  hex.autocomplete = 'off';
  hex.setAttribute('aria-label', 'Shadow color HEX');
  hex.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      hex.blur();
    }
  });
  // Not `change`: a browser fires it on blur only after a user edit.
  hex.addEventListener('blur', () => {
    const color = normalizeHex(hex.value);
    if (color) {
      pickColor(color.toLowerCase());
    } else {
      refreshTextShadowRow();
    }
  });
  colorLine.appendChild(hex);
  right.insertBefore(note, right.firstChild);
  right.appendChild(colorLine);
  pane.append(left, right);

  els = {cells, distance, blur, swatches, hex, note};
}

function slider(
  name: string,
  min: number,
  max: number,
  parent: HTMLElement,
  onChange: (value: number) => void,
): HTMLInputElement {
  const line = document.createElement('label');
  line.className = 'dmna-shadow-line';
  const label = document.createElement('span');
  label.className = 'dmna-shadow-label';
  label.textContent = name;
  const input = document.createElement('input');
  input.type = 'range';
  input.className = 'dmna-shadow-slider';
  input.dataset.slider = name.toLowerCase();
  input.min = String(min);
  input.max = String(max);
  input.step = String(STEP);
  input.setAttribute('aria-label', `Shadow ${name.toLowerCase()}`);
  input.addEventListener('change', () => onChange(Number(input.value)));
  line.append(label, input);
  parent.appendChild(line);
  return input;
}

/** -1 where the text is mirrored on that axis: the visible direction turns. */
function mirrorOf(text: string): Direction {
  const flip = readWholeNoteStyle(text).flip;
  return [
    flip === 'h' || flip === 'both' ? -1 : 1,
    flip === 'v' || flip === 'both' ? -1 : 1,
  ];
}

const sign = (n: number): number => (n > 0 ? 1 : n < 0 ? -1 : 0);
const clamp = (n: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, n));

/** Shows the active note's shadow. */
export function refreshTextShadowRow(): void {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!els || !note || getEmbedRow() !== 'shadow') {
    return;
  }
  const text = note.current.text;
  const noText = !hasNoteText(text);
  const {shadow, custom} = readTextShadow(text);
  shown = null;
  if (shadow && !custom) {
    const e = entryEffect(shadow);
    const [mx, my] = mirrorOf(text);
    shown = [sign(e.x) * mx, sign(e.y) * my];
    look = {
      distance:
        shown[0] || shown[1]
          ? clamp(
              Math.max(Math.abs(e.x), Math.abs(e.y)),
              SHADOW_DISTANCE_MIN,
              SHADOW_DISTANCE_MAX,
            )
          : look.distance,
      blur: clamp(e.blur, 0, SHADOW_BLUR_MAX),
      color: e.color ?? look.color,
    };
  }
  const off = note.isDeleted || noText || custom;
  els.cells.forEach((b, i) => {
    const dir = CELLS[i].dir;
    const on = shown !== null && dir[0] === shown[0] && dir[1] === shown[1];
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', String(on));
    b.disabled = off;
  });
  const glow = shown !== null && shown[0] === 0 && shown[1] === 0;
  els.distance.value = String(look.distance);
  els.distance.disabled = off || glow;
  els.blur.value = String(look.blur);
  els.blur.disabled = off;
  for (const b of els.swatches) {
    b.classList.toggle('is-on', b.dataset.color === look.color);
    b.disabled = off;
  }
  if (document.activeElement !== els.hex) {
    els.hex.value = look.color;
  }
  els.hex.disabled = off;
  els.note.textContent = noText ? NOTE_NO_TEXT : custom ? NOTE_CUSTOM : '';
  els.note.classList.toggle('is-warn', !noText && custom);
}

function pickDirection(dir: Direction): void {
  if (shown && shown[0] === dir[0] && shown[1] === dir[1]) {
    write(null);
  } else {
    write(dir);
  }
}

function pickColor(color: string): void {
  look = {...look, color};
  if (shown) {
    write(shown);
  } else {
    refreshTextShadowRow();
  }
}

function writeShown(): void {
  if (shown) {
    write(shown);
  } else {
    refreshTextShadowRow();
  }
}

/** Writes a shadow falling `dir` (as seen) with the row's look; `null` none. */
function write(dir: Direction | null): void {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!note || note.isDeleted || !writeText) {
    return;
  }
  const text = note.current.text;
  if (!hasNoteText(text) || readTextShadow(text).custom) {
    refreshTextShadowRow();
    return;
  }
  let entry = null;
  if (dir) {
    const [mx, my] = mirrorOf(text);
    const glow = dir[0] === 0 && dir[1] === 0;
    const blur = glow && look.blur === 0 ? GLOW_BLUR : look.blur;
    entry = effectEntry({
      x: dir[0] * mx * look.distance,
      y: dir[1] * my * look.distance,
      blur,
      color: look.color,
    });
  }
  const next = patchTextShadow(text, entry);
  if (next === text || !writeText(next)) {
    refreshTextShadowRow();
  }
}

/** Tests: forget the look carried between notes. */
export function resetTextShadowRowForTest(): void {
  look = {distance: 0.1, blur: 0, color: '#000000'};
  shown = null;
}
