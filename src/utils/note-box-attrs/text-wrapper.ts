/**
 * Writing on the `div` that holds all of a note's text (Layer 1 —
 * pure, part of `note-box-attrs`; Task 7.63, split out of
 * `whole-note-style`): its style, a new one around the text when there
 * is none, and unwrapping one left bare. What may be written is the
 * caller's to check; finding the `div` is `text-holders`.
 */

import {MarkupTag, TextRange, quoteAttr, scanTags} from '../note-markup';
import {StyleMap, serializeStyleAttr} from '../style-attr';
import {hasText, locate, rewriteOpenTag} from './element';
import {
  Holder,
  Wrapper,
  chainFontScale,
  contentRange,
  findWrapper,
  holderChain,
  innerWrapper,
} from './text-holders';

/** A style property and its value; `null` takes it out. */
export type StyleUpdate = [string, string | null];

/** The elements inside the wrapper (or the text, without one) that hold all of it. */
export function innerChain(text: string): {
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

/**
 * Writes `updates` on the wrapper, or on a new one. With
 * `insideBoxAttrs`, where the wrapper is the box settings element
 * itself, on a `div` inside it instead.
 */
export function writeWrapperStyle(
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
