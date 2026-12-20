/**
 * Writing the box settings: a `BoxPatch` checked and applied to the
 * first box settings element, which is added when the note has none,
 * and the patches the Position pad and the flips build (Layer 1 —
 * pure, part of `note-box-attrs`).
 */

import {MarkupTag, scanTags, quoteAttr} from '../note-markup';
import {cssColorToHex} from '../color';
import {StyleMap, serializeStyleAttr} from '../style-attr';
import {
  BOX_ATTRS_CLASS,
  MAX_BOX_LEVEL,
  BoxProperty,
  LEVEL_CLASS,
  hasText,
  contentEnd,
  levelOf,
  locate,
  hasLaterBoxAttrs,
  rewriteOpenTag,
  Located,
} from './element';
import {
  Corners,
  CornerRadii,
  parseBorderRadius,
  formatBorderRadius,
} from './border-radius';
import {
  ROTATE,
  TRANSFORM_LIST,
  CORNER_LONGHANDS,
  FOLDED_WITH,
  PAGE_BACKGROUND,
  isPageBackground,
  isTranslucentColor,
  mergedBorderRadius,
  readBoxSettings,
  readRotation,
  rotationOf,
  BoxPlace,
  placeOf,
  readBoxPosition,
  splitImportant,
} from './box-settings';
import {patchFeather, readFeather} from './feather';
import {addThemeTextColor, removeThemeTextColor} from './whole-note-style';
import {
  BoxGradient,
  mirrorToward,
  patchGradient,
  readGradient,
  sameGradient,
} from './gradient';

/**
 * A change to the box settings. A key left out is kept as it is;
 * `null` takes the declaration out. Values must be what the controls
 * produce — anything else throws, so a payload never carries a value
 * that could break out of its declaration.
 */
export interface BoxPatch {
  /**
   * `#rrggbb`, or `PAGE_BACKGROUND` (v6.5): the page's background,
   * which takes the gradient and the soft edge off and gives the text
   * the page's text color; leaving it takes that color off again.
   */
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
  /**
   * The box's gradient (v6.4, Task 7.19); `null` makes it a plain
   * color again. Its first color becomes the box's color, whatever
   * `backgroundColor` says.
   */
  gradient?: BoxGradient | null;
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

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
  const gradient = readGradient(text);
  if (gradient === undefined) {
    return null;
  }
  if (gradient) {
    const toward = mirrorToward(gradient.toward, axis);
    if (toward.h !== gradient.toward.h || toward.v !== gradient.toward.v) {
      patch.gradient = {...gradient, toward};
    }
  }
  return patch;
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
    v => HEX_COLOR.test(v) || v === PAGE_BACKGROUND,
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
    if (isPageBackground(value)) {
      return isPageBackground(current);
    }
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
  // The page's background (Task 7.23) takes no gradient and no soft
  // edge — NoteSanitizer allows no `var()` there — and its text the
  // page's text color, which goes when the box leaves it.
  const toPage = patch.backgroundColor === PAGE_BACKGROUND;
  const out = patchBoxLayers(text, toPage ? {...patch, gradient: null} : patch);
  if (out === text) {
    return text;
  }
  const wasPage = isPageBackground(
    readBoxSettings(text).values['background-color'],
  );
  const isPage = isPageBackground(
    readBoxSettings(out).values['background-color'],
  );
  if (isPage && !wasPage) {
    return addThemeTextColor(patchFeather(out, null));
  }
  return wasPage && !isPage ? removeThemeTextColor(out) : out;
}

