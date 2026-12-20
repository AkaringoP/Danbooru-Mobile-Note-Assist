/**
 * The style of the whole note's text: the `div` that holds all of it
 * (font size, alignment, wrapping, mirror) and what the elements around
 * the text add up to (Layer 1 — pure, part of `note-box-attrs`).
 */

import {
  MarkupTag,
  TagAttribute,
  readTagAttributes,
  scanTags,
  quoteAttr,
} from '../note-markup';
import {StyleMap, parseStyleAttr, serializeStyleAttr} from '../style-attr';
import {parseTextShadow} from '../text-shadow';
import {
  Located,
  isHtmlSpace,
  hasNonSpace,
  contentEnd,
  hasText,
  isBoxAttrsTag,
  matchingClose,
  locate,
  rewriteOpenTag,
} from './element';
import {isFeatherPair} from './feather';
import {isGradientPair} from './gradient';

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

/** An empty box settings element, soft edge or gradient at `tags[i]`. */
function isBoxPart(text: string, tags: MarkupTag[], i: number): boolean {
  return (
    isEmptyBoxAttrs(text, tags, i) ||
    isFeatherPair(text, tags, i) ||
    isGradientPair(text, tags, i)
  );
}

/**
 * Where the note's text sits: the body without the empty
 * `.note-box-attributes` elements at its start and end (duplicates
 * included), the soft edges (`isFeatherPair`) and gradients
 * (`isGradientPair`) there, or a tag the text ends in, white space
 * trimmed. Only tags at the edges are looked at, so this stays linear.
 */
export function contentRange(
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
      isBoxPart(text, tags, first)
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
    if (last > first && isBoxPart(text, tags, last - 1)) {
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
export function findWrapper(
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
export function pairTags(tags: MarkupTag[]): {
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

function chainFontFamily(chain: Holder[]): string | null {
  for (let k = chain.length - 1; k >= 0; k--) {
    const {tag, attrs, style} = chain[k];
    const declared = style.get('font-family')?.trim();
    if (declared) {
      return declared;
    }
    const face = attrs.find(a => a.name === 'face');
    if (tag.name === 'font' && face?.value.trim()) {
      return face.value.trim();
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

/**
 * The font size of the element the mirror and the softening go on, as
 * a factor of the base: `wrapper`'s, times `inner`'s when that is a
 * `div` inside it (a box settings element's). `null` when a size can't
 * be worked out here.
 */
function holderScale(
  wrapper: Wrapper | null,
  inner: Wrapper | null,
): number | null {
  const chain: Holder[] = [];
  if (wrapper) chain.push(wrapper);
  if (inner && inner !== wrapper) chain.push(inner);
  const percent = chainFontScale(chain);
  return percent === null ? null : percent / 100;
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

export function setWrapperStyle(text: string, patch: WholeNotePatch): string {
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
  if (patch.fontFamily !== undefined) {
    if (patch.fontFamily !== null && !FONT_FAMILY.test(patch.fontFamily)) {
      throw new RangeError(`Invalid font-family: ${patch.fontFamily}`);
    }
    updates.push(['font-family', patch.fontFamily]);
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
  if (patch.color !== undefined) {
    if (patch.color !== null && patch.color !== THEME_TEXT_COLOR) {
      throw new RangeError(`Invalid color: ${patch.color}`);
    }
    updates.push(['color', patch.color]);
  }
  const out = updates.length ? writeWrapperStyle(text, updates, false) : text;
  // The mirror and the softening go on a `div` of their own inside a
  // box settings element that holds the text: that element's
  // `transform` is the box's rotation, and a `filter` on it would blur
  // its background too.
  const inside: [string, string | null][] = [];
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
      const scale = softenTargetScale(out);
      if (scale) {
        const em = Math.round((soften / scale) * 10000) / 10000;
        inside.push(['filter', `blur(${em}em)`]);
      }
    }
  }
  return inside.length ? writeWrapperStyle(out, inside, true) : out;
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
    const open = `<div style=${quoteAttr(serializeStyleAttr(style))}>`;
    if (!hasText(text, tags)) {
      // Nothing to wrap yet: an empty one where the text will go,
      // before the box settings element (`blankNoteCaret`).
      return open + '</div>' + text;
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
      open +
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
