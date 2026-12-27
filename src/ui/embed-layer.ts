/**
 * Embed preview layer (Layer 3 — ui, v6.0).
 *
 * In the Embed view each note is drawn the way Danbooru draws an
 * embedded note, in boxes of our own (TASK 3.4, D2). The layer sits
 * inside Danbooru's `.note-container` and the boxes carry the native
 * class names (`note-box embedded`, `note-box-inner-border`), so the
 * site's stylesheet styles them exactly like native notes and the
 * layer follows the image with no per-frame work. `.dmna-embed-box`
 * marks them as ours: the rule that hides native boxes in active mode
 * skips them, and the layer rule undoes the native `hide-notes` and
 * `editing` looks.
 *
 * The layer never gets the `embedded-notes` class — Danbooru appends
 * the boxes of notes it creates to that element. It exists only while
 * the Embed view is up: Danbooru's notes.js toggles classes on every
 * `.note-box` on the page, ours included, so outside the view none of
 * them may be in the document.
 */

import {LINE_HEIGHT_NORMAL} from '../config';
import {NoteId, Rect} from '../types';
import {getOriginalHeight, getOriginalWidth} from '../state/image-state';
import {
  BOX_ATTRS_CLASS,
  BoxGradient,
  BoxSettings,
  MAX_BOX_LEVEL,
  THEME_TEXT_COLOR,
  WholeNoteStyle,
  gradientImage,
  isThemeTextColor,
  textTransform,
} from '../utils/note-box-attrs';
import {plainNoteText} from '../utils/note-markup';
import {
  parseRotationMatrix,
  rotatedBoxPosition,
  rotatedBounds,
} from '../utils/embed-geometry';
import {RadiusMetrics} from '../utils/corner-radius';

export const EMBED_LAYER_ID = 'dmna-embed-layer';
export const EMBED_BOX_CLASS = 'dmna-embed-box';
/** A box drawn from the plain text while its sanitized HTML is unknown. */
export const UNCONFIRMED_CLASS = 'dmna-embed-unconfirmed';

/** Danbooru's `Note.MIN_NOTE_SIZE` (image px). */
const NATIVE_MIN_NOTE_SIZE = 10;

/** Danbooru's `Note.NORMALIZE_ATTRIBUTES`. */
const NORMALIZE_PROPERTIES = [
  'letter-spacing',
  'line-height',
  'margin-left',
  'margin-right',
  'margin-top',
  'margin-bottom',
  'padding-left',
  'padding-right',
  'padding-top',
  'padding-bottom',
] as const;

/** Danbooru's `Note.COPY_ATTRIBUTES`, in its order. */
const COPY_PROPERTIES = [
  'background-color',
  'border-radius',
  'transform',
  'justify-content',
  'align-items',
] as const;

const LEVEL_CLASSES = Array.from(
  {length: MAX_BOX_LEVEL},
  (_, i) => `level-${i + 1}`,
);

const OUT_OF_BOUNDS_CLASS = 'out-of-bounds';

// notes.js: value.match(/rotate\([^)]+\)/) — the first one only.
const FIRST_ROTATE = /rotate\([^)]+\)/;

let layerElement: HTMLElement | null = null;
const boxes = new Map<NoteId, HTMLElement>();

/**
 * Puts the layer into `.note-container` (once) and returns it, or null
 * on a page without one.
 */
export function showEmbedLayer(): HTMLElement | null {
  if (layerElement?.isConnected) {
    return layerElement;
  }
  const container = document.querySelector('.note-container');
  if (!container) {
    return null;
  }
  const layer = document.createElement('div');
  layer.id = EMBED_LAYER_ID;
  container.appendChild(layer);
  layerElement = layer;
  boxes.clear();
  return layer;
}

/** Takes the layer and every preview box out of the document. */
export function hideEmbedLayer(): void {
  layerElement?.remove();
  layerElement = null;
  boxes.clear();
}

export function isEmbedLayerShown(): boolean {
  return !!layerElement?.isConnected;
}

export function getPreviewBox(id: NoteId): HTMLElement | null {
  return boxes.get(id) ?? null;
}

/**
 * The preview box of `id`, created before `before` (or at the end of
 * the layer) when it has none. Later boxes paint over earlier ones of
 * the same level, as in Danbooru, so callers add them in the page's
 * note order. Null while the layer is not shown.
 */
