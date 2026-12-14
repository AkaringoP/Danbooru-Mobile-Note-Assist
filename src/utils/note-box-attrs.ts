/**
 * The box settings of an embedded note (Layer 1 — pure).
 *
 * On a post with embedded notes, Danbooru copies five properties of
 * the first `.note-box-attributes` element in a note body onto the
 * note's box, and its first `level-N` class (`notes.js`
 * `copy_style_attributes`). These helpers read and change that element
 * where the controls work — in the body text — and leave the rest of
 * the body as written. Tags are read with `scanTags`, one linear pass
 * per call.
 */

import {
  MarkupTag,
  TagAttribute,
  readTagAttributes,
  scanTags,
} from './note-markup';
import {cssColorToHex} from './color';
import {StyleMap, parseStyleAttr, serializeStyleAttr} from './style-attr';
import {
  ShadowEntry,
  SplitShadow,
  joinTextShadow,
  shadowHiddenByStroke,
  textShadowFits,
  parseTextShadow,
  splitTextShadow,
} from './text-shadow';

export const BOX_ATTRS_CLASS = 'note-box-attributes';
export const MAX_BOX_LEVEL = 5;

export type BoxProperty =
  | 'background-color'
  | 'border-radius'
  | 'transform'
  | 'justify-content'
  | 'align-items';

/** What Danbooru copies onto the box (`Note.COPY_ATTRIBUTES`). */
export const BOX_PROPERTIES: readonly BoxProperty[] = [
  'background-color',
  'border-radius',
  'transform',
  'justify-content',
  'align-items',
];

export interface BoxAttrsElement {
  tagName: string;
  /** The open tag. */
  start: number;
  openEnd: number;
  /** The matching close tag; both are `text.length` when it has none. */
  closeStart: number;
  end: number;
  /** Declarations of its `style`, character references decoded. */
  style: Map<string, string>;
  classes: string[];
  /** The first `level-N` class, as Danbooru reads it; 0 for none. */
  level: number;
  /** Whether anything but white space sits between its tags. */
  hasContent: boolean;
}

export interface BoxSettings {
  /**
   * The values Danbooru copies onto the box, as declared (trimmed).
   * Properties it would not copy are left out (see `readBoxSettings`).
   */
  values: Partial<Record<BoxProperty, string>>;
  level: number;
}

/**
 * A change to the box settings. A key left out is kept as it is;
 * `null` takes the declaration out. Values must be what the controls
 * produce — anything else throws, so a payload never carries a value
 * that could break out of its declaration.
 */
export interface BoxPatch {
  /** `#rrggbb`. */
  backgroundColor?: string | null;
  /** A value `parseBorderRadius` reads; written back in its shortest form. */
  borderRadius?: string | null;
  /**
   * Degrees. Replaces the first `rotate()` of the transform (the one
   * Danbooru uses) and keeps any other function; 0 or `null` takes it
   * out, since Danbooru treats `rotate(0deg)` as a rotation too.
   */
  rotate?: number | null;
  justifyContent?: string | null;
  alignItems?: string | null;
  /** 0–5. */
  level?: number;
}

export interface WholeNoteStyle {
  /** The `font-size` of the `div` that holds all of the text. */
  fontSize: string | null;
  /**
   * The size the text is shown at, in percent of Danbooru's base size,
   * through every element that holds all of it (100 when none sets
   * one); `null` when a size can't be worked out here (`rem`, `calc()`).
   */
  fontPercent: number | null;
  /** The alignment the text gets from the elements that hold all of it. */
  textAlign: string | null;
  /** The `white-space` of the `div` that holds all of the text. */
  whiteSpace: string | null;
  /**
   * How that `div` mirrors the text (`readTextFlip` of its
   * `transform`): `null` not at all, `undefined` when it has a
   * transform that is no plain mirror.
   */
  flip: TextFlip | null | undefined;
}

/** The text mirrored left to right, top to bottom, or both ways. */
export type TextFlip = 'h' | 'v' | 'both';

/** `null` takes the declaration out; a key left out is kept. */
export interface WholeNotePatch {
  /** `N%`. */
  fontSize?: string | null;
  textAlign?: string | null;
  /** Set on the `div` only: elements inside keep their own. */
  whiteSpace?: string | null;
  /** The `div`'s `transform`: a mirror, or none. */
  flip?: TextFlip | null;
  /** The `div`'s `text-shadow`, as is (`patchTextShadow` builds it). */
  textShadow?: string | null;
}

export type RadiusUnit = 'px' | '%' | 'em';

export interface RadiusLength {
  value: number;
  /** `null` only for 0, which needs none. */
  unit: RadiusUnit | null;
}

type Corners = [RadiusLength, RadiusLength, RadiusLength, RadiusLength];

/** Corners in CSS order: top-left, top-right, bottom-right, bottom-left. */
export interface CornerRadii {
  horizontal: Corners;
  vertical: Corners;
}

// NoteSanitizer keeps a class only on these.
const CLASS_TAGS = new Set(['div', 'span', 'p']);
const LEVEL_CLASS = /^level-([1-5])$/;
// notes.js: value.match(/rotate\([^)]+\)/) — case-sensitive, first one.
const ROTATE = /rotate\([^)]+\)/;
// A list of transform functions whose arguments nest one level at most
// (`calc()`). Alternatives start on different characters: linear.
const TRANSFORM_LIST =
  /^(?:\s*(?:matrix(?:3d)?|translate(?:[xyz]|3d)?|scale(?:[xyz]|3d)?|rotate(?:[xyz]|3d)?|skew[xy]?|perspective)\((?:[^()]|\([^()]*\))+\))+\s*$/i;
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const HEX_ALPHA = /^#(?:[0-9a-f]{3}([0-9a-f])|[0-9a-f]{6}([0-9a-f]{2}))$/;
const COLOR_FUNCTION =
  /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\((.*)\)$/;
