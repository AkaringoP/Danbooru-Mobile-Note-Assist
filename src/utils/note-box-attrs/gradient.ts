/**
 * The box's gradient (Layer 1 — pure, part of `note-box-attrs`; v6.4,
 * Task 7.19).
 *
 * Danbooru copies the box settings element's `background-color` onto
 * the box and nothing else of its background, so a gradient can't be
 * the box's own. It is an element of its own, right after the box
 * settings element, like the soft edge (`feather`):
 *
 *   <div style="position: absolute; inset: -1px; z-index: -1;
 *     border-radius: R; background-image: linear-gradient(to bottom,
 *     #from, #to)"></div>
 *
 * `position: absolute` places it on the note's box (the inner border
 * is not positioned) and `inset: -1px` reaches over the box's 1 px
 * transparent border, where the box's own color would show as a thin
 * ring, so the box's corners fit it as they are. `z-index: -1` puts it
 * over the box's background and under the text. The box keeps a
 * `background-color`, the gradient's first color (`patchBoxAttrs`
 * keeps the two in step): it is what a post that isn't embedded and a
 * reader of the box settings see.
 *
 * Two opaque colors and one of nine directions: toward a side or a
 * corner (`linear-gradient(to …)`), or from the middle out
 * (`radial-gradient`). Danbooru paints an opaque background under the
 * box whatever its color, so a gradient into transparency would show
 * that and nothing of the picture. An element of that shape whose
 * gradient is written any other way is left as written (`custom`).
 */

import {MarkupTag, readTagAttributes, scanTags} from '../note-markup';
import {parseStyleAttr} from '../style-attr';
import {hasNonSpace, locate, matchingClose} from './element';
import {isPageBackground, readBoxSettings} from './box-settings';
import {SAFE_RADIUS} from './feather';

/** -1, 0, 1: left / top, the middle, right / bottom. */
export type GradientStep = -1 | 0 | 1;

/** Where the second color is: `{h: 0, v: 0}` is all round (radial). */
export interface GradientToward {
  h: GradientStep;
  v: GradientStep;
}

export interface BoxGradient {
  /** `#rrggbb`, lowercase: the box's own color. */
  from: string;
  /** `#rrggbb`, lowercase. */
  to: string;
  toward: GradientToward;
}

/** Why a note's box can't take a gradient now, if it can't. */
export type GradientBlock = 'no-box' | 'page' | 'custom';

const GRADIENT_KEYS = new Set([
  'position',
  'inset',
  'z-index',
  'border-radius',
  'background-image',
]);

const HEX = /^#[0-9a-f]{6}$/;

const SIDE = '(top|bottom|left|right)';
const LINEAR = new RegExp(
  `^linear-gradient\\(\\s*to\\s+${SIDE}(?:\\s+${SIDE})?\\s*,\\s*(#[0-9a-f]{6})\\s*,\\s*(#[0-9a-f]{6})\\s*\\)$`,
  'i',
);
const RADIAL =
  /^radial-gradient\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)$/i;

/**
 * Whether `tags[i]` and `tags[i + 1]` are an element of the gradient's
 * shape: an empty `div` with a style of those keys alone, absolutely
 * placed over its box, under the text, with a `background-image`.
 */
export function isGradientPair(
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
    [...style.keys()].every(k => GRADIENT_KEYS.has(k)) &&
    value('position') === 'absolute' &&
    value('z-index') === '-1' &&
    style.has('background-image')
  );
}

interface Found {
  /** Where a gradient goes: right after the box settings element. */
  at: number;
  gradient: {start: number; end: number; style: Map<string, string>} | null;
}

/** The box settings element's end and the gradient after it, if any. */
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
    isGradientPair(text, tags, next)
  ) {
    const attrs = readTagAttributes(text, tags[next]);
    return {
      at: box.end,
      gradient: {
        start: tags[next].start,
        end: tags[next + 1].end,
        style: parseStyleAttr(attrs[0].value),
      },
    };
  }
  return {at: box.end, gradient: null};
}

const STEP_OF: Record<string, {axis: 'h' | 'v'; step: GradientStep}> = {
  left: {axis: 'h', step: -1},
  right: {axis: 'h', step: 1},
  top: {axis: 'v', step: -1},
  bottom: {axis: 'v', step: 1},
};

