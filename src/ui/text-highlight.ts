/**
 * Rendered-text highlight (Layer 3 — ui).
 *
 * Shows which parts of the note textarea are text and which are
 * markup, for the moment the Aa button refuses a selection that cuts
 * into a tag. A textarea can't color parts of its own text, so a
 * mirror of the text sits exactly on top of it: same box, same
 * wrapping, transparent letters, and a tinted span around every run
 * of rendered text.
 *
 * A second mirror, the tag dim (v6.0.1), stays up in the Embed view's
 * text row: it lays a block of the textarea's background over every
 * tag, so the tags read faint and the text stands out. The letters
 * stay the textarea's own, so the caret and selection are unchanged.
 *
 * The mirror is built from text nodes only, never by parsing the
 * note as HTML.
 */

import {renderedTextRanges} from '../utils/note-markup';

// A tap is over before a fade-in would be seen.
const MIN_VISIBLE_MS = 700;

// What decides where the textarea breaks its lines. Copied from the
// computed style instead of shared in CSS: browsers reset several of
// these on form controls and not on a div.
const MIRRORED_PROPERTIES = [
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'font-stretch',
  'line-height',
  'letter-spacing',
  'word-spacing',
  'text-indent',
  'text-transform',
  'text-align',
  'tab-size',
  'white-space',
  'overflow-wrap',
  'word-break',
  'direction',
  'padding-top',
  'padding-bottom',
  'padding-left',
  'border-top-width',
  'border-right-width',
  'border-bottom-width',
  'border-left-width',
];

let overlay: HTMLElement | null = null;
let dim: HTMLElement | null = null;
let source: HTMLTextAreaElement | null = null;
let shownAt = 0;
let hideTimer: ReturnType<typeof setTimeout> | null = null;

function cancelPendingHide(): void {
  if (hideTimer !== null) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
}

function syncScroll(): void {
  if (!source) {
    return;
  }
  for (const el of [overlay, dim]) {
    if (el) {
      el.scrollTop = source.scrollTop;
      el.scrollLeft = source.scrollLeft;
    }
  }
}

/**
 * The mirror's content: `wrap` the runs of rendered text (`'text'`,
 * the marks) or everything else (`'tags'`, the dim) in a span of
 * `className`, the rest as plain text nodes.
 */
function render(
  el: HTMLElement,
  ta: HTMLTextAreaElement,
  wrap: 'text' | 'tags' = 'text',
): void {
  const text = ta.value;
  const nodes: Node[] = [];
  const push = (start: number, end: number, isText: boolean) => {
    if (end <= start) {
      return;
    }
    const run = text.slice(start, end);
    if (isText === (wrap === 'text')) {
      const span = document.createElement('span');
      span.className = wrap === 'text' ? 'dmna-text-mark' : 'dmna-tag-dim';
      span.textContent = run;
      nodes.push(span);
    } else {
      nodes.push(document.createTextNode(run));
    }
  };
  let from = 0;
  for (const range of renderedTextRanges(text)) {
    // A line break between two tags is no text: a mark would show as
    // a stray sliver, and the dim runs on across it.
    if (!/\S/.test(text.slice(range.start, range.end))) {
      continue;
    }
    push(from, range.start, false);
    push(range.start, range.end, true);
    from = range.end;
  }
  push(from, text.length, false);
  // A line break at the very end gets its own line in a textarea but
  // not in a div, unless something follows it. Without that line the
  // mirror could not scroll as far down as the textarea.
  nodes.push(document.createTextNode('​'));
  el.replaceChildren(...nodes);

  const cs = getComputedStyle(ta);
  for (const prop of MIRRORED_PROPERTIES) {
    el.style.setProperty(prop, cs.getPropertyValue(prop));
  }
  // A classic scrollbar takes its width out of the textarea's lines.
  const px = (value: string): number => parseFloat(value) || 0;
  const scrollbar = Math.max(
    0,
    ta.offsetWidth -
      ta.clientWidth -
      px(cs.borderLeftWidth) -
      px(cs.borderRightWidth),
  );
  el.style.paddingRight = `${px(cs.paddingRight) + scrollbar}px`;
}