export function addPreviewBox(
  id: NoteId,
  before: HTMLElement | null = null,
): HTMLElement | null {
  const existing = boxes.get(id);
  if (existing) {
    return existing;
  }
  if (!layerElement?.isConnected) {
    return null;
  }
  const box = document.createElement('div');
  box.className = `note-box embedded ${EMBED_BOX_CLASS}`;
  box.dataset.noteId = id;
  const inner = document.createElement('div');
  inner.className = 'note-box-inner-border';
  box.appendChild(inner);
  layerElement.insertBefore(
    box,
    before?.parentElement === layerElement ? before : null,
  );
  boxes.set(id, box);
  return box;
}

export function removePreviewBox(id: NoteId): void {
  boxes.get(id)?.remove();
  boxes.delete(id);
}

/**
 * The rectangle Danbooru's `place_note` keeps: size clamped to at
 * least `MIN_NOTE_SIZE` and at most the image, position inside the
 * image, everything rounded to whole image px.
 */
export function nativeNoteRect(
  r: Rect,
  postWidth: number,
  postHeight: number,
): Rect {
  const w = Math.round(clamp(r.w, NATIVE_MIN_NOTE_SIZE, postWidth));
  const h = Math.round(clamp(r.h, NATIVE_MIN_NOTE_SIZE, postHeight));
  return {
    x: Math.round(clamp(r.x, 0, postWidth - w)),
    y: Math.round(clamp(r.y, 0, postHeight - h)),
    w,
    h,
  };
}

/**
 * Places a preview box like `place_note`: percentages of the image, so
 * it scales with the image without being touched again. No-op until
 * the image size is known.
 */
export function placePreviewBox(box: HTMLElement, r: Rect): void {
  const postWidth = getOriginalWidth();
  const postHeight = getOriginalHeight();
  if (!postWidth || !postHeight) {
    return;
  }
  const n = nativeNoteRect(r, postWidth, postHeight);
  box.style.top = `${(100 * n.y) / postHeight}%`;
  box.style.left = `${(100 * n.x) / postWidth}%`;
  box.style.width = `${(100 * n.w) / postWidth}%`;
  box.style.height = `${(100 * n.h) / postHeight}%`;
}

/**
 * What the Corners row converts radii with, read from note `id`'s
 * preview box: its border box and font size in shown px. Null
 * without a laid-out preview box.
 */
export function readRadiusMetrics(id: NoteId): RadiusMetrics | null {
  const box = boxes.get(id);
  if (!box) {
    return null;
  }
  const width = box.offsetWidth;
  const height = box.offsetHeight;
  const fontPx = parseFloat(getComputedStyle(box).fontSize);
  if (!(width > 0 && height > 0 && fontPx > 0)) {
    return null;
  }
  return {width, height, fontPx};
}

/** Danbooru's `clamp`: the low bound wins when the bounds cross. */
function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(v, hi));
}

/** Readings of a render that the box itself does not show. */
export interface PreviewRender {
  /** Danbooru would move this rotated note back inside the image. */
  outOfBounds: boolean;
  /** Rotated, the note is bigger than the image; drawn unrotated. */
  tooLarge: boolean;
}

/**
 * Draws a note into its preview box the way Danbooru draws an embedded
 * note on page load (`Note` constructor → `place_note`, then
 * `display_text`): place it, insert the body, normalize every
 * element's sizes at the container's base font size, copy the five box
 * properties from the first attribute element of the *normalized* DOM,
 * correct a rotated position and copy the level class. The order matters: normalizing writes an inline style
 * on every element, attribute elements without one included, and
 * re-serializes it the way the copy step then reads it (TASK 1.6).
 *
 * `sanitizedHtml` must be what Danbooru's sanitizer returned for the
 * body — a `#notes article` or a `/notes/preview.json` answer. It has
 * the text's line breaks as `<br>` already; a line feed left in it is
 * inside an attribute (Danbooru `7353964`, 2026-12-23), so it goes in
 * as it is. Every render starts from a clean box, like a fresh page
 * load.
 *
 * `boxSettings`, when given, is used in place of the HTML's attribute
 * element: the HTML is that of an earlier text and the box settings
 * have changed since (TASK 3.4 — box settings show at once).
 */
