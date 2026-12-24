/**
 * The style of the whole note's text: the `div` that holds all of it
 * (font size, alignment, wrapping, mirror) and its writes (Layer 1 —
 * pure, part of `note-box-attrs`). Finding that `div` and adding up
 * the elements around the text is `text-holders` (Task 7.47).
 */

import {
  MarkupTag,
  TextRange,
  quoteAttr,
  readTagAttributes,
  scanTags,
} from '../note-markup';
import {StyleMap, parseStyleAttr, serializeStyleAttr} from '../style-attr';
import {parseTextShadow} from '../text-shadow';
import {hasText, isBoxAttrsTag, locate, rewriteOpenTag} from './element';
import {
  Holder,
  Wrapper,
  chainFontFamily,
  chainFontPercent,
  chainFontScale,
  chainLetterSpacing,
  chainLineHeight,
  chainTextAlign,
  LINE_HEIGHT_RESET,
  NORMAL_LINE_HEIGHT,
  lineHeightFactor,
  contentRange,
  findWrapper,
  holderChain,
  holderScale,
  innerWrapper,
} from './text-holders';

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
  /**
   * The `font-family` the text gets from the elements that hold all of
   * it (the innermost that sets one, or a `<font face>`), as written
   * (v6.1, Task 7.3).
   */
  fontFamily: string | null;
  /** The `white-space` of the `div` that holds all of the text. */
  whiteSpace: string | null;
  /**
   * How that `div` mirrors the text (`readTextTransform` of its
   * `transform`): `null` not at all, `undefined` when it has a
   * transform that is more than a scale and a slant.
   */
  flip: TextFlip | null | undefined;
  /**
   * How far that `transform` stretches the text sideways and up and
   * down (v6.8, Task 7.61), 1 for not at all; with `flip` undefined it
   * says nothing.
   */
  stretch: TextStretch;
  /**
   * The angle, in degrees, that `transform` slants the lines by
   * (`skewY`, v6.9, Task 7.62): above 0 they fall to the right, the
   * letters staying upright. With `flip` undefined it says nothing.
   */
  slant: number;
  /**
   * An element inside that `div` that also holds all of the text has a
   * `transform` of its own, which `flip`, `stretch` and `slant` don't
   * count.
   */
  innerTransform: boolean;
  /**
   * The letter spacing the elements that hold all of the text give it
   * (the innermost that sets one), in `em` of the size the text is
   * shown at; 0 with none, `undefined` for a value that can't be
   * worked out here (v6.8, Task 7.61).
   */
  letterSpacing: number | undefined;
  /**
   * The line height, as a factor of the size the text is shown at:
   * `null` with none (Danbooru's 1.25), `undefined` for a value that
   * can't be worked out here (v6.8, Task 7.61).
   */
  lineHeight: number | null | undefined;
  /**
   * How much the text is softened (v6.3, Task 7.16): the `blur()` of the
   * `filter` on the element the mirror goes on, in `em` of Danbooru's
   * base note size (14px at 100%) whatever font size that element has.
   * `null` with none; `undefined` for a `filter` that is no plain blur
   * in `em`, or one whose size can't be worked out here.
   */
  soften: number | null | undefined;
  /**
   * The `color` of the `div` that holds all of the text, as written
   * (trimmed); v6.5, Task 7.23.
   */
  color: string | null;
}

/** The text mirrored left to right, top to bottom, or both ways. */
export type TextFlip = 'h' | 'v' | 'both';

/** Factors above 0. */
export interface TextStretch {
  x: number;
  y: number;
}