const CSS_WIDE_KEYWORD = /^(?:initial|inherit|unset|revert|revert-layer)$/;
const CORNER_LONGHANDS = [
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
const FOLDED_WITH: Partial<Record<BoxProperty, string>> = {
  'background-color': 'background',
  'justify-content': 'align-content',
  'align-items': 'justify-items',
};
const PERCENT = /^\d+(?:\.\d+)?%$/;
/** The `transform` each text mirror is written as. */
const FLIP_TRANSFORM: Record<TextFlip, string> = {
  h: 'scaleX(-1)',
  v: 'scaleY(-1)',
  both: 'scale(-1)',
};
const TRANSFORM_FUNCTION = /[a-z0-9]+\([^()]*\)/y;
const UNIT_FACTOR = /^-?1(?:\.0+)?$/;
const RADIUS_LENGTH = /^\+?(\d+(?:\.\d*)?|\.\d+)(px|%|em)?$/i;
// NoteSanitizer's keywords for the two properties.
const JUSTIFY_CONTENT = new Set([
  'normal',
  'start',
  'end',
  'flex-start',
  'flex-end',
  'center',
  'left',
  'right',
  'space-between',
  'space-around',
  'space-evenly',
  'stretch',
]);
const ALIGN_ITEMS = new Set([
  'normal',
  'stretch',
  'center',
  'start',
  'end',
  'flex-start',
  'flex-end',
  'self-start',
  'self-end',
  'baseline',
]);
const TEXT_ALIGN = new Set([
  'left',
  'right',
  'center',
  'justify',
  'start',
  'end',
]);
const WHITE_SPACE = new Set([
  'normal',
  'nowrap',
  'wrap',
  'pre',
  'pre-wrap',
  'pre-line',
  'break-spaces',
]);

interface Located extends BoxAttrsElement {
  tag: MarkupTag;
  index: number;
  attrs: TagAttribute[];
}

const isHtmlSpace = (ch: string): boolean =>
  ch === ' ' || ch === '\n' || ch === '\t' || ch === '\r' || ch === '\f';

function hasNonSpace(text: string, from: number, to: number): boolean {
  for (let i = from; i < to; i++) {
    if (!isHtmlSpace(text[i])) {
      return true;
    }
  }
  return false;
}

// Line breaks are not blank here: Danbooru turns them into <br>.
const isBlank = (ch: string): boolean =>
  ch === ' ' || ch === '\t' || ch === '\f';

/**
 * Whether `[from, to)` shows anything: text, a line break or an
 * element (`tags[first..last)` are the tags inside it). A close tag
 * with nothing to close shows nothing, nor does a tag the text ends in.
 */
function holdsContent(
  text: string,
  tags: MarkupTag[],
  first: number,
  last: number,
  from: number,
  to: number,
): boolean {
  let at = from;
  for (let j = first; j < last; j++) {
    const tag = tags[j];
    if (tag.kind === 'open' || (tag.kind === 'void' && tag.name)) {
      return true;
    }
    for (let i = at; i < tag.start; i++) {
      if (!isBlank(text[i])) {
        return true;
      }
    }
    at = tag.end;
  }
  for (let i = at; i < to; i++) {
    if (!isBlank(text[i])) {
      return true;
    }
  }
  return false;
}

/** Whether the body shows any text (white space and tags aside). */
function hasText(text: string, tags: MarkupTag[]): boolean {
  let at = 0;
  for (const tag of tags) {
    if (hasNonSpace(text, at, tag.start)) {
      return true;
    }
    at = tag.end;
  }
  return hasNonSpace(text, at, text.length);
}

/** Where a tag the text ends in starts (it swallows the rest), else the end. */
function contentEnd(text: string, tags: MarkupTag[]): number {
  const last = tags[tags.length - 1];
  return last && !last.name && last.end === text.length
    ? last.start
    : text.length;
}

function isBoxAttrsTag(text: string, tag: MarkupTag): TagAttribute[] | null {
  if (tag.kind !== 'open' || !CLASS_TAGS.has(tag.name)) {
    return null;
  }
  const attrs = readTagAttributes(text, tag);
  const classAttr = attrs.find(a => a.name === 'class');
  return classAttr && splitClasses(classAttr.value).includes(BOX_ATTRS_CLASS)
    ? attrs
    : null;
}

function splitClasses(value: string): string[] {
  return value.split(/[ \n\t\r\f]+/).filter(Boolean);
}

function levelOf(classes: string[]): number {
  for (const c of classes) {
    const m = LEVEL_CLASS.exec(c);
    if (m) {
      return Number(m[1]);
    }
  }
  return 0;
}

/**
 * The close tag that ends the open tag at `index`, or -1. Counts tags
 * of the same name only, which is how the HTML parser pairs `div` and
 * `span`; `p` cannot nest, so its first close tag ends it.
 */
function matchingClose(tags: MarkupTag[], index: number): number {
  const name = tags[index].name;
  let depth = 0;
  for (let j = index + 1; j < tags.length; j++) {
    const tag = tags[j];
    if (tag.name !== name) {
      continue;
    }
    if (tag.kind === 'open') {
      depth++;
    } else if (tag.kind === 'close') {
      if (depth === 0) {
        return j;
      }
      depth--;
    }
  }
  return -1;
}

function locate(text: string, tags: MarkupTag[]): Located | null {
  for (let i = 0; i < tags.length; i++) {
    const tag = tags[i];
    const attrs = isBoxAttrsTag(text, tag);
    if (!attrs) {
      continue;
    }
    const classes = splitClasses(attrs.find(a => a.name === 'class')!.value);
    const styleAttr = attrs.find(a => a.name === 'style');
    const close = matchingClose(tags, i);
    const closeStart = close === -1 ? text.length : tags[close].start;
    return {
      tagName: tag.name,
      start: tag.start,
      openEnd: tag.end,
      closeStart,
      end: close === -1 ? text.length : tags[close].end,
      style: parseStyleAttr(styleAttr ? styleAttr.value : ''),
      classes,
      level: levelOf(classes),
      hasContent: holdsContent(
        text,
        tags,
        i + 1,
        close === -1 ? tags.length : close,
        tag.end,
        closeStart,
      ),
      tag,
      index: i,
      attrs,
    };
  }
  return null;
}

function hasLaterBoxAttrs(
  text: string,
  tags: MarkupTag[],
  after: number,
): boolean {
  for (let i = after + 1; i < tags.length; i++) {
    if (isBoxAttrsTag(text, tags[i])) {
      return true;
    }
  }
  return false;
}

/** The first `.note-box-attributes` element, as Danbooru finds it. */
export function findBoxAttrs(text: string): BoxAttrsElement | null {
  const found = locate(text, scanTags(text));
  if (!found) {
    return null;
  }
  return {
    tagName: found.tagName,
    start: found.start,
    openEnd: found.openEnd,
    closeStart: found.closeStart,
    end: found.end,
    style: found.style,
    classes: found.classes,
    level: found.level,
    hasContent: found.hasContent,
  };
}

/**
 * Whether `after` is `before` with an empty box settings element put
 * in and not a character else changed: the note's own text is as it
 * was. `before` must have had no such element.
 */
export function isBoxAddedOnly(before: string, after: string): boolean {
  if (before === after || findBoxAttrs(before) !== null) {
    return false;
  }
  const found = findBoxAttrs(after);
  return (
    found !== null &&
    !found.hasContent &&
    after.slice(0, found.start) + after.slice(found.end) === before
  );
}

/**
 * Whether a color leaves the box see-through: Danbooru drops a
 * background color whose computed value has an alpha below 1
 * (`rgba(…)`). CSS-wide keywords compute to the parent's color or
 * `transparent`, which is see-through there.
 */
function isTranslucentColor(value: string): boolean {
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
function mergedBorderRadius(style: Map<string, string>): string | null {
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

// --- Rotation ------------------------------------------------------------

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

function rotationOf(transform: string | undefined): Rotation {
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

function placeOf(value: string | undefined): BoxPlace | null {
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

/** The patch that puts the text at `h`, `v` (the center takes both out). */
export function boxPositionPatch(h: BoxPlace, v: BoxPlace): BoxPatch {
  const value = (p: BoxPlace) =>
    p === 1 ? null : p === 0 ? 'flex-start' : 'flex-end';
  return {justifyContent: value(h), alignItems: value(v)};
}

/** Which way `mirrorBoxPatch` flips: across, down, or both (a half turn). */
export type MirrorAxis = 'h' | 'v' | 'both';

/** Where each corner (CSS order) goes in the flipped box. */
const MIRRORED_CORNER: Record<MirrorAxis, readonly number[]> = {
  h: [1, 0, 3, 2],
  v: [3, 2, 1, 0],
  both: [2, 3, 0, 1],
};

/**
 * The patch that turns the note's box into its mirror image while its
 * text stays readable: the corners swap sides, the angle turns the
 * other way (unless flipped both ways, which is a half turn of the
 * shape and keeps it) and the text's place in the box swaps ends.
 * Nothing else moves, the box included. `{}` when the box looks the
 * same flipped; `null` when the angle or the corners can't be read.
 */
export function mirrorBoxPatch(
  text: string,
  axis: MirrorAxis,
): BoxPatch | null {
  const {values} = readBoxSettings(text);
  const patch: BoxPatch = {};
  if (axis !== 'both') {
    const {declared, degrees} = readRotation(text);
    if (degrees === null) {
      return null;
    }
    if (declared && degrees !== 0) {
      patch.rotate = -degrees;
    }
  }
  const radius = values['border-radius'];
  if (radius !== undefined) {
    const radii = parseBorderRadius(radius);
    if (!radii) {
      return null;
    }
    const to = MIRRORED_CORNER[axis];
    const flip = (c: Corners) => to.map(i => c[i]) as Corners;
    const flipped = formatBorderRadius({
      horizontal: flip(radii.horizontal),
      vertical: flip(radii.vertical),
    });
    if (flipped !== formatBorderRadius(radii)) {
      patch.borderRadius = flipped;
    }
  }
  const swap = (p: BoxPlace | null) =>
    p === 0 ? 'flex-end' : p === 2 ? 'flex-start' : undefined;
  const {h, v} = readBoxPosition(text);
  if (axis !== 'v' && swap(h)) {
    patch.justifyContent = swap(h);
  }
  if (axis !== 'h' && swap(v)) {
    patch.alignItems = swap(v);
  }
  return patch;
}

/**
 * A `font-size` value in percent of its parent's size (`px` and
 * keywords against Danbooru's 14px base), rounded to 0.1; `null` for
 * one that can't be worked out here (`rem`, `calc()`, `smaller`).
 */
export function fontSizePercent(value: string): number | null {
  const v = value
    .replace(/!\s*important\s*$/i, '')
    .trim()
    .toLowerCase();
  const m = FONT_LENGTH.exec(v);
  let percent: number;
  if (m) {
    const n = Number(m[1]);
    percent =
      m[2] === 'px'
        ? (n / BASE_FONT_PX) * 100
        : m[2] === 'pt'
          ? ((n * 4) / 3 / BASE_FONT_PX) * 100
          : m[2] === 'em'
            ? n * 100
            : n;
  } else if (FONT_KEYWORD_PX.has(v)) {
    percent = (FONT_KEYWORD_PX.get(v)! / BASE_FONT_PX) * 100;
  } else {
    return null;
  }
  return Math.round(percent * 10) / 10;
}

// --- Border radius -------------------------------------------------------

function parseRadiusLength(s: string): RadiusLength | null {
  const m = RADIUS_LENGTH.exec(s);
  if (!m) {
    return null;
  }
  const value = Number(m[1]);
  if (value === 0) {
    return {value: 0, unit: null};
  }
  return m[2] ? {value, unit: m[2].toLowerCase() as RadiusUnit} : null;
}

function expandCorners(values: RadiusLength[]): Corners {
  const [a, b = a, c = a, d = b] = values;
  return [a, b, c, d];
}

/**
 * The eight radii of a `border-radius` value (one to four values,
 * optionally `/` and one to four more), or `null` for anything the
 * controls can't show: other units, `calc()`, negative numbers.
 */
export function parseBorderRadius(value: string): CornerRadii | null {
  const sides = value.split('/');
  if (sides.length > 2) {
    return null;
  }
  const lengths: RadiusLength[][] = [];
  for (const side of sides) {
    const parts = side.trim().split(/\s+/).filter(Boolean);
    if (parts.length < 1 || parts.length > 4) {
      return null;
    }
    const parsed = parts.map(parseRadiusLength);
    if (parsed.some(p => p === null)) {
      return null;
    }
    lengths.push(parsed as RadiusLength[]);
  }
  const horizontal = expandCorners(lengths[0]);
  return {
    horizontal,
    vertical: lengths[1] ? expandCorners(lengths[1]) : [...horizontal],
  };
}

function formatRadiusLength(l: RadiusLength): string {
  if (!Number.isFinite(l.value) || l.value < 0) {
    throw new RangeError(`Invalid radius: ${l.value}`);
  }
  const value = Math.round(l.value * 1000) / 1000;
  if (value === 0) {
    return '0';
  }
  if (!l.unit) {
    throw new RangeError(`Radius without a unit: ${l.value}`);
  }
  return `${value}${l.unit}`;
}

function compressCorners(corners: Corners): string {
  const [tl, tr, br, bl] = corners.map(formatRadiusLength);
  if (tr !== bl) {
    return `${tl} ${tr} ${br} ${bl}`;
  }
  if (tl !== br) {
    return `${tl} ${tr} ${br}`;
  }
  return tl === tr ? tl : `${tl} ${tr}`;
}

/** The shortest `border-radius` value for the eight radii. */
export function formatBorderRadius(radii: CornerRadii): string {
  const horizontal = compressCorners(radii.horizontal);
  const same = radii.horizontal.every(
    (h, i) => formatRadiusLength(h) === formatRadiusLength(radii.vertical[i]),
  );
  return same
    ? horizontal
    : `${horizontal} / ${compressCorners(radii.vertical)}`;
}

// --- Writing -------------------------------------------------------------

function quoteAttr(value: string): string {
  const escaped = value.replace(/&/g, '&amp;');
  if (escaped.includes('"') && !escaped.includes("'")) {
    return `'${escaped}'`;
  }
  return `"${escaped.replace(/"/g, '&quot;')}"`;
}

/**
 * The open tag with its `style` and `class` attributes replaced
 * (`null`: taken out, `undefined`: kept as written). A new attribute
 * goes before the tag's `>` (or `/>`).
 */
function rewriteOpenTag(
  text: string,
  tag: MarkupTag,
  attrs: TagAttribute[],
  changes: Readonly<Record<string, string | null | undefined>>,
): string {
  const edits: {from: number; to: number; insert: string}[] = [];
  let insertAt = tag.end - 1;
  if (text[insertAt - 1] === '/') {
    insertAt--;
  }
  for (const name of Object.keys(changes)) {
    const value = changes[name];
    if (value === undefined) {
      continue;
    }
    const attr = attrs.find(a => a.name === name);
    if (attr) {
      if (value === null) {
        // With the white space before it — unless the next attribute
        // follows with none, which that space then keeps apart.
        let from = attr.start;
        const next = text[attr.end];
        if (attr.end >= insertAt || isHtmlSpace(next)) {
          while (from > tag.nameEnd && isHtmlSpace(text[from - 1])) from--;
        }
        edits.push({from, to: attr.end, insert: ''});
      } else {
        edits.push({
          from: attr.start,
          to: attr.end,
          insert: `${name}=${quoteAttr(value)}`,
        });
      }
    } else if (value !== null) {
      const space = isHtmlSpace(text[insertAt - 1]) ? '' : ' ';
      edits.push({
        from: insertAt,
        to: insertAt,
        insert: `${space}${name}=${quoteAttr(value)}`,
      });
    }
  }
  // Last first, so the earlier offsets still hold.
  edits.sort((x, y) => y.from - x.from);
  let out = text.slice(tag.start, tag.end);
  for (const edit of edits) {
    out =
      out.slice(0, edit.from - tag.start) +
      edit.insert +
      out.slice(edit.to - tag.start);
  }
  return out;
}

/**
 * The transform with its first `rotate()` set, its other functions and
 * an `!important` kept. Anything but a list of transform functions
 * (`none`, a stray comma, an empty `rotate()`) is replaced whole: the
 * CSSOM would drop the declaration, new rotation and all.
 */
function withRotate(current: string | undefined, rotate: string): string {
  const {value, important} = splitImportant(current ?? '');
  if (!value || !TRANSFORM_LIST.test(value)) {
    return rotate;
  }
  let out = value;
  if (ROTATE.test(value)) {
    out = value.replace(ROTATE, rotate).replace(/\s+/g, ' ').trim();
  } else if (rotate) {
    out = `${value} ${rotate}`;
  }
  return out && important ? `${out} !important` : out;
}

/** A declaration's value without its `!important`, and whether it had one. */
function splitImportant(declared: string): {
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

function formatDegrees(degrees: number): string {
  const rounded = Math.round(degrees * 100) / 100;
  return rounded === 0 ? '' : `rotate(${rounded}deg)`;
}

type Update = (current: string | undefined) => string;

function checkedUpdates(patch: BoxPatch): Map<BoxProperty, Update> {
  const updates = new Map<BoxProperty, Update>();
  const set = (
    prop: BoxProperty,
    value: string | null | undefined,
    valid: (v: string) => boolean,
    format: (v: string) => string = v => v,
  ) => {
    if (value === undefined) {
      return;
    }
    if (value !== null && !valid(value)) {
      throw new RangeError(`Invalid ${prop}: ${value}`);
    }
    const written = value === null ? '' : format(value);
    updates.set(prop, () => written);
  };
  set(
    'background-color',
    patch.backgroundColor,
    v => HEX_COLOR.test(v),
    v => v.toLowerCase(),
  );
  set(
    'border-radius',
    patch.borderRadius,
    v => parseBorderRadius(v) !== null,
    v => formatBorderRadius(parseBorderRadius(v) as CornerRadii),
  );
  set('justify-content', patch.justifyContent, v => JUSTIFY_CONTENT.has(v));
  set('align-items', patch.alignItems, v => ALIGN_ITEMS.has(v));
  if (patch.rotate !== undefined) {
    if (patch.rotate !== null && !Number.isFinite(patch.rotate)) {
      throw new RangeError(`Invalid rotate: ${patch.rotate}`);
    }
    const rotate = patch.rotate === null ? '' : formatDegrees(patch.rotate);
    updates.set('transform', current =>
      // The angle it has, written another way (`10.0deg`, `0.25turn`).
      rotate &&
      current &&
      formatDegrees(rotationOf(current).degrees ?? NaN) === rotate
        ? current
        : withRotate(current, rotate),
    );
  }
  const level = patch.level;
  if (
    level !== undefined &&
    (!Number.isInteger(level) || level < 0 || level > MAX_BOX_LEVEL)
  ) {
    throw new RangeError(`Invalid level: ${level}`);
  }
  return updates;
}

/**
 * Whether the box already gets `value` for `prop` from `style`, written
 * another way (`#FFFFFF` for `#ffffff`, `0em 0em 0em 0em` for `0`,
 * `start` for `flex-start`). Such a write would change the text and
 * nothing on the image — and add a note version for it.
 */
function sameBoxValue(
  prop: BoxProperty,
  style: Map<string, string>,
  value: string,
): boolean {
  const current = style.get(prop);
  const partner = FOLDED_WITH[prop];
  if (!current || (partner && style.has(partner))) {
    return false;
  }
  if (prop === 'background-color') {
    return !isTranslucentColor(current) && cssColorToHex(current) === value;
  }
  if (prop === 'border-radius') {
    const radii = parseBorderRadius(mergedBorderRadius(style) ?? '');
    return radii !== null && formatBorderRadius(radii) === value;
  }
  if (prop === 'justify-content' || prop === 'align-items') {
    const place = placeOf(value);
    return place !== null && placeOf(current) === place;
  }
  return false;
}

/**
 * Changes the box settings in a note body. The first
 * `.note-box-attributes` element is changed in place, its other
 * declarations, classes and content kept — except a declaration that
 * would keep a value set here from reaching the box (a `background`
 * shorthand for a color, `justify-items` / `align-content` for the
 * alignments, corner longhands for the radius); with none, one is
 * added at the end. An element left without box settings is taken out — or,
 * when it wraps content, loses its class — unless the note has no
 * text (the element is then all there is: an empty body is not a
 * note) or another such element follows (Danbooru would read that one
 * instead). Those keep it, with `style=""`. Returns the text unchanged
 * when nothing changes — a value the box already has, however it is
 * written, is left as written.
 */
export function patchBoxAttrs(text: string, patch: BoxPatch): string {
  const updates = checkedUpdates(patch);
  const tags = scanTags(text);
  const found = locate(text, tags);
  if (!found) {
    const style = new Map<string, string>();
    for (const [prop, update] of updates) {
      const value = update(undefined);
      if (value) {
        style.set(prop, value);
      }
    }
    const level = patch.level ?? 0;
    if (style.size === 0 && level === 0) {
      return text;
    }
    const classes = level
      ? `${BOX_ATTRS_CLASS} level-${level}`
      : BOX_ATTRS_CLASS;
    const at = contentEnd(text, tags);
    return (
      text.slice(0, at) +
      `<div class=${quoteAttr(classes)} style=${quoteAttr(serializeStyleAttr(style))}></div>` +
      text.slice(at)
    );
  }

  const style = new StyleMap(found.style);
  let styleChanged = false;
  for (const [prop, update] of updates) {
    const current = style.get(prop);
    const value = update(current);
    if (value && sameBoxValue(prop, style, value)) {
      continue;
    }
    // A value set beside these would not reach the box (see
    // `readBoxSettings`). Taking the radius out takes them out too:
    // all four together would serialize as a `border-radius`.
    const hiding =
      prop === 'border-radius'
        ? CORNER_LONGHANDS.filter(c => style.has(c))
        : value && FOLDED_WITH[prop] && style.has(FOLDED_WITH[prop]!)
          ? [FOLDED_WITH[prop]!]
          : [];
    for (const name of hiding) {
      style.delete(name);
      styleChanged = true;
    }
    if (value === (current ?? '')) {
      continue;
    }
    styleChanged = true;
    if (value) {
      style.set(prop, value);
    } else {
      style.delete(prop);
    }
  }
  let classes = found.classes;
  if (patch.level !== undefined) {
    const kept = classes.filter(c => !LEVEL_CLASS.test(c));
    if (patch.level) {
      kept.push(`level-${patch.level}`);
    }
    if (kept.join(' ') !== classes.join(' ')) {
      classes = kept;
    }
  }
  const classesChanged = classes !== found.classes;
  if (!styleChanged && !classesChanged) {
    return text;
  }

  const before = text.slice(0, found.start);
  const after = text.slice(found.openEnd);
  const boxEmpty = style.size === 0 && levelOf(classes) === 0;
  if (
    boxEmpty &&
    hasText(text, tags) &&
    !hasLaterBoxAttrs(text, tags, found.index)
  ) {
    if (!found.hasContent) {
      // Left open, it runs to the end of the text: only its open tag
      // goes, not the close tags of other elements after it.
      const unclosed = found.closeStart === found.end;
      return (
        text.slice(0, found.start) +
        text.slice(unclosed ? found.openEnd : found.end)
      );
    }
    const rest = classes.filter(c => c !== BOX_ATTRS_CLASS);
    const tag = rewriteOpenTag(text, found.tag, found.attrs, {
      class: rest.length ? rest.join(' ') : null,
      style: null,
    });
    return before + tag + after;
  }
  const tag = rewriteOpenTag(text, found.tag, found.attrs, {
    class: classesChanged ? classes.join(' ') : undefined,
    style: styleChanged ? serializeStyleAttr(style) : undefined,
  });
  return before + tag + after;
}

// --- Whole-note text style -----------------------------------------------

interface Wrapper {
  tag: MarkupTag;
  attrs: TagAttribute[];
  /** `null` when it runs to the end of the text. */
  close: MarkupTag | null;
  style: Map<string, string>;
  isBoxAttrs: boolean;
}

/** Whether `tags[open]` and `tags[open + 1]` make an empty attribute element. */
function isEmptyBoxAttrs(
  text: string,
  tags: MarkupTag[],
  open: number,
): boolean {
  const tag = tags[open];
  const close = tags[open + 1];
  return (
    close !== undefined &&
    close.kind === 'close' &&
    close.name === tag.name &&
    !hasNonSpace(text, tag.end, close.start) &&
    isBoxAttrsTag(text, tag) !== null
  );
}

/**
 * Where the note's text sits: the body without the empty
 * `.note-box-attributes` elements at its start and end (duplicates
 * included) or a tag the text ends in, white space trimmed. Only tags
 * at the edges are looked at, so this stays linear.
 */
function contentRange(
  text: string,
  tags: MarkupTag[],
): {start: number; end: number} {
  let start = 0;
  let end = contentEnd(text, tags);
  let first = 0;
  let last = tags.length - 1;
  while (last >= 0 && tags[last].end > end) last--;
  for (;;) {
    while (start < end && isHtmlSpace(text[start])) start++;
    if (
      first < last &&
      tags[first].start === start &&
      isEmptyBoxAttrs(text, tags, first)
    ) {
      start = tags[first + 1].end;
      first += 2;
      continue;
    }
    break;
  }
  for (;;) {
    while (end > start && isHtmlSpace(text[end - 1])) end--;
    if (last < first || tags[last].end !== end) {
      break;
    }
    if (tags[last].kind === 'open' && isBoxAttrsTag(text, tags[last])) {
      // Left open at the end, with nothing after it.
      end = tags[last].start;
      last--;
      continue;
    }
    if (last > first && isEmptyBoxAttrs(text, tags, last - 1)) {
      end = tags[last - 1].start;
      last -= 2;
      continue;
    }
    break;
  }
  return {start, end};
}

/**
 * The `div` that holds all of the note's text, if there is one. Close
 * tags with nothing to close may sit around it (the HTML parser drops
 * them), and it may run to the end of the text unclosed.
 */
function findWrapper(
  text: string,
  tags: MarkupTag[],
  element: Located | null,
  range: {start: number; end: number},
): Wrapper | null {
  let index = tags.findIndex(t => t.start >= range.start);
  let at = range.start;
  while (
    index !== -1 &&
    index < tags.length &&
    tags[index].kind === 'close' &&
    tags[index].start < range.end &&
    !hasNonSpace(text, at, tags[index].start)
  ) {
    at = tags[index].end;
    index++;
  }
  const tag = tags[index];
  if (
    index === -1 ||
    !tag ||
    tag.start >= range.end ||
    tag.kind !== 'open' ||
    tag.name !== 'div' ||
    hasNonSpace(text, at, tag.start)
  ) {
    return null;
  }
  const close = matchingClose(tags, index);
  if (close !== -1) {
    at = tags[close].end;
    for (let j = close + 1; j < tags.length && tags[j].start < range.end; j++) {
      if (tags[j].kind !== 'close' || hasNonSpace(text, at, tags[j].start)) {
        return null;
      }
      at = tags[j].end;
    }
    if (hasNonSpace(text, at, range.end)) {
      return null;
    }
  }
  const attrs = readTagAttributes(text, tag);
  const styleAttr = attrs.find(a => a.name === 'style');
  return {
    tag,
    attrs,
    close: close === -1 ? null : tags[close],
    style: parseStyleAttr(styleAttr ? styleAttr.value : ''),
    isBoxAttrs: element !== null && element.start === tag.start,
  };
}

// Danbooru sizes embedded notes from the note container's parent, 14px.
const BASE_FONT_PX = 14;
const FONT_KEYWORD_PX = new Map([
  ['xx-small', 9],
  ['x-small', 10],
  ['small', 13],
  ['medium', 16],
  ['large', 18],
  ['x-large', 24],
  ['xx-large', 32],
  ['xxx-large', 48],
]);
// <font size="1"> … <font size="7">.
const FONT_ATTR_PX = [10, 13, 16, 18, 24, 32, 48];
const TAG_FONT_FACTOR = new Map([
  ['h1', 2],
  ['h2', 1.5],
  ['h3', 1.17],
  ['h5', 0.83],
  ['h6', 0.67],
  ['small', 1 / 1.2],
  ['big', 1.2],
]);
const FONT_LENGTH = /^(\d*\.?\d+)(px|pt|em|%)$/;
const FONT_ATTR = /^\s*([+-]?)(\d+)/;
// Elements whose own text-align lines up their text.
const BLOCK_TAGS = new Set([
  'div',
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'li',
  'td',
  'th',
]);

/** For each open tag, the index of its close tag (-1: none), in one pass. */
function pairTags(tags: MarkupTag[]): {
  closeOf: Int32Array;
  paired: Uint8Array;
} {
  const closeOf = new Int32Array(tags.length).fill(-1);
  const paired = new Uint8Array(tags.length);
  const open = new Map<string, number[]>();
  tags.forEach((tag, i) => {
    if (tag.kind === 'open') {
      const stack = open.get(tag.name);
      if (stack) {
        stack.push(i);
      } else {
        open.set(tag.name, [i]);
      }
    } else if (tag.kind === 'close') {
      const j = open.get(tag.name)?.pop();
      if (j !== undefined) {
        closeOf[j] = i;
        paired[i] = 1;
      }
    }
  });
  return {closeOf, paired};
}

interface Holder {
  tag: MarkupTag;
  attrs: TagAttribute[];
  style: Map<string, string>;
}

/**
 * The elements that each hold all of `[from, to)`, outermost first:
 * nothing but white space, close tags with nothing to close and
 * elements without text (`<br>`, an empty background `div`, an empty
 * attribute element) may sit beside one. Each step looks only at what
 * the last one left out, so this stays linear.
 */
function holderChain(
  text: string,
  tags: MarkupTag[],
  from: number,
  to: number,
): Holder[] {
  const {closeOf, paired} = pairTags(tags);
  const openOf = new Int32Array(tags.length).fill(-1);
  closeOf.forEach((c, k) => {
    if (c !== -1) openOf[c] = k;
  });
  const chain: Holder[] = [];
  // Non-space characters outside tags before each tag, to tell in one
  // step whether an element holds text.
  const textBefore = new Int32Array(tags.length);
  let count = 0;
  let at0 = 0;
  tags.forEach((tag, k) => {
    for (let x = at0; x < tag.start; x++) {
      if (!isHtmlSpace(text[x])) count++;
    }
    textBefore[k] = count;
    at0 = tag.end;
  });
  // How many tags from `j` show no text: a stray close tag, a void
  // tag, or an element with no text inside (open tag to close tag).
  const skippable = (j: number): number => {
    const tag = tags[j];
    if (tag.kind === 'void' || (tag.kind === 'close' && !paired[j])) {
      return 1;
    }
    const c = closeOf[j];
    if (tag.kind === 'open' && c !== -1 && textBefore[c] === textBefore[j]) {
      return c - j + 1;
    }
    return 0;
  };
  let i = tags.findIndex(t => t.start >= from);
  while (i !== -1 && i < tags.length) {
    let at = from;
    for (;;) {
      while (at < to && isHtmlSpace(text[at])) at++;
      const n =
        i < tags.length && tags[i].start === at && at < to ? skippable(i) : 0;
      if (n && tags[i + n - 1].end <= to) {
        at = tags[i + n - 1].end;
        i += n;
        continue;
      }
      break;
    }
    const tag = tags[i];
    if (!tag || tag.start !== at || at >= to || tag.kind !== 'open') {
      break;
    }
    const c = closeOf[i];
    const closed = c !== -1 && tags[c].end <= to;
    let after = closed ? tags[c].end : to;
    let j = closed ? c + 1 : tags.length;
    for (;;) {
      while (after < to && isHtmlSpace(text[after])) after++;
      let n =
        j < tags.length && tags[j].start === after && after < to
          ? skippable(j)
          : 0;
      // A close tag for an element opened inside the one just closed
      // (`<div><span>x</div></span>`): the element's own close tag
      // ended it, so this one has nothing to close — as `findWrapper`,
      // which the writes go by, takes it.
      if (
        !n &&
        closed &&
        j < tags.length &&
        tags[j].start === after &&
        after < to &&
        tags[j].kind === 'close' &&
        openOf[j] > i &&
        openOf[j] < c
      ) {
        n = 1;
      }
      if (n && tags[j + n - 1].end <= to) {
        after = tags[j + n - 1].end;
        j += n;
        continue;
      }
      break;
    }
    if (after < to) {
      break;
    }
    const attrs = readTagAttributes(text, tag);
    const styleAttr = attrs.find(a => a.name === 'style');
    chain.push({
      tag,
      attrs,
      style: parseStyleAttr(styleAttr ? styleAttr.value : ''),
    });
    from = tag.end;
    to = closed ? tags[c].start : to;
    i++;
  }
  return chain;
}

/** The size the text is shown at through the chain, in percent of the base. */
function chainFontPercent(chain: Holder[]): number | null {
  const percent = chainFontScale(chain);
  return percent === null ? null : Math.round(percent * 10) / 10;
}

function chainFontScale(chain: Holder[]): number | null {
  let percent = 100;
  for (const {tag, attrs, style} of chain) {
    const declared = style.get('font-size');
    let px: number | null = null;
    let factor: number | null = null;
    if (declared !== undefined) {
      const v = declared
        .replace(/!\s*important\s*$/i, '')
        .trim()
        .toLowerCase();
      const m = FONT_LENGTH.exec(v);
      if (m) {
        const n = Number(m[1]);
        if (m[2] === 'px') px = n;
        else if (m[2] === 'pt') px = (n * 4) / 3;
        else factor = m[2] === 'em' ? n : n / 100;
      } else if (FONT_KEYWORD_PX.has(v)) {
        px = FONT_KEYWORD_PX.get(v)!;
      } else if (v === 'smaller' || v === 'larger') {
        factor = v === 'smaller' ? 1 / 1.2 : 1.2;
      } else {
        return null;
      }
    } else if (tag.name === 'font') {
      const size = attrs.find(a => a.name === 'size');
      const m = size && FONT_ATTR.exec(size.value);
      if (m) {
        const n = m[1]
          ? 3 + (m[1] === '-' ? -1 : 1) * Number(m[2])
          : Number(m[2]);
        px = FONT_ATTR_PX[Math.min(7, Math.max(1, n)) - 1];
      }
    } else if (TAG_FONT_FACTOR.has(tag.name)) {
      factor = TAG_FONT_FACTOR.get(tag.name)!;
    }
    if (px !== null) {
      percent = (px / BASE_FONT_PX) * 100;
    } else if (factor !== null) {
      percent *= factor;
    }
  }
  return percent;
}

/** The alignment the innermost block in the chain declares. */
function chainTextAlign(chain: Holder[]): string | null {
  for (let k = chain.length - 1; k >= 0; k--) {
    const {tag, attrs, style} = chain[k];
    if (!BLOCK_TAGS.has(tag.name)) {
      continue;
    }
    const declared = style.get('text-align');
    if (declared) {
      return declared.trim().toLowerCase();
    }
    const align = attrs.find(a => a.name === 'align');
    if (align && (tag.name === 'div' || tag.name === 'p') && align.value) {
      return align.value.trim().toLowerCase();
    }
  }
  return null;
}

/** The `transform` a text mirror is written as (a fixed keyword). */
export function textFlipTransform(flip: TextFlip): string {
  return FLIP_TRANSFORM[flip];
}

/**
 * The mirror a `transform` stands for: `null` for none (no value,
 * `none`, or scales that cancel out), `undefined` for anything that is
 * not only `scale` / `scaleX` / `scaleY` by 1 or −1 — a rotation, a
 * `calc()` — which the Mirror row then leaves alone.
 */
export function readTextFlip(
  transform: string | null | undefined,
): TextFlip | null | undefined {
  const value = (transform ?? '').toLowerCase().replace(/\s+/g, '');
  if (value === '' || value === 'none') {
    return null;
  }
  // One function after another from the start, each match anchored:
  // a search that may begin anywhere is quadratic on a long value
  // without a `(`.
  const functions: string[] = [];
  TRANSFORM_FUNCTION.lastIndex = 0;
  for (let at = 0; at < value.length; at = TRANSFORM_FUNCTION.lastIndex) {
    TRANSFORM_FUNCTION.lastIndex = at;
    const m = TRANSFORM_FUNCTION.exec(value);
    if (!m) {
      return undefined;
    }
    functions.push(m[0]);
  }
  let x = 1;
  let y = 1;
  for (const fn of functions) {
    const open = fn.indexOf('(');
    const name = fn.slice(0, open);
    const args = fn.slice(open + 1, -1).split(',');
    if (args.length > 2 || !args.every(a => UNIT_FACTOR.test(a))) {
      return undefined;
    }
    const [a, b = a] = args.map(Number);
    if (name === 'scale') {
      x *= a;
      y *= b;
    } else if (name === 'scalex' && args.length === 1) {
      x *= a;
    } else if (name === 'scaley' && args.length === 1) {
      y *= a;
    } else {
      return undefined;
    }
  }
  if (x < 0) {
    return y < 0 ? 'both' : 'h';
  }
  return y < 0 ? 'v' : null;
}

/**
 * The font size, line alignment, wrapping and mirror the note's text
 * as a whole is given: those of a `div` that holds all of it (the
 * element the Size & align and Mirror controls write to), or `null`.
 */
export function readWholeNoteStyle(text: string): WholeNoteStyle {
  const tags = scanTags(text);
  const range = contentRange(text, tags);
  const wrapper = findWrapper(text, tags, locate(text, tags), range);
  const chain = holderChain(text, tags, range.start, range.end);
  // A box settings element's `transform` is the box's rotation; the
  // mirror of text it holds is on the `div` inside it.
  const flipOn = wrapper?.isBoxAttrs
    ? innerWrapper(text, tags, wrapper, range).wrapper
    : wrapper;
  return {
    fontSize: wrapper?.style.get('font-size') ?? null,
    fontPercent: chainFontPercent(chain),
    textAlign: chainTextAlign(chain),
    whiteSpace: wrapper?.style.get('white-space')?.trim().toLowerCase() ?? null,
    flip: readTextFlip(flipOn?.style.get('transform')),
  };
}

/**
 * Sets the font size and line alignment of the note's text as a
 * whole, on the `div` that holds all of it; with none, wraps the text
 * in a new one (`<div style="font-size: 140%">…</div>`). A `div` this
 * leaves bare is unwrapped again. Elements inside it that also hold
 * all of the text lose their own value for what is set (`font-size`
 * or `<font size>`, `text-align` or `align`), which would win over it;
 * elements around part of the text keep theirs. A new wrapper also
 * drops the `</div>` tags inside that have nothing to close: the HTML
 * parser ignores them now, but they would close the wrapper.
 */
export function patchWholeNoteStyle(
  text: string,
  patch: WholeNotePatch,
): string {
  const stripped = stripInnerValues(text, patch);
  if (!patch.fontSize || !PERCENT.test(patch.fontSize)) {
    return setWrapperStyle(stripped, patch);
  }
  // What is left inside sizes by its tag (`<small>`, `<h1>`): set the
  // wrapper so that the text still comes out at the size asked for.
  const factor = (innerChain(stripped).percent ?? 100) / 100;
  const wanted = parseFloat(patch.fontSize);
  const fontSize =
    factor === 1
      ? patch.fontSize
      : `${Math.round((wanted / factor) * 100) / 100}%`;
  return setWrapperStyle(stripped, {...patch, fontSize});
}

/** The elements inside the wrapper (or the text, without one) that hold all of it. */
function innerChain(text: string): {
  chain: Holder[];
  percent: number | null;
} {
  const tags = scanTags(text);
  const range = contentRange(text, tags);
  const wrapper = findWrapper(text, tags, locate(text, tags), range);
  const chain = wrapper
    ? holderChain(
        text,
        tags,
        wrapper.tag.end,
        wrapper.close ? wrapper.close.start : range.end,
      )
    : holderChain(text, tags, range.start, range.end);
  return {chain, percent: chainFontScale(chain)};
}

/** Takes what `patch` sets off the elements inside the wrapper that hold all the text. */
function stripInnerValues(text: string, patch: WholeNotePatch): string {
  const {chain} = innerChain(text);
  const props: [string, string][] = [];
  if (patch.fontSize !== undefined) props.push(['font-size', 'size']);
  if (patch.textAlign !== undefined) props.push(['text-align', 'align']);
  let out = text;
  for (let k = chain.length - 1; k >= 0; k--) {
    const {tag, attrs, style} = chain[k];
    const changes: Record<string, string | null> = {};
    let styleChanged = false;
    for (const [prop, attr] of props) {
      if (style.delete(prop)) {
        styleChanged = true;
      }
      const legacy =
        attr === 'size'
          ? tag.name === 'font'
          : tag.name === 'div' || tag.name === 'p';
      if (legacy && attrs.some(a => a.name === attr)) {
        changes[attr] = null;
      }
    }
    if (styleChanged) {
      changes.style = style.size ? serializeStyleAttr(style) : null;
    }
    if (Object.keys(changes).length) {
      out =
        out.slice(0, tag.start) +
        rewriteOpenTag(text, tag, attrs, changes) +
        out.slice(tag.end);
    }
  }
  return out;
}

function setWrapperStyle(text: string, patch: WholeNotePatch): string {
  const updates: [string, string | null][] = [];
  if (patch.fontSize !== undefined) {
    if (patch.fontSize !== null && !PERCENT.test(patch.fontSize)) {
      throw new RangeError(`Invalid font-size: ${patch.fontSize}`);
    }
    updates.push(['font-size', patch.fontSize]);
  }
  if (patch.textAlign !== undefined) {
    if (patch.textAlign !== null && !TEXT_ALIGN.has(patch.textAlign)) {
      throw new RangeError(`Invalid text-align: ${patch.textAlign}`);
    }
    updates.push(['text-align', patch.textAlign]);
  }
  if (patch.whiteSpace !== undefined) {
    if (patch.whiteSpace !== null && !WHITE_SPACE.has(patch.whiteSpace)) {
      throw new RangeError(`Invalid white-space: ${patch.whiteSpace}`);
    }
    updates.push(['white-space', patch.whiteSpace]);
  }
  if (patch.textShadow !== undefined) {
    if (
      patch.textShadow !== null &&
      patch.textShadow !== 'none' &&
      !parseTextShadow(patch.textShadow)?.length
    ) {
      throw new RangeError(`Invalid text-shadow: ${patch.textShadow}`);
    }
    updates.push(['text-shadow', patch.textShadow]);
  }
  const out = updates.length ? writeWrapperStyle(text, updates, false) : text;
  if (patch.flip === undefined) {
    return out;
  }
  // The mirror goes on a `div` of its own inside a box settings
  // element that holds the text: that element's `transform` is the
  // box's rotation.
  return writeWrapperStyle(
    out,
    [['transform', patch.flip ? FLIP_TRANSFORM[patch.flip] : null]],
    true,
  );
}

/** The `div` inside `wrapper` that holds all of its content, if any. */
function innerWrapper(
  text: string,
  tags: MarkupTag[],
  wrapper: Wrapper,
  range: {start: number; end: number},
): {wrapper: Wrapper | null; range: {start: number; end: number}} {
  const inside = {
    start: wrapper.tag.end,
    end: wrapper.close ? wrapper.close.start : range.end,
  };
  return {wrapper: findWrapper(text, tags, null, inside), range: inside};
}

function writeWrapperStyle(
  text: string,
  updates: [string, string | null][],
  insideBoxAttrs: boolean,
): string {
  const tags = scanTags(text);
  const element = locate(text, tags);
  let range = contentRange(text, tags);
  let wrapper = findWrapper(text, tags, element, range);
  if (insideBoxAttrs && wrapper?.isBoxAttrs) {
    ({wrapper, range} = innerWrapper(text, tags, wrapper, range));
  }
  if (!wrapper) {
    const style = new Map<string, string>();
    for (const [prop, value] of updates) {
      if (value) {
        style.set(prop, value);
      }
    }
    if (style.size === 0) {
      return text;
    }
    let inner = '';
    let at = range.start;
    let depth = 0;
    for (const tag of tags) {
      if (
        tag.start < range.start ||
        tag.end > range.end ||
        tag.name !== 'div'
      ) {
        continue;
      }
      if (tag.kind === 'open') {
        depth++;
      } else if (tag.kind === 'close' && depth > 0) {
        depth--;
      } else if (tag.kind === 'close') {
        inner += text.slice(at, tag.start);
        at = tag.end;
      }
    }
    inner += text.slice(at, range.end);
    // A div left open inside would take the wrapper's close tag, and
    // the wrapper then runs to the end anyway.
    return (
      text.slice(0, range.start) +
      `<div style=${quoteAttr(serializeStyleAttr(style))}>` +
      inner +
      (depth === 0 ? '</div>' : '') +
      text.slice(range.end)
    );
  }

  const style = new StyleMap(wrapper.style);
  let changed = false;
  for (const [prop, value] of updates) {
    if ((style.get(prop) ?? null) === value) {
      continue;
    }
    changed = true;
    if (value) {
      style.set(prop, value);
    } else {
      style.delete(prop);
    }
  }
  if (!changed) {
    return text;
  }
  const {tag, close} = wrapper;
  if (
    style.size === 0 &&
    !wrapper.isBoxAttrs &&
    wrapper.attrs.every(a => a.name === 'style')
  ) {
    return close
      ? text.slice(0, tag.start) +
          text.slice(tag.end, close.start) +
          text.slice(close.end)
      : text.slice(0, tag.start) + text.slice(tag.end);
  }
  return (
    text.slice(0, tag.start) +
    rewriteOpenTag(text, tag, wrapper.attrs, {
      style: style.size ? serializeStyleAttr(style) : null,
    }) +
    text.slice(tag.end)
  );
}

// --- Text shadow (Task 6.32) --------------------------------------------

interface ShadowHolder {
  tag: MarkupTag;
  attrs: TagAttribute[];
  style: Map<string, string>;
  value: string;
  split: SplitShadow | null;
}

/** The elements in the note's text that declare a `text-shadow`, in order. */
function shadowHolders(
  text: string,
  tags: MarkupTag[],
  range: {start: number; end: number},
): ShadowHolder[] {
  const holders: ShadowHolder[] = [];
  for (const tag of tags) {
    if (
      tag.kind !== 'open' ||
      tag.start < range.start ||
      tag.start >= range.end ||
      !/text-shadow/i.test(text.slice(tag.start, tag.end))
    ) {
      continue;
    }
    const attrs = readTagAttributes(text, tag);
    const styleAttr = attrs.find(a => a.name === 'style');
    const style = parseStyleAttr(styleAttr ? styleAttr.value : '');
    const value = style.get('text-shadow');
    if (value !== undefined) {
      holders.push({tag, attrs, style, value, split: splitTextShadow(value)});
    }
  }
  return holders;
}

export interface NoteTextShadow {
  /** The first shadow part found (`splitTextShadow`), `null` for none. */
  shadow: ShadowEntry | null;
  /** Some `text-shadow` in the text can't be read as stroke and shadow. */
  custom: boolean;
}

/** The shadow the note's text is given (the Shadow row's part). */
export function readTextShadow(text: string): NoteTextShadow {
  const tags = scanTags(text);
  let shadow: ShadowEntry | null = null;
  let custom = false;
  for (const h of shadowHolders(text, tags, contentRange(text, tags))) {
    if (!h.split) {
      custom = true;
    } else if (!shadow && h.split.shadow) {
      shadow = h.split.shadow;
    }
  }
  return {shadow, custom};
}

/**
 * Gives all of the note's text `shadow` (`null`: none), behind any
 * stroke: on the `div` that holds all of it (a new one when there is
 * none), and on every element inside that declares its own
 * `text-shadow` — a stroke on part of the text — which would hide the
 * `div`'s. Each keeps its stroke part (`splitTextShadow`); `none` stays
 * `none` when the shadow is taken out. A text with a `text-shadow` that
 * can't be split is returned as it is.
 */
/**
 * Whether `shadow` can go after every stroke in the text and still be
 * read as a shadow (`textShadowFits`); `patchTextShadow` writes nothing
 * otherwise. A note without a stroke always fits.
 */
export function textShadowFitsNote(text: string, shadow: ShadowEntry): boolean {
  const tags = scanTags(text);
  return shadowHolders(text, tags, contentRange(text, tags)).every(
    h => !h.split || textShadowFits(h.split.stroke, shadow),
  );
}

/**
 * Whether a shadow in the text sits hidden under a stroke drawn with it
 * (`shadowHiddenByStroke`), the text drawn with 1 em = `emPx` px.
 */
export function textShadowHidden(text: string, emPx: number): boolean {
  const tags = scanTags(text);
  return shadowHolders(text, tags, contentRange(text, tags)).some(
    h =>
      h.split !== null &&
      h.split.shadow !== null &&
      shadowHiddenByStroke(h.split.stroke, h.split.shadow, emPx),
  );
}

export function patchTextShadow(
  text: string,
  shadow: ShadowEntry | null,
): string {
  const tags = scanTags(text);
  const range = contentRange(text, tags);
  const wrapper = findWrapper(text, tags, locate(text, tags), range);
  const holders = shadowHolders(text, tags, range);
  if (
    holders.some(
      h =>
        !h.split ||
        (shadow &&
          h.split.stroke.length > 0 &&
          !textShadowFits(h.split.stroke, shadow)),
    )
  ) {
    return text;
  }
  const valueFor = (h: ShadowHolder): string =>
    !shadow && h.value.trim().toLowerCase() === 'none'
      ? 'none'
      : joinTextShadow(h.split!.stroke, shadow);
  let out = text;
  let wrapperValue: string | null | undefined = shadow
    ? joinTextShadow([], shadow)
    : undefined;
  for (let k = holders.length - 1; k >= 0; k--) {
    const h = holders[k];
    const next = valueFor(h);
    if (wrapper && h.tag.start === wrapper.tag.start) {
      wrapperValue = next || null;
      continue;
    }
    if (next === h.value) {
      continue;
    }
    const style = new StyleMap(h.style);
    if (next) {
      style.set('text-shadow', next);
    } else {
      style.delete('text-shadow');
    }
    out =
      out.slice(0, h.tag.start) +
      rewriteOpenTag(text, h.tag, h.attrs, {
        style: style.size ? serializeStyleAttr(style) : null,
      }) +
      out.slice(h.tag.end);
  }
  return wrapperValue === undefined
    ? out
    : setWrapperStyle(out, {textShadow: wrapperValue});
}

/**
 * The `text-shadow` the text in `[start, end)` gets: that of the
 * innermost element around all of it that declares one, or `null`.
 */
export function textShadowAt(
  text: string,
  start: number,
  end: number,
): string | null {
  const tags = scanTags(text);
  const {closeOf} = pairTags(tags);
  let found: string | null = null;
  tags.forEach((tag, i) => {
    if (tag.kind !== 'open' || tag.end > start) {
      return;
    }
    const close = closeOf[i];
    if (
      (close !== -1 && tags[close].start < end) ||
      !/text-shadow/i.test(text.slice(tag.start, tag.end))
    ) {
      return;
    }
    const styleAttr = readTagAttributes(text, tag).find(
      a => a.name === 'style',
    );
    const value = parseStyleAttr(styleAttr ? styleAttr.value : '').get(
      'text-shadow',
    );
    if (value !== undefined) {
      found = value;
    }
  });
  return found;
}

// --- Comparing -----------------------------------------------------------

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
