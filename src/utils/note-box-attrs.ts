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
import {parseStyleAttr, serializeStyleAttr} from './style-attr';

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
  /** The declared values, trimmed. Undeclared properties are left out. */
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
  fontSize: string | null;
  textAlign: string | null;
}

/** `null` takes the declaration out; a key left out is kept. */
export interface WholeNotePatch {
  /** `N%`. */
  fontSize?: string | null;
  textAlign?: string | null;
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
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
const PERCENT = /^\d+(?:\.\d+)?%$/;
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

export function readBoxSettings(text: string): BoxSettings {
  const found = findBoxAttrs(text);
  const values: Partial<Record<BoxProperty, string>> = {};
  if (!found) {
    return {values, level: 0};
  }
  for (const prop of BOX_PROPERTIES) {
    const value = found.style.get(prop);
    if (value) {
      values[prop] = value;
    }
  }
  return {values, level: found.level};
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
  changes: {style?: string | null; class?: string | null},
): string {
  const edits: {from: number; to: number; insert: string}[] = [];
  let insertAt = tag.end - 1;
  if (text[insertAt - 1] === '/') {
    insertAt--;
  }
  for (const name of ['class', 'style'] as const) {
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

function withRotate(current: string | undefined, rotate: string): string {
  if (!current || !current.includes('(')) {
    return rotate;
  }
  if (ROTATE.test(current)) {
    return current.replace(ROTATE, rotate).replace(/\s+/g, ' ').trim();
  }
  return rotate ? `${current} ${rotate}` : current;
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
    updates.set('transform', current => withRotate(current, rotate));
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
 * Changes the box settings in a note body. The first
 * `.note-box-attributes` element is changed in place, its other
 * declarations, classes and content kept; with none, one is added at
 * the end. An element left without box settings is taken out — or,
 * when it wraps content, loses its class — unless the note has no
 * text (the element is then all there is: an empty body is not a
 * note) or another such element follows (Danbooru would read that one
 * instead). Those keep it, with `style=""`. Returns the text unchanged
 * when nothing changes.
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

  const style = new Map(found.style);
  let styleChanged = false;
  for (const [prop, update] of updates) {
    const current = style.get(prop);
    const value = update(current);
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
      return text.slice(0, found.start) + text.slice(found.end);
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

/**
 * Where the note's text sits: the body without an empty
 * `.note-box-attributes` element at its start or end, or a tag the
 * text ends in, white space trimmed.
 */
function contentRange(
  text: string,
  tags: MarkupTag[],
  element: Located | null,
): {start: number; end: number} {
  let start = 0;
  let end = contentEnd(text, tags);
  if (element && !element.hasContent) {
    if (!hasNonSpace(text, element.end, end)) {
      end = Math.min(end, element.start);
    } else if (!hasNonSpace(text, 0, element.start)) {
      start = element.end;
    }
  }
  while (start < end && isHtmlSpace(text[start])) start++;
  while (end > start && isHtmlSpace(text[end - 1])) end--;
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

/**
 * The font size and line alignment the note's text as a whole is
 * given: those of a `div` that holds all of it (the element the
 * Size & align controls write to), or `null`.
 */
export function readWholeNoteStyle(text: string): WholeNoteStyle {
  const tags = scanTags(text);
  const element = locate(text, tags);
  const wrapper = findWrapper(
    text,
    tags,
    element,
    contentRange(text, tags, element),
  );
  return {
    fontSize: wrapper?.style.get('font-size') ?? null,
    textAlign: wrapper?.style.get('text-align') ?? null,
  };
}

/**
 * Sets the font size and line alignment of the note's text as a
 * whole, on the `div` that holds all of it; with none, wraps the text
 * in a new one (`<div style="font-size: 140%">…</div>`). A `div` this
 * leaves bare is unwrapped again. The text inside is not touched, so
 * a value set further in still wins there — except that a new wrapper
 * drops the `</div>` tags inside that have nothing to close: the HTML
 * parser ignores them now, but they would close the wrapper.
 */
export function patchWholeNoteStyle(
  text: string,
  patch: WholeNotePatch,
): string {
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

  const tags = scanTags(text);
  const element = locate(text, tags);
  const range = contentRange(text, tags, element);
  const wrapper = findWrapper(text, tags, element, range);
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

  const style = new Map(wrapper.style);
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
