/**
 * The style panel's writes to the note's text (Layer 3, Task 7.38: split
 * from `ui/style-popover`). Every control of the panel, and the Embed
 * view's Size and Font rows, change the textarea through these: a span
 * value (`applySpanStyle` / `removeSpanStyle`), a stroke pick, a tag
 * (`applyWrap` / `applyUnwrap`), a link or a ruby. Each acts on the
 * panel's selection (`panelSelection`) and is one ↶ step, none when
 * nothing changed (`writePanelEdit`).
 *
 * After a write the listeners `onStyleEdit` took run: the style panel
 * re-reads its buttons there. This module doesn't import the panel.
 */

import {getActiveNoteId, pushTextAction} from '../state/notes-store';
import {warnIfShadowHidden} from './embed-text-shadow';
import {cssColorToHex} from '../utils/color';
import {textShadowAt} from '../utils/note-box-attrs';
import {stylableRange} from '../utils/note-markup';
import {
  type SelectionEdit,
  type TextSelection,
  clearInnerSpanStyle,
  detectOuterLayers,
  hasOnlyStyle,
  layersAround,
  peelWholeElements,
  rebuildOpenTag,
  spanOpenTag,
  unwrapInnerTags,
  withOpenTag,
  withoutLayer,
  wrapped,
} from '../utils/selection-markup';
import {StyleMap} from '../utils/style-attr';
import {
  ShadowEntry,
  StrokeShape,
  joinTextShadow,
  parseTextShadow,
  readStrokeShape,
  recolorShadows,
  splitTextShadow,
} from '../utils/text-shadow';
import {getPopoverInputElement} from './popover';
import type {StrokePick} from './stroke-picker';

const editListeners: Array<() => void> = [];

/** Runs `listener` after every write of this module, changed or not. */
export function onStyleEdit(listener: () => void): void {
  editListeners.push(listener);
}

/**
 * Collects, from the textarea's current selection, the union of CSS
 * property → value pairs carried by the outer `<span>` / `<div>`
 * wrappers around the selection. Inner layers' values shadow outer
 * ones (closer-to-the-selection wins), mirroring how browsers
 * resolve inline style on nested elements. Span (inline) and div
 * (block) snapshots are kept separate so callers can target the
 * right wrapper type.
 *
 * Used by the panel's swatches and Size list and the Embed view's Size
 * and Font rows, so none has to walk `OuterLayer` itself.
 * Returns empty maps when there's no textarea or no live selection.
 */
export function getActiveStyleSnapshot(): {
  spanProps: Map<string, string>;
  divProps: Map<string, string>;
} {
  const spanProps = new Map<string, string>();
  const divProps = new Map<string, string>();
  const ta = getPopoverInputElement();
  if (!ta || ta.selectionStart === ta.selectionEnd) {
    return {spanProps, divProps};
  }
  const sel = panelSelection(ta) ?? {
    start: ta.selectionStart,
    end: ta.selectionEnd,
  };
  // detectOuterLayers returns inner-to-outer; iterate outer-to-inner
  // so inner values overwrite outer values (closer wins).
  const layers = detectOuterLayers(
    ta.value.slice(0, sel.start),
    ta.value.slice(sel.end),
  );
  for (let i = layers.length - 1; i >= 0; i--) {
    const layer = layers[i];
    if (!layer.styleProps) continue;
    let target: Map<string, string> | null;
    if (layer.tag === 'span') {
      target = spanProps;
    } else if (layer.tag === 'div') {
      target = divProps;
    } else {
      target = null;
    }
    if (!target) continue;
    for (const [k, v] of layer.styleProps) {
      target.set(k, v);
    }
  }
  return {spanProps, divProps};
}

/**
 * The selection the panel reads and writes (v6.1, Task 7.6): the
 * stylable part of the textarea's (`stylableRange`) without the
 * elements it holds whole (`peelWholeElements`), so `<b>Hi</b>`
 * selected with its tags is `Hi` inside a `<b>`. Null when nothing in
 * it can be styled.
 */
export function panelSelection(ta: HTMLTextAreaElement): TextSelection | null {
  const range = stylableRange(ta.value, ta.selectionStart, ta.selectionEnd);
  return range ? peelWholeElements(ta.value, range.start, range.end) : null;
}

/**
 * Set around a write of the stroke picker (Task 7.12): `merge` adds it
 * to the ↶ step the picker's earlier write in this opening made, and
 * `live` leaves the focus where it is (in the picker's HEX field).
 */
const strokeWrite = {merge: false, live: false};