export function renderPreviewBox(
  box: HTMLElement,
  r: Rect,
  sanitizedHtml: string,
  boxSettings?: BoxSettings,
): PreviewRender {
  const result: PreviewRender = {outOfBounds: false, tooLarge: false};
  const inner = resetPreviewBox(box, r);
  const container = box.closest<HTMLElement>('.note-container');
  if (!inner || !container) {
    return result;
  }

  // Second innerHTML sink of the script (the first is the popover's
  // Preview). The HTML comes from a `#notes article` or from
  // `apiPreviewNote`, which already refuses a non-string answer; the
  // check is repeated here so nothing else can reach the sink.
  if (typeof sanitizedHtml !== 'string') {
    box.classList.add(UNCONFIRMED_CLASS);
    return result;
  }
  inner.innerHTML = sanitizedHtml;

  const parent = container.parentElement;
  const baseFontSize = parent
    ? parseFloat(getComputedStyle(parent).fontSize)
    : NaN;
  inner.style.fontSize = `${baseFontSize}px`;
  normalizeSizes(inner.children, baseFontSize);
  inner.style.removeProperty('font-size');

  if (boxSettings) {
    applyBoxSettings(box, container, boxSettings, result);
    return result;
  }
  const attrs = box.querySelector<HTMLElement>(`.${BOX_ATTRS_CLASS}`);
  const level = (attrs?.getAttribute('class') ?? '')
    .split(/\s+/)
    .find(c => LEVEL_CLASSES.includes(c));
  copyBoxProperties(
    box,
    container,
    prop => permittedStyleValue(prop, attrs),
    level,
    result,
  );
  return result;
}

/**
 * Gives the box the settings a note's text declares, read by
 * `readBoxSettings` (which already leaves out what Danbooru wouldn't
 * copy). Values reach the box only through `style.setProperty` on the
 * five box properties and a fixed list of level classes, so the text
 * itself never goes into the page: an invalid value is dropped by the
 * browser like a declaration Danbooru's copy would not take.
 */
function applyBoxSettings(
  box: HTMLElement,
  container: HTMLElement,
  settings: BoxSettings,
  result: PreviewRender,
): void {
  copyBoxProperties(
    box,
    container,
    prop => {
      const value = settings.values[prop] ?? '';
      return prop === 'transform'
        ? (FIRST_ROTATE.exec(value)?.[0] ?? '')
        : value;
    },
    settings.level ? `level-${settings.level}` : undefined,
    result,
  );
}

/**
 * The copy step of `copy_style_attributes`: the five properties, the
 * rotated-position correction and the level class.
 */
function copyBoxProperties(
  box: HTMLElement,
  container: HTMLElement,
  read: (prop: (typeof COPY_PROPERTIES)[number]) => string,
  level: string | undefined,
  result: PreviewRender,
): void {
  let rotated = false;
  for (const prop of COPY_PROPERTIES) {
    const value = read(prop);
    setStyle(box, prop, value);
    if (prop === 'transform' && value.startsWith('rotate')) {
      rotated = true;
    }
  }
  if (rotated) {
    correctRotatedPosition(box, container, result);
  }
  if (level && LEVEL_CLASSES.includes(level)) {
    box.classList.add(level);
  }
}

/** Values `applyWholeNoteStyle` may set (NoteSanitizer's keywords). */
const WHOLE_TEXT_ALIGN = new Set([
  'left',
  'right',
  'center',
  'justify',
  'start',
  'end',
]);
const WHOLE_WHITE_SPACE = new Set([
  'normal',
  'nowrap',
  'wrap',
  'pre',
  'pre-wrap',
  'pre-line',
  'break-spaces',
]);

