/**
 * Reading the box settings the way Danbooru copies them — the five
 * properties, the level, the rotation and the text's place in the box —
 * and comparing two texts' settings (Layer 1 — pure, part of
 * `note-box-attrs`).
 */

import {BoxProperty, BOX_PROPERTIES, findBoxAttrs} from './element';
import {
  parseRadiusLength,
  parseBorderRadius,
  formatBorderRadius,
} from './border-radius';

export interface BoxSettings {
  /**
   * The values Danbooru copies onto the box, as declared (trimmed).
   * Properties it would not copy are left out (see `readBoxSettings`).
   */
  values: Partial<Record<BoxProperty, string>>;
  level: number;
}

// notes.js: value.match(/rotate\([^)]+\)/) — case-sensitive, first one.
export const ROTATE = /rotate\([^)]+\)/;

// A list of transform functions whose arguments nest one level at most
// (`calc()`). Alternatives start on different characters: linear.
export const TRANSFORM_LIST =
  /^(?:\s*(?:matrix(?:3d)?|translate(?:[xyz]|3d)?|scale(?:[xyz]|3d)?|rotate(?:[xyz]|3d)?|skew[xy]?|perspective)\((?:[^()]|\([^()]*\))+\))+\s*$/i;

const HEX_ALPHA = /^#(?:[0-9a-f]{3}([0-9a-f])|[0-9a-f]{6}([0-9a-f]{2}))$/;

const COLOR_FUNCTION =
  /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\((.*)\)$/;

const CSS_WIDE_KEYWORD = /^(?:initial|inherit|unset|revert|revert-layer)$/;

export const CORNER_LONGHANDS = [
  'border-top-left-radius',
  'border-top-right-radius',
  'border-bottom-right-radius',
  'border-bottom-left-radius',
] as const;

/**
 * normalize_sizes writes every element's style through the CSSOM
 * before Danbooru reads the box settings, and the CSSOM serializes a
 * property set together with these as a shorthand (`background`,
 * `place-content`, `place-items`), which Danbooru's `prop:` match no
 * longer finds.
 */
export const FOLDED_WITH: Partial<Record<BoxProperty, string>> = {
  'background-color': 'background',
  'justify-content': 'align-content',
  'align-items': 'justify-items',
};

/**
 * The page's own background as a box color (v6.5, Task 7.23): a cover
 * over a see-through part of the picture, where the page shows through
 * on every theme. NoteSanitizer lets `var()` through in
 * `background-color`, and Danbooru keeps it: it computes opaque.
 */
export const PAGE_BACKGROUND = 'var(--body-background-color)';

// Custom property names are case-sensitive; `var` is not.
const PAGE_BACKGROUND_VALUE = /^[vV][aA][rR]\(\s*--body-background-color\s*\)$/;

/** Whether a box color is the page's background (`PAGE_BACKGROUND`). */
export function isPageBackground(value: string | undefined): boolean {
  return value !== undefined && PAGE_BACKGROUND_VALUE.test(value.trim());
}

/**
 * Whether a color leaves the box see-through: Danbooru drops a
 * background color whose computed value has an alpha below 1
 * (`rgba(…)`). CSS-wide keywords compute to the parent's color or
 * `transparent`, which is see-through there.
 */
export function isTranslucentColor(value: string): boolean {
  const v = value.trim().toLowerCase();
  if (v === 'transparent' || CSS_WIDE_KEYWORD.test(v)) {
    return true;
  }
  const hex = HEX_ALPHA.exec(v);
  if (hex) {
    const alpha = hex[1] ?? hex[2];
    return alpha !== 'f' && alpha !== 'ff';
  }
  const fn = COLOR_FUNCTION.exec(v);
  if (!fn) {
    return false;
  }
  const args = fn[1];
  const slash = args.lastIndexOf('/');
  let alpha: string | undefined;
  if (slash !== -1) {
    alpha = args.slice(slash + 1);
  } else if (!v.startsWith('color(')) {
    alpha = args.split(',')[3];
  }
  if (alpha === undefined) {
    return false;
  }
  alpha = alpha.trim();
  if (alpha === 'none') {
    return true;
  }
  const n = parseFloat(alpha);
  if (Number.isNaN(n)) {
    return false;
  }
  return alpha.endsWith('%') ? n < 100 : n < 1;
}

/**
 * Applies the corner longhands declared after `border-radius` to it,
 * as the CSSOM does; `null` when a value can't be read.
 */
export function mergedBorderRadius(style: Map<string, string>): string | null {
  const shorthand = style.get('border-radius');
  if (shorthand === undefined) {
    return null;
  }
  const order = [...style.keys()];
  const at = order.indexOf('border-radius');
  const later = CORNER_LONGHANDS.filter(c => order.indexOf(c) > at);
  if (later.length === 0) {
    return shorthand;
  }
  const radii = parseBorderRadius(shorthand);
  if (!radii) {
    return null;
  }
  for (const corner of later) {
    const parts = style.get(corner)!.trim().split(/\s+/);
    const h = parts.length <= 2 ? parseRadiusLength(parts[0]) : null;
    const v = parts.length === 2 ? parseRadiusLength(parts[1]) : h;
    if (!h || !v) {
      return null;
    }
    const i = CORNER_LONGHANDS.indexOf(corner);
    radii.horizontal[i] = h;
    radii.vertical[i] = v;
  }
  return formatBorderRadius(radii);
}

/**
 * The settings Danbooru copies from the first `.note-box-attributes`
 * element: a background color only while it is opaque and not folded
 * into a `background` shorthand, the alignments only while not folded
 * into `place-*`, the radius with later corner longhands applied.
 */
