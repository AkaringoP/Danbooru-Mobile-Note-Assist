/**
 * Embed view: keeps a preview box per note in step with the note
 * (Layer 3 — ui, v6.0, TASK 3.4).
 *
 * `syncPreviewBox` runs from the one point every geometry, text and
 * state change of a box passes through (`updateNoteVisuals`, wired by
 * main.ts). It redraws a box only when the note's text or rectangle
 * changed since the last draw. During a drag (`is-interacting` on the
 * note's box) it only moves the preview box — % positions, no layout
 * read — and the drag end redraws it, rotation correction included.
 *
 * Text is drawn only from sanitized HTML (`state/sanitized-html`). A
 * body whose HTML is not known is asked for once the typing pauses
 * for `PREVIEW_DEBOUNCE_MS` (D4); `flushPreviewRequest` asks at once
 * (Aa buttons, Commit and every other way out of the popover).
 * Meanwhile the box keeps the HTML it shows, or shows the plain text
 * marked unconfirmed. Cancel puts the old text back, whose HTML is
 * known, so the box shows it again at once.
 *
 * The box settings (color, corners, rotation, alignment, level) follow
 * the text at once: while the box shows the HTML of an earlier text,
 * or the plain text, they come from the current text
 * (`readBoxSettings`), so a Box-tab control shows on the image
 * without waiting for the server (TASK 3.4). So do the whole-note font
 * size, line alignment and wrapping (`applyWholeNoteStyle`). The
 * answer for the new text, asked after the usual pause, then draws it
 * the native way.
 *
 * Boxes are created at once, in the page's note order, and drawn in
 * idle time, a few per callback, so a post with hundreds of notes
 * doesn't block the page. Until its turn a box is only placed.
 */

import {PREVIEW_DEBOUNCE_MS} from '../config';
import {Note, NoteId, NoteState} from '../types';
import {getActiveNoteId, isDirty, notes} from '../state/notes-store';
import {getOriginalWidth} from '../state/image-state';
import {
  BoxGradient,
  BoxPatch,
  BoxSettings,
  WholeNotePatch,
  WholeNoteStyle,
  patchBoxAttrs,
  patchFeather,
  patchWholeNoteStyle,
  readBoxSettings,
  readFeather,
  readGradient,
  readWholeNoteStyle,
} from '../utils/note-box-attrs';
import {
  SanitizedOutcome,
  cancelSanitizedRequests,
  knownSanitizedHtml,
  readArticles,
  requestSanitizedHtml,
} from '../state/sanitized-html';
import {
  EMBED_LAYER_ID,
  addPreviewBox,
  applyFeatherPreview,
  applyGradientPreview,
  applyWholeNoteStyle,
  getPreviewBox,
  hideEmbedLayer,
  isEmbedLayerShown,
  placePreviewBox,
  previewOrder,
  readArticleOrder,
  removePreviewBox,
  renderPreviewBox,
  renderUnconfirmedBox,
  showEmbedLayer,
} from './embed-layer';

export const PREVIEW_ACTIVE_CLASS = 'dmna-embed-active';
export const PREVIEW_DIRTY_CLASS = 'dmna-embed-dirty';
export const PREVIEW_DELETED_CLASS = 'dmna-embed-deleted';
export const PREVIEW_ORIGINAL_CLASS = 'dmna-embed-original';
/**
 * On a box placed but not drawn yet (it is empty until its turn in idle
 * time). Draws nothing; it tells a check from outside (e2e/embed-match.js)
 * that the box isn't finished.
 */
export const PREVIEW_WAITING_CLASS = 'dmna-embed-waiting';

/** Time one idle callback may spend drawing boxes on view entry. */
const IDLE_BUDGET_MS = 8;

interface Drawn {
  /** The rectangle and text the box was last drawn for. */
  state: NoteState;
  /** The sanitized HTML it shows; null while it shows the plain text. */
  html: string | null;
  /** The body `html` belongs to (an earlier text while an answer is due). */
  htmlBody: string | null;
  /** The box settings and whole-note style it shows (`lookKey`). */
  box: string;
  /** Moved during a drag without a redraw. */
  moved: boolean;
}