/**
 * Gives a drawn box the whole-note font size, line alignment,
 * wrapping and mirror of a newer text than the one its HTML or plain
 * text came from (TASK 3.2: the Size, Shape and Align controls show
 * at once), the way
 * `patchWholeNoteStyle` would leave the HTML: the elements that hold
 * all of the text lose their own alignment, the outermost one, a
 * `div`, its wrapping, and the inner border gets the new values — the
 * size scaled against what those elements give the text now. The
 * mirror, the stretch (v6.8, Task 7.61) and the slant (v6.9) go on the inner border too:
 * it holds the text and the empty box settings element, so it scales
 * about the same center. A transform that is more than those (`flip`
 * undefined) is left to the HTML. So is the softening (v6.3, Task 7.16): a `blur()` on the inner
 * border in its own `em`, taken off the elements that hold the text.
 * The letter spacing (v6.8) goes there as well, and off every element
 * that only inherits it; the line height on every element that has the
 * note's, as it is written in the text.
 * The page's text color (v6.5, Task 7.23) goes on the inner border
 * too, the only color set here. Values go in only through
 * `style.setProperty` and fixed keyword lists, like the box settings.
 */
export function applyWholeNoteStyle(
  box: HTMLElement,
  style: Pick<WholeNoteStyle, 'fontPercent' | 'textAlign' | 'whiteSpace'> &
    Partial<
      Pick<
        WholeNoteStyle,
        | 'flip'
        | 'stretch'
        | 'slant'
        | 'soften'
        | 'color'
        | 'letterSpacing'
        | 'lineHeight'
      >
    >,
): void {
  const inner = box.querySelector<HTMLElement>(
    ':scope > .note-box-inner-border',
  );
  if (!inner) {
    return;
  }
  const chain = textHolders(inner);
  // The outermost element that holds the text, when it is a `div`:
  // the one a whole-note wrapping, mirror or color was written on.
  const outer = chain[0]?.tagName === 'DIV' ? chain[0] : null;
  if (style.fontPercent !== null) {
    setWholeFontSize(inner, chain, style.fontPercent);
  }
  for (const el of chain) {
    el.style.removeProperty('text-align');
    el.removeAttribute('align');
  }
  const align = style.textAlign ?? '';
  setStyle(inner, 'text-align', WHOLE_TEXT_ALIGN.has(align) ? align : '');
  outer?.style.removeProperty('white-space');
  const ws = style.whiteSpace ?? '';
  setStyle(inner, 'white-space', WHOLE_WHITE_SPACE.has(ws) ? ws : '');
  if (style.flip !== undefined) {
    outer?.style.removeProperty('transform');
    setStyle(
      inner,
      'transform',
      textTransform(style.flip, style.stretch, style.slant) ?? '',
    );
  }
  if (style.letterSpacing !== undefined) {
    clearInheritedSpacing(inner, chain);
    const scale = holderSizes(chain);
    const em = Math.round(style.letterSpacing * scale * 10000) / 10000;
    setStyle(inner, 'letter-spacing', em ? `${em}em` : '');
  }
  if (style.lineHeight !== undefined) {
    setWholeLineHeight(inner, chain, style.lineHeight);
  }
  if (style.color !== undefined) {
    setWholeColor(inner, outer, style.color);
  }
  if (style.soften !== undefined) {
    setWholeSoften(inner, chain, style.soften);
  }
}

/** The size on the inner border, against what the holders give the text. */
function setWholeFontSize(
  inner: HTMLElement,
  chain: HTMLElement[],
  percent: number,
): void {
  setStyle(inner, 'font-size', `${percent / holderSizes(chain)}%`);
}

/** The size the holders give the text, as a factor of the inner border's. */
function holderSizes(chain: HTMLElement[]): number {
  // Normalizing left every element a % of its parent.
  return chain.reduce(
    (k, el) => k * ((parseFloat(el.style.fontSize) || 100) / 100),
    1,
  );
}

/**
 * Takes the letter spacing off the elements that hold all of the text
 * and off the ones further in that show their parent's, so what is set
 * on the inner border reaches them. Normalizing wrote every element's
 * computed value on it, in its own `em`: one that has its own can only
 * be told by a length unlike its parent's.
 */
function clearInheritedSpacing(inner: HTMLElement, chain: HTMLElement[]): void {
  const holders = new Set(chain);
  const walk = (
    parent: HTMLElement,
    parentValue: number | null,
    parentScale: number,
  ): void => {
    for (const el of Array.from(parent.children)) {
      if (!(el instanceof HTMLElement)) {
        continue;
      }
      const scale =
        parentScale * ((parseFloat(el.style.fontSize) || 100) / 100);
      const own = parseFloat(el.style.letterSpacing);
      const value = Number.isFinite(own) ? own * scale : null;
      if (
        holders.has(el) ||
        (value !== null &&
          parentValue !== null &&
          Math.abs(value - parentValue) < 0.002)
      ) {
        el.style.removeProperty('letter-spacing');
      }
      walk(el, value, scale);
    }
  };
  walk(inner, null, 1);
}