function patchBoxLayers(text: string, patch: BoxPatch): string {
  // The soft edge (Task 7.17) and the gradient (Task 7.19) follow the
  // box's color and corners: they are taken out, the box is changed
  // and they are written again. A gradient written another way stays
  // where it is, as written.
  const gradient = readGradient(text);
  const width = readFeather(text);
  if (
    gradient === undefined ||
    (!gradient && !width && patch.gradient === undefined)
  ) {
    return patchBoxElement(text, patch);
  }
  let want: BoxGradient | null;
  if (patch.gradient !== undefined) {
    want = patch.gradient;
  } else if (gradient && patch.backgroundColor === null) {
    want = null;
  } else if (gradient && patch.backgroundColor) {
    want = {...gradient, from: patch.backgroundColor.toLowerCase()};
  } else {
    want = gradient;
  }
  const boxPatch: BoxPatch = {...patch};
  delete boxPatch.gradient;
  if (want) {
    boxPatch.backgroundColor = want.from;
  }
  const bare = patchFeather(patchGradient(text, null), null);
  const next = patchBoxElement(bare, boxPatch);
  if (next === bare && sameGradient(want, gradient)) {
    return text;
  }
  if (want) {
    return patchGradient(next, want);
  }
  return width && !gradient ? patchFeather(next, width) : next;
}

function patchBoxElement(text: string, patch: BoxPatch): string {
  const updates = checkedUpdates(patch);
  const tags = scanTags(text);
  const found = locate(text, tags);
  if (!found) {
    return insertBoxElement(text, tags, updates, patch.level ?? 0);
  }
  const style = new StyleMap(found.style);
  const styleChanged = applyStyleUpdates(style, updates);
  const classes = levelClasses(found.classes, patch.level);
  const classesChanged = classes !== found.classes;
  if (!styleChanged && !classesChanged) {
    return text;
  }
  const boxEmpty = style.size === 0 && levelOf(classes) === 0;
  if (
    boxEmpty &&
    hasText(text, tags) &&
    !hasLaterBoxAttrs(text, tags, found.index)
  ) {
    return removeBoxSettings(text, found, classes);
  }
  const tag = rewriteOpenTag(text, found.tag, found.attrs, {
    class: classesChanged ? classes.join(' ') : undefined,
    style: styleChanged ? serializeStyleAttr(style) : undefined,
  });
  return text.slice(0, found.start) + tag + text.slice(found.openEnd);
}

/** A note with no box settings element: one is added if anything is set. */
function insertBoxElement(
  text: string,
  tags: MarkupTag[],
  updates: Map<BoxProperty, Update>,
  level: number,
): string {
  const style = new Map<string, string>();
  for (const [prop, update] of updates) {
    const value = update(undefined);
    if (value) {
      style.set(prop, value);
    }
  }
  if (style.size === 0 && level === 0) {
    return text;
  }
  const classes = level ? `${BOX_ATTRS_CLASS} level-${level}` : BOX_ATTRS_CLASS;
  const at = contentEnd(text, tags);
  return (
    text.slice(0, at) +
    `<div class=${quoteAttr(classes)} style=${quoteAttr(serializeStyleAttr(style))}></div>` +
    text.slice(at)
  );
}

/** Applies `updates` to `style`; true when it changed. */
function applyStyleUpdates(
  style: StyleMap,
  updates: Map<BoxProperty, Update>,
): boolean {
  let changed = false;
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
      changed = true;
    }
    if (value === (current ?? '')) {
      continue;
    }
    changed = true;
    if (value) {
      style.set(prop, value);
    } else {
      style.delete(prop);
    }
  }
  return changed;
}

/**
 * The element's classes with its level set to `level`: the same array
 * when nothing changes, so the caller can tell by identity.
 */
function levelClasses(classes: string[], level: number | undefined): string[] {
  if (level === undefined) {
    return classes;
  }
  const kept = classes.filter(c => !LEVEL_CLASS.test(c));
  if (level) {
    kept.push(`level-${level}`);
  }
  return kept.join(' ') !== classes.join(' ') ? kept : classes;
}

/**
 * A box settings element left with nothing to set, in a note with
 * text: it goes, or, holding text of its own, keeps its other classes.
 */
function removeBoxSettings(
  text: string,
  found: Located,
  classes: string[],
): string {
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
  return text.slice(0, found.start) + tag + text.slice(found.openEnd);
}
