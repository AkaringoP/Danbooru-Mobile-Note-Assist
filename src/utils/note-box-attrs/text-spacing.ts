/**
 * Writing the letter spacing and the line height of a note's text
 * (Layer 1 — pure, part of `note-box-attrs`; Task 7.63, split out of
 * `whole-note-style`). Both reach further than one declaration on the
 * wrapper: the spacing is measured against the size the text is shown
 * at, and the line height is repeated on the elements inside.
 */

import {readTagAttributes, scanTags} from '../note-markup';
import {parseStyleAttr, serializeStyleAttr} from '../style-attr';
import {isBoxAttrsTag, locate, rewriteOpenTag} from './element';
import {
  LINE_HEIGHT_RESET,
  NORMAL_LINE_HEIGHT,
  contentRange,
  findWrapper,
  lineHeightFactor,
} from './text-holders';
import {round4} from './text-transform';
import {innerChain, writeWrapperStyle} from './text-wrapper';

/**
 * The letter spacing on the wrapper, in its own `em`: elements inside
 * may set the size the text is shown at, and inherit the length.
 * `text` has the wrapper's own font size written.
 */
export function writeLetterSpacing(text: string, spacing: number): string {
  if (!Number.isFinite(spacing)) {
    throw new RangeError(`Invalid letter-spacing: ${spacing}`);
  }
  const em = round4(spacing * ((innerChain(text).percent ?? 100) / 100));
  return writeWrapperStyle(
    text,
    [['letter-spacing', em ? `${em}em` : null]],
    false,
  );
}

/**
 * Gives the elements inside the wrapper the note's line height too:
 * Danbooru's stylesheet sets its own on each of them again
 * (`LINE_HEIGHT_RESET`), so one bold word would keep its line at that
 * height. Those with a value of their own — neither `had`, the note's
 * until now, nor Danbooru's — keep it.
 */
export function spreadLineHeight(
  text: string,
  had: number,
  next: number | null,
): string {
  const tags = scanTags(text);
  const range = contentRange(text, tags);
  const wrapper = findWrapper(text, tags, locate(text, tags), range);
  const start = wrapper ? wrapper.tag.end : range.start;
  const end = wrapper?.close ? wrapper.close.start : range.end;
  let out = '';
  let at = 0;
  for (const tag of tags) {
    if (
      tag.kind !== 'open' ||
      tag.start < start ||
      tag.end > end ||
      !LINE_HEIGHT_RESET.has(tag.name)
    ) {
      continue;
    }
    const attrs = readTagAttributes(text, tag);
    if (isBoxAttrsTag(text, tag)) {
      continue;
    }
    const style = parseStyleAttr(
      attrs.find(a => a.name === 'style')?.value ?? '',
    );
    const own = style.get('line-height');
    if (own === undefined) {
      if (next === null) {
        continue;
      }
    } else {
      const factor = lineHeightFactor(own, null);
      if (factor !== had && factor !== NORMAL_LINE_HEIGHT) {
        continue;
      }
      style.delete('line-height');
    }
    if (next !== null) {
      style.set('line-height', String(round4(next)));
    }
    out +=
      text.slice(at, tag.start) +
      rewriteOpenTag(text, tag, attrs, {
        style: style.size ? serializeStyleAttr(style) : null,
      });
    at = tag.end;
  }
  return out + text.slice(at);
}
