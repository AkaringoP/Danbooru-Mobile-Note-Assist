/**
 * The style of the whole note's text: the `div` that holds all of it
 * (font size, alignment, wrapping, mirror) and its writes (Layer 1 —
 * pure, part of `note-box-attrs`). Finding that `div` and adding up
 * the elements around the text is `text-holders` (Task 7.47).
 */

import {MarkupTag, TextRange, scanTags, quoteAttr} from '../note-markup';
import {StyleMap, serializeStyleAttr} from '../style-attr';
import {parseTextShadow} from '../text-shadow';
import {hasText, locate, rewriteOpenTag} from './element';
import {
  Holder,
  Wrapper,
  chainFontFamily,
  chainFontPercent,
  chainFontScale,
  chainTextAlign,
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
   * How that `div` mirrors the text (`readTextFlip` of its
   * `transform`): `null` not at all, `undefined` when it has a
   * transform that is no plain mirror.
   */
  flip: TextFlip | null | undefined;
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

/** `null` takes the declaration out; a key left out is kept. */
export interface WholeNotePatch {
  /** `N%`. */
  fontSize?: string | null;
  textAlign?: string | null;
  /** A list of font names (`comic`, `'slab sans'`). */
  fontFamily?: string | null;
  /** Set on the `div` only: elements inside keep their own. */
  whiteSpace?: string | null;
  /** The `div`'s `transform`: a mirror, or none. */
  flip?: TextFlip | null;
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

/** The `transform` each text mirror is written as. */
const FLIP_TRANSFORM: Record<TextFlip, string> = {
  h: 'scaleX(-1)',
  v: 'scaleY(-1)',
  both: 'scale(-1)',
};

const TRANSFORM_FUNCTION = /[a-z0-9]+\([^()]*\)/y;

const UNIT_FACTOR = /^-?1(?:\.0+)?$/;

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
    fontFamily: chainFontFamily(chain),
    whiteSpace: wrapper?.style.get('white-space')?.trim().toLowerCase() ?? null,
    flip: readTextFlip(flipOn?.style.get('transform')),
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
  // softening is written again so it stays the same on the image.
  let patch = asked;
  if (asked.fontSize !== undefined && asked.soften === undefined) {
    const soften = readWholeNoteStyle(text).soften;
    if (soften) {
      patch = {...asked, soften};
    }
  }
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
  if (patch.fontFamily !== undefined) props.push(['font-family', 'face']);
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
  const out = updates.length ? writeWrapperStyle(text, updates, false) : text;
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
  return updates;
}

/**
 * The mirror and the softening go on a `div` of their own inside a
 * box settings element that holds the text: that element's
 * `transform` is the box's rotation, and a `filter` on it would blur
 * its background too. `text` is the note with the wrapper's own
 * values written, which the softening is measured against.
 */
function insideUpdates(patch: WholeNotePatch, text: string): StyleUpdate[] {
  const inside: StyleUpdate[] = [];
  if (patch.flip !== undefined) {
    inside.push(['transform', patch.flip ? FLIP_TRANSFORM[patch.flip] : null]);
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