/**
 * The line height on the inner border and on every element that had
 * the note's until now or Danbooru's own (`spreadLineHeight` writes the
 * text the same way): the stylesheet sets it on each of them again.
 */
function setWholeLineHeight(
  inner: HTMLElement,
  chain: HTMLElement[],
  factor: number | null,
): void {
  const had = [
    LINE_HEIGHT_NORMAL / 100,
    parseFloat(inner.style.lineHeight),
    parseFloat(chain[0]?.style.lineHeight ?? ''),
  ];
  const holders = new Set<Element>(chain);
  for (const el of Array.from(inner.querySelectorAll<HTMLElement>('*'))) {
    const own = parseFloat(el.style.lineHeight);
    if (holders.has(el) || had.some(v => Math.abs(v - own) < 0.002)) {
      el.style.lineHeight = `${factor ?? LINE_HEIGHT_NORMAL / 100}em`;
    }
  }
  setStyle(inner, 'line-height', factor === null ? '' : String(factor));
}

/** The page's text color on the inner border, or none. */
function setWholeColor(
  inner: HTMLElement,
  outer: HTMLElement | null,
  color: string | null,
): void {
  const theme = isThemeTextColor(color);
  if (outer && (theme || isThemeTextColor(outer.style.color))) {
    outer.style.removeProperty('color');
  }
  setStyle(inner, 'color', theme ? THEME_TEXT_COLOR : '');
}

/** The softening, in the inner border's own em: the size set on it. */
function setWholeSoften(
  inner: HTMLElement,
  chain: HTMLElement[],
  soften: number | null,
): void {
  for (const el of chain) {
    el.style.removeProperty('filter');
  }
  const em = soften
    ? soften / ((parseFloat(inner.style.fontSize) || 100) / 100)
    : 0;
  setStyle(
    inner,
    'filter',
    em > 0 && Number.isFinite(em)
      ? `blur(${Math.round(em * 10000) / 10000}em)`
      : '',
  );
}

/**
 * Draws the soft edge of a newer text than the one the box's HTML came
 * from (v6.3, Task 7.17: the Edge slider shows at once): as an outer
 * `box-shadow` on the box itself, in the color the box is drawn in
 * (`backgroundColor` from the text's box settings), and hides the edge
 * element the HTML has. The box is turned and rounded as the note, so
 * the shadow takes the same shape the edge element gets from its own
 * corners. Width in `em` of the box's size, like the element's; a
 * width of another shape (`undefined`) is left to the HTML.
 */
export function applyFeatherPreview(
  box: HTMLElement,
  width: number | null | undefined,
  backgroundColor: string | undefined,
): void {
  if (width === undefined) {
    return;
  }
  const inner = box.querySelector<HTMLElement>(
    ':scope > .note-box-inner-border',
  );
  for (const el of Array.from(inner?.children ?? [])) {
    const s = (el as HTMLElement).style;
    if (s?.position === 'absolute' && s.zIndex === '-1' && s.boxShadow) {
      s.display = 'none';
    }
  }
  if (width && backgroundColor) {
    const round = (n: number): number => Math.round(n * 10000) / 10000;
    setStyle(
      box,
      'box-shadow',
      `0 0 ${round((width * 2) / 3)}em ${round(width / 3)}em ${backgroundColor}`,
    );
  } else {
    box.style.removeProperty('box-shadow');
  }
}

/**
 * Draws the gradient of a newer text than the one the box's HTML came
 * from (v6.4, Task 7.19: a gradient shows at once): as the box's own
 * `background-image`, from its outer edge like the gradient element's
 * `inset: -1px`, and hides the gradient element the HTML has. The box
 * is turned and rounded as the note. The value is built from a
 * gradient `readGradient` checked (`gradientImage`: six-digit colors,
 * fixed words); one written another way (`undefined`) is left to the
 * HTML.
 */
