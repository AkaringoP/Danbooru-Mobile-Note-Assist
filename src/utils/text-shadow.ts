/**
 * `text-shadow` values read as a stroke and a shadow (Layer 1 — utils,
 * v6.0, Task 6.32).
 *
 * One property draws both: the style panel's Stroke writes a ring of
 * small hard shadows around the letters, and the Text tab's Shadow row
 * one larger shadow behind them. A value holds them in that order —
 * the first shadow is painted on top, so the shadow goes last, under
 * the stroke — and each control rewrites only its own part
 * (`splitTextShadow`, `joinTextShadow`). Written as two values on
 * nested elements, the inner one would hide the outer.
 *
 * The split goes by shape, so it reads strokes and shadows written by
 * hand too. The last shadow is the shadow part when it reaches further
 * than all the others, is a glow (no offset, a blur) behind a stroke,
 * or stands out from a stroke drawn alike (one color, one blur): in
 * its color or blur, falling where one of the stroke's shadows already
 * does, or turned diagonally from a stroke of straight sides only (the
 * style panel's). A short shadow drawn like the stroke, in a direction
 * the stroke has no shadow in, is read as part of it: it looks so too
 * (`textShadowFits` lets a writer catch that). A value
 * it can't read that way — a blur stacked several times, shadows of
 * very different reach, `calc()` — is `null`: the controls leave it
 * alone. Everything here is linear in the value's length.
 */

import {cssColorToHex} from './color';

export type ShadowUnit = '' | 'px' | 'em' | 'rem' | 'pt';

export interface ShadowLength {
  value: number;
  unit: ShadowUnit;
}

export interface ShadowEntry {
  x: ShadowLength;
  y: ShadowLength;
  blur: ShadowLength | null;
  /** As written; `null` when left out (the text color). */
  color: string | null;
}

export interface SplitShadow {
  /** Every shadow but the shadow part, in their order. */
  stroke: ShadowEntry[];
  shadow: ShadowEntry | null;
}

/** The shadow the Shadow row writes, in `em` of the text. */
export interface ShadowEffect {
  x: number;
  y: number;
  blur: number;
  /** `#rrggbb`. */
  color: string;
}

/** Px per unit, to compare reaches; Danbooru's note text is 14px. */
const PX_PER: Record<ShadowUnit, number> = {
  '': 0,
  px: 1,
  em: 14,
  rem: 16,
  pt: 4 / 3,
};
const LENGTH = /^([+-]?(?:\d+\.?\d*|\.\d+))(px|em|rem|pt)?$/i;
const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const NAME = /^[a-z]+$/i;
const COLOR_FUNCTION = /^(?:rgba?|hsla?)\([^()]*\)$/i;
const SIX_HEX = /^#[0-9a-f]{6}$/i;
/** Shadows further than the stroke by this much are the shadow part. */
const BEYOND = 1.2;
/** Stroke shadows whose reach differs more than this are not one stroke. */
const STROKE_SPREAD = 1.5;

/** Splits at the commas outside parentheses. */
function splitList(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < value.length; i++) {
    const ch = value[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      parts.push(value.slice(from, i));
      from = i + 1;
    }
  }
  parts.push(value.slice(from));
  return parts.map(p => p.trim());
}

/** Splits at white space outside parentheses. */
function splitTokens(entry: string): string[] {
  const tokens: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of entry) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && /\s/.test(ch)) {
      if (cur) tokens.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur) tokens.push(cur);
  return tokens;
}

function parseLength(token: string): ShadowLength | null {
  const m = LENGTH.exec(token);
  if (!m) {
    return null;
  }
  const value = Number(m[1]);
  const unit = (m[2]?.toLowerCase() ?? '') as ShadowUnit;
  // A bare number is a length only when it is 0.
  if (!Number.isFinite(value) || (unit === '' && value !== 0)) {
    return null;
  }
  return {value, unit};
}

