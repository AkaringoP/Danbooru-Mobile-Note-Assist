/**
 * The style of the whole note's text: the `div` that holds all of it
 * and what a change to it means (Layer 1 — pure, part of
 * `note-box-attrs`). Finding that `div` and adding up the elements
 * around the text is `text-holders` (Task 7.47); its `transform` is
 * `text-transform`, the spacing `text-spacing`, and writing on it
 * `text-wrapper` (Task 7.63).
 */

import {scanTags} from '../note-markup';
import {serializeStyleAttr} from '../style-attr';
import {parseTextShadow} from '../text-shadow';
import {hasText, locate, rewriteOpenTag} from './element';
import {
  Wrapper,
  chainFontFamily,
  chainFontPercent,
  chainLetterSpacing,
  chainLineHeight,
  chainTextAlign,
  NORMAL_LINE_HEIGHT,
  contentRange,
  findWrapper,
  holderChain,
  holderScale,
  innerWrapper,
} from './text-holders';
import {spreadLineHeight, writeLetterSpacing} from './text-spacing';
import {
  NO_STRETCH,
  TextFlip,
  TextStretch,
  readTextTransform,
  round4,
  textTransform,
} from './text-transform';
import {StyleUpdate, innerChain, writeWrapperStyle} from './text-wrapper';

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

/**
 * The font size, line alignment, wrapping and mirror the note's text
 * as a whole is given: those of a `div` that holds all of it (the
 * element the Size, Shape and Align controls write to), or `null`.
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
 * The mirror, the stretch, the slant and the softening go on a `div`
 * of their own inside a box settings element that holds the text: that
 * element's `transform` is the box's rotation, and a `filter` on it would blur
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
