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
 * this shadow (`style-edits.applyStrokePick`). A `text-shadow` that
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

import {MSG_SHADOW_UNDER_STROKE} from '../config';
import {getActiveNoteId, notes} from '../state/notes-store';
import {NoteId} from '../types';
import {hasNoteText} from '../utils/box-look';
import {normalizeHex} from '../utils/color';
import {
  patchTextShadow,
  readTextShadow,
  readWholeNoteStyle,
  textShadowFitsNote,
  textShadowHidden,
} from '../utils/note-box-attrs';
import {ShadowEntry, effectEntry, entryEffect} from '../utils/text-shadow';
import {readRadiusMetrics} from './embed-layer';
import {getEmbedRow} from './popover-tabs';
import {SlideTracker, listenForFieldCommit} from './slider-row';
import {showToast} from './toast';

/** Steps of −1, 0 or 1 across and down. */
type Direction = readonly [number, number];

const CELLS: ReadonlyArray<{dir: Direction; label: string}> = [
  {dir: [-1, -1], label: 'Shadow up and left'},
  {dir: [0, -1], label: 'Shadow up'},
  {dir: [1, -1], label: 'Shadow up and right'},
  {dir: [-1, 0], label: 'Shadow left'},
  {dir: [0, 0], label: 'Glow around the text'},
  {dir: [1, 0], label: 'Shadow right'},
  {dir: [-1, 1], label: 'Shadow down and left'},
  {dir: [0, 1], label: 'Shadow down'},
  {dir: [1, 1], label: 'Shadow down and right'},
];
const SVG_NS = 'http://www.w3.org/2000/svg';
const SWATCHES = ['#000000', '#ffffff'] as const;

/**
 * Slider ranges, in `em` of the text. Drop shadows on live notes are
 * 1–3 px on 14 px text (0.07–0.21 em); further reads as a second line
 * of text.
 */
export const SHADOW_DISTANCE_MIN = 0.02;
export const SHADOW_DISTANCE_MAX = 0.2;
/** The distance before any is set: 1 px on Danbooru's 14 px text. */
export const SHADOW_DISTANCE_DEFAULT = 0.07;
export const SHADOW_BLUR_MAX = 0.4;
const STEP = 0.01;
/** A glow needs a blur: the one it gets when the blur is 0. */
const GLOW_BLUR = 0.15;

const NOTE_NO_TEXT = 'no text';
const NOTE_CUSTOM = 'Custom — edit in the text';
const NOTE_HIDDEN = 'Hidden by the stroke';
const MSG_UNDER_STROKE = '⚠️ Stroke would hide it — move it or recolor it';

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
let look: Look = {
  distance: SHADOW_DISTANCE_DEFAULT,
  blur: 0,
  color: '#000000',
};
/** The direction shown now; `null` without a shadow. */
let shown: Direction | null = null;
/**
 * The shadow as written. A blur or color change keeps the rest of it:
 * the sliders can't show a hand-written offset past their range, one
 * not the same across and down, or a length in px.
 */
