/**
 * The elements that hold a note's text (Layer 1 — pure, part of
 * `note-box-attrs`; Task 7.47, split out of `whole-note-style`): where
 * the text starts and ends past the box settings and the soft edge or
 * gradient (`contentRange`), the `div` that holds all of it
 * (`findWrapper`), and what the elements around it add up to — the
 * size the text shows at, its alignment and font (`holderChain` and
 * the `chain*` readers).
 */

import {LINE_HEIGHT_NORMAL} from '../../config';
import {MarkupTag, TagAttribute, readTagAttributes} from '../note-markup';
import {parseStyleAttr} from '../style-attr';
import {
  Located,
  isHtmlSpace,
  hasNonSpace,
  contentEnd,
  isBoxAttrsTag,
  matchingClose,
} from './element';
import {isFeatherPair} from './feather';
import {isGradientPair} from './gradient';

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

export interface Wrapper {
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
 * From `at` (the next tag being `i`), past close tags with only white
 * space before each, up to `to`.
 */
function pastCloseTags(
  text: string,
  tags: MarkupTag[],
  at: number,
  i: number,
  to: number,
): {at: number; i: number} {
  while (
    i < tags.length &&
    tags[i].kind === 'close' &&
    tags[i].start < to &&
    !hasNonSpace(text, at, tags[i].start)
  ) {
    at = tags[i].end;
    i++;
  }
  return {at, i};
}

/** Whether nothing but close tags follows `tags[close]` up to `to`. */
function endsWithCloseTags(
  text: string,
  tags: MarkupTag[],
  close: number,
  to: number,
): boolean {
  const {at, i} = pastCloseTags(text, tags, tags[close].end, close + 1, to);
  return !(i < tags.length && tags[i].start < to) && !hasNonSpace(text, at, to);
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
  const first = tags.findIndex(t => t.start >= range.start);
  if (first === -1) {
    return null;
  }
  const {at, i} = pastCloseTags(text, tags, range.start, first, range.end);
  const tag = tags[i];
  if (
    !tag ||
    tag.start >= range.end ||
    tag.kind !== 'open' ||
    tag.name !== 'div' ||
    hasNonSpace(text, at, tag.start)
  ) {
    return null;
  }
  const close = matchingClose(tags, i);
  if (close !== -1 && !endsWithCloseTags(text, tags, close, range.end)) {
    return null;
  }
  return {
    ...holderOf(text, tag),
    close: close === -1 ? null : tags[close],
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

export interface Holder {
  tag: MarkupTag;
  attrs: TagAttribute[];
  style: Map<string, string>;
}

/** What `holderChain` reads about the tags, worked out once per call. */
interface TagScan {
  text: string;
  tags: MarkupTag[];
  closeOf: Int32Array;
  /** For each paired close tag, the index of its open tag (-1: none). */
  openOf: Int32Array;
  paired: Uint8Array;
  /**
   * Non-space characters outside tags before each tag, to tell in one
   * step whether an element holds text.
   */
  textBefore: Int32Array;
}

function scanTagsForHolders(text: string, tags: MarkupTag[]): TagScan {
  const {closeOf, paired} = pairTags(tags);
  const openOf = new Int32Array(tags.length).fill(-1);
  closeOf.forEach((c, k) => {
    if (c !== -1) openOf[c] = k;
  });
  const textBefore = new Int32Array(tags.length);
  let count = 0;
  let at = 0;
  tags.forEach((tag, k) => {
    for (let x = at; x < tag.start; x++) {
      if (!isHtmlSpace(text[x])) count++;
    }
    textBefore[k] = count;
    at = tag.end;
  });
  return {text, tags, closeOf, openOf, paired, textBefore};
}

/**
 * How many tags from `j` show no text: a stray close tag, a void tag,
 * or an element with no text inside (open tag to close tag).
 */
function skippable(s: TagScan, j: number): number {
  const tag = s.tags[j];
  if (tag.kind === 'void' || (tag.kind === 'close' && !s.paired[j])) {
    return 1;
  }
  const c = s.closeOf[j];
  if (tag.kind === 'open' && c !== -1 && s.textBefore[c] === s.textBefore[j]) {
    return c - j + 1;
  }
  return 0;
}

/**
 * From `at` (the next tag being `i`), past the white space and the
 * tags that show no text, up to `to`. `alsoSkip` names one more kind
 * of tag that shows nothing there.
 */
function skipBlank(
  s: TagScan,
  at: number,
  i: number,
  to: number,
  alsoSkip: (j: number) => boolean = () => false,
): {at: number; i: number} {
  const {text, tags} = s;
  for (;;) {
    while (at < to && isHtmlSpace(text[at])) at++;
    const here = i < tags.length && tags[i].start === at && at < to;
    let n = here ? skippable(s, i) : 0;
    if (!n && here && alsoSkip(i)) {
      n = 1;
    }
    if (n && tags[i + n - 1].end <= to) {
      at = tags[i + n - 1].end;
      i += n;
      continue;
    }
    return {at, i};
  }
}

function holderOf(text: string, tag: MarkupTag): Holder {
  const attrs = readTagAttributes(text, tag);
  const styleAttr = attrs.find(a => a.name === 'style');
  return {
    tag,
    attrs,
    style: parseStyleAttr(styleAttr ? styleAttr.value : ''),
  };
}

/**
 * The elements that each hold all of `[from, to)`, outermost first:
 * nothing but white space, close tags with nothing to close and
 * elements without text (`<br>`, an empty background `div`, an empty
 * attribute element) may sit beside one. Each step looks only at what
 * the last one left out, so this stays linear.
 */
export function holderChain(
  text: string,
  tags: MarkupTag[],
  from: number,
  to: number,
): Holder[] {
  const s = scanTagsForHolders(text, tags);
  const chain: Holder[] = [];
  let i = tags.findIndex(t => t.start >= from);
  while (i !== -1 && i < tags.length) {
    const before = skipBlank(s, from, i, to);
    i = before.i;
    const tag = tags[i];
    if (
      !tag ||
      tag.start !== before.at ||
      before.at >= to ||
      tag.kind !== 'open'
    ) {
      break;
    }
    const c = s.closeOf[i];
    const closed = c !== -1 && tags[c].end <= to;
    const open = i;
    // A close tag for an element opened inside the one just closed
    // (`<div><span>x</div></span>`): the element's own close tag ended
    // it, so this one has nothing to close — as `findWrapper`, which
    // the writes go by, takes it.
    const after = skipBlank(
      s,
      closed ? tags[c].end : to,
      closed ? c + 1 : tags.length,
      to,
      j =>
        closed &&
        tags[j].kind === 'close' &&
        s.openOf[j] > open &&
        s.openOf[j] < c,
    );
    if (after.at < to) {
      break;
    }
    chain.push(holderOf(text, tag));
    from = tag.end;
    to = closed ? tags[c].start : to;
    i++;
  }
  return chain;
}

/** The size the text is shown at through the chain, in percent of the base. */
export function chainFontPercent(chain: Holder[]): number | null {
  const percent = chainFontScale(chain);
  return percent === null ? null : Math.round(percent * 10) / 10;
}

export function chainFontScale(chain: Holder[]): number | null {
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
export function chainTextAlign(chain: Holder[]): string | null {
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

/** A length in `em` of the element's own size, or in px of the 14px base. */
const SPACE_LENGTH = /^([+-]?(?:\d+\.?\d*|\.\d+))(em|px)$/;

/**
 * What the innermost element in the chain that declares `prop` says:
 * the value (trimmed, lowercase, without `!important`) and the size
 * that element has, as a factor of the base (`null`: can't be told).
 */
function innermostDeclared(
  chain: Holder[],
  prop: string,
): {value: string; scale: number | null} | null {
  for (let k = chain.length - 1; k >= 0; k--) {
    const declared = chain[k].style.get(prop);
    if (declared !== undefined) {
      const percent = chainFontScale(chain.slice(0, k + 1));
      return {
        value: declared
          .replace(/!\s*important\s*$/i, '')
          .trim()
          .toLowerCase(),
        scale: percent === null ? null : percent / 100,
      };
    }
  }
  return null;
}

/** `value` in `em` of the size the chain shows its text at. */
function lengthOfShown(
  chain: Holder[],
  value: string,
  scale: number | null,
): number | undefined {
  const m = SPACE_LENGTH.exec(value);
  const shown = chainFontScale(chain);
  if (!m || !shown || (m[2] === 'em' && scale === null)) {
    return undefined;
  }
  const base =
    m[2] === 'em' ? Number(m[1]) * scale! : Number(m[1]) / BASE_FONT_PX;
  return Math.round((base / (shown / 100)) * 10000) / 10000;
}

/** See `WholeNoteStyle.letterSpacing`. */
export function chainLetterSpacing(chain: Holder[]): number | undefined {
  const declared = innermostDeclared(chain, 'letter-spacing');
  if (!declared || /^(?:normal|[+-]?0+(?:\.0*)?)$/.test(declared.value)) {
    return 0;
  }
  return lengthOfShown(chain, declared.value, declared.scale);
}

/** Danbooru's own line height (`div.note-box`), as a factor. */
export const NORMAL_LINE_HEIGHT = LINE_HEIGHT_NORMAL / 100;

/**
 * The elements Danbooru's stylesheet gives `NORMAL_LINE_HEIGHT` again
 * inside a note (`notes.scss`): what is set around them stops there.
 */
export const LINE_HEIGHT_RESET: ReadonlySet<string> = new Set(
  (
    'h1 h2 h3 h4 h5 h6 a span div blockquote p ul li ol em strong small ' +
    'big b i font u s code center'
  ).split(' '),
);

/**
 * A `line-height` as a factor of the size of the element it is on,
 * `scale` times the base. `normal` is none of ours: Danbooru turns it
 * into 0.
 */
export function lineHeightFactor(
  value: string,
  scale: number | null,
): number | undefined {
  const m = /^\+?(\d+\.?\d*|\.\d+)(%|em|px)?$/.exec(
    value
      .replace(/!\s*important\s*$/i, '')
      .trim()
      .toLowerCase(),
  );
  if (!m || (m[2] === 'px' && !scale)) {
    return undefined;
  }
  const n = Number(m[1]);
  const factor =
    m[2] === '%' ? n / 100 : m[2] === 'px' ? n / BASE_FONT_PX / scale! : n;
  return factor > 0 ? Math.round(factor * 10000) / 10000 : undefined;
}

/**
 * See `WholeNoteStyle.lineHeight`. A line is as tall as the tallest of
 * the block it is in and the elements in it, and each of those that
 * `LINE_HEIGHT_RESET` names and that says nothing has Danbooru's own.
 */
export function chainLineHeight(chain: Holder[]): number | null | undefined {
  if (!chain.some(holder => holder.style.has('line-height'))) {
    return null;
  }
  let tallest = 0;
  for (let k = chain.length - 1; k >= 0; k--) {
    const {tag, style} = chain[k];
    const declared = style.get('line-height');
    if (declared !== undefined) {
      const percent = chainFontScale(chain.slice(0, k + 1));
      const factor = lineHeightFactor(
        declared,
        percent === null ? null : percent / 100,
      );
      if (factor === undefined) {
        return undefined;
      }
      tallest = Math.max(tallest, factor);
    } else if (LINE_HEIGHT_RESET.has(tag.name)) {
      tallest = Math.max(tallest, NORMAL_LINE_HEIGHT);
    }
    if (BLOCK_TAGS.has(tag.name)) {
      return tallest;
    }
  }
  return Math.max(tallest, NORMAL_LINE_HEIGHT);
}

export function chainFontFamily(chain: Holder[]): string | null {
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

/**
 * The font size of the element the mirror and the softening go on, as
 * a factor of the base: `wrapper`'s, times `inner`'s when that is a
 * `div` inside it (a box settings element's). `null` when a size can't
 * be worked out here.
 */
export function holderScale(
  wrapper: Wrapper | null,
  inner: Wrapper | null,
): number | null {
  const chain: Holder[] = [];
  if (wrapper) chain.push(wrapper);
  if (inner && inner !== wrapper) chain.push(inner);
  const percent = chainFontScale(chain);
  return percent === null ? null : percent / 100;
}

/** The `div` inside `wrapper` that holds all of its content, if any. */
export function innerWrapper(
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
