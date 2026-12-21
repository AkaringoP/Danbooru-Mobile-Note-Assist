/**
 * A note's look, as the Presets row keeps and applies it (Layer 1 —
 * pure, v6.0, TASK 3.2 D16 D21).
 *
 * A look is the box part — background color (with its gradient, v6.4),
 * corners, the text's place in the box — and the whole-note part —
 * line alignment and font size. Rotation and level are left out: they belong to one note.
 * A key left out of a look keeps what the note has; `null` takes the
 * declaration out.
 *
 * Looks are stored in `localStorage` and written into note bodies, so
 * `parseBoxLook` lets through only what the controls produce: six-digit
 * hex or the page's background (`PAGE_BACKGROUND`, v6.5), a radius `parseBorderRadius` reads (written back in its shortest
 * form), places 0–2, `left` / `center` / `right` and a size in the
 * field's range.
 */

import {FONT_INPUT_MAX, FONT_INPUT_MIN} from '../config';
import {cssColorToHex} from './color';
import {
  BoxGradient,
  BoxPatch,
  BoxPlace,
  GradientStep,
  PAGE_BACKGROUND,
  RadiusLength,
  boxPositionPatch,
  findBoxAttrs,
  formatBorderRadius,
  isPageBackground,
  parseBorderRadius,
  patchBoxAttrs,
  patchWholeNoteStyle,
  readBoxPosition,
  readBoxSettings,
  readGradient,
  readWholeNoteStyle,
} from './note-box-attrs';
import {hasTextOutsideTags} from './note-markup';

export type LookAlign = 'left' | 'center' | 'right';

/** A look's gradient: its first color is the look's `backgroundColor`. */
export interface LookGradient {
  /** `#rrggbb`, lowercase. */
  to: string;
  toward: {h: GradientStep; v: GradientStep};
}

export interface BoxLook {
  /** `#rrggbb`, lowercase, or `PAGE_BACKGROUND`. */
  backgroundColor?: string | null;
  /** `null`: a plain color. Only with a hex `backgroundColor`. */
  gradient?: LookGradient | null;
  /** A `border-radius` in its shortest form. */
  borderRadius?: string | null;
  position?: {h: BoxPlace; v: BoxPlace};
  textAlign?: LookAlign;
  /** Percent of Danbooru's base size. */
  fontSize?: number;
}

/** The largest radius a stored look may carry, in any unit. */
const MAX_RADIUS = 1000;
const HEX = /^#[0-9a-f]{6}$/;
const ALIGNS: ReadonlySet<string> = new Set(['left', 'center', 'right']);

/**
 * The look of a note body, every key present (`null` for a box value
 * it doesn't set) except what can't be carried over: a radius or a
 * color the controls can't read, a place other than start / center /
 * end, an alignment other than the three, a size that can't be worked
 * out.
 */
export function readBoxLook(text: string): BoxLook {
  const look: BoxLook = {};
  const {values} = readBoxSettings(text);
  const color = values['background-color'];
  const gradient = readGradient(text);
  if (gradient) {
    look.backgroundColor = gradient.from;
    look.gradient = {to: gradient.to, toward: {...gradient.toward}};
  } else if (color === undefined) {
    look.backgroundColor = null;
    look.gradient = null;
  } else if (isPageBackground(color) && gradient === null) {
    look.backgroundColor = PAGE_BACKGROUND;
    look.gradient = null;
  } else {
    const hex = cssColorToHex(color);
    if (hex) {
      look.backgroundColor = hex;
      if (gradient === null) {
        look.gradient = null;
      }
    }
  }
  const radius = values['border-radius'];
  if (radius === undefined) {
    look.borderRadius = null;
  } else {
    const shortest = checkedRadius(radius);
    if (shortest !== null) {
      look.borderRadius = shortest;
    }
  }
  const {h, v} = readBoxPosition(text);
  if (h !== null && v !== null) {
    look.position = {h, v};
  }
  if (hasNoteText(text)) {
    const whole = readWholeNoteStyle(text);
    const align = alignOf(whole.textAlign);
    if (align) {
      look.textAlign = align;
    }
    if (whole.fontPercent !== null) {
      const size = Math.round(whole.fontPercent * 10) / 10;
      if (size >= FONT_INPUT_MIN && size <= FONT_INPUT_MAX) {
        look.fontSize = size;
      }
    }
  }
  return look;
}

function alignOf(value: string | null): LookAlign | null {
  switch (value) {
    case null:
    case 'center':
      return 'center';
    case 'left':
    case 'start':
      return 'left';
    case 'right':
    case 'end':
      return 'right';
    default:
      return null;
  }
}

/** The look's box part (what `Apply to others` and `Clear` touch). */
export function boxPartOf(look: BoxLook): BoxLook {
  const part: BoxLook = {};
  if (look.backgroundColor !== undefined) {
    part.backgroundColor = look.backgroundColor;
  }
  if (look.gradient !== undefined) {
    part.gradient = look.gradient;
  }
  if (look.borderRadius !== undefined) {
    part.borderRadius = look.borderRadius;
  }
  if (look.position) {
    part.position = look.position;
  }
  return part;
}