/**
 * Puts `edit` in the textarea as one ↶ step, or only its selection when
 * the text is unchanged (no step, no write); then the `onStyleEdit`
 * listeners run.
 */
function writePanelEdit(ta: HTMLTextAreaElement, edit: SelectionEdit): void {
  const changed = edit.text !== ta.value;
  if (changed) {
    if (!strokeWrite.merge) {
      captureUndoSnapshot(ta);
    }
    ta.value = edit.text;
  }
  ta.setSelectionRange(edit.start, edit.end);
  if (!strokeWrite.live) {
    ta.focus();
  }
  if (changed) {
    ta.dispatchEvent(new Event('input', {bubbles: true}));
  }
  for (const listener of editListeners) {
    listener();
  }
}

/**
 * Captures the textarea's current value + caret range, then pushes a
 * `'text'` action onto the active note's undo stack. Called at the
 * top of every style-popover mutate helper so a single ↶ tap reverses
 * exactly one style click. No-op when no note is active (style popover
 * shouldn't be wired without one, but the guard keeps the helpers
 * safe to call standalone).
 */
function captureUndoSnapshot(ta: HTMLTextAreaElement): void {
  const noteId = getActiveNoteId();
  if (!noteId) return;
  pushTextAction(noteId, {
    text: ta.value,
    selectionStart: ta.selectionStart,
    selectionEnd: ta.selectionEnd,
  });
}

/**
 * Applies (or replaces) a single CSS property on the textarea's
 * current selection using the option-A "unified inline style span"
 * model: when the nearest outer `<span>` around the selection already
 * exists, that span's style attribute is mutated in place (other
 * properties intact); otherwise the selection is wrapped in a fresh
 * `<span style="prop: value">…</span>`. The selection is the panel's
 * (`panelSelection`): a span selected with its tags is the span around
 * it. Spans inside the selection lose the same property first (v6.1).
 *
 * Selection is preserved across the mutation — after the replace, the
 * highlighted text is the same characters as before, just shifted by
 * the open tag's length delta.
 */
export function applySpanStyle(prop: string, value: string): void {
  const ta = getPopoverInputElement();
  const sel = ta && panelSelection(ta);
  if (!ta || !sel) return;
  // Spans inside the selection that set the same property would win
  // over the one written here (Task 7.6).
  let edit = clearInnerSpanStyle(ta.value, sel.start, sel.end, prop);
  const span = layersAround(edit).find(l => l.tag === 'span');
  if (span) {
    const props = new StyleMap(span.styleProps ?? []);
    props.set(prop, value);
    edit = withOpenTag(edit, span, rebuildOpenTag(edit.text, span.open, props));
  } else {
    edit = wrapped(edit, spanOpenTag(prop, value), '</span>');
  }
  writePanelEdit(ta, edit);
}

/**
 * Removes a single CSS property from the nearest outer `<span>` that
 * carries it. When that removal empties the span's style attribute
 * AND the tag had no other attributes (class, title …), the entire
 * span wrapper is unwrapped so no empty `<span></span>` shell is
 * left behind. Spans inside the selection lose it too (v6.1). No step
 * when no span carries the property.
 */
export function removeSpanStyle(prop: string): void {
  const ta = getPopoverInputElement();
  const sel = ta && panelSelection(ta);
  if (!ta || !sel) return;
  let edit = clearInnerSpanStyle(ta.value, sel.start, sel.end, prop);
  const target = layersAround(edit).find(
    l => l.tag === 'span' && l.styleProps?.has(prop),
  );
  if (target) {
    const props = new StyleMap(target.styleProps);
    props.delete(prop);
    edit =
      props.size === 0 && hasOnlyStyle(edit.text, target.open)
        ? withoutLayer(edit, target)
        : withOpenTag(
            edit,
            target,
            rebuildOpenTag(edit.text, target.open, props),
          );
  }
  writePanelEdit(ta, edit);
}

/** The stroke the selection's text has now, for the picker; `null` none. */
export function selectionStroke(): StrokeShape | null {
  const ta = getPopoverInputElement();
  const sel = ta && panelSelection(ta);
  if (!ta || !sel) return null;
  const current = textShadowAt(ta.value, sel.start, sel.end);
  const split = current === null ? null : splitTextShadow(current);
  return split && split.stroke.length > 0
    ? readStrokeShape(split.stroke)
    : null;
}

/**
 * The textarea's text after the stroke picker's last write in this
 * opening (Task 7.12); `null` before the first. A later write merges
 * into that write's ↶ step while the text is still what it left — a ↶
 * pressed in between makes the next write a step of its own.
 */