/** The gradient an element's style stands for; `undefined`: another one. */
function gradientOf(style: Map<string, string>): BoxGradient | undefined {
  const inset = style.get('inset')?.trim().toLowerCase();
  if (inset !== undefined && !/^(?:0|-1px)$/.test(inset)) {
    return undefined;
  }
  const image = (style.get('background-image') ?? '').trim();
  const radial = RADIAL.exec(image);
  if (radial) {
    return {
      from: radial[1].toLowerCase(),
      to: radial[2].toLowerCase(),
      toward: {h: 0, v: 0},
    };
  }
  const linear = LINEAR.exec(image);
  if (!linear) {
    return undefined;
  }
  const toward: GradientToward = {h: 0, v: 0};
  const words = [linear[1], linear[2]].filter(
    (w): w is string => w !== undefined,
  );
  const axes = new Set<string>();
  for (const word of words) {
    const {axis, step} = STEP_OF[word.toLowerCase()];
    if (axes.has(axis)) {
      return undefined;
    }
    axes.add(axis);
    toward[axis] = step;
  }
  return {
    from: linear[3].toLowerCase(),
    to: linear[4].toLowerCase(),
    toward,
  };
}

/**
 * The box's gradient: `null` without one, `undefined` for an element
 * of its shape written another way (left as written).
 */
export function readGradient(text: string): BoxGradient | null | undefined {
  const gradient = find(text, scanTags(text))?.gradient;
  return gradient ? gradientOf(gradient.style) : null;
}

/** Why `text`'s box can't take a gradient now; `null` when it can. */
export function gradientBlock(text: string): GradientBlock | null {
  const found = find(text, scanTags(text));
  if (!found) {
    return 'no-box';
  }
  if (found.gradient && gradientOf(found.gradient.style) === undefined) {
    return 'custom';
  }
  const {values} = readBoxSettings(text);
  const radius = values['border-radius'];
  if (radius && !SAFE_RADIUS.test(radius)) {
    return 'custom';
  }
  // NoteSanitizer allows no `var()` in a gradient (v6.5).
  return !found.gradient && isPageBackground(values['background-color'])
    ? 'page'
    : null;
}

/** Whether two gradients draw the same. */
export function sameGradient(
  a: BoxGradient | null | undefined,
  b: BoxGradient | null | undefined,
): boolean {
  if (!a || !b) {
    return a === b;
  }
  return (
    a.from === b.from &&
    a.to === b.to &&
    a.toward.h === b.toward.h &&
    a.toward.v === b.toward.v
  );
}

/** The `background-image` value of `gradient`. */
export function gradientImage(gradient: BoxGradient): string {
  const {h, v} = gradient.toward;
  if (h === 0 && v === 0) {
    return `radial-gradient(${gradient.from}, ${gradient.to})`;
  }
  const words = [
    ...(v ? [v < 0 ? 'top' : 'bottom'] : []),
    ...(h ? [h < 0 ? 'left' : 'right'] : []),
  ];
  return `linear-gradient(to ${words.join(' ')}, ${gradient.from}, ${gradient.to})`;
}

function checked(gradient: BoxGradient): void {
  const steps = [-1, 0, 1];
  if (
    !HEX.test(gradient.from) ||
    !HEX.test(gradient.to) ||
    !steps.includes(gradient.toward.h) ||
    !steps.includes(gradient.toward.v)
  ) {
    throw new RangeError(`Invalid gradient: ${JSON.stringify(gradient)}`);
  }
}

/**
 * Writes the gradient element (`null` takes it out), in the box's
 * corners. Only the element: the box's color is `patchBoxAttrs`'s.
 * Returns the text unchanged when the box can't take one
 * (`gradientBlock`) or already has it.
 */
export function patchGradient(
  text: string,
  gradient: BoxGradient | null,
): string {
  if (gradient) {
    checked(gradient);
  }
  const found = find(text, scanTags(text));
  if (!found) {
    return text;
  }
  const current = found.gradient;
  if (!gradient) {
    return current
      ? text.slice(0, current.start) + text.slice(current.end)
      : text;
  }
  if (gradientBlock(text)) {
    return text;
  }
  const radius = readBoxSettings(text).values['border-radius']?.trim();
  const decls = [
    'position: absolute',
    'inset: -1px',
    'z-index: -1',
    ...(radius ? [`border-radius: ${radius}`] : []),
    `background-image: ${gradientImage(gradient)}`,
  ];
  const element = `<div style="${decls.join('; ')}"></div>`;
  return current
    ? text.slice(0, current.start) + element + text.slice(current.end)
    : text.slice(0, found.at) + element + text.slice(found.at);
}

/** `toward` seen in a mirror: across (`h`), down (`v`) or both. */
export function mirrorToward(
  toward: GradientToward,
  axis: 'h' | 'v' | 'both',
): GradientToward {
  const flip = (s: GradientStep): GradientStep =>
    s === 0 ? 0 : s === 1 ? -1 : 1;
  return {
    h: axis === 'v' ? toward.h : flip(toward.h),
    v: axis === 'h' ? toward.v : flip(toward.v),
  };
}