const drawn = new Map<NoteId, Drawn>();
/** Boxes waiting for their first draw, in drawing order. */
const pending = new Set<NoteId>();
let articleIndex = new Map<string, number>();
let idle: {handle: number; viaIdleCallback: boolean} | null = null;
/** Notes whose new text waits for the typing to pause. */
const debounced = new Map<NoteId, ReturnType<typeof setTimeout>>();
/** The note whose preview is left undrawn to show the image (D17). */
let originalId: NoteId | null = null;
/**
 * Settings shown while a slider moves (Corners, Rotate, the font
 * size), before the text has them: applied to the note's text when it
 * is drawn.
 */
let override: {
  id: NoteId;
  box: BoxPatch | null;
  whole: WholeNotePatch | null;
  /** Where the box is drawn while `box` is up (the Rotate slider). */
  at: {x: number; y: number} | null;
  /** The soft edge's width in `em` (0: none) while the Edge slider moves. */
  feather: number | null;
} | null = null;

/**
 * Shows the layer with a box for every note, in the page's note order
 * (new notes last), and starts drawing them. No-op on a page without
 * `.note-container`.
 */
export function showEmbedPreview(): void {
  if (isEmbedLayerShown() || !showEmbedLayer()) {
    return;
  }
  readArticles();
  const order = readArticleOrder();
  articleIndex = new Map(order.map((id, i) => [id, i]));
  drawn.clear();
  pending.clear();
  updateEmbedFontScale();
  // In order already: each box goes at the end.
  for (const id of previewOrder([...notes.keys()], order)) {
    const box = addPreviewBox(id);
    if (box) {
      waitForFirstDraw(id, box);
      syncPreviewBox(id);
    }
  }
  scheduleIdleDraw();
}

/**
 * Builds the boxes again from the notes, for when many were added at
 * once (notes loaded or a draft restored while the view is up).
 */
export function rebuildEmbedPreview(): void {
  if (isEmbedLayerShown()) {
    hideEmbedPreview();
    showEmbedPreview();
  }
}

/** Takes the layer down and forgets what it showed. */
export function hideEmbedPreview(): void {
  override = null;
  cancelIdleDraw();
  for (const timer of debounced.values()) {
    clearTimeout(timer);
  }
  debounced.clear();
  cancelSanitizedRequests();
  hideEmbedLayer();
  drawn.clear();
  pending.clear();
  articleIndex = new Map();
}

/** Brings note `id`'s preview box up to date (see the file comment). */
export function syncPreviewBox(id: NoteId): void {
  if (!isEmbedLayerShown()) {
    return;
  }
  const note = notes.get(id);
  if (!note) {
    return;
  }
  let box = getPreviewBox(id);
  if (!box) {
    box = addPreviewBox(id, nextBox(id));
    if (!box) {
      return;
    }
    waitForFirstDraw(id, box);
    scheduleIdleDraw();
  }
  setStateClasses(box, id, note);
  const last = drawn.get(id);
  if (
    pending.has(id) ||
    (last && note.domElement?.classList.contains('is-interacting'))
  ) {
    placePreviewBox(box, stateFor(id, note.current));
    if (last) {
      last.moved = true;
    }
    return;
  }
  const state = stateFor(id, note.current);
  if (last && !last.moved && sameState(last.state, state)) {
    return;
  }
  draw(id, box, state, last, 'after-pause');
}

/**
 * Asks now for the text note `id` waits to ask about. No-op when
 * nothing waits.
 */
export function flushPreviewRequest(id: NoteId): void {
  const timer = debounced.get(id);
  if (timer === undefined) {
    return;
  }
  clearTimeout(timer);
  debounced.delete(id);
  const note = notes.get(id);
  if (note && isEmbedLayerShown()) {
    requestSanitizedHtml(id, note.current);
  }
}

/**
 * Shows the image under note `id` instead of its preview (D17): the
 * box keeps its place and its outline and draws neither cover nor
 * text. One note at a time; `null` draws every preview again. The
 * popover turns it on for the selected note and off when it lets the
 * note go.
 */