let written: ShadowEntry | null = null;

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
    b.appendChild(cellIcon(cell.dir));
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
    writeShown('blur');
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
  listenForFieldCommit(hex, () => {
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

/**
 * An arrow drawn, not a character: phones show ↖ ↗ ↙ ↘ as emoji, in
 * colored boxes unlike the other four. The middle is two rings.
 */
function cellIcon(dir: Direction): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('width', '20');
  svg.setAttribute('height', '20');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  if (dir[0] === 0 && dir[1] === 0) {
    for (const radius of ['7', '3']) {
      const ring = document.createElementNS(SVG_NS, 'circle');
      ring.setAttribute('cx', '10');
      ring.setAttribute('cy', '10');
      ring.setAttribute('r', radius);
      svg.appendChild(ring);
    }
    return svg;
  }
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', 'M3 10H17M12 5L17 10L12 15');
  const angle = (Math.atan2(dir[1], dir[0]) * 180) / Math.PI;
  path.setAttribute('transform', `rotate(${angle} 10 10)`);
  svg.appendChild(path);
  return svg;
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
  // The note the thumb was moved on: the popover may have moved to
  // another note before the release, and that one must not get it.
  const slide = new SlideTracker();
  input.addEventListener('input', () => {
    const id = getActiveNoteId();
    if (id) {
      slide.moved(id, false);
    }
  });
  input.addEventListener('change', () => {
    // A `change` with no move first counts as this note's.
    if (slide.end() !== false) {
      onChange(Number(input.value));
    } else {
      refreshTextShadowRow();
    }
  });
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
  takeShadow(text, custom ? null : shadow);
  written = custom ? null : shadow;
  syncShadowControls(els, note.isDeleted || noText || custom);
  const hidden = !noText && !custom && id !== null && shadowHiddenNow(id, text);
  els.note.textContent = noText
    ? NOTE_NO_TEXT
    : custom
      ? NOTE_CUSTOM
      : hidden
        ? NOTE_HIDDEN
        : '';
  els.note.classList.toggle('is-warn', !noText && (custom || hidden));
}

/**
 * The direction shown for `shadow` (as the note shows it, mirrored or
 * not) and its distance, blur and color as the controls' look; with no
 * shadow the look stays what was last picked.
 */
function takeShadow(text: string, shadow: ShadowEntry | null): void {
  shown = null;
  if (!shadow) {
    return;
  }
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

/** The pad, sliders, swatches and HEX field on `shown` and `look`. */
function syncShadowControls(row: RowElements, off: boolean): void {
  row.cells.forEach((b, i) => {
    const dir = CELLS[i].dir;
    const on = shown !== null && dir[0] === shown[0] && dir[1] === shown[1];
    b.classList.toggle('is-on', on);
    b.setAttribute('aria-pressed', String(on));
    b.disabled = off;
  });
  const glow = shown !== null && shown[0] === 0 && shown[1] === 0;
  row.distance.value = String(look.distance);
  row.distance.disabled = off || glow;
  row.blur.value = String(look.blur);
  row.blur.disabled = off;
  for (const b of row.swatches) {
    b.classList.toggle('is-on', b.dataset.color === look.color);
    b.disabled = off;
  }
  if (document.activeElement !== row.hex) {
    row.hex.value = look.color;
  }
  row.hex.disabled = off;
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
  writeShown('color');
}

/** Rewrites the shown shadow; `only` changes that part alone. */
function writeShown(only?: 'blur' | 'color'): void {
  if (shown) {
    write(shown, only);
  } else {
    refreshTextShadowRow();
  }
}

/**
 * Writes a shadow falling `dir` (as seen) with the row's look; `null`
 * none. With `only`, the shadow as written keeps everything else.
 */
function write(dir: Direction | null, only?: 'blur' | 'color'): void {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!id || !note || note.isDeleted || !writeText) {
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
    if (only && written) {
      entry =
        only === 'blur'
          ? {...written, blur: entry.blur}
          : {...written, color: entry.color};
    }
  }
  if (entry && !textShadowFitsNote(text, entry)) {
    showToast(MSG_UNDER_STROKE, 'warning');
    refreshTextShadowRow();
    return;
  }
  const next = patchTextShadow(text, entry);
  if (next === text || !writeText(next)) {
    refreshTextShadowRow();
    return;
  }
  warnIfShadowHidden(id, text, next);
}

/**
 * Whether a shadow in `text` sits hidden under its stroke as note `id`
 * is drawn on this screen: the font size of its preview box, times the
 * size the whole text is set to. `false` without a drawn preview box.
 */
function shadowHiddenNow(id: NoteId, text: string): boolean {
  const metrics = readRadiusMetrics(id);
  if (!metrics) {
    return false;
  }
  const percent = readWholeNoteStyle(text).fontPercent ?? 100;
  return textShadowHidden(text, (metrics.fontPx * percent) / 100);
}

/** Says so once, when an edit from `before` to `after` hides the shadow. */
export function warnIfShadowHidden(
  id: NoteId,
  before: string,
  after: string,
): void {
  if (!shadowHiddenNow(id, before) && shadowHiddenNow(id, after)) {
    showToast(MSG_SHADOW_UNDER_STROKE, 'warning');
  }
}

/** Tests: forget the look carried between notes. */
export function resetTextShadowRowForTest(): void {
  look = {distance: SHADOW_DISTANCE_DEFAULT, blur: 0, color: '#000000'};
  shown = null;
  written = null;
}
