/**
 * The soft edge of a box (Layer 1 — pure, part of `note-box-attrs`;
 * v6.3, Task 7.17).
 *
 * Danbooru copies five properties of the box settings element onto the
 * box and nothing else, so a box can't be given a `box-shadow`. The
 * soft edge is an element of its own, right after the box settings
 * element:
 *
 *   <div style="position: absolute; inset: 0; z-index: -1;
 *     border-radius: R; box-shadow: 0 0 Bem Sem C"></div>
 *
 * `position: absolute; inset: 0` lays it over the note's box (the
 * nearest positioned element: the inner border is not one), `z-index:
 * -1` puts it under the text and over the box's own background, and
 * its outer shadow, in the box's color and corners, fades out past the
 * box's edge — inside the box it paints nothing. It sits outside the
 * box settings element because that element's `transform` (the box's
 * rotation, which Danbooru copies) would turn it a second time.
 *
 * The shadow's blur is two thirds of the width and its spread one
 * third, so it is about 84% at the box's edge and gone at the width.
 * The color and corners follow the box: `patchBoxAttrs` takes the
 * edge out, changes the box and writes the edge again, so a box
 * without a color, or without its settings element, loses it, and so
 * does one in the page's background (v6.5): NoteSanitizer allows no
 * `var()` in a `box-shadow`. An element of that shape anywhere else, or
 * with a shadow of another shape, is left as written.
 */

import {MarkupTag, readTagAttributes, scanTags} from '../note-markup';
import {parseStyleAttr} from '../style-attr';
import {hasNonSpace, locate, matchingClose} from './element';
import {isPageBackground, readBoxSettings} from './box-settings';

const FEATHER_KEYS = new Set([
  'position',
  'inset',
  'z-index',
  'border-radius',
  'box-shadow',
]);

const FEATHER_SHADOW =
  /^0(?:px|em)?\s+0(?:px|em)?\s+(\d*\.?\d+)em\s+(\d*\.?\d+)em\s+(\S[^;]*)$/i;

// What may go into the element as is: nothing that could end the value.
const SAFE_COLOR =
  /^(?:#[0-9a-f]{3,8}|[a-z]+|(?:rgb|hsl)a?\([0-9a-z.,%\s/+-]*\))$/i;
export const SAFE_RADIUS = /^[0-9a-z.%\s/+-]+$/i;

/** Why a note's box can't take a soft edge, if it can't. */
export type FeatherBlock = 'no-box' | 'no-color' | 'page' | 'custom';

/**
 * Whether `tags[i]` and `tags[i + 1]` are an element of the soft edge's
 * shape: an empty `div` with a style of those keys alone, absolutely
 * placed over its box, under the text, with a `box-shadow`.
 */
export function isFeatherPair(
  text: string,
  tags: MarkupTag[],
  i: number,
): boolean {
  const open = tags[i];
  const close = tags[i + 1];
  if (
    !open ||
    !close ||
    open.kind !== 'open' ||
    open.name !== 'div' ||
    close.kind !== 'close' ||
    close.name !== 'div' ||
    hasNonSpace(text, open.end, close.start)
  ) {
    return false;
  }
  const attrs = readTagAttributes(text, open);
  if (attrs.length !== 1 || attrs[0].name !== 'style') {
    return false;
  }
  const style = parseStyleAttr(attrs[0].value);
  const value = (key: string) => style.get(key)?.trim().toLowerCase();
  return (
    [...style.keys()].every(k => FEATHER_KEYS.has(k)) &&
    value('position') === 'absolute' &&
    /^0(?:px)?$/.test(value('inset') ?? '') &&
    value('z-index') === '-1' &&
    style.has('box-shadow')
  );
}

interface Found {
  /** Where a soft edge goes: right after the box settings element. */
  at: number;
  feather: {start: number; end: number; shadow: string} | null;
}

/** The box settings element's end and the soft edge after it, if any. */
function find(text: string, tags: MarkupTag[]): Found | null {
  const box = locate(text, tags);
  const close = box ? matchingClose(tags, box.index) : -1;
  if (!box || close === -1) {
    return null;
  }
  const next = close + 1;
  if (
    next < tags.length &&
    !hasNonSpace(text, box.end, tags[next].start) &&
    isFeatherPair(text, tags, next)
  ) {
    const attrs = readTagAttributes(text, tags[next]);
    return {
      at: box.end,
      feather: {
        start: tags[next].start,
        end: tags[next + 1].end,
        shadow: parseStyleAttr(attrs[0].value).get('box-shadow') ?? '',
      },
    };
  }
  return {at: box.end, feather: null};
}

/** The width a soft edge's shadow stands for, in `em`; `undefined`: another shape. */
function widthOf(shadow: string): number | undefined {
  const m = FEATHER_SHADOW.exec(shadow.trim());
  return m ? Number(m[1]) + Number(m[2]) : undefined;
}

/**
 * The width of the box's soft edge in `em` of the note's base size:
 * `null` without one, `undefined` for one whose shadow is of another
 * shape (left as written).
 */
export function readFeather(text: string): number | null | undefined {
  const feather = find(text, scanTags(text))?.feather;
  if (!feather) {
    return null;
  }
  const width = widthOf(feather.shadow);
  return width === undefined ? undefined : width > 0 ? width : null;
}

/** Why `text`'s box can't take a soft edge now; `null` when it can. */
export function featherBlock(text: string): FeatherBlock | null {
  const tags = scanTags(text);
  const found = find(text, tags);
  if (!found) {
    return 'no-box';
  }
  if (found.feather && widthOf(found.feather.shadow) === undefined) {
    return 'custom';
  }
  const {values} = readBoxSettings(text);
  const color = values['background-color'];
  const radius = values['border-radius'];
  if (!color) {
    return 'no-color';
  }
  if (isPageBackground(color)) {
    return 'page';
  }
  if (!SAFE_COLOR.test(color.trim()) || (radius && !SAFE_RADIUS.test(radius))) {
    return 'custom';
  }
  return null;
}

const round = (n: number): number => Math.round(n * 10000) / 10000;

/**
 * Gives the box a soft edge `width` em wide (0 or `null` takes it
 * out), in its color and corners. Returns the text unchanged when the
 * box can't take one (`featherBlock`) or already has it.
 */
export function patchFeather(text: string, width: number | null): string {
  if (width !== null && (!Number.isFinite(width) || width < 0)) {
    throw new RangeError(`Invalid feather width: ${width}`);
  }
  const tags = scanTags(text);
  const found = find(text, tags);
  if (!found) {
    return text;
  }
  const {feather} = found;
  const remove = (): string =>
    feather ? text.slice(0, feather.start) + text.slice(feather.end) : text;
  if (!width) {
    return remove();
  }
  const block = featherBlock(text);
  if (block === 'no-color' || block === 'page') {
    return remove();
  }
  if (block) {
    return text;
  }
  const {values} = readBoxSettings(text);
  const color = values['background-color']!.trim();
  const radius = values['border-radius']?.trim();
  const decls = [
    'position: absolute',
    'inset: 0',
    'z-index: -1',
    ...(radius ? [`border-radius: ${radius}`] : []),
    `box-shadow: 0 0 ${round((width * 2) / 3)}em ${round(width / 3)}em ${color}`,
  ];
  const element = `<div style="${decls.join('; ')}"></div>`;
  return feather
    ? text.slice(0, feather.start) + element + text.slice(feather.end)
    : text.slice(0, found.at) + element + text.slice(found.at);
}
