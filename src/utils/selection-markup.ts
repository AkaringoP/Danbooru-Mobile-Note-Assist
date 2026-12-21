/**
 * What the style panel does to the markup inside a selection (Layer 1
 * — pure, v6.1, Task 7.6).
 *
 * A selection that takes in an element's own tags (`<b>Hello</b>`,
 * selected whole) is the same text as one inside them, and the panel
 * reads it so (`peelWholeElements`): otherwise a tag already there
 * showed as off and a press wrapped it again, and a value written to a
 * new span outside lost to the old one inside. A value or tag applied
 * to a selection also takes the same value or tag out of the elements
 * wholly inside it (`clearInnerSpanStyle`, `unwrapInnerTags`), so what
 * was picked shows on all of the selection. Tags are read with
 * `scanTags` and paired with `matchTagPairs`, one linear pass each.
 *
 * The elements around a selection are read by `detectOuterLayers`
 * (which lights the panel's buttons and finds the span a value goes
 * in), and an edit to them is a `SelectionEdit` made by `wrapped`,
 * `withOpenTag` or `withoutLayer` (Task 7.38: these were in
 * `ui/style-popover`).
 */

import {
  MarkupTag,
  matchTagPairs,
  quoteAttr,
  readTagAttributes,
  scanTags,
} from './note-markup';
import {StyleMap, parseStyleAttr, serializeStyleAttr} from './style-attr';

export interface TextSelection {
  start: number;
  end: number;
}

/** A text and the selection it keeps, after an edit inside it. */
export interface SelectionEdit extends TextSelection {
  text: string;
}

/**
 * `[start, end)` without the elements it holds whole at both ends:
 * `<b><i>Hi</i></b>` selected whole reads as `Hi`. Stops at an element
 * that would leave nothing.
 */
export function peelWholeElements(
  text: string,
  start: number,
  end: number,
): TextSelection {
  const tags = scanTags(text);
  const pairs = matchTagPairs(tags);
  const openAt = new Map<number, number>();
  tags.forEach((tag, i) => {
    if (tag.kind === 'open') {
      openAt.set(tag.start, i);
    }
  });
  for (;;) {
    const o = openAt.get(start);
    const c = o === undefined ? undefined : pairs.get(o);
    if (o === undefined || c === undefined || tags[c].end !== end) {
      return {start, end};
    }
    if (tags[o].end >= tags[c].start) {
      return {start, end};
    }
    start = tags[o].end;
    end = tags[c].start;
  }
}

/** The `style` of an open tag, as the browser reads it; `null` none. */
export function readTagStyle(text: string, tag: MarkupTag): StyleMap | null {
  const attr = readTagAttributes(text, tag).find(a => a.name === 'style');
  return attr ? new StyleMap(parseStyleAttr(attr.value)) : null;
}

/** Whether an open tag carries no attribute but `style`. */
export function hasOnlyStyle(text: string, tag: MarkupTag): boolean {
  return readTagAttributes(text, tag).every(a => a.name === 'style');
}

/**
 * The open tag `tag` with its `style` replaced by `style` (none when
 * empty); its other attributes stay as written, the name lowercased.
 */
export function rebuildOpenTag(
  text: string,
  tag: MarkupTag,
  style: Map<string, string>,
): string {
  const attr = readTagAttributes(text, tag).find(a => a.name === 'style');
  let run = text.slice(tag.nameEnd, tag.end - 1);
  if (attr) {
    const from = attr.start - tag.nameEnd;
    run = run.slice(0, from).trimEnd() + run.slice(attr.end - tag.nameEnd);
  }
  run = run.trimEnd();
  const declared = serializeStyleAttr(style);
  return `<${tag.name}${run}${declared ? ` style=${quoteAttr(declared)}` : ''}>`;
}

/** `<span style="prop: value">`, the value quoted for its attribute. */
export function spanOpenTag(prop: string, value: string): string {
  return `<span style=${quoteAttr(`${prop}: ${value}`)}>`;
}

interface Replacement {
  from: number;
  to: number;
  insert: string;
}

/** Applies replacements that lie inside `[start, end)`. */
function applyInside(
  text: string,
  start: number,
  end: number,
  edits: Replacement[],
): SelectionEdit {
  edits.sort((a, b) => b.from - a.from);
  let next = text;
  let shift = 0;
  for (const e of edits) {
    next = next.slice(0, e.from) + e.insert + next.slice(e.to);
    shift += e.insert.length - (e.to - e.from);
  }
  return {text: next, start, end: end + shift};
}

/** The element pairs wholly inside `[start, end)`, as tag indexes. */
function pairsInside(
  tags: MarkupTag[],
  start: number,
  end: number,
): Array<[number, number]> {
  const inside: Array<[number, number]> = [];
  for (const [o, c] of matchTagPairs(tags)) {
    if (tags[o].start >= start && tags[c].end <= end) {
      inside.push([o, c]);
    }
  }
  return inside;
}

/**
 * Takes `prop` out of every span wholly inside `[start, end)`; a span
 * left with no style and no other attribute goes, its content kept.
 */
export function clearInnerSpanStyle(
  text: string,
  start: number,
  end: number,
  prop: string,
): SelectionEdit {
  const tags = scanTags(text);
  const edits: Replacement[] = [];
  for (const [o, c] of pairsInside(tags, start, end)) {
    const open = tags[o];
    const style = open.name === 'span' ? readTagStyle(text, open) : null;
    if (!style?.has(prop)) {
      continue;
    }
    const kept = new StyleMap(style);
    kept.delete(prop);
    if (kept.size === 0 && hasOnlyStyle(text, open)) {
      edits.push({from: open.start, to: open.end, insert: ''});
      edits.push({from: tags[c].start, to: tags[c].end, insert: ''});
    } else {
      edits.push({
        from: open.start,
        to: open.end,
        insert: rebuildOpenTag(text, open, kept),
      });
    }
  }
  return applyInside(text, start, end, edits);
}

