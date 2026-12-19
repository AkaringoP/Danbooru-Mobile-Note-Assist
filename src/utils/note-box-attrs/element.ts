/**
 * Finding a note's box settings element (`.note-box-attributes`, the
 * first one, as Danbooru reads it) and rewriting an open tag's `style`
 * and classes in place (Layer 1 — pure, part of `note-box-attrs`).
 */

import {
  MarkupTag,
  TagAttribute,
  quoteAttr,
  readTagAttributes,
  scanTags,
} from '../note-markup';
import {parseStyleAttr} from '../style-attr';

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

// NoteSanitizer keeps a class only on these.
const CLASS_TAGS = new Set(['div', 'span', 'p']);

export const LEVEL_CLASS = /^level-([1-5])$/;

export interface Located extends BoxAttrsElement {
  tag: MarkupTag;
  index: number;
  attrs: TagAttribute[];
}

export const isHtmlSpace = (ch: string): boolean =>
  ch === ' ' || ch === '\n' || ch === '\t' || ch === '\r' || ch === '\f';

export function hasNonSpace(text: string, from: number, to: number): boolean {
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
export function hasText(text: string, tags: MarkupTag[]): boolean {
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
export function contentEnd(text: string, tags: MarkupTag[]): number {
  const last = tags[tags.length - 1];
  return last && !last.name && last.end === text.length
    ? last.start
    : text.length;
}

export function isBoxAttrsTag(
  text: string,
  tag: MarkupTag,
): TagAttribute[] | null {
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

export function levelOf(classes: string[]): number {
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
export function matchingClose(tags: MarkupTag[], index: number): number {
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

export function locate(text: string, tags: MarkupTag[]): Located | null {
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

export function hasLaterBoxAttrs(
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
 * in — and the soft edge or gradient element that may follow it (an
 * empty `div` placed under the text: `position: absolute`, `z-index:
 * -1`) — and not a character else changed: the note's own text is as
 * it was. `before` must have had no such element.
 */
export function isBoxAddedOnly(before: string, after: string): boolean {
  if (before === after || findBoxAttrs(before) !== null) {
    return false;
  }
  const tags = scanTags(after);
  const found = locate(after, tags);
  if (!found || found.hasContent) {
    return false;
  }
  let end = found.end;
  const close = matchingClose(tags, found.index);
  const next = close === -1 ? -1 : close + 1;
  if (next > 0 && isUnderlayPair(after, tags, next, end)) {
    end = tags[next + 1].end;
  }
  return after.slice(0, found.start) + after.slice(end) === before;
}

/** An empty `div` right at `from`, placed under the text of the box. */
function isUnderlayPair(
  text: string,
  tags: MarkupTag[],
  i: number,
  from: number,
): boolean {
  const open = tags[i];
  const close = tags[i + 1];
  if (
    !open ||
    !close ||
    open.start !== from ||
    open.kind !== 'open' ||
    open.name !== 'div' ||
    close.kind !== 'close' ||
    close.name !== 'div' ||
    hasNonSpace(text, open.end, close.start)
  ) {
    return false;
  }
  const attrs = readTagAttributes(text, open);
  const style =
    attrs.length === 1 && attrs[0].name === 'style'
      ? parseStyleAttr(attrs[0].value)
      : null;
  return (
    style?.get('position')?.trim().toLowerCase() === 'absolute' &&
    style.get('z-index')?.trim() === '-1'
  );
}

/**
 * The open tag with its `style` and `class` attributes replaced
 * (`null`: taken out, `undefined`: kept as written). A new attribute
 * goes before the tag's `>` (or `/>`).
 */
export function rewriteOpenTag(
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