/** `null` takes the declaration out; a key left out is kept. */
export interface WholeNotePatch {
  /** `N%`. */
  fontSize?: string | null;
  textAlign?: string | null;
  /** A list of font names (`comic`, `'slab sans'`). */
  fontFamily?: string | null;
  /** Set on the `div` only: elements inside keep their own. */
  whiteSpace?: string | null;
  /** The `div`'s `transform`: a mirror, or none. The rest is kept. */
  flip?: TextFlip | null;
  /**
   * How far the same `transform` stretches the text up and down, as a
   * factor (`null` or 1: not at all). The rest of it is kept.
   */
  stretchY?: number | null;
  /** Its slant in degrees (`null` or 0: none). The rest is kept. */
  slant?: number | null;
  /** In `em` of the size the text is shown at; `null` or 0: none. */
  letterSpacing?: number | null;
  /** A factor of the font size; `null`: Danbooru's own. */
  lineHeight?: number | null;
  /** The `div`'s `text-shadow`, as is (`patchTextShadow` builds it). */
  textShadow?: string | null;
  /**
   * The softening, in `em` of the base size (`WholeNoteStyle.soften`),
   * written as a `filter: blur()` on the mirror's element against that
   * element's own size; 0 or `null` takes it out.
   */
  soften?: number | null;
  /** The `div`'s `color`: the page's text color (v6.5), or none. */
  color?: typeof THEME_TEXT_COLOR | null;
}

/**
 * The page's text color (v6.5, Task 7.23). Danbooru draws an embedded
 * note's text black on every theme; on a box in the page's background
 * (`PAGE_BACKGROUND`) the text takes the page's own text color instead,
 * which reads on that background on every theme.
 */
export const THEME_TEXT_COLOR = 'var(--text-color)';

// Custom property names are case-sensitive; `var` is not.
const THEME_TEXT_COLOR_VALUE = /^[vV][aA][rR]\(\s*--text-color\s*\)$/;

/** Whether a `color` is the page's text color (`THEME_TEXT_COLOR`). */
export function isThemeTextColor(value: string | null | undefined): boolean {
  return typeof value === 'string' && THEME_TEXT_COLOR_VALUE.test(value.trim());
}