let strokeWritten: string | null = null;

/** A new opening of the stroke picker: its first write is a step of its own. */
export function resetStrokeWrites(): void {
  strokeWritten = null;
}

/** Writes a stroke pick as part of the picker's one ↶ step. */
export function writeStrokePick(pick: StrokePick | null, live: boolean): void {
  const ta = getPopoverInputElement();
  if (!ta) return;
  strokeWrite.merge = strokeWritten !== null && strokeWritten === ta.value;
  strokeWrite.live = live;
  const before = ta.value;
  try {
    applyStrokePick(pick);
  } finally {
    strokeWrite.merge = false;
    strokeWrite.live = false;
  }
  if (ta.value !== before) {
    strokeWritten = ta.value;
  }
}

/**
 * Applies a Stroke pick (`null`: Remove) to the selection, merged with
 * the `text-shadow` its text has now (Task 6.32): a shadow behind the
 * stroke (the Shadow row's, `splitTextShadow`) is kept, and a stroke
 * already there only takes the new color — its thickness and sides
 * stay — unless they were changed in the picker. A value that can't be
 * split is replaced, as before.
 */
export function applyStrokePick(pick: StrokePick | null): void {
  const ta = getPopoverInputElement();
  const sel = ta && panelSelection(ta);
  if (!ta || !sel) return;
  const current = textShadowAt(ta.value, sel.start, sel.end);
  const split =
    current === null ? {stroke: [], shadow: null} : splitTextShadow(current);
  if (!split) {
    writeTextShadow(pick && pick.textShadow);
    return;
  }
  const had = split.stroke;
  if (!pick && had.length === 0) {
    return;
  }
  if (pick && isSameStroke(had, pick)) {
    // ✔ on the stroke the picker opened with: nothing to write.
    if (!strokeWrite.live) {
      ta.focus();
    }
    return;
  }
  const value = joinTextShadow(
    pick ? pickedStroke(had, pick) : [],
    split.shadow,
  );
  const before = ta.value;
  const needed = pick !== null || !inheritsTextShadow(before, sel, value);
  writeTextShadow(value && needed ? value : null);
  const id = getActiveNoteId();
  if (pick && id) {
    warnIfShadowHidden(id, before, ta.value);
  }
}

/** Sets the selection's `text-shadow`; `null` takes it out. */
function writeTextShadow(value: string | null): void {
  if (value === null) {
    removeSpanStyle('text-shadow');
  } else {
    applySpanStyle('text-shadow', value);
  }
}

/** The stroke `pick` makes of the one there (`had`, empty for none). */
function pickedStroke(had: ShadowEntry[], pick: StrokePick): ShadowEntry[] {
  return had.length && !pick.shapeChanged
    ? recolorShadows(had, pick.color)
    : (parseTextShadow(pick.textShadow) ?? []);
}

/** Whether `pick` is the stroke already there, color and shape. */
function isSameStroke(had: ShadowEntry[], pick: StrokePick): boolean {
  return (
    !pick.shapeChanged &&
    had.length > 0 &&
    had.every(
      e =>
        e.color !== null &&
        cssColorToHex(e.color) === cssColorToHex(pick.color),
    )
  );
}

/**
 * Whether the span around the selection that sets `text-shadow` would,
 * without it, inherit `value` (the same shadow, from the Shadow row's
 * outer element): then Remove takes the declaration out, not copies it.
 */
function inheritsTextShadow(
  text: string,
  sel: TextSelection,
  value: string,
): boolean {
  const own = detectOuterLayers(
    text.slice(0, sel.start),
    text.slice(sel.end),
  ).find(l => l.tag === 'span' && l.styleProps?.has('text-shadow'));
  if (!own) {
    return false;
  }
  const outside = textShadowAt(
    text,
    own.openStart,
    sel.end + own.closeStart + own.closeLen,
  );
  const split = outside === null ? null : splitTextShadow(outside);
  return (
    split !== null &&
    split.stroke.length === 0 &&
    joinTextShadow([], split.shadow) === value
  );
}

/**
 * Wraps the textarea's current selection in `<tag>…</tag>`, then
 * re-selects the same text (now offset by the opening tag length) so
 * a subsequent click on another button nests inside this wrap. Fires
 * an input event so the note's `current.text` follows. The same tag
 * inside the selection goes first (v6.1).
 */