export function applyGradientPreview(
  box: HTMLElement,
  gradient: BoxGradient | null | undefined,
): void {
  if (gradient === undefined) {
    return;
  }
  const inner = box.querySelector<HTMLElement>(
    ':scope > .note-box-inner-border',
  );
  for (const el of Array.from(inner?.children ?? [])) {
    const s = (el as HTMLElement).style;
    if (s?.position === 'absolute' && s.zIndex === '-1' && s.backgroundImage) {
      s.display = 'none';
    }
  }
  if (gradient) {
    setStyle(box, 'background-image', gradientImage(gradient));
    setStyle(box, 'background-origin', 'border-box');
  } else {
    box.style.removeProperty('background-image');
    box.style.removeProperty('background-origin');
  }
}

/**
 * The elements that hold all of the drawn text, outermost first: each
 * the only child with text of the one before (white space and
 * elements without text don't count), like the HTML side's chain.
 */
function textHolders(inner: HTMLElement): HTMLElement[] {
  const chain: HTMLElement[] = [];
  let node: HTMLElement = inner;
  for (;;) {
    let only: HTMLElement | null = null;
    let more = false;
    for (const child of Array.from(node.childNodes)) {
      if (!/\S/.test(child.textContent ?? '')) {
        continue;
      }
      if (child instanceof HTMLElement && !only) {
        only = child;
      } else {
        more = true;
        break;
      }
    }
    if (more || !only) {
      return chain;
    }
    chain.push(only);
    node = only;
  }
}

/**
 * Draws a note whose sanitized HTML is not known yet (not asked, on
 * its way, or refused): the body's text without its tags, as text
 * nodes, marked `UNCONFIRMED_CLASS`, in a box with the body's
 * `boxSettings` (or a plain one without them).
 */
export function renderUnconfirmedBox(
  box: HTMLElement,
  r: Rect,
  body: string,
  boxSettings?: BoxSettings,
): PreviewRender {
  const result: PreviewRender = {outOfBounds: false, tooLarge: false};
  const inner = resetPreviewBox(box, r);
  if (!inner) {
    return result;
  }
  box.classList.add(UNCONFIRMED_CLASS);
  plainNoteText(body)
    .split('\n')
    .forEach((line, i) => {
      if (i > 0) {
        inner.appendChild(document.createElement('br'));
      }
      inner.appendChild(document.createTextNode(line));
    });
  const container = box.closest<HTMLElement>('.note-container');
  if (boxSettings && container) {
    applyBoxSettings(box, container, boxSettings, result);
  }
  return result;
}

/**
 * Places `box` at `r` with everything an earlier render left taken
 * off, and returns its emptied inner element (null for a box that is
 * not a preview box).
 */
function resetPreviewBox(box: HTMLElement, r: Rect): HTMLElement | null {
  const inner = box.querySelector<HTMLElement>(
    ':scope > .note-box-inner-border',
  );
  if (!inner) {
    return null;
  }
  box.classList.remove(
    ...LEVEL_CLASSES,
    OUT_OF_BOUNDS_CLASS,
    UNCONFIRMED_CLASS,
  );
  for (const prop of COPY_PROPERTIES) {
    box.style.removeProperty(prop);
  }
  box.style.removeProperty('box-shadow');
  box.style.removeProperty('background-image');
  box.style.removeProperty('background-origin');
  placePreviewBox(box, r);
  inner.replaceChildren();
  inner.removeAttribute('style');
  return inner;
}

/** Danbooru's `Note#normalize_sizes`. */
function normalizeSizes(
  elements: HTMLCollection,
  parentFontSize: number,
): void {
  for (const el of Array.from(elements)) {
    if (!(el instanceof HTMLElement)) {
      continue;
    }
    const cs = getComputedStyle(el);
    const fontSize = parseFloat(cs.fontSize);
    for (const prop of NORMALIZE_PROPERTIES) {
      const size = parseFloat(cs.getPropertyValue(prop)) || 0;
      setStyle(el, prop, `${size / fontSize}em`);
    }
    setStyle(el, 'font-size', `${(100 * fontSize) / parentFontSize}%`);
    el.setAttribute('size', '');
    normalizeSizes(el.children, fontSize);
  }
}