function isColor(token: string): boolean {
  return HEX.test(token) || COLOR_FUNCTION.test(token) || NAME.test(token);
}

function parseEntry(entry: string): ShadowEntry | null {
  const tokens = splitTokens(entry);
  let color: string | null = null;
  if (tokens.length && isColor(tokens[0]) && !parseLength(tokens[0])) {
    color = tokens.shift()!;
  } else if (tokens.length && isColor(tokens[tokens.length - 1])) {
    color = tokens.pop()!;
  }
  if (tokens.length < 2 || tokens.length > 3) {
    return null;
  }
  const lengths = tokens.map(parseLength);
  if (lengths.some(l => l === null)) {
    return null;
  }
  const [x, y, blur = null] = lengths as ShadowLength[];
  if (blur && blur.value < 0) {
    return null;
  }
  return {x, y, blur, color};
}

/**
 * The shadows of a `text-shadow` value, in order: `[]` for none (an
 * empty value, `none`), `null` for one it can't read.
 */
export function parseTextShadow(value: string): ShadowEntry[] | null {
  const v = value.trim();
  if (v === '' || v.toLowerCase() === 'none') {
    return [];
  }
  const entries: ShadowEntry[] = [];
  for (const part of splitList(v)) {
    const entry = part ? parseEntry(part) : null;
    if (!entry) {
      return null;
    }
    entries.push(entry);
  }
  return entries;
}

const px = (l: ShadowLength | null): number =>
  l ? l.value * PX_PER[l.unit] : 0;
/** How far a shadow reaches from the letters, ignoring its blur. */
const reach = (e: ShadowEntry): number =>
  Math.max(Math.abs(px(e.x)), Math.abs(px(e.y)));

/**
 * The value as a stroke and a shadow part (see the file comment);
 * `null` when it can't be read that way. A single shadow is the shadow
 * part: it is a shadow, whatever drew it.
 */
export function splitTextShadow(value: string): SplitShadow | null {
  const entries = parseTextShadow(value);
  if (!entries) {
    return null;
  }
  if (entries.length === 0) {
    return {stroke: [], shadow: null};
  }
  if (entries.length === 1) {
    return {stroke: [], shadow: entries[0]};
  }
  const last = entries[entries.length - 1];
  const rest = entries.slice(0, -1);
  const reaches = rest.map(reach);
  if (reaches.some(r => r === 0)) {
    return null;
  }
  const most = Math.max(...reaches);
  const least = Math.min(...reaches);
  if (most > least * STROKE_SPREAD) {
    return null;
  }
  const lastReach = reach(last);
  if (
    lastReach > most * BEYOND ||
    (lastReach === 0 && px(last.blur) > 0) ||
    standsOut(last, rest)
  ) {
    return {stroke: rest, shadow: last};
  }
  if (lastReach >= least / STROKE_SPREAD && lastReach <= most * BEYOND) {
    return {stroke: entries, shadow: null};
  }
  return null;
}

/** Offsets closer than this, in px, fall in the same place. */
const SAME_PLACE_PX = 0.25;
const colorKey = (e: ShadowEntry): string =>
  e.color === null ? '' : (cssColorToHex(e.color) ?? e.color.toLowerCase());
const axial = (e: ShadowEntry): boolean => px(e.x) === 0 || px(e.y) === 0;

/** `last` can't be one more shadow of the stroke drawn by `rest`. */
function standsOut(last: ShadowEntry, rest: readonly ShadowEntry[]): boolean {
  const first = rest[0];
  const alike = (e: ShadowEntry): boolean =>
    colorKey(e) === colorKey(first) && px(e.blur) === px(first.blur);
  if (!rest.every(alike)) {
    return false;
  }
  return (
    !alike(last) ||
    (keepApart(rest) && rest.some(e => samePlace(e, last))) ||
    (rest.every(axial) && !axial(last))
  );
}