const PERCENT = /^\d+(?:\.\d+)?%$/;
// Names, quoted or not, and commas: nothing that could end the value.
const FONT_FAMILY = /^[A-Za-z0-9 ,'"-]+$/;

const TRANSFORM_FUNCTION = /[a-z0-9]+\([^()]*\)/y;

const SCALE_FACTOR = /^([+-]?(?:\d+\.?\d*|\.\d+))(%?)$/;

const ANGLE = /^([+-]?(?:\d+\.?\d*|\.\d+))(deg|grad|rad|turn)?$/;

const ANGLE_UNIT_DEGREES: Readonly<Record<string, number>> = {
  deg: 1,
  grad: 0.9,
  rad: 180 / Math.PI,
  turn: 360,
};

const SOFTEN_FILTER = /^blur\(\s*(\d*\.?\d+)em\s*\)$/;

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

const NO_STRETCH: TextStretch = {x: 1, y: 1};

const round4 = (n: number): number => Math.round(n * 10000) / 10000;

const RADIANS = Math.PI / 180;

/** A `transform` of the text, taken apart. */
export interface TextTransform {
  flip: TextFlip | null;
  stretch: TextStretch;
  /** Degrees; above 0 the lines fall to the right. */
  slant: number;
}

/**
 * The `transform` a mirror, a stretch and a slant are written as, in
 * its shortest form (`scaleX(-1)`, `scaleY(1.5)`, `skewY(16deg)
 * scale(-1, 1.5)`), or `null` for none of them. The slant goes first:
 * its angle is then the one the lines have, whatever the letters are
 * stretched by.
 */
export function textTransform(
  flip: TextFlip | null,
  stretch: TextStretch = NO_STRETCH,
  slant = 0,
): string | null {
  const x = round4(stretch.x) * (flip === 'h' || flip === 'both' ? -1 : 1);
  const y = round4(stretch.y) * (flip === 'v' || flip === 'both' ? -1 : 1);
  const angle = round4(slant);
  const parts: string[] = [];
  if (angle) {
    parts.push(`skewY(${angle}deg)`);
  }
  if (y === 1) {
    if (x !== 1) {
      parts.push(`scaleX(${x})`);
    }
  } else if (x === 1) {
    parts.push(`scaleY(${y})`);
  } else {
    parts.push(x === y ? `scale(${x})` : `scale(${x}, ${y})`);
  }
  return parts.join(' ') || null;
}

/**
 * The mirror, the stretch and the slant a `transform` stands for: none
 * for no value or `none`, `undefined` for anything that is not only
 * `scale` / `scaleX` / `scaleY` / `skewY` by plain numbers — a
 * rotation, a `skewX()`, a `calc()`, a scale by 0 — which the Mirror,
 * Height and Slant controls then leave alone.
 */
export function readTextTransform(
  transform: string | null | undefined,
): TextTransform | undefined {
  const value = (transform ?? '').toLowerCase().replace(/\s+/g, '');
  if (value === '' || value === 'none') {
    return {flip: null, stretch: NO_STRETCH, slant: 0};
  }
  // All of these leave upright lines upright, so the product of any of
  // them, in any order, is one slant after one scale:
  // x' = x·px, y' = drop·px + y·py.
  let x = 1;
  let y = 1;
  let drop = 0;
  // One function after another from the start, each match anchored:
  // a search that may begin anywhere is quadratic on a long value
  // without a `(`.
  for (let at = 0; at < value.length; at = TRANSFORM_FUNCTION.lastIndex) {
    TRANSFORM_FUNCTION.lastIndex = at;
    const m = TRANSFORM_FUNCTION.exec(value);
    const step = m && uprightStep(m[0]);
    if (!step) {
      return undefined;
    }
    drop = drop * step.x + y * step.drop;
    x *= step.x;
    y *= step.y;
  }
  if (!(x && y && [x, y, drop].every(Number.isFinite))) {
    return undefined;
  }
  const flip = x < 0 ? (y < 0 ? 'both' : 'h') : y < 0 ? 'v' : null;
  return {
    flip,
    stretch: {x: round4(Math.abs(x)), y: round4(Math.abs(y))},
    slant: round4(Math.atan(drop / x) / RADIANS) || 0,
  };
}

/**
 * What one function does to a point: `x' = x·px`, `y' = drop·px + y·py`;
 * `null` for a function that does anything else.
 */
function uprightStep(fn: string): {x: number; y: number; drop: number} | null {
  const open = fn.indexOf('(');
  const name = fn.slice(0, open);
  const args = fn.slice(open + 1, -1).split(',');
  if (name === 'skewy') {
    const angle = args.length === 1 ? angleDegrees(args[0]) : null;
    return angle === null || Math.abs(angle) >= 90
      ? null
      : {x: 1, y: 1, drop: Math.tan(angle * RADIANS)};
  }
  if (args.length > (name === 'scale' ? 2 : 1)) {
    return null;
  }
  const factors: number[] = [];
  for (const arg of args) {
    const m = SCALE_FACTOR.exec(arg);
    if (!m) {
      return null;
    }
    factors.push(Number(m[1]) / (m[2] ? 100 : 1));
  }
  const [a, b = a] = factors;
  switch (name) {
    case 'scale':
      return {x: a, y: b, drop: 0};
    case 'scalex':
      return {x: a, y: 1, drop: 0};
    case 'scaley':
      return {x: 1, y: a, drop: 0};
    default:
      return null;
  }
}

/** A CSS angle in degrees; `null` for anything else. */
function angleDegrees(value: string): number | null {
  const m = ANGLE.exec(value);
  const n = m ? Number(m[1]) : NaN;
  if (!m || !(m[2] || n === 0)) {
    return null;
  }
  return n * (ANGLE_UNIT_DEGREES[m[2]] ?? 1);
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
  const scale = readTextTransform(flipOn?.style.get('transform'));
  return {
    fontSize: wrapper?.style.get('font-size') ?? null,
    fontPercent: chainFontPercent(chain),
    textAlign: chainTextAlign(chain),
    fontFamily: chainFontFamily(chain),
    whiteSpace: wrapper?.style.get('white-space')?.trim().toLowerCase() ?? null,
    flip: scale && scale.flip,
    stretch: scale?.stretch ?? NO_STRETCH,
    slant: scale?.slant ?? 0,
    innerTransform: chain.some(
      ({tag, style}) =>
        tag.start !== wrapper?.tag.start &&
        tag.start !== flipOn?.tag.start &&
        (style.get('transform') ?? 'none').trim().toLowerCase() !== 'none',
    ),
    letterSpacing: chainLetterSpacing(chain),
    lineHeight: chainLineHeight(chain),
    soften: readSoften(flipOn?.style.get('filter'), wrapper, flipOn),
    color: wrapper?.style.get('color')?.trim() ?? null,
  };
}

/**
 * Gives the note's text the page's text color, on the `div` that holds
 * all of it, unless that `div` has a color already. A note with no
 * text yet gets an empty one at its start, where the text will go
 * (`blankNoteCaret`).
 */
export function addThemeTextColor(text: string): string {
  return readWholeNoteStyle(text).color
    ? text
    : setWrapperStyle(text, {color: THEME_TEXT_COLOR});
}

/** Takes the page's text color off the `div` that holds the text, if it has it. */
export function removeThemeTextColor(text: string): string {
  return isThemeTextColor(readWholeNoteStyle(text).color)
    ? setWrapperStyle(text, {color: null})
    : text;
}

/**
 * Where text typed into a note with none goes: inside the empty `div`
 * at its start that would hold it (the one `addThemeTextColor` writes),
 * else the very start. `null` for a note with text.
 */
export function blankNoteCaret(text: string): number | null {
  const tags = scanTags(text);
  if (hasText(text, tags)) {
    return null;
  }
  const range = contentRange(text, tags);
  const wrapper = findWrapper(text, tags, locate(text, tags), range);
  return wrapper && !wrapper.isBoxAttrs && wrapper.tag.start === 0
    ? wrapper.tag.end
    : 0;
}

/**
 * The softening a `filter` stands for, in `em` of the base size: its
 * `blur()` scaled by the font size of the elements down to the one it
 * is on (`wrapper`, then `flipOn` when that is inside it).
 */
function readSoften(
  filter: string | undefined,
  wrapper: Wrapper | null,
  flipOn: Wrapper | null,
): number | null | undefined {
  const value = (filter ?? '').trim().toLowerCase();
  if (value === '' || value === 'none') {
    return null;
  }
  const m = SOFTEN_FILTER.exec(value);
  const scale = m && holderScale(wrapper, flipOn);
  if (!m || !scale) {
    return undefined;
  }
  const soften = Number(m[1]) * scale;
  return soften > 0 ? soften : null;
}

/** `holderScale` of where a softening written into `text` would go. */
function softenTargetScale(text: string): number | null {
  const tags = scanTags(text);
  const range = contentRange(text, tags);
  const wrapper = findWrapper(text, tags, locate(text, tags), range);
  const inner = wrapper?.isBoxAttrs
    ? innerWrapper(text, tags, wrapper, range).wrapper
    : null;
  return holderScale(wrapper, inner);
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
  asked: WholeNotePatch,
): string {
  // A new size changes what an `em` is on the softened element: the
  // softening is written again so it stays the same on the image. The
  // letter spacing goes with the letters: the same part of their size,
  // whichever element had set that size until now.
  let patch = asked;
  if (asked.fontSize !== undefined) {
    const {soften, letterSpacing} = readWholeNoteStyle(text);
    if (soften && asked.soften === undefined) {
      patch = {...patch, soften};
    }
    if (letterSpacing && asked.letterSpacing === undefined) {
      patch = {...patch, letterSpacing};
    }
  }
  const stripped = stripInnerValues(text, patch);
  if (patch.lineHeight !== undefined) {
    // On a text of its own: which elements follow is told by the value
    // the note had.
    const {lineHeight, ...rest} = patch;
    const had = readWholeNoteStyle(text).lineHeight ?? NORMAL_LINE_HEIGHT;
    const out = spreadLineHeight(
      setWrapperStyle(stripped, {lineHeight}),
      had,
      lineHeight ?? null,
    );
    return Object.keys(rest).length ? patchWholeNoteStyle(out, rest) : out;
  }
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
  const props: [string, string | null][] = [];
  if (patch.fontSize !== undefined) props.push(['font-size', 'size']);
  if (patch.textAlign !== undefined) props.push(['text-align', 'align']);
  if (patch.fontFamily !== undefined) props.push(['font-family', 'face']);
  if (patch.letterSpacing !== undefined) props.push(['letter-spacing', null]);
  if (patch.lineHeight !== undefined) props.push(['line-height', null]);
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
        attr === 'align'
          ? tag.name === 'div' || tag.name === 'p'
          : tag.name === 'font';
      if (attr && legacy && attrs.some(a => a.name === attr)) {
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

/**
 * Gives the elements inside the wrapper the note's line height too:
 * Danbooru's stylesheet sets its own on each of them again
 * (`LINE_HEIGHT_RESET`), so one bold word would keep its line at that
 * height. Those with a value of their own — neither `had`, the note's
 * until now, nor Danbooru's — keep it.
 */
function spreadLineHeight(
  text: string,
  had: number,
  next: number | null,
): string {
  const tags = scanTags(text);
  const range = contentRange(text, tags);
  const wrapper = findWrapper(text, tags, locate(text, tags), range);
  const start = wrapper ? wrapper.tag.end : range.start;
  const end = wrapper?.close ? wrapper.close.start : range.end;
  let out = '';
  let at = 0;
  for (const tag of tags) {
    if (
      tag.kind !== 'open' ||
      tag.start < start ||
      tag.end > end ||
      !LINE_HEIGHT_RESET.has(tag.name)
    ) {
      continue;
    }
    const attrs = readTagAttributes(text, tag);
    if (isBoxAttrsTag(text, tag)) {
      continue;
    }
    const style = parseStyleAttr(
      attrs.find(a => a.name === 'style')?.value ?? '',
    );
    const own = style.get('line-height');
    if (own === undefined) {
      if (next === null) {
        continue;
      }
    } else {
      const factor = lineHeightFactor(own, null);
      if (factor !== had && factor !== NORMAL_LINE_HEIGHT) {
        continue;
      }
      style.delete('line-height');
    }
    if (next !== null) {
      style.set('line-height', String(round4(next)));
    }
    out +=
      text.slice(at, tag.start) +
      rewriteOpenTag(text, tag, attrs, {
        style: style.size ? serializeStyleAttr(style) : null,
      });
    at = tag.end;
  }
  return out + text.slice(at);
}

type StyleUpdate = [string, string | null];

/**
 * The values set on the wrapper itself, each with the check a value
 * must pass: a value that fails it is a caller's bug, not user input.
 */
const WRAPPER_VALUES: ReadonlyArray<
  [
    (
      | 'fontSize'
      | 'textAlign'
      | 'fontFamily'
      | 'whiteSpace'
      | 'textShadow'
      | 'color'
    ),
    string,
    (value: string) => boolean,
  ]
> = [
  ['fontSize', 'font-size', v => PERCENT.test(v)],
  ['textAlign', 'text-align', v => TEXT_ALIGN.has(v)],
  ['fontFamily', 'font-family', v => FONT_FAMILY.test(v)],
  ['whiteSpace', 'white-space', v => WHITE_SPACE.has(v)],
  [
    'textShadow',
    'text-shadow',
    v => v === 'none' || !!parseTextShadow(v)?.length,
  ],
  ['color', 'color', v => v === THEME_TEXT_COLOR],
];

export function setWrapperStyle(text: string, patch: WholeNotePatch): string {
  const updates = wrapperUpdates(patch);
  let out = updates.length ? writeWrapperStyle(text, updates, false) : text;
  if (patch.letterSpacing !== undefined) {
    out = writeLetterSpacing(out, patch.letterSpacing ?? 0);
  }
  const inside = insideUpdates(patch, out);
  return inside.length ? writeWrapperStyle(out, inside, true) : out;
}

function wrapperUpdates(patch: WholeNotePatch): StyleUpdate[] {
  const updates: StyleUpdate[] = [];
  for (const [key, prop, valid] of WRAPPER_VALUES) {
    const value = patch[key];
    if (value === undefined) {
      continue;
    }
    if (value !== null && !valid(value)) {
      throw new RangeError(`Invalid ${prop}: ${value}`);
    }
    updates.push([prop, value]);
  }
  if (patch.lineHeight !== undefined) {
    const factor = patch.lineHeight;
    if (factor !== null && !(Number.isFinite(factor) && factor > 0)) {
      throw new RangeError(`Invalid line-height: ${factor}`);
    }
    updates.push([
      'line-height',
      factor === null ? null : String(round4(factor)),
    ]);
  }
  return updates;
}

/**
 * The letter spacing on the wrapper, in its own `em`: elements inside
 * may set the size the text is shown at, and inherit the length.
 * `text` has the wrapper's own font size written.
 */
function writeLetterSpacing(text: string, spacing: number): string {
  if (!Number.isFinite(spacing)) {
    throw new RangeError(`Invalid letter-spacing: ${spacing}`);
  }
  const em = round4(spacing * ((innerChain(text).percent ?? 100) / 100));
  return writeWrapperStyle(
    text,
    [['letter-spacing', em ? `${em}em` : null]],
    false,
  );
}

/**
 * The mirror, the stretch, the slant and the softening go on a `div` of their own inside a
 * box settings element that holds the text: that element's
 * `transform` is the box's rotation, and a `filter` on it would blur
 * its background too. `text` is the note with the wrapper's own
 * values written, which the softening is measured against.
 */
function insideUpdates(patch: WholeNotePatch, text: string): StyleUpdate[] {
  const inside: StyleUpdate[] = [];
  if (
    patch.flip !== undefined ||
    patch.stretchY !== undefined ||
    patch.slant !== undefined
  ) {
    const now = readWholeNoteStyle(text);
    const y = patch.stretchY === undefined ? now.stretch.y : patch.stretchY;
    if (y !== null && !(Number.isFinite(y) && y > 0)) {
      throw new RangeError(`Invalid stretch: ${y}`);
    }
    const slant = (patch.slant === undefined ? now.slant : patch.slant) ?? 0;
    if (!(Math.abs(slant) < 90)) {
      throw new RangeError(`Invalid slant: ${slant}`);
    }
    inside.push([
      'transform',
      textTransform(
        patch.flip === undefined ? (now.flip ?? null) : patch.flip,
        {x: now.stretch.x, y: y ?? 1},
        slant,
      ),
    ]);
  }
  if (patch.soften !== undefined) {
    const soften = patch.soften ?? 0;
    if (!Number.isFinite(soften) || soften < 0) {
      throw new RangeError(`Invalid soften: ${patch.soften}`);
    }
    if (soften === 0) {
      inside.push(['filter', null]);
    } else {
      const scale = softenTargetScale(text);
      if (scale) {
        const em = Math.round((soften / scale) * 10000) / 10000;
        inside.push(['filter', `blur(${em}em)`]);
      }
    }
  }
  return inside;
}

function writeWrapperStyle(
  text: string,
  updates: StyleUpdate[],
  insideBoxAttrs: boolean,
): string {
  const tags = scanTags(text);
  const element = locate(text, tags);
  let range = contentRange(text, tags);
  let wrapper = findWrapper(text, tags, element, range);
  if (insideBoxAttrs && wrapper?.isBoxAttrs) {
    ({wrapper, range} = innerWrapper(text, tags, wrapper, range));
  }
  return wrapper
    ? restyleWrapper(text, wrapper, updates)
    : wrapInNewDiv(text, tags, range, updates);
}

/** No wrapper yet: a new `div` around the text, if anything is set. */
function wrapInNewDiv(
  text: string,
  tags: MarkupTag[],
  range: TextRange,
  updates: StyleUpdate[],
): string {
  const style = new Map<string, string>();
  for (const [prop, value] of updates) {
    if (value) {
      style.set(prop, value);
    }
  }
  if (style.size === 0) {
    return text;
  }
  const open = `<div style=${quoteAttr(serializeStyleAttr(style))}>`;
  if (!hasText(text, tags)) {
    // Nothing to wrap yet: an empty one where the text will go,
    // before the box settings element (`blankNoteCaret`).
    return open + '</div>' + text;
  }
  const {inner, leftOpen} = withoutStrayDivCloses(text, tags, range);
  // A div left open inside would take the wrapper's close tag, and
  // the wrapper then runs to the end anyway.
  return (
    text.slice(0, range.start) +
    open +
    inner +
    (leftOpen ? '' : '</div>') +
    text.slice(range.end)
  );
}

/**
 * `range` of `text` without the `</div>` tags that have nothing to
 * close there, and whether a `div` opened in it is left open.
 */
function withoutStrayDivCloses(
  text: string,
  tags: MarkupTag[],
  range: TextRange,
): {inner: string; leftOpen: boolean} {
  let inner = '';
  let at = range.start;
  let depth = 0;
  for (const tag of tags) {
    if (tag.start < range.start || tag.end > range.end || tag.name !== 'div') {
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
  return {inner, leftOpen: depth > 0};
}

/** Sets `updates` on the wrapper; one left bare is unwrapped. */
function restyleWrapper(
  text: string,
  wrapper: Wrapper,
  updates: StyleUpdate[],
): string {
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
