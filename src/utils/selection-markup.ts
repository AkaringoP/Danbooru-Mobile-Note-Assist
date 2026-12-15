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