const samePlace = (a: ShadowEntry, b: ShadowEntry): boolean =>
  Math.abs(px(a.x) - px(b.x)) < SAME_PLACE_PX &&
  Math.abs(px(a.y) - px(b.y)) < SAME_PLACE_PX;

/**
 * Whether no two of the stroke's shadows fall in the same place. A
 * dense ring (sixteen shadows 0.01em apart) has neighbours that do,
 * and its last shadow next to one of them is just one more of the ring.
 */
function keepApart(entries: readonly ShadowEntry[]): boolean {
  // One shadow per cell at most: two in a cell are in the same place.
  const cell = (v: number): number => Math.floor(v / SAME_PLACE_PX);
  const seen = new Map<string, ShadowEntry>();
  for (const e of entries) {
    const cx = cell(px(e.x));
    const cy = cell(px(e.y));
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const near = seen.get(`${cx + dx},${cy + dy}`);
        if (near && samePlace(near, e)) {
          return false;
        }
      }
    }
    seen.set(`${cx},${cy}`, e);
  }
  return true;
}

/**
 * Whether `shadow` after `stroke` reads back as that stroke and that
 * shadow; when not, the shadow is drawn like the stroke and within it.
 */
export function textShadowFits(
  stroke: readonly ShadowEntry[],
  shadow: ShadowEntry,
): boolean {
  const split = splitTextShadow(joinTextShadow(stroke, shadow));
  return (
    split !== null &&
    split.shadow !== null &&
    formatShadowEntry(split.shadow) === formatShadowEntry(shadow)
  );
}

function formatLength(l: ShadowLength): string {
  return l.value === 0 ? '0' : `${l.value}${l.unit}`;
}

export function formatShadowEntry(e: ShadowEntry): string {
  const parts = [formatLength(e.x), formatLength(e.y)];
  if (e.blur) {
    parts.push(formatLength(e.blur));
  }
  if (e.color) {
    parts.push(e.color);
  }
  return parts.join(' ');
}

/** The value for a stroke and a shadow part; `''` for neither. */
export function joinTextShadow(
  stroke: readonly ShadowEntry[],
  shadow: ShadowEntry | null,
): string {
  return [...stroke, ...(shadow ? [shadow] : [])]
    .map(formatShadowEntry)
    .join(', ');
}

/** The stroke's shadows in `color`, their reach and blur kept. */
export function recolorShadows(
  entries: readonly ShadowEntry[],
  color: string,
): ShadowEntry[] {
  return entries.map(e => ({...e, color}));
}

/** Rounds to hundredths: the row's steps, without float noise. */
const round = (n: number): number => Math.round(n * 100) / 100;

/** The shadow entry for the Shadow row's effect. */
export function effectEntry(effect: ShadowEffect): ShadowEntry {
  if (
    ![effect.x, effect.y, effect.blur].every(Number.isFinite) ||
    effect.blur < 0 ||
    !SIX_HEX.test(effect.color)
  ) {
    throw new RangeError('Invalid shadow');
  }
  const em = (value: number): ShadowLength => ({
    value: round(value),
    unit: 'em',
  });
  return {
    x: em(effect.x),
    y: em(effect.y),
    blur: effect.blur > 0 ? em(effect.blur) : null,
    color: effect.color.toLowerCase(),
  };
}

/**
 * A shadow entry as the Shadow row's effect, in `em`: lengths in other
 * units are converted at Danbooru's 14px, and a color that is not an
 * opaque one (`cssColorToHex`) is `null` (the row keeps the one it
 * shows).
 */
export function entryEffect(e: ShadowEntry): {
  x: number;
  y: number;
  blur: number;
  color: string | null;
} {
  const em = (l: ShadowLength | null): number =>
    l ? round(px(l) / PX_PER.em) : 0;
  const color = e.color ? cssColorToHex(e.color) : null;
  return {x: em(e.x), y: em(e.y), blur: em(e.blur), color};
}

export type StrokeSide = 'top' | 'right' | 'bottom' | 'left';