/**
 * Danbooru's `Note.Box#permitted_style_values`: the first declaration
 * of `prop` in the attribute element's (normalized) inline style, an
 * rgba background read as none, and only the first `rotate()` of a
 * transform. An attribute element with no style attribute, which
 * normalizing never leaves, counts as no declaration.
 */
function permittedStyleValue(prop: string, attrs: HTMLElement | null): string {
  const style = attrs?.getAttribute('style');
  if (!attrs || style === null || style === undefined) {
    return '';
  }
  const re = new RegExp(`(^| )${prop}:`);
  const found = style.split(';').find(v => re.test(v));
  if (found === undefined) {
    return '';
  }
  const value = (found.trim().split(':')[1] ?? '').trim();
  if (prop === 'background-color') {
    return getComputedStyle(attrs).backgroundColor.startsWith('rgba')
      ? ''
      : value;
  }
  if (prop === 'transform') {
    return FIRST_ROTATE.exec(value)?.[0] ?? '';
  }
  return value;
}

/**
 * The rotation branch of `copy_style_attributes`: a rotated note whose
 * rounded position differs from the clamped one is moved there and
 * marked `out-of-bounds`; one too large for the image loses its
 * rotation (Danbooru also shows an error notice, which a preview
 * doesn't).
 */
function correctRotatedPosition(
  box: HTMLElement,
  container: HTMLElement,
  result: PreviewRender,
): void {
  const cs = getComputedStyle(box);
  const top = parseFloat(cs.top);
  const left = parseFloat(cs.left);
  const width = parseFloat(cs.width);
  const height = parseFloat(cs.height);
  const imageWidth = parseInt(getComputedStyle(container).width, 10);
  const imageHeight = parseInt(getComputedStyle(container).height, 10);
  // A box that isn't laid out has nothing to correct yet.
  if (
    ![top, left, width, height, imageWidth, imageHeight].every(Number.isFinite)
  ) {
    return;
  }
  const bounds = rotatedBounds(
    width,
    height,
    parseRotationMatrix(cs.transform),
  );
  const p = rotatedBoxPosition(top, left, bounds, imageWidth, imageHeight);
  if (p.tooLarge) {
    box.style.transform = 'none';
    result.tooLarge = true;
  }
  if (
    Math.round(left) !== Math.round(p.left) ||
    Math.round(top) !== Math.round(p.top)
  ) {
    box.style.top = `${(100 * p.top) / imageHeight}%`;
    box.style.left = `${(100 * p.left) / imageWidth}%`;
    box.classList.add(OUT_OF_BOUNDS_CLASS);
    result.outOfBounds = true;
  }
}

/** jQuery's `.css(name, value)`: an empty value removes the property. */
function setStyle(el: HTMLElement, prop: string, value: string): void {
  if (value === '') {
    el.style.removeProperty(prop);
  } else {
    el.style.setProperty(prop, value);
  }
}

/**
 * Each preview box's place in the layer: later boxes paint over
 * earlier ones of the same level. Empty while the layer is not shown.
 */
export function readPaintOrder(): Map<NoteId, number> {
  const place = new Map<Element, number>();
  Array.from(layerElement?.children ?? [], (el, i) => place.set(el, i));
  const out = new Map<NoteId, number>();
  for (const [id, box] of boxes) {
    const i = place.get(box);
    if (i !== undefined) {
      out.set(id, i);
    }
  }
  return out;
}

/**
 * The note ids of `#notes article`, in page order. Danbooru draws the
 * notes in this order, which decides which of two notes on the same
 * level paints on top; it is neither id nor update order (TASK 1.6).
 */
export function readArticleOrder(): string[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>('#notes article[data-id]'),
    a => a.dataset.id ?? '',
  );
}

/**
 * `ids` in the order the preview boxes go in: notes the page lists in
 * its order, then the rest (new notes) as given.
 */
export function previewOrder<T extends string>(
  ids: readonly T[],
  articleOrder: readonly string[],
): T[] {
  const index = new Map(articleOrder.map((id, i) => [id, i]));
  const listed = ids.filter(id => index.has(id));
  listed.sort((a, b) => index.get(a)! - index.get(b)!);
  return [...listed, ...ids.filter(id => !index.has(id))];
}
