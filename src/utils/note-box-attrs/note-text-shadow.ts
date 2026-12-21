/**
 * The whole note's `text-shadow`: its shadow part read and written next
 * to the stroke, in every element that declares one (Layer 1 — pure,
 * part of `note-box-attrs`, Task 6.32).
 */

import {
  MarkupTag,
  TagAttribute,
  readTagAttributes,
  scanTags,
} from '../note-markup';
import {StyleMap, parseStyleAttr, serializeStyleAttr} from '../style-attr';
import {
  ShadowEntry,
  SplitShadow,
  joinTextShadow,
  shadowHiddenByStroke,
  textShadowFits,
  splitTextShadow,
} from '../text-shadow';
import {locate, rewriteOpenTag} from './element';
import {contentRange, findWrapper, pairTags} from './text-holders';
import {setWrapperStyle} from './whole-note-style';

interface ShadowHolder {
  tag: MarkupTag;
  attrs: TagAttribute[];
  style: Map<string, string>;
  value: string;
  split: SplitShadow | null;
}

/** The elements in the note's text that declare a `text-shadow`, in order. */
function shadowHolders(
  text: string,
  tags: MarkupTag[],
  range: {start: number; end: number},
): ShadowHolder[] {
  const holders: ShadowHolder[] = [];
  for (const tag of tags) {
    if (
      tag.kind !== 'open' ||
      tag.start < range.start ||
      tag.start >= range.end ||
      !/text-shadow/i.test(text.slice(tag.start, tag.end))
    ) {
      continue;
    }
    const attrs = readTagAttributes(text, tag);
    const styleAttr = attrs.find(a => a.name === 'style');
    const style = parseStyleAttr(styleAttr ? styleAttr.value : '');
    const value = style.get('text-shadow');
    if (value !== undefined) {
      holders.push({tag, attrs, style, value, split: splitTextShadow(value)});
    }
  }
  return holders;
}

export interface NoteTextShadow {
  /** The first shadow part found (`splitTextShadow`), `null` for none. */
  shadow: ShadowEntry | null;
  /** Some `text-shadow` in the text can't be read as stroke and shadow. */
  custom: boolean;
}

/** The shadow the note's text is given (the Shadow row's part). */
export function readTextShadow(text: string): NoteTextShadow {
  const tags = scanTags(text);
  let shadow: ShadowEntry | null = null;
  let custom = false;
  for (const h of shadowHolders(text, tags, contentRange(text, tags))) {
    if (!h.split) {
      custom = true;
    } else if (!shadow && h.split.shadow) {
      shadow = h.split.shadow;
    }
  }
  return {shadow, custom};
}

/**
 * Gives all of the note's text `shadow` (`null`: none), behind any
 * stroke: on the `div` that holds all of it (a new one when there is
 * none), and on every element inside that declares its own
 * `text-shadow` — a stroke on part of the text — which would hide the
 * `div`'s. Each keeps its stroke part (`splitTextShadow`); `none` stays
 * `none` when the shadow is taken out. A text with a `text-shadow` that
 * can't be split is returned as it is.
 */
/**
 * Whether `shadow` can go after every stroke in the text and still be
 * read as a shadow (`textShadowFits`); `patchTextShadow` writes nothing
 * otherwise. A note without a stroke always fits.
 */
export function textShadowFitsNote(text: string, shadow: ShadowEntry): boolean {
  const tags = scanTags(text);
  return shadowHolders(text, tags, contentRange(text, tags)).every(
    h => !h.split || textShadowFits(h.split.stroke, shadow),
  );
}

/**
 * Whether a shadow in the text sits hidden under a stroke drawn with it
 * (`shadowHiddenByStroke`), the text drawn with 1 em = `emPx` px.
 */
export function textShadowHidden(text: string, emPx: number): boolean {
  const tags = scanTags(text);
  return shadowHolders(text, tags, contentRange(text, tags)).some(
    h =>
      h.split !== null &&
      h.split.shadow !== null &&
      shadowHiddenByStroke(h.split.stroke, h.split.shadow, emPx),
  );
}

export function patchTextShadow(
  text: string,
  shadow: ShadowEntry | null,
): string {
  const tags = scanTags(text);
  const range = contentRange(text, tags);
  const wrapper = findWrapper(text, tags, locate(text, tags), range);
  const holders = shadowHolders(text, tags, range);
  if (
    holders.some(
      h =>
        !h.split ||
        (shadow &&
          h.split.stroke.length > 0 &&
          !textShadowFits(h.split.stroke, shadow)),
    )
  ) {
    return text;
  }
  const valueFor = (h: ShadowHolder): string =>
    !shadow && h.value.trim().toLowerCase() === 'none'
      ? 'none'
      : joinTextShadow(h.split!.stroke, shadow);
  let out = text;
  let wrapperValue: string | null | undefined = shadow
    ? joinTextShadow([], shadow)
    : undefined;
  for (let k = holders.length - 1; k >= 0; k--) {
    const h = holders[k];
    const next = valueFor(h);
    if (wrapper && h.tag.start === wrapper.tag.start) {
      wrapperValue = next || null;
      continue;
    }
    if (next === h.value) {
      continue;
    }
    const style = new StyleMap(h.style);
    if (next) {
      style.set('text-shadow', next);
    } else {
      style.delete('text-shadow');
    }
    out =
      out.slice(0, h.tag.start) +
      rewriteOpenTag(text, h.tag, h.attrs, {
        style: style.size ? serializeStyleAttr(style) : null,
      }) +
      out.slice(h.tag.end);
  }
  return wrapperValue === undefined
    ? out
    : setWrapperStyle(out, {textShadow: wrapperValue});
}

/**
 * The `text-shadow` the text in `[start, end)` gets: that of the
 * innermost element around all of it that declares one, or `null`.
 */
export function textShadowAt(
  text: string,
  start: number,
  end: number,
): string | null {
  const tags = scanTags(text);
  const {closeOf} = pairTags(tags);
  let found: string | null = null;
  tags.forEach((tag, i) => {
    if (tag.kind !== 'open' || tag.end > start) {
      return;
    }
    const close = closeOf[i];
    if (
      (close !== -1 && tags[close].start < end) ||
      !/text-shadow/i.test(text.slice(tag.start, tag.end))
    ) {
      return;
    }
    const styleAttr = readTagAttributes(text, tag).find(
      a => a.name === 'style',
    );
    const value = parseStyleAttr(styleAttr ? styleAttr.value : '').get(
      'text-shadow',
    );
    if (value !== undefined) {
      found = value;
    }
  });
  return found;
}