/** A stroke as the style panel's Stroke picker draws one. */
export interface StrokeShape {
  /** `#rrggbb` when every shadow has that color; else `null`. */
  color: string | null;
  /**
   * The picker's thickness and sides when the stroke is one it would
   * write (hard shadows straight out by 1, 2 or 3 px, one per side);
   * `null` for any other shape, which a recolor keeps.
   */
  shape: {thickness: 1 | 2 | 3; sides: StrokeSide[]} | null;
}

/** Reads `stroke` back into the Stroke picker's color and shape. */
export function readStrokeShape(stroke: readonly ShadowEntry[]): StrokeShape {
  const hexes = stroke.map(e => (e.color ? cssColorToHex(e.color) : null));
  const color =
    hexes.length > 0 && hexes[0] !== null && hexes.every(h => h === hexes[0])
      ? hexes[0]
      : null;
  return {color, shape: pickerShape(stroke)};
}

function pickerShape(stroke: readonly ShadowEntry[]): StrokeShape['shape'] {
  const sides = new Set<StrokeSide>();
  let thickness: number | null = null;
  for (const e of stroke) {
    const lengths = [e.x, e.y].filter(l => l.value !== 0);
    if (lengths.length !== 1 || lengths[0].unit !== 'px' || px(e.blur) !== 0) {
      return null;
    }
    const x = px(e.x);
    const y = px(e.y);
    const t = Math.abs(x || y);
    if (thickness !== null && t !== thickness) {
      return null;
    }
    thickness = t;
    const side: StrokeSide =
      y < 0 ? 'top' : x > 0 ? 'right' : y > 0 ? 'bottom' : 'left';
    if (sides.has(side)) {
      return null;
    }
    sides.add(side);
  }
  if (thickness !== 1 && thickness !== 2 && thickness !== 3) {
    return null;
  }
  const order: StrokeSide[] = ['top', 'right', 'bottom', 'left'];
  return {thickness, sides: order.filter(s => sides.has(s))};
}

/**
 * How far past the stroke, in px, a shadow must reach to be seen: less
 * and it is a sliver under the stroke's edge.
 */
const SHOWS_PAST_PX = 0.5;

/**
 * Whether `shadow` is hidden under `stroke` when the text is drawn with
 * 1 em = `emPx` px: on every side it falls to, it reaches (offset plus
 * half its blur) no further than the stroke does there. A px stroke
 * keeps its size while an em shadow follows the font, so the same text
 * can show its shadow on a wide screen and hide it on a phone.
 */
export function shadowHiddenByStroke(
  stroke: readonly ShadowEntry[],
  shadow: ShadowEntry,
  emPx: number,
): boolean {
  if (stroke.length === 0 || !(emPx > 0)) {
    return false;
  }
  const len = (l: ShadowLength | null): number =>
    !l ? 0 : l.unit === 'em' ? l.value * emPx : l.value * PX_PER[l.unit];
  const reach = {right: 0, left: 0, down: 0, up: 0};
  for (const e of stroke) {
    const x = len(e.x);
    const y = len(e.y);
    reach.right = Math.max(reach.right, x);
    reach.left = Math.max(reach.left, -x);
    reach.down = Math.max(reach.down, y);
    reach.up = Math.max(reach.up, -y);
  }
  const x = len(shadow.x);
  const y = len(shadow.y);
  const spill = Math.abs(len(shadow.blur)) / 2;
  const sides: Array<[keyof typeof reach, number]> = [];
  if (x === 0 && y === 0) {
    sides.push(
      ['right', spill],
      ['left', spill],
      ['down', spill],
      ['up', spill],
    );
  } else {
    if (x !== 0) {
      sides.push([x > 0 ? 'right' : 'left', Math.abs(x) + spill]);
    }
    if (y !== 0) {
      sides.push([y > 0 ? 'down' : 'up', Math.abs(y) + spill]);
    }
  }
  return sides.every(([side, extent]) => extent <= reach[side] + SHOWS_PAST_PX);
}