export function readBoxSettings(text: string): BoxSettings {
  const found = findBoxAttrs(text);
  const values: Partial<Record<BoxProperty, string>> = {};
  if (!found) {
    return {values, level: 0};
  }
  const style = found.style;
  for (const prop of BOX_PROPERTIES) {
    let value = style.get(prop);
    const partner = FOLDED_WITH[prop];
    if (!value || (partner && style.has(partner))) {
      continue;
    }
    if (prop === 'background-color' && isTranslucentColor(value)) {
      continue;
    }
    if (prop === 'border-radius') {
      value = mergedBorderRadius(style) ?? value;
    }
    values[prop] = value;
  }
  return {values, level: found.level};
}

const ANGLE =
  /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(deg|grad|rad|turn)?$/i;

const DEGREES_PER: Record<string, number> = {
  deg: 1,
  grad: 0.9,
  rad: 180 / Math.PI,
  turn: 360,
};

/** The rotation a `transform` value gives the box, as Danbooru reads it. */
export interface Rotation {
  /** Whether it has a `rotate()` (Danbooru's rotation, even at 0). */
  declared: boolean;
  /**
   * Its angle in degrees, rounded to 0.01; 0 when none is declared,
   * `null` when the controls can't read it (`calc()`, `var()`).
   */
  degrees: number | null;
}

/** The first `rotate()` of the note's box settings (see `Rotation`). */
export function readRotation(text: string): Rotation {
  return rotationOf(readBoxSettings(text).values.transform);
}

export function rotationOf(transform: string | undefined): Rotation {
  // A value that is no list of transform functions is dropped by the
  // CSSOM Danbooru reads the rotation from: the box is not turned,
  // whatever `rotate(…)` the text holds (`rotate(-2deg),`).
  const {value} = splitImportant(transform ?? '');
  const rotate = TRANSFORM_LIST.test(value) ? ROTATE.exec(value) : null;
  if (!rotate) {
    return {declared: false, degrees: 0};
  }
  const m = ANGLE.exec(rotate[0].slice('rotate('.length, -1).trim());
  if (!m || (!m[2] && Number(m[1]) !== 0)) {
    return {declared: true, degrees: null};
  }
  const degrees = Number(m[1]) * (m[2] ? DEGREES_PER[m[2].toLowerCase()] : 1);
  return Number.isFinite(degrees)
    ? {declared: true, degrees: Math.round(degrees * 100) / 100 || 0}
    : {declared: true, degrees: null};
}

/** A place along one axis of the box: start, center or end. */
export type BoxPlace = 0 | 1 | 2;

/**
 * Where the box puts the text (`justify-content` across, `align-items`
 * down, Danbooru's box being a row flexbox); `null` on an axis whose
 * value isn't one of the three places (`space-between`, `stretch`, …).
 */
export interface BoxPosition {
  h: BoxPlace | null;
  v: BoxPlace | null;
}

const PLACE_START = new Set(['start', 'flex-start', 'self-start', 'left']);

const PLACE_END = new Set(['end', 'flex-end', 'self-end', 'right']);

export function placeOf(value: string | undefined): BoxPlace | null {
  if (value === undefined) {
    return 1;
  }
  const v = value
    .trim()
    .toLowerCase()
    .replace(/^(?:safe|unsafe)\s+/, '');
  if (v === 'center') return 1;
  if (PLACE_START.has(v)) return 0;
  if (PLACE_END.has(v)) return 2;
  return null;
}

/** The note's text position in its box, from its box settings. */
export function readBoxPosition(text: string): BoxPosition {
  const {values} = readBoxSettings(text);
  return {
    h: placeOf(values['justify-content']),
    v: placeOf(values['align-items']),
  };
}

/** A declaration's value without its `!important`, and whether it had one. */
export function splitImportant(declared: string): {
  value: string;
  important: boolean;
} {
  const trimmed = declared.trimEnd();
  if (trimmed.slice(-9).toLowerCase() === 'important') {
    const rest = trimmed.slice(0, -9).trimEnd();
    if (rest.endsWith('!')) {
      return {value: rest.slice(0, -1).trimEnd(), important: true};
    }
  }
  return {value: trimmed, important: false};
}

const normalizeValue = (v: string): string =>
  v.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * The box settings as Danbooru applies them, normalized for
 * comparison: only the first `rotate()` of a transform counts, and a
 * radius is compared by its eight values.
 */
function effectiveSettings(text: string): Map<string, string> {
  const {values, level} = readBoxSettings(text);
  const out = new Map<string, string>();
  for (const prop of BOX_PROPERTIES) {
    const raw = values[prop];
    if (!raw) {
      continue;
    }
    if (prop === 'transform') {
      const rotate = ROTATE.exec(raw);
      if (rotate) {
        out.set(prop, normalizeValue(rotate[0]));
      }
    } else if (prop === 'border-radius') {
      const radii = parseBorderRadius(raw);
      out.set(prop, radii ? formatBorderRadius(radii) : normalizeValue(raw));
    } else {
      out.set(prop, normalizeValue(raw));
    }
  }
  if (level) {
    out.set('level', String(level));
  }
  return out;
}

/** Whether the body gives its box any setting Danbooru would apply. */
export function hasBoxSettings(text: string): boolean {
  return effectiveSettings(text).size > 0;
}

/** Whether two bodies give their boxes different settings. */
export function boxSettingsDiffer(a: string, b: string): boolean {
  const x = effectiveSettings(a);
  const y = effectiveSettings(b);
  if (x.size !== y.size) {
    return true;
  }
  for (const [key, value] of x) {
    if (y.get(key) !== value) {
      return true;
    }
  }
  return false;
}