/**
 * Builds the mirror for `textarea`. The caller puts it in the
 * textarea's grid cell (see `#dmna-popover-highlight` in STYLES).
 */
export function createTextHighlight(
  textarea: HTMLTextAreaElement,
): HTMLElement {
  const el = document.createElement('div');
  el.id = 'dmna-popover-highlight';
  el.setAttribute('aria-hidden', 'true');
  overlay = el;
  source = textarea;
  textarea.addEventListener('scroll', syncScroll, {passive: true});
  return el;
}

/**
 * Builds the tag dim for the textarea `createTextHighlight` was given.
 * The caller puts it in the same grid cell, after the textarea (see
 * `#dmna-popover-tagdim` in STYLES).
 */
export function createTagDim(): HTMLElement {
  const el = document.createElement('div');
  el.id = 'dmna-popover-tagdim';
  el.setAttribute('aria-hidden', 'true');
  dim = el;
  return el;
}

/**
 * Lays the dim over the tags of the textarea's text as it is now. Runs
 * on every change of the text: one pass over the tags and a copy of
 * the textarea's computed style.
 */
export function showTagDim(): void {
  if (!dim || !source) {
    return;
  }
  render(dim, source, 'tags');
  dim.classList.add('is-on');
  syncScroll();
}

/** Takes the dim away (Edit view, Preview, popover closed). */
export function hideTagDim(): void {
  if (dim?.classList.contains('is-on')) {
    dim.classList.remove('is-on');
    dim.replaceChildren();
  }
}

/**
 * How far the textarea has to scroll for the line its rendered text
 * starts on to be the first one shown; `null` without rendered text or
 * while the mirror has no layout. Read off the mirror: a textarea
 * can't say where one of its characters is.
 */
export function firstTextLineTop(): number | null {
  if (!overlay || !source) {
    return null;
  }
  const shown = overlay.classList.contains('is-shown');
  render(overlay, source);
  const mark = overlay.querySelector<HTMLElement>('.dmna-text-mark');
  let top: number | null = null;
  if (mark && overlay.offsetParent !== null) {
    const cs = getComputedStyle(overlay);
    const offset = mark.offsetTop - (parseFloat(cs.paddingTop) || 0);
    // The span starts below its line's top by half the leading.
    const line = parseFloat(cs.lineHeight);
    top = Math.max(0, line > 0 ? Math.floor(offset / line) * line : offset);
  }
  if (!shown) {
    // Only measured: the mirror goes back to how it was.
    overlay.replaceChildren();
    for (const prop of [...MIRRORED_PROPERTIES, 'padding-right']) {
      overlay.style.removeProperty(prop);
    }
  }
  return top;
}

/** Marks the rendered text of the textarea as it is right now. */
export function showTextHighlight(): void {
  if (!overlay || !source) {
    return;
  }
  cancelPendingHide();
  render(overlay, source);
  syncScroll();
  shownAt = performance.now();
  overlay.classList.add('is-shown');
}

/** Fades the marks out, once they have been up long enough to see. */
export function hideTextHighlight(): void {
  if (!overlay || !overlay.classList.contains('is-shown')) {
    return;
  }
  cancelPendingHide();
  const remaining = MIN_VISIBLE_MS - (performance.now() - shownAt);
  if (remaining <= 0) {
    overlay.classList.remove('is-shown');
    return;
  }
  hideTimer = setTimeout(() => {
    hideTimer = null;
    overlay?.classList.remove('is-shown');
  }, remaining);
}

/** Takes the marks away now: the text under them changed or is gone. */
export function clearTextHighlight(): void {
  cancelPendingHide();
  overlay?.classList.remove('is-shown');
}