export function setPreviewOriginal(id: NoteId | null): void {
  const prev = originalId;
  originalId = id;
  for (const each of [prev, id]) {
    if (each !== null) {
      getPreviewBox(each)?.classList.toggle(
        PREVIEW_ORIGINAL_CLASS,
        each === id,
      );
    }
  }
}

/**
 * Shows note `id` with `patch` applied to its box settings while a
 * slider moves, without touching the text; redraws keep it. `at`
 * draws it somewhere else meanwhile (image px; the Rotate slider, which
 * moves a note its turn needs moved). `null` draws the box from the
 * text, where the note is, again.
 */
export function setPreviewPatch(
  id: NoteId,
  patch: BoxPatch | null,
  at: {x: number; y: number} | null = null,
): void {
  setOverride(id, {box: patch, at: patch ? at : null});
}

/** `setPreviewPatch` for the whole-note style (the font size slider). */
export function setPreviewWholePatch(
  id: NoteId,
  patch: WholeNotePatch | null,
): void {
  setOverride(id, {whole: patch});
}

/** `setPreviewPatch` for the box's soft edge (the Edge slider, Task 7.17). */
export function setPreviewFeather(id: NoteId, width: number | null): void {
  setOverride(id, {feather: width});
}

function setOverride(
  id: NoteId,
  part: {
    box?: BoxPatch | null;
    whole?: WholeNotePatch | null;
    at?: {x: number; y: number} | null;
    feather?: number | null;
  },
): void {
  const prev = override;
  // Clearing a note's override leaves another note's alone (a late
  // release of a drag that began on a note no longer selected).
  if (
    prev?.id !== id &&
    !part.box &&
    !part.whole &&
    (part.feather ?? null) === null
  ) {
    return;
  }
  const next = {
    ...(prev?.id === id
      ? prev
      : {id, box: null, whole: null, at: null, feather: null}),
    ...part,
  };
  override = next.box || next.whole || next.feather !== null ? next : null;
  for (const target of new Set([prev?.id, override?.id])) {
    if (target) {
      const last = drawn.get(target);
      if (last) {
        last.moved = true;
      }
      syncPreviewBox(target);
    }
  }
}

/** Note `id`'s state as drawn: where an override puts it. */
function stateFor(id: NoteId, state: NoteState): NoteState {
  return override?.id === id && override.at
    ? {...state, ...override.at}
    : state;
}

/** Note `id`'s text as drawn: with any override applied. */
function textFor(id: NoteId, text: string): string {
  if (override?.id !== id) {
    return text;
  }
  let out = override.box ? patchBoxAttrs(text, override.box) : text;
  out = override.whole ? patchWholeNoteStyle(out, override.whole) : out;
  if (override.feather !== null) {
    out = patchFeather(out, override.feather || null);
  }
  return out;
}

/** Note `id`'s box settings as drawn: its text's, with any override. */
function settingsFor(id: NoteId, text: string): BoxSettings {
  return readBoxSettings(textFor(id, text));
}

/** Note `id`'s whole-note style as drawn. */
function wholeFor(id: NoteId, text: string): WholeNoteStyle {
  return readWholeNoteStyle(textFor(id, text));
}

/** Note `id`'s soft edge as drawn (`readFeather`). */
function featherFor(id: NoteId, text: string): number | null | undefined {
  return readFeather(textFor(id, text));
}

/** Note `id`'s gradient as drawn (`readGradient`, Task 7.19). */
function gradientFor(id: NoteId, text: string): BoxGradient | null | undefined {
  return readGradient(textFor(id, text));
}

/** Drops note `id`'s preview box. */
export function removePreview(id: NoteId): void {
  if (originalId === id) {
    originalId = null;
  }
  if (override?.id === id) {
    override = null;
  }
  removePreviewBox(id);
  drawn.delete(id);
  pending.delete(id);
  clearTimeout(debounced.get(id));
  debounced.delete(id);
}

/**
 * A preview request ended (`SanitizedHtmlHooks.onResult`). An answer
 * for a body the note no longer has is dropped.
 */