/**
 * The box part `Apply to others` adds: without the page's background
 * (v6.5), which would also give their text the page's text color —
 * their text is left alone.
 */
export function othersPartOf(look: BoxLook): BoxLook {
  const part = boxPartOf(look);
  if (part.backgroundColor === PAGE_BACKGROUND) {
    delete part.backgroundColor;
    delete part.gradient;
  }
  return part;
}

/** A look with no box settings. */
export const PLAIN_BOX: Readonly<BoxLook> = {
  backgroundColor: null,
  gradient: null,
  borderRadius: null,
  position: {h: 1, v: 1},
};

/**
 * `text` without its background, corners and text place (the Presets
 * row's Clear). Unlike applying `PLAIN_BOX`, a place written out as the
 * center goes too: the element is to be left bare.
 */
export function clearBoxLook(text: string): string {
  return patchBoxAttrs(text, {
    backgroundColor: null,
    borderRadius: null,
    justifyContent: null,
    alignItems: null,
  });
}

/**
 * Writes `look` into `text`. The whole-note part is written only to a
 * note with text: on a cover it would add an empty `div`. What the
 * note already has stays as written, so a look applied to a note that
 * has it returns `text` itself.
 */
export function applyBoxLook(text: string, look: BoxLook): string {
  // Only what differs from the note's look is written. The same value
  // may be there in another form — a color under a `background`
  // shorthand reads as none, the center may be written out — and
  // rewriting it changes the text and nothing on the image.
  const out = patchBoxAttrs(text, boxPatchFor(look, readBoxLook(text)));
  return applyWholeNoteLook(out, look);
}

/** The box settings `look` changes on a note that reads as `now`. */
function boxPatchFor(look: BoxLook, now: BoxLook): BoxPatch {
  const patch: BoxPatch = {};
  if (
    look.backgroundColor !== undefined &&
    look.backgroundColor !== now.backgroundColor
  ) {
    patch.backgroundColor = look.backgroundColor;
  }
  if (look.gradient !== undefined && now.gradient !== undefined) {
    const from = look.backgroundColor ?? now.backgroundColor;
    const want: BoxGradient | null =
      look.gradient && from && from !== PAGE_BACKGROUND
        ? {from, to: look.gradient.to, toward: {...look.gradient.toward}}
        : null;
    if (!sameLookGradient(want, now, from)) {
      patch.gradient = want;
    }
  }
  if (
    look.borderRadius !== undefined &&
    look.borderRadius !== now.borderRadius
  ) {
    patch.borderRadius = look.borderRadius;
  }
  if (look.position) {
    const want = boxPositionPatch(look.position.h, look.position.v);
    if (now.position?.h !== look.position.h) {
      patch.justifyContent = want.justifyContent;
    }
    if (now.position?.v !== look.position.v) {
      patch.alignItems = want.alignItems;
    }
  }
  return patch;
}

/** The look's alignment and size, written only to a note with text. */
function applyWholeNoteLook(text: string, look: BoxLook): string {
  if (
    (look.textAlign === undefined && look.fontSize === undefined) ||
    !hasNoteText(text)
  ) {
    return text;
  }
  const whole = readWholeNoteStyle(text);
  const wantAlign =
    look.textAlign !== undefined && alignOf(whole.textAlign) !== look.textAlign;
  const wantSize =
    look.fontSize !== undefined && whole.fontPercent !== look.fontSize;
  if (!wantAlign && !wantSize) {
    return text;
  }
  return patchWholeNoteStyle(text, {
    ...(wantAlign
      ? {textAlign: look.textAlign === 'center' ? null : look.textAlign}
      : {}),
    ...(wantSize
      ? {fontSize: look.fontSize === 100 ? null : `${look.fontSize}%`}
      : {}),
  });
}

/** Whether `want` is the gradient the note reads as (`now`) already. */
function sameLookGradient(
  want: BoxGradient | null,
  now: BoxLook,
  from: string | null | undefined,
): boolean {
  const have = now.gradient;
  if (!want || !have) {
    return !want && !have;
  }
  return (
    from === now.backgroundColor &&
    want.to === have.to &&
    want.toward.h === have.toward.h &&
    want.toward.v === have.toward.v
  );
}

/** The body of a new cover: its box settings element alone. */
export function coverText(
  backgroundColor: string,
  borderRadius: string | null,
): string {
  return patchBoxAttrs('', {backgroundColor, borderRadius});
}

/** Whether the body has any text besides its box settings element. */
export function hasNoteText(text: string): boolean {
  const found = findBoxAttrs(text);
  if (found?.hasContent) {
    return true;
  }
  const rest = found
    ? text.slice(0, found.start) + text.slice(found.end)
    : text;
  return hasTextOutsideTags(rest);
}