export function applyWrap(tag: string): void {
  const ta = getPopoverInputElement();
  const sel = ta && panelSelection(ta);
  if (!ta || !sel) return;
  // The same tag inside the selection would only nest (`<b><b>`), or
  // shrink sub and sup twice (Task 7.6).
  const edit = unwrapInnerTags(ta.value, sel.start, sel.end, tag);
  writePanelEdit(ta, wrapped(edit, `<${tag}>`, `</${tag}>`));
}

/**
 * Removes the nearest `<tag>…</tag>` wrap around the selection. The
 * selection itself is preserved (same text, shifted by the removed
 * opening tag length). Caller passes the tag identified by the
 * active-highlight UI, so the active branch is always non-empty. The
 * same tag inside the selection goes too (v6.1).
 */
export function applyUnwrap(tag: string): void {
  const ta = getPopoverInputElement();
  const sel = ta && panelSelection(ta);
  if (!ta || !sel) return;
  const edit: SelectionEdit = {text: ta.value, ...sel};
  const found = layersAround(edit).find(l => l.tag === tag);
  if (!found) return;
  const out = withoutLayer(edit, found);
  // And the same tag inside: off means off for all of the selection.
  writePanelEdit(ta, unwrapInnerTags(out.text, out.start, out.end, tag));
}

/**
 * A tag button's press: takes the tag off when it wraps the selection
 * (the button is lit), else puts it on. The style keys (Task 7.59) use
 * it; the buttons read the same state from their lit class.
 */
export function toggleTagWrap(tag: string): void {
  const ta = getPopoverInputElement();
  const sel = ta && panelSelection(ta);
  if (!ta || !sel) return;
  if (layersAround({text: ta.value, ...sel}).some(l => l.tag === tag)) {
    applyUnwrap(tag);
  } else {
    applyWrap(tag);
  }
}

export function applyRubyWrap(
  start: number,
  end: number,
  reading: string,
): void {
  const ta = getPopoverInputElement();
  if (!ta) return;
  // Defense-in-depth: strip HTML-special chars from the user-supplied
  // reading so it can't break out of `<rt>...</rt>` and inject markup.
  // Danbooru's NoteSanitizer is the authoritative backstop, but the
  // client-side filter keeps the request payload always well-formed
  // (Phase 5-h Task 5.24).
  const safeReading = reading.replace(/[<>"]/g, '');
  const rt = `<rt>${safeReading}</rt>`;
  const edit = wrapped({text: ta.value, start, end}, '<ruby>', rt + '</ruby>');
  // Selected: the base and its reading, the whole ruby content.
  writePanelEdit(ta, {...edit, end: edit.end + rt.length});
}

/**
 * Ruby unwrap — peels the outer `<ruby></ruby>` AND strips the
 * `<rt>...</rt>` annotation from the selection content, leaving just
 * the base text re-selected. Plain `applyUnwrap('ruby')` is not used
 * because that would leave an orphan `<rt>...</rt>` in the textarea
 * (the ruby annotation only makes sense inside a `<ruby>` parent).
 */
export function applyRubyUnwrap(): void {
  const ta = getPopoverInputElement();
  const sel = ta && panelSelection(ta);
  if (!ta || !sel) return;
  const found = layersAround({text: ta.value, ...sel}).find(
    l => l.tag === 'ruby',
  );
  if (!found) return;
  const out = withoutLayer({text: ta.value, ...sel}, found);
  // Strip every <rt>...</rt> inside the selection. Our wrap path only
  // emits a single rt, but server notes can carry multi-rt markup
  // (per-character furigana on a multi-character base) — the prior
  // single-replace would leave the second rt orphaned (Phase 5-h
  // Task 5.28).
  const selected = out.text.slice(out.start, out.end);
  const base = selected.replace(/<rt\b[^>]*>[\s\S]*?<\/rt>/gi, '');
  writePanelEdit(ta, {
    text: out.text.slice(0, out.start) + base + out.text.slice(out.end),
    start: out.start,
    end: out.start + base.length,
  });
}

/**
 * Wraps the textarea slice between `start` and `end` in
 * `<a href="…">…</a>` using the URL from the link modal. Mirrors
 * `applyWrap` but inserts the attribute-carrying opening tag; the
 * selection ends up positioned on the link text inside the wrap so
 * a follow-up tag button nests inward.
 */
export function applyLinkWrap(start: number, end: number, url: string): void {
  const ta = getPopoverInputElement();
  if (!ta) return;
  // A link inside a link is no link: HTML closes the outer one there.
  const edit = unwrapInnerTags(ta.value, start, end, 'a');
  writePanelEdit(ta, wrapped(edit, `<a href="${url}">`, '</a>'));
}