/** Takes out every `<name>…</name>` wholly inside `[start, end)`, content kept. */
export function unwrapInnerTags(
  text: string,
  start: number,
  end: number,
  name: string,
): SelectionEdit {
  const tags = scanTags(text);
  const edits: Replacement[] = [];
  for (const [o, c] of pairsInside(tags, start, end)) {
    if (tags[o].name === name) {
      edits.push({from: tags[o].start, to: tags[o].end, insert: ''});
      edits.push({from: tags[c].start, to: tags[c].end, insert: ''});
    }
  }
  return applyInside(text, start, end, edits);
}

/** A `<tag>…</tag>` around a selection, as `detectOuterLayers` reads it. */
export interface OuterLayer {
  tag: string;
  /**
   * Raw attribute run (everything between the tag name and the `>`),
   * preserved verbatim so mutate helpers can rebuild the open tag
   * with non-style attributes (class, title, href) intact while only
   * the `style="…"` portion is rewritten.
   */
  attrs: string;
  /** Index into `before` where the `<tag>` opening starts. */
  openStart: number;
  /** Length of the opening tag string (e.g. `<b>` is 3). */
  openLen: number;
  /** Index into `after` where the matching `</tag>` starts. */
  closeStart: number;
  /** Length of the closing tag string (e.g. `</b>` is 4). */
  closeLen: number;
  /** The open tag as `scanTags` read it, at its place in `before`. */
  open: MarkupTag;
  /**
   * Its `style` attribute as a property → value map, character
   * references decoded as the browser reads them (v6.1). Undefined
   * when the tag has no style attr; empty when it parsed to nothing.
   */
  styleProps?: StyleMap;
}

/**
 * Walks outward from the selection (using its `before` / `after`
 * slices of the textarea value) and returns the matched
 * `<tag>...</tag>` wrappers in inner-to-outer order. Stops at the
 * first non-matching layer.
 *
 * The open tags are read with `utils/note-markup.scanTags`, the
 * scanner the style buttons' selection rules use, so a quoted
 * attribute value holding `>` and tags inside a comment read the same
 * here. An open tag may carry attributes (the `href="..."` of an
 * `<a>` typed by hand or sourced from a server note), so markup the
 * user didn't author via these buttons still lights up the matching
 * active highlight. `openLen` carries the precise opening length so a
 * later unwrap removes exactly what was matched (attributes and all).
 *
 * Close tag is required to be the bare `</tag>` form — that's what
 * a balanced wrap produces, and matching arbitrary close variants
 * would let detection drift over malformed input.
 */
export function detectOuterLayers(before: string, after: string): OuterLayer[] {
  const layers: OuterLayer[] = [];
  const tags = scanTags(before);
  let bLen = before.length;
  let consumedAfter = 0;
  for (let i = tags.length - 1; i >= 0; i--) {
    const open = tags[i];
    if (open.end !== bLen || open.kind !== 'open' || !open.name) {
      break;
    }
    const tag = open.name;
    const expectedClose = `</${tag}>`;
    if (!after.startsWith(expectedClose, consumedAfter)) {
      break;
    }
    const layer: OuterLayer = {
      tag,
      attrs: before.slice(open.nameEnd, open.end - 1),
      openStart: open.start,
      openLen: open.end - open.start,
      closeStart: consumedAfter,
      closeLen: expectedClose.length,
      open,
    };
    const style = readTagStyle(before, open);
    if (style) {
      layer.styleProps = style;
    }
    layers.push(layer);
    bLen = open.start;
    consumedAfter += expectedClose.length;
  }
  return layers;
}

/** `edit` with the open and close tags of `layer` taken out. */
export function withoutLayer(
  edit: SelectionEdit,
  layer: OuterLayer,
): SelectionEdit {
  const t = edit.text;
  const closeStart = edit.end + layer.closeStart;
  return {
    text:
      t.slice(0, layer.openStart) +
      t.slice(layer.openStart + layer.openLen, closeStart) +
      t.slice(closeStart + layer.closeLen),
    start: edit.start - layer.openLen,
    end: edit.end - layer.openLen,
  };
}

/** `edit` with the open tag of `layer` replaced by `open`. */
export function withOpenTag(
  edit: SelectionEdit,
  layer: OuterLayer,
  open: string,
): SelectionEdit {
  const t = edit.text;
  const delta = open.length - layer.openLen;
  return {
    text:
      t.slice(0, layer.openStart) +
      open +
      t.slice(layer.openStart + layer.openLen),
    start: edit.start + delta,
    end: edit.end + delta,
  };
}

/** `edit` with its selection wrapped in `open` … `close`. */
export function wrapped(
  edit: SelectionEdit,
  open: string,
  close: string,
): SelectionEdit {
  const t = edit.text;
  return {
    text:
      t.slice(0, edit.start) +
      open +
      t.slice(edit.start, edit.end) +
      close +
      t.slice(edit.end),
    start: edit.start + open.length,
    end: edit.end + open.length,
  };
}

/** The layers around `edit`'s selection, inner to outer. */
export function layersAround(edit: SelectionEdit): OuterLayer[] {
  return detectOuterLayers(
    edit.text.slice(0, edit.start),
    edit.text.slice(edit.end),
  );
}
