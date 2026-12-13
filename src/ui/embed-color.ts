/**
 * Embed view: the Box tab's Color row (Layer 3 — ui, v6.0, TASK 3.2).
 *
 * A chip showing the box color, a HEX field, and a row of swatches:
 * the color of the cover the note sits on (when there is one), white,
 * black, the colors other notes of the post use (most used first) and,
 * last, Danbooru's default note color, which takes the declaration out.
 * There is no transparent choice: Danbooru draws a translucent
 * background as its default color (TASK 1.1).
 *
 * A choice rewrites the note's attribute element (`patchBoxAttrs`)
 * through the popover's `write`, which makes it one ↶ step; the image
 * shows it at once (`embed-preview`). The HEX field takes six digits
 * (`normalizeHex`) on Enter or when it loses the focus; until then only
 * the chip follows the typing.
 */

import {COLOR_SWATCH_MAX, DEFAULT_NOTE_BACKGROUND} from '../config';
import {Note} from '../types';
import {getActiveNoteId, notes} from '../state/notes-store';
import {cssColorToHex, normalizeHex} from '../utils/color';
import {patchBoxAttrs, readBoxSettings} from '../utils/note-box-attrs';

const WHITE = '#ffffff';
const BLACK = '#000000';

let chip: HTMLElement | null = null;
let hexInput: HTMLInputElement | null = null;
let swatchRow: HTMLElement | null = null;
let defaultSwatch: HTMLButtonElement | null = null;
let writeText: ((next: string) => boolean) | null = null;

/**
 * Builds the row's controls in `pane`. `write` replaces the active
 * note's text as one undo step and returns whether it did.
 */
export function createColorRow(
  pane: HTMLElement,
  write: (next: string) => boolean,
): void {
  writeText = write;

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
  input.title = 'Box color: six hex digits, #RRGGBB';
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
  pane.appendChild(line);

  const row = document.createElement('div');
  row.className = 'dmna-box-swatch-row';
  const def = swatchButton(null);
  def.classList.add('dmna-box-swatch-default');
  def.setAttribute('aria-label', 'Default color');
  def.title = "Danbooru's default note color (no box color)";
  row.appendChild(def);
  pane.appendChild(row);

  chip = c;
  hexInput = input;
  swatchRow = row;
  defaultSwatch = def;
}

/**
 * Shows the active note's color. `noteChanged` also rebuilds the
 * swatches, which depend on the other notes and on where this one is.
 */
export function refreshColorRow(noteChanged: boolean): void {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!note || !chip || !hexInput || !swatchRow || !defaultSwatch) {
    return;
  }
  if (noteChanged) {
    buildSwatches(note);
  }
  const declared = boxColor(note.current.text);
  const hex = declared === null ? null : cssColorToHex(declared);
  showChip(declared);
  hexInput.value = hex ?? declared ?? '';
  hexInput.classList.remove('is-invalid');
  const disabled = note.isDeleted;
  hexInput.disabled = disabled;
  for (const b of swatchRow.querySelectorAll<HTMLButtonElement>(
    '.dmna-box-swatch',
  )) {
    const current =
      b === defaultSwatch ? declared === null : b.dataset.color === hex;
    b.classList.toggle('is-current', current);
    b.setAttribute('aria-pressed', String(current));
    b.disabled = disabled;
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
  for (const color of colors) {
    const b = swatchButton(color);
    if (color === under) {
      b.classList.add('is-under');
      b.title = `${color} — the cover under this note`;
    }
    swatchRow.insertBefore(b, defaultSwatch);
  }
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

/** The opaque colors of the post's other notes, most used first. */
function postColors(active: Note): string[] {
  const counts = new Map<string, number>();
  for (const note of notes.values()) {
    if (note === active || note.isDeleted) {
      continue;
    }
    const declared = boxColor(note.current.text);
    const hex = declared === null ? null : cssColorToHex(declared);
    if (hex !== null && hex !== WHITE && hex !== BLACK) {
      counts.set(hex, (counts.get(hex) ?? 0) + 1);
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