/** The radius in its shortest form, or `null` past the limits. */
function checkedRadius(value: string): string | null {
  const radii = parseBorderRadius(value);
  if (!radii) {
    return null;
  }
  const lengths: RadiusLength[] = [...radii.horizontal, ...radii.vertical];
  if (
    lengths.some(
      l =>
        !Number.isFinite(l.value) ||
        l.value < 0 ||
        l.value > (l.unit === '%' ? 100 : MAX_RADIUS),
    )
  ) {
    return null;
  }
  return formatBorderRadius(radii);
}

function isPlace(value: unknown): value is BoxPlace {
  return value === 0 || value === 1 || value === 2;
}

/** Whether two looks say the same: the same keys with the same values. */
export function sameBoxLook(a: BoxLook, b: BoxLook): boolean {
  const key = (look: BoxLook): string =>
    JSON.stringify([
      'backgroundColor' in look ? [look.backgroundColor] : 0,
      'gradient' in look ? [look.gradient] : 0,
      'borderRadius' in look ? [look.borderRadius] : 0,
      look.position ? [look.position.h, look.position.v] : 0,
      look.textAlign ?? 0,
      look.fontSize ?? 0,
    ]);
  return key(a) === key(b);
}

/** What a stored value that isn't one the controls produce reads as. */
const INVALID = Symbol('invalid');
type Parsed<T> = T | typeof INVALID;

/**
 * A look read back from storage: `null` unless every key it has holds
 * a value the controls produce. Unknown keys are dropped.
 */
export function parseBoxLook(raw: unknown): BoxLook | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return null;
  }
  const r = raw as Record<string, unknown>;
  const look: BoxLook = {};
  // In this order: the gradient is checked against the color.
  const ok =
    readKey(r, look, 'backgroundColor', parseLookColor) &&
    readKey(r, look, 'gradient', parseLookGradient) &&
    readKey(r, look, 'borderRadius', parseLookRadius) &&
    readKey(r, look, 'position', parseLookPosition) &&
    readKey(r, look, 'textAlign', parseLookAlign) &&
    readKey(r, look, 'fontSize', parseLookSize);
  return ok ? look : null;
}

/** Puts `r[key]`, if there, into `look`; false when it is no value. */
function readKey<K extends keyof BoxLook>(
  r: Record<string, unknown>,
  look: BoxLook,
  key: K,
  parse: (raw: unknown, look: BoxLook) => Parsed<BoxLook[K]>,
): boolean {
  if (!(key in r)) {
    return true;
  }
  const value = parse(r[key], look);
  if (value === INVALID) {
    return false;
  }
  look[key] = value;
  return true;
}

function parseLookColor(c: unknown): Parsed<string | null> {
  return c === null ||
    (typeof c === 'string' && (HEX.test(c) || c === PAGE_BACKGROUND))
    ? c
    : INVALID;
}

/** A stored look's gradient: only on a hex color read before it. */
function parseLookGradient(
  raw: unknown,
  look: BoxLook,
): Parsed<LookGradient | null> {
  if (raw === null) {
    return null;
  }
  if (
    !look.backgroundColor ||
    look.backgroundColor === PAGE_BACKGROUND ||
    typeof raw !== 'object' ||
    Array.isArray(raw)
  ) {
    return INVALID;
  }
  const {to, toward} = raw as {to?: unknown; toward?: unknown};
  const step = (s: unknown): s is GradientStep =>
    s === -1 || s === 0 || s === 1;
  if (
    typeof to !== 'string' ||
    !HEX.test(to) ||
    typeof toward !== 'object' ||
    toward === null ||
    !step((toward as {h?: unknown}).h) ||
    !step((toward as {v?: unknown}).v)
  ) {
    return INVALID;
  }
  return {
    to,
    toward: {
      h: (toward as {h: GradientStep}).h,
      v: (toward as {v: GradientStep}).v,
    },
  };
}

function parseLookRadius(b: unknown): Parsed<string | null> {
  if (b === null) {
    return null;
  }
  const shortest = typeof b === 'string' ? checkedRadius(b) : null;
  return shortest ?? INVALID;
}

function parseLookPosition(p: unknown): Parsed<{h: BoxPlace; v: BoxPlace}> {
  if (
    typeof p !== 'object' ||
    p === null ||
    !isPlace((p as {h?: unknown}).h) ||
    !isPlace((p as {v?: unknown}).v)
  ) {
    return INVALID;
  }
  return {h: (p as {h: BoxPlace}).h, v: (p as {v: BoxPlace}).v};
}

function parseLookAlign(a: unknown): Parsed<LookAlign> {
  return typeof a === 'string' && ALIGNS.has(a) ? (a as LookAlign) : INVALID;
}

function parseLookSize(s: unknown): Parsed<number> {
  if (
    typeof s !== 'number' ||
    !Number.isFinite(s) ||
    s < FONT_INPUT_MIN ||
    s > FONT_INPUT_MAX
  ) {
    return INVALID;
  }
  return Math.round(s * 10) / 10;
}

/** Whether `look` sets anything on the box. */
export function hasBoxPart(look: BoxLook): boolean {
  const pos = look.position;
  return (
    !!look.backgroundColor ||
    !!look.borderRadius ||
    (!!pos && (pos.h !== 1 || pos.v !== 1))
  );
}