export function applySanitizedResult(
  id: NoteId,
  outcome: SanitizedOutcome,
): void {
  const note = notes.get(id);
  const box = getPreviewBox(id);
  if (!isEmbedLayerShown() || !note || !box) {
    return;
  }
  if (outcome.body !== note.current.text) {
    return;
  }
  paint(
    id,
    box,
    stateFor(id, note.current),
    outcome.kind === 'html' ? outcome.html : null,
    outcome.body,
  );
}

/**
 * Danbooru's `Note.Box.scale_all` for the layer: the boxes' font size
 * follows the image's shown width over its full width. Danbooru sets
 * it on `.note-container` on window resizes only; the image also
 * changes width without one (TASK 1.6), so main.ts calls this when
 * the image's rectangle changed.
 */
export function updateEmbedFontScale(): void {
  const layer = isEmbedLayerShown()
    ? document.getElementById(EMBED_LAYER_ID)
    : null;
  const container = layer?.parentElement;
  if (!layer || !container) {
    return;
  }
  const largeWidth = parseFloat(container.dataset.largeWidth ?? '');
  const width = parseFloat(getComputedStyle(container).width);
  if (!(largeWidth > 0) || !Number.isFinite(width)) {
    return;
  }
  layer.style.setProperty('--note-font-size', `${(width / largeWidth) * 100}%`);
}

/** Danbooru's note text at 100%, on the image drawn `large-width` wide. */
const NOTE_BASE_FONT_PX = 14;

/**
 * How many pixels of the original image one `em` of Danbooru's base
 * note size covers (v6.3, Task 7.16): notes are sized against the
 * image drawn `data-large-width` wide (the sample, at most 850 px),
 * so on a larger original an `em` spans more of its pixels. 14 when
 * either width is unknown.
 */
export function imagePxPerNoteEm(): number {
  const container = document.querySelector<HTMLElement>('.note-container');
  const largeWidth = parseFloat(container?.dataset.largeWidth ?? '');
  const width = getOriginalWidth();
  return largeWidth > 0 && width > 0
    ? (NOTE_BASE_FONT_PX * width) / largeWidth
    : NOTE_BASE_FONT_PX;
}

/**
 * Draws `state` into the box. Unknown text is asked for — `'now'` on
 * view entry, `'after-pause'` for an edit — unless it is the text the
 * box was already drawn for (asked then).
 */
function draw(
  id: NoteId,
  box: HTMLElement,
  state: NoteState,
  last: Drawn | undefined,
  ask: 'now' | 'after-pause',
): void {
  const html = knownSanitizedHtml(state.text);
  if (html !== null) {
    clearTimeout(debounced.get(id));
    debounced.delete(id);
    paint(id, box, state, html, state.text);
    return;
  }
  if (!last || last.state.text !== state.text) {
    if (ask === 'now') {
      requestSanitizedHtml(id, state);
    } else {
      clearTimeout(debounced.get(id));
      debounced.set(
        id,
        setTimeout(() => flushPreviewRequest(id), PREVIEW_DEBOUNCE_MS),
      );
    }
  }
  // Until the answer comes the box keeps its HTML; with the same
  // rectangle and box settings there is nothing to redraw. Plain text
  // follows the typing.
  const settings = settingsFor(id, state.text);
  const whole = wholeFor(id, state.text);
  const feather = featherFor(id, state.text);
  const gradient = gradientFor(id, state.text);
  if (
    last &&
    last.html !== null &&
    sameRect(last.state, state) &&
    last.box === lookKey(settings, whole, feather, gradient)
  ) {
    last.state = {...state};
    last.moved = false;
    return;
  }
  paint(
    id,
    box,
    state,
    last?.html ?? null,
    last?.htmlBody ?? null,
    settings,
    whole,
    feather,
    gradient,
  );
}

/**
 * Draws `state` with `html`, the sanitized HTML of `htmlBody`. When that
 * is an earlier text (or there is no HTML), the box settings and the
 * whole-note style come from `state`'s text.
 */
function paint(
  id: NoteId,
  box: HTMLElement,
  state: NoteState,
  html: string | null,
  htmlBody: string | null,
  settings: BoxSettings = settingsFor(id, state.text),
  whole: WholeNoteStyle = wholeFor(id, state.text),
  feather: number | null | undefined = featherFor(id, state.text),
  gradient: BoxGradient | null | undefined = gradientFor(id, state.text),
): void {
  if (html === null) {
    renderUnconfirmedBox(box, state, state.text, settings);
    applyWholeNoteStyle(box, whole);
    applyFeatherPreview(box, feather, settings.values['background-color']);
    applyGradientPreview(box, gradient);
  } else if (htmlBody === state.text && override?.id !== id) {
    renderPreviewBox(box, state, html);
  } else {
    renderPreviewBox(box, state, html, settings);
    applyWholeNoteStyle(box, whole);
    applyFeatherPreview(box, feather, settings.values['background-color']);
    applyGradientPreview(box, gradient);
  }
  drawn.set(id, {
    state: {...state},
    html,
    htmlBody: html === null ? null : htmlBody,
    box: lookKey(settings, whole, feather, gradient),
    moved: false,
  });
  pending.delete(id);
  box.classList.remove(PREVIEW_WAITING_CLASS);
}

function waitForFirstDraw(id: NoteId, box: HTMLElement): void {
  pending.add(id);
  box.classList.add(PREVIEW_WAITING_CLASS);
}

/**
 * A comparable form of box settings, whole-note style, soft edge and
 * gradient.
 */
function lookKey(
  settings: BoxSettings,
  whole: WholeNoteStyle,
  feather: number | null | undefined,
  gradient: BoxGradient | null | undefined,
): string {
  return JSON.stringify([
    settings,
    whole,
    feather ?? null,
    gradient === undefined ? 'custom' : gradient,
  ]);
}

function setStateClasses(box: HTMLElement, id: NoteId, note: Note): void {
  box.classList.toggle(PREVIEW_ACTIVE_CLASS, getActiveNoteId() === id);
  box.classList.toggle(PREVIEW_DELETED_CLASS, note.isDeleted);
  box.classList.toggle(PREVIEW_DIRTY_CLASS, isDirty(note));
  box.classList.toggle(PREVIEW_ORIGINAL_CLASS, originalId === id);
}

/**
 * The box a new box for `id` goes before: for a note the page lists,
 * the first box of a note listed after it or not listed at all; new
 * notes go last.
 */
function nextBox(id: NoteId): HTMLElement | null {
  const index = articleIndex.get(id);
  const layer = document.getElementById(EMBED_LAYER_ID);
  if (index === undefined || !layer) {
    return null;
  }
  for (const box of layer.children) {
    const other = articleIndex.get((box as HTMLElement).dataset.noteId ?? '');
    if (other === undefined || other > index) {
      return box as HTMLElement;
    }
  }
  return null;
}

function sameRect(a: NoteState, b: NoteState): boolean {
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;
}

function sameState(a: NoteState, b: NoteState): boolean {
  return sameRect(a, b) && a.text === b.text;
}

function scheduleIdleDraw(): void {
  if (idle !== null || pending.size === 0) {
    return;
  }
  const run = (deadline?: IdleDeadline) => {
    idle = null;
    const start = performance.now();
    const timeLeft = () =>
      Math.min(
        deadline ? deadline.timeRemaining() : Infinity,
        IDLE_BUDGET_MS - (performance.now() - start),
      );
    do {
      const id: NoteId = pending.values().next().value!;
      pending.delete(id);
      const note = notes.get(id);
      const box = getPreviewBox(id);
      if (note && box) {
        draw(id, box, stateFor(id, note.current), drawn.get(id), 'now');
      }
    } while (pending.size > 0 && timeLeft() > 0);
    scheduleIdleDraw();
  };
  idle =
    typeof window.requestIdleCallback === 'function'
      ? {
          handle: window.requestIdleCallback(run, {timeout: 200}),
          viaIdleCallback: true,
        }
      : {handle: window.setTimeout(run, 0), viaIdleCallback: false};
}

function cancelIdleDraw(): void {
  if (idle === null) {
    return;
  }
  if (idle.viaIdleCallback) {
    window.cancelIdleCallback(idle.handle);
  } else {
    clearTimeout(idle.handle);
  }
  idle = null;
}
