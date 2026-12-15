/**
 * Style popover — sub-popover attached to the note popover that
 * exposes markup tag buttons (B / I / U; S / tn / a), color swatches,
 * and font/size dropdowns.
 *
 * Layer 3 (ui). Built lazily by `showStylePopover` on first toggle,
 * or eagerly by `main.ts` at boot. Stays a sibling of the note
 * popover at `document.body` rather than a child — that way the
 * two transform independently and the close-policy chain (hide on
 * note-popover hide / active-note swap / Esc) is explicit instead
 * of relying on DOM-parent removal.
 *
 * Attach behavior:
 *   - default: right of the note popover, 8 px gap
 *   - right overflows → left of it; neither fits → under it
 *   - same `1 / scale` counter as the note popover so pinch-zoom
 *     leaves the visual size constant
 *
 * Tag-button behavior (v4.2):
 *   - Aa side-stack button enables only when the textarea has a
 *     non-collapsed selection (the wrap target).
 *   - Each tag button wraps the selection in `<tag>…</tag>`. The new
 *     selection is the same text re-selected inside the wrap, so a
 *     subsequent click nests the next layer inward instead of stacking
 *     outside the previous one.
 *   - Active highlights mark every outer layer currently wrapping the
 *     selection; tapping an active button unwraps that specific layer
 *     and leaves the inner ones alone. Selection text is preserved.
 *
 * Color row + size/font dropdowns are still placeholders — the user
 * is defining their behavior in a follow-up; click/change handlers
 * `console.log` for now.
 */

import {POPOVER_OFFSET, POPOVER_WIDTH} from '../config';
import {getOriginalWidth} from '../state/image-state';
import {getActiveNoteId, notes, pushTextAction} from '../state/notes-store';
import {warnIfShadowHidden} from './embed-text-shadow';
import {getImageDisplayRect, imageToScreenRect} from '../utils/coords';
import {cssColorToHex} from '../utils/color';
import {textShadowAt} from '../utils/note-box-attrs';
import {type MarkupTag, scanTags, stylableRange} from '../utils/note-markup';
import {
  computePopoverPlacement,
  computeSidePanelPlacement,
  type SidePanelSide,
} from '../utils/popover-placement';
import {
  type TextSelection,
  clearInnerSpanStyle,
  hasOnlyStyle,
  peelWholeElements,
  readTagStyle,
  rebuildOpenTag,
  spanOpenTag,
  unwrapInnerTags,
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
import {
  getColorPickerTarget,
  hideColorPicker,
  isColorPickerShown,
  showColorPicker,
} from './color-picker';
import {
  hideLinkPopover,
  isLinkPopoverShown,
  showLinkPopover,
} from './link-popover';
import {getIsPreviewMode, getPopoverInputElement} from './popover';
import {
  hideRubyPopover,
  isRubyPopoverShown,
  showRubyPopover,
} from './ruby-popover';
import {
  StrokePick,
  hideStrokePicker,
  isStrokePickerShown,
  showStrokePicker,
} from './stroke-picker';

// Style popover has its own width independent of POPOVER_WIDTH —
// the note popover grew wider in Phase 4 polish to match action-row
// cell widths to the style row, but the style popover keeps the
// original 260 so the B/I/U cell width (the reference target) stays
// where it was. Kept in sync with the literal in styles.ts.
const STYLE_POPOVER_WIDTH = 260;
const STYLE_POPOVER_GAP = 8;

/** The side the open popover is on; kept while it fits (see placement). */
let side: SidePanelSide | null = null;

interface StyleTagButton {
  tag: string;
  label: string;
  className: string;
  tooltip: string;
}

// Row 1: B / I / U
const ROW_1_BUTTONS: StyleTagButton[] = [
  {tag: 'b', label: 'B', className: 'dmna-style-btn-bold', tooltip: 'Bold'},
  {tag: 'i', label: 'I', className: 'dmna-style-btn-italic', tooltip: 'Italic'},
  {
    tag: 'u',
    label: 'U',
    className: 'dmna-style-btn-underline',
    tooltip: 'Underline',
  },
];

// Row 2: S / sub / sup — visual variant (strike, subscript, superscript)
const ROW_2_BUTTONS: StyleTagButton[] = [
  {
    tag: 's',
    label: 'S',
    className: 'dmna-style-btn-strike',
    tooltip: 'Strikethrough',
  },
  {
    tag: 'sub',
    label: 'sub',
    className: 'dmna-style-btn-sub',
    tooltip: 'Subscript',
  },
  {
    tag: 'sup',
    label: 'sup',
    className: 'dmna-style-btn-sup',
    tooltip: 'Superscript',
  },
];

// Row 3: tn / code — semantic, simple wrap
const ROW_3_BUTTONS: StyleTagButton[] = [
  {
    tag: 'tn',
    label: 'TL note',
    className: 'dmna-style-btn-tn',
    tooltip: 'Translator note',
  },
  {
    tag: 'code',
    label: 'code',
    className: 'dmna-style-btn-code',
    tooltip: 'Code',
  },
];

// Row 4: a / ruby — semantic, modal-triggering
const ROW_4_BUTTONS: StyleTagButton[] = [
  {tag: 'a', label: 'link', className: 'dmna-style-btn-link', tooltip: 'Link'},
  {
    tag: 'ruby',
    label: 'ruby',
    className: 'dmna-style-btn-ruby',
    tooltip: 'Ruby (furigana)',
  },
];

interface SelectOption {
  label: string;
  value: string;
  /**
   * Optional inline font-family for the Font list's row and button,
   * so they show the typeface (per D16). Unused on Size options where
   * the label itself is the visual.
   */
  preview?: string;
}

// Size dropdown options (D15). The sentinel 'normal' value tells the
// change handler to remove the font-size property rather than apply
// one, letting the user revert to the textarea's default size from
// any other choice.
const SIZE_OPTIONS: ReadonlyArray<SelectOption> = [
  {label: '−2', value: '70%'},
  {label: '−1', value: '85%'},
  {label: 'Default', value: 'normal'},
  {label: '+1', value: '125%'},
  {label: '+2', value: '150%'},
  {label: '+3', value: '200%'},
];

// Font dropdown options (D16 + wiki "Fonts" section). Multi-word
// names are CSS-quoted in `value`, in single quotes: the attribute is
// in double ones, and `"slab sans"` written into it ended the style at
// the first quote (v6.1, Task 7.6). The visible `label` keeps the
// bare wiki form so the dropdown reads naturally. `preview` is the
// same string applied as inline font-family on the list row so users
// see the typeface — Danbooru loads these as @font-face on the post
// page, so the row shows the font the note will be drawn in.
const FONT_OPTIONS: ReadonlyArray<SelectOption> = [
  // Leading empty-value option — acts as the "no font-family" choice and
  // doubles as the default selected state for plain text. Label mirrors
  // Size's 'Default' entry for consistency.
  {label: 'Default', value: ''},
  {label: 'comic', value: 'comic', preview: 'comic'},
  {label: 'narrow', value: 'narrow', preview: 'narrow'},
  {label: 'mono', value: 'mono', preview: 'mono'},
  {label: 'slab sans', value: "'slab sans'", preview: "'slab sans'"},
  {label: 'slab serif', value: "'slab serif'", preview: "'slab serif'"},
  {
    label: 'formal serif',
    value: "'formal serif'",
    preview: "'formal serif'",
  },
  {
    label: 'formal cursive',
    value: "'formal cursive'",
    preview: "'formal cursive'",
  },
  {label: 'print', value: 'print', preview: 'print'},
  {label: 'hand', value: 'hand', preview: 'hand'},
  {label: 'childlike', value: 'childlike', preview: 'childlike'},
  {label: 'blackletter', value: 'blackletter', preview: 'blackletter'},
  {label: 'scary', value: 'scary', preview: 'scary'},
];

/** A `font-family` value without its quotes, case or extra spaces. */
const fontKey = (value: string): string =>
  value.replace(/["']/g, '').trim().replace(/\s+/g, ' ').toLowerCase();

let stylePopoverElement: HTMLElement | null = null;
let isShown = false;
let fontListOpen = false;
/** Room between the font list and its button, px. */
const FONT_LIST_GAP = 4;

interface OuterLayer {
  tag: string;
  /**
   * Raw attribute run (everything between the tag name and the `>`),
   * preserved verbatim so mutate helpers can rebuild the open tag
   * with non-style attributes (class, title, href) intact while only
   * the `style="…"` portion is rewritten.
   */
  attrs: string;
  /** Index into `before` where the `<tag>` opening starts. */
  openStart: number;
  /** Length of the opening tag string (e.g. `<b>` is 3). */
  openLen: number;
  /** Index into `after` where the matching `</tag>` starts. */
  closeStart: number;
  /** Length of the closing tag string (e.g. `</b>` is 4). */
  closeLen: number;
  /** The open tag as `scanTags` read it, at its place in `before`. */
  open: MarkupTag;
  /**
   * Its `style` attribute as a property → value map, character
   * references decoded as the browser reads them (v6.1). Undefined
   * when the tag has no style attr; empty when it parsed to nothing.
   */
  styleProps?: StyleMap;
}

/**
 * Walks outward from the selection (using its `before` / `after`
 * slices of the textarea value) and returns the matched
 * `<tag>...</tag>` wrappers in inner-to-outer order. Stops at the
 * first non-matching layer.
 *
 * The open tags are read with `utils/note-markup.scanTags`, the
 * scanner the style buttons' selection rules use, so a quoted
 * attribute value holding `>` and tags inside a comment read the same
 * here. An open tag may carry attributes (the `href="..."` of an
 * `<a>` typed by hand or sourced from a server note), so markup the
 * user didn't author via these buttons still lights up the matching
 * active highlight. `openLen` carries the precise opening length so a
 * later unwrap removes exactly what was matched (attributes and all).
 *
 * Close tag is required to be the bare `</tag>` form — that's what
 * a balanced wrap produces, and matching arbitrary close variants
 * would let detection drift over malformed input.
 *
 * Exported for unit testing (Phase 5-h Task 5.33); module-internal
 * otherwise.
 */
export function detectOuterLayers(before: string, after: string): OuterLayer[] {
  const layers: OuterLayer[] = [];
  const tags = scanTags(before);
  let bLen = before.length;
  let consumedAfter = 0;
  for (let i = tags.length - 1; i >= 0; i--) {
    const open = tags[i];
    if (open.end !== bLen || open.kind !== 'open' || !open.name) {
      break;
    }
    const tag = open.name;
    const expectedClose = `</${tag}>`;
    if (!after.startsWith(expectedClose, consumedAfter)) {
      break;
    }
    const layer: OuterLayer = {
      tag,
      attrs: before.slice(open.nameEnd, open.end - 1),
      openStart: open.start,
      openLen: open.end - open.start,
      closeStart: consumedAfter,
      closeLen: expectedClose.length,
      open,
    };
    const style = readTagStyle(before, open);
    if (style) {
      layer.styleProps = style;
    }
    layers.push(layer);
    bLen = open.start;
    consumedAfter += expectedClose.length;
  }
  return layers;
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
 * Used by Phase 5 apply / remove helpers (Task 5.3) and the active
 * state UI (Task 5.6) so neither has to walk OuterLayer itself.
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
function panelSelection(ta: HTMLTextAreaElement): TextSelection | null {
  const range = stylableRange(ta.value, ta.selectionStart, ta.selectionEnd);
  return range ? peelWholeElements(ta.value, range.start, range.end) : null;
}

/** An edit to the textarea: its new text and selection. */
interface PanelEdit extends TextSelection {
  text: string;
}

/**
 * Puts `edit` in the textarea as one ↶ step, or only its selection when
 * the text is unchanged (no step, no write).
 */
function writePanelEdit(ta: HTMLTextAreaElement, edit: PanelEdit): void {
  const changed = edit.text !== ta.value;
  if (changed) {
    captureUndoSnapshot(ta);
    ta.value = edit.text;
  }
  ta.setSelectionRange(edit.start, edit.end);
  ta.focus();
  if (changed) {
    ta.dispatchEvent(new Event('input', {bubbles: true}));
  }
  refreshStylePopoverState();
}

/** `edit` with the open and close tags of `layer` taken out. */
function withoutLayer(edit: PanelEdit, layer: OuterLayer): PanelEdit {
  const t = edit.text;
  const closeStart = edit.end + layer.closeStart;
  return {
    text:
      t.slice(0, layer.openStart) +
      t.slice(layer.openStart + layer.openLen, closeStart) +
      t.slice(closeStart + layer.closeLen),
    start: edit.start - layer.openLen,
    end: edit.end - layer.openLen,
  };
}

/** `edit` with the open tag of `layer` replaced by `open`. */
function withOpenTag(
  edit: PanelEdit,
  layer: OuterLayer,
  open: string,
): PanelEdit {
  const t = edit.text;
  const delta = open.length - layer.openLen;
  return {
    text:
      t.slice(0, layer.openStart) +
      open +
      t.slice(layer.openStart + layer.openLen),
    start: edit.start + delta,
    end: edit.end + delta,
  };
}

/** `edit` with its selection wrapped in `open` … `close`. */
function wrapped(edit: PanelEdit, open: string, close: string): PanelEdit {
  const t = edit.text;
  return {
    text:
      t.slice(0, edit.start) +
      open +
      t.slice(edit.start, edit.end) +
      close +
      t.slice(edit.end),
    start: edit.start + open.length,
    end: edit.end + open.length,
  };
}

/** The layers around `edit`'s selection. */
function layersOf(edit: PanelEdit): OuterLayer[] {
  return detectOuterLayers(
    edit.text.slice(0, edit.start),
    edit.text.slice(edit.end),
  );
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
  const span = layersOf(edit).find(l => l.tag === 'span');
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
  const target = layersOf(edit).find(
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
function selectionStroke(): StrokeShape | null {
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
    if (pick) {
      applySpanStyle('text-shadow', pick.textShadow);
    } else {
      removeSpanStyle('text-shadow');
    }
    return;
  }
  if (!pick && split.stroke.length === 0) {
    return;
  }
  let stroke: ShadowEntry[] = [];
  if (pick) {
    stroke =
      split.stroke.length && !pick.shapeChanged
        ? recolorShadows(split.stroke, pick.color)
        : (parseTextShadow(pick.textShadow) ?? []);
  }
  const value = joinTextShadow(stroke, split.shadow);
  const sameColor =
    pick !== null &&
    !pick.shapeChanged &&
    split.stroke.length > 0 &&
    split.stroke.every(
      e =>
        e.color !== null &&
        cssColorToHex(e.color) === cssColorToHex(pick.color),
    );
  if (sameColor) {
    // ✔ on the stroke the picker opened with: nothing to write.
    ta.focus();
    return;
  }
  const before = ta.value;
  if (value && (pick || !inheritsTextShadow(ta.value, sel, value))) {
    applySpanStyle('text-shadow', value);
  } else {
    removeSpanStyle('text-shadow');
  }
  const id = getActiveNoteId();
  if (pick && id) {
    warnIfShadowHidden(id, before, ta.value);
  }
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
function applyWrap(tag: string): void {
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
function applyUnwrap(tag: string): void {
  const ta = getPopoverInputElement();
  const sel = ta && panelSelection(ta);
  if (!ta || !sel) return;
  const edit: PanelEdit = {text: ta.value, ...sel};
  const found = layersOf(edit).find(l => l.tag === tag);
  if (!found) return;
  const out = withoutLayer(edit, found);
  // And the same tag inside: off means off for all of the selection.
  writePanelEdit(ta, unwrapInnerTags(out.text, out.start, out.end, tag));
}

/**
 * Captures the current textarea selection, then opens the link modal.
 * The captured `(start, end)` is closed over by the Confirm callback
 * so the wrap still targets the right slice even though the textarea
 * lost focus to the modal's URL input in between.
 */
function handleLinkClick(): void {
  const ta = getPopoverInputElement();
  const sel = ta && panelSelection(ta);
  if (!sel) return;
  showLinkPopover(url => applyLinkWrap(sel.start, sel.end, url));
}

/**
 * Ruby button click — captures the selection (the base text, e.g. a
 * kanji span) and opens the ruby modal to collect the reading text
 * (furigana / pronunciation gloss). On Confirm the selection is
 * replaced with `<ruby>{base}<rt>{reading}</rt></ruby>` and re-selected
 * as `{base}<rt>{reading}</rt>` (the entire ruby content). Re-selecting
 * the whole content lets `detectOuterLayers` recognize the outer
 * `<ruby>` so the button's `is-active` highlight fires and the user
 * can pile other style tags on top.
 */
function handleRubyClick(): void {
  const ta = getPopoverInputElement();
  const sel = ta && panelSelection(ta);
  if (!sel) return;
  showRubyPopover(reading => applyRubyWrap(sel.start, sel.end, reading));
}

function applyRubyWrap(start: number, end: number, reading: string): void {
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
function applyRubyUnwrap(): void {
  const ta = getPopoverInputElement();
  const sel = ta && panelSelection(ta);
  if (!ta || !sel) return;
  const found = layersOf({text: ta.value, ...sel}).find(l => l.tag === 'ruby');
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
function applyLinkWrap(start: number, end: number, url: string): void {
  const ta = getPopoverInputElement();
  if (!ta) return;
  // A link inside a link is no link: HTML closes the outer one there.
  const edit = unwrapInnerTags(ta.value, start, end, 'a');
  writePanelEdit(ta, wrapped(edit, `<a href="${url}">`, '</a>'));
}

/**
 * Builds a row container with N tag-buttons. Each click routes to
 * wrap or unwrap depending on whether the button is currently in the
 * active set — keeping the toggle interaction discoverable. `<a>` is
 * a special case: when inactive it opens the link modal to collect a
 * URL before wrapping; the unwrap branch still goes through the
 * standard `applyUnwrap` since `detectOuterLayers` matches the
 * attribute-bearing opening tag.
 */
function buildTagRow(buttons: StyleTagButton[]): HTMLElement {
  const row = document.createElement('div');
  row.className = `dmna-style-row dmna-style-row-${buttons.length}`;
  for (const btn of buttons) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `dmna-style-btn ${btn.className}`;
    b.textContent = btn.label;
    b.dataset.tag = btn.tag;
    b.setAttribute('aria-label', `Wrap selection with <${btn.tag}>`);
    b.title = btn.tooltip;
    // Keep textarea focus so its selection highlight doesn't fade out
    // when the user reaches over to the sub-popover.
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      if (b.classList.contains('is-active')) {
        // Ruby unwrap needs to strip `<rt>...</rt>` from the selection
        // content as well as peeling the `<ruby>` wrapper — plain
        // applyUnwrap would leave an orphan `<rt>`.
        if (btn.tag === 'ruby') {
          applyRubyUnwrap();
        } else {
          applyUnwrap(btn.tag);
        }
      } else if (btn.tag === 'a') {
        // Same-button toggle — re-tap closes the modal instead of
        // re-opening it. Mirrors the ruby button below.
        if (isLinkPopoverShown()) {
          hideLinkPopover();
        } else {
          handleLinkClick();
        }
      } else if (btn.tag === 'ruby') {
        if (isRubyPopoverShown()) {
          hideRubyPopover();
        } else {
          handleRubyClick();
        }
      } else {
        applyWrap(btn.tag);
      }
    });
    row.appendChild(b);
  }
  return row;
}

function buildColorRow(): HTMLElement {
  const row = document.createElement('div');
  row.className = 'dmna-style-row dmna-style-row-3';

  const text = document.createElement('button');
  text.type = 'button';
  text.className = 'dmna-style-btn dmna-style-color-text';
  text.dataset.control = 'color-text';
  text.setAttribute('aria-label', 'Pick text color');
  text.title = 'Text color';
  const textLabel = document.createElement('span');
  textLabel.className = 'dmna-style-color-label';
  textLabel.textContent = 'Text';
  const textSwatch = document.createElement('span');
  textSwatch.className = 'dmna-style-color-swatch';
  textSwatch.style.background = '#000';
  text.appendChild(textLabel);
  text.appendChild(textSwatch);
  text.addEventListener('mousedown', e => e.preventDefault());
  text.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    // Same-button toggle: close instead of re-opening when the
    // picker is already showing for this control.
    if (isColorPickerShown() && getColorPickerTarget() === 'text') {
      hideColorPicker();
      return;
    }
    showColorPicker('text', color => {
      if (color) {
        applySpanStyle('color', color);
      } else {
        removeSpanStyle('color');
      }
    });
  });

  const stroke = document.createElement('button');
  stroke.type = 'button';
  stroke.className = 'dmna-style-btn dmna-style-color-stroke';
  stroke.dataset.control = 'color-stroke';
  stroke.setAttribute('aria-label', 'Pick stroke (outline) color');
  stroke.title = 'Stroke color';
  const strokeLabel = document.createElement('span');
  strokeLabel.className = 'dmna-style-color-label';
  // Abbreviated to fit alongside the swatch in the 3-col row — the
  // full word "Stroke" pushed the swatch out of the button.
  strokeLabel.textContent = 'Strk';
  const strokeSwatch = document.createElement('span');
  strokeSwatch.className =
    'dmna-style-color-swatch dmna-style-color-transparent';
  stroke.appendChild(strokeLabel);
  stroke.appendChild(strokeSwatch);
  stroke.addEventListener('mousedown', e => e.preventDefault());
  stroke.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (isStrokePickerShown()) {
      hideStrokePicker();
      return;
    }
    showStrokePicker(applyStrokePick, selectionStroke());
  });

  const bg = document.createElement('button');
  bg.type = 'button';
  bg.className = 'dmna-style-btn dmna-style-color-bg';
  bg.dataset.control = 'color-bg';
  bg.setAttribute('aria-label', 'Pick background color');
  bg.title = 'Background color';
  const bgLabel = document.createElement('span');
  bgLabel.className = 'dmna-style-color-label';
  bgLabel.textContent = 'BG';
  const bgSwatch = document.createElement('span');
  bgSwatch.className = 'dmna-style-color-swatch dmna-style-color-transparent';
  bg.appendChild(bgLabel);
  bg.appendChild(bgSwatch);
  bg.addEventListener('mousedown', e => e.preventDefault());
  bg.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if (isColorPickerShown() && getColorPickerTarget() === 'bg') {
      hideColorPicker();
      return;
    }
    showColorPicker('bg', color => {
      if (color) {
        applySpanStyle('background-color', color);
      } else {
        removeSpanStyle('background-color');
      }
    });
  });

  row.appendChild(text);
  row.appendChild(stroke);
  row.appendChild(bg);
  return row;
}

function buildSelectControl(
  control: string,
  options: ReadonlyArray<SelectOption>,
): HTMLSelectElement {
  const select = document.createElement('select');
  select.className = 'dmna-style-select';
  select.dataset.control = control;
  for (const opt of options) {
    const o = document.createElement('option');
    o.textContent = opt.label;
    o.value = opt.value;
    select.appendChild(o);
  }
  // No placeholder option and no post-change reset — the dropdown is
  // a persistent reflection of the current applied style. The default
  // value falls out of the option list itself (Size's "Normal"
  // sentinel sits at index 2; Font's leading empty option at index 0).
  // refreshStylePopoverState re-syncs the selected option to match
  // the textarea's current selection.
  select.addEventListener('change', () => {
    handleSelectChange(control, select.value);
    refreshStylePopoverState();
  });
  // The native dropdown popup blurs the textarea while it's open, so
  // the visual selection highlight disappears. Restoring on `blur`
  // (rather than only on `change`) covers the case where the user
  // opens the dropdown and dismisses it without picking a different
  // option — `change` doesn't fire then.
  select.addEventListener('blur', () => {
    const ta = getPopoverInputElement();
    if (ta) {
      ta.focus();
      ta.setSelectionRange(ta.selectionStart, ta.selectionEnd);
    }
  });
  return select;
}

/**
 * Routes a dropdown change into the span apply / remove helpers.
 * Size: `'normal'` removes the `font-size` property (default); any
 * other value applies it. Font: empty string removes the
 * `font-family` property (the leading empty option doubles as "no
 * font set"); any other value applies it.
 */
function handleSelectChange(control: string, value: string): void {
  if (control === 'size') {
    if (value === 'normal') {
      removeSpanStyle('font-size');
    } else if (value) {
      applySpanStyle('font-size', value);
    }
  } else if (control === 'font') {
    if (value) {
      applySpanStyle('font-family', value);
    } else {
      removeSpanStyle('font-family');
    }
  }
}

/**
 * The Font control is a list of the script's own, not a `<select>`:
 * phones open a select in the system's picker, which draws every option
 * in its own font. Each row here is drawn in the font it sets (Danbooru
 * loads the note fonts on the page) and the button shows the current
 * one. The list opens over the rows above the button and scrolls; like
 * the style buttons, nothing in it takes the focus, so the textarea
 * keeps its selection.
 */
function buildFontControl(): {trigger: HTMLButtonElement; list: HTMLElement} {
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'dmna-font-trigger';
  trigger.dataset.control = 'font';
  trigger.setAttribute('aria-haspopup', 'listbox');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.addEventListener('mousedown', e => e.preventDefault());
  trigger.addEventListener('click', e => {
    e.preventDefault();
    if (fontListOpen) {
      closeFontList();
    } else {
      openFontList();
    }
  });
  const list = document.createElement('div');
  list.className = 'dmna-font-list';
  list.setAttribute('role', 'listbox');
  list.setAttribute('aria-label', 'Font');
  list.hidden = true;
  for (const opt of FONT_OPTIONS) {
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'dmna-font-option';
    row.setAttribute('role', 'option');
    row.dataset.value = opt.value;
    row.textContent = opt.label;
    if (opt.preview) {
      row.style.fontFamily = opt.preview;
    }
    row.addEventListener('mousedown', e => e.preventDefault());
    row.addEventListener('click', e => {
      e.preventDefault();
      closeFontList();
      handleSelectChange('font', opt.value);
      refreshStylePopoverState();
    });
    list.appendChild(row);
  }
  return {trigger, list};
}

function fontParts(): {
  inner: HTMLElement;
  trigger: HTMLButtonElement;
  list: HTMLElement;
} | null {
  const inner = stylePopoverElement?.querySelector<HTMLElement>(
    '#dmna-style-popover-inner',
  );
  const trigger = inner?.querySelector<HTMLButtonElement>('.dmna-font-trigger');
  const list = inner?.querySelector<HTMLElement>('.dmna-font-list');
  return inner && trigger && list ? {inner, trigger, list} : null;
}

function openFontList(): void {
  const parts = fontParts();
  if (!parts || parts.trigger.disabled) {
    return;
  }
  const {inner, trigger, list} = parts;
  // Over the rows above the button, as far up as the panel goes.
  const top = trigger.offsetTop;
  list.style.bottom = `${inner.clientHeight - top + FONT_LIST_GAP}px`;
  list.style.maxHeight = `${Math.max(0, top - FONT_LIST_GAP)}px`;
  list.hidden = false;
  fontListOpen = true;
  trigger.setAttribute('aria-expanded', 'true');
  const picked = list.querySelector<HTMLElement>('[aria-selected="true"]');
  if (picked) {
    list.scrollTop =
      picked.offsetTop - (list.clientHeight - picked.offsetHeight) / 2;
  }
  document.addEventListener('pointerdown', onPointerDownOutsideFontList, true);
  document.addEventListener('keydown', onFontListKeydown, true);
}

function closeFontList(): void {
  document.removeEventListener(
    'pointerdown',
    onPointerDownOutsideFontList,
    true,
  );
  document.removeEventListener('keydown', onFontListKeydown, true);
  if (!fontListOpen) {
    return;
  }
  fontListOpen = false;
  const parts = fontParts();
  if (parts) {
    parts.list.hidden = true;
    parts.trigger.setAttribute('aria-expanded', 'false');
  }
}

/** A press anywhere but the list and its button closes the list. */
function onPointerDownOutsideFontList(e: PointerEvent): void {
  const parts = fontParts();
  const target = e.target as Node | null;
  if (
    parts &&
    target &&
    (parts.list.contains(target) || parts.trigger.contains(target))
  ) {
    return;
  }
  closeFontList();
}

/** Esc closes the list only, before the popover's own Esc runs. */
function onFontListKeydown(e: KeyboardEvent): void {
  if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229) {
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  closeFontList();
}

export function isFontListShown(): boolean {
  return fontListOpen;
}

/**
 * Single-dropdown row with a left-side inline label. The label is
 * the only persistent indicator of what this control is — the
 * dropdown itself now shows the currently applied value (Normal /
 * +1 / comic / …) rather than a "Size" / "Font" placeholder.
 */
function buildLabeledSelectRow(
  label: string,
  control: HTMLElement,
): HTMLElement {
  const row = document.createElement('div');
  row.className = 'dmna-style-labeled-select-row';
  row.dataset.control = control.dataset.control ?? '';
  const lab = document.createElement('span');
  lab.className = 'dmna-style-select-label';
  lab.textContent = label;
  row.appendChild(lab);
  row.appendChild(control);
  return row;
}

/**
 * Builds the DOM (idempotent). Caller is `main.ts#init` for boot-
 * time front-loading, or `showStylePopover` on lazy first toggle.
 */
export function createStylePopover(): void {
  if (stylePopoverElement) {
    return;
  }
  const root = document.createElement('div');
  root.id = 'dmna-style-popover';

  // Inner wrapper hosts the slide-in transform — keeping it separate
  // from the outer's translate+scale (set by updateStylePopoverPosition)
  // lets the two animations compose without fighting.
  const inner = document.createElement('div');
  inner.id = 'dmna-style-popover-inner';

  inner.appendChild(buildTagRow(ROW_1_BUTTONS));
  inner.appendChild(buildTagRow(ROW_2_BUTTONS));
  inner.appendChild(buildTagRow(ROW_3_BUTTONS));
  inner.appendChild(buildTagRow(ROW_4_BUTTONS));
  inner.appendChild(buildColorRow());
  inner.appendChild(
    buildLabeledSelectRow('Size', buildSelectControl('size', SIZE_OPTIONS)),
  );
  const font = buildFontControl();
  inner.appendChild(buildLabeledSelectRow('Font', font.trigger));
  inner.appendChild(font.list);

  root.appendChild(inner);
  // A press on a control acts on the selection without the tags that
  // hang off its ends (v6.0.1): it is put there first, before the
  // control's own handlers read it.
  root.addEventListener('pointerdown', () => snapToStylableSelection(), true);
  document.body.appendChild(root);
  stylePopoverElement = root;
  refreshStylePopoverState();
}

/**
 * Puts the textarea's selection on what a style control acts on
 * (`utils/note-markup.stylableRange`: the tags hanging off its ends
 * taken away). Called when a control or Aa is pressed, never while the
 * selection is being dragged, where moving it would fight the handles.
 * Returns whether a stylable selection is there.
 */
export function snapToStylableSelection(): boolean {
  const ta = getPopoverInputElement();
  if (!ta || ta.disabled) {
    return false;
  }
  const range = stylableRange(ta.value, ta.selectionStart, ta.selectionEnd);
  if (!range) {
    return false;
  }
  if (range.start !== ta.selectionStart || range.end !== ta.selectionEnd) {
    ta.setSelectionRange(range.start, range.end);
    refreshStylePopoverState();
  }
  return true;
}

/**
 * Sync the popover's per-button state to the textarea's current
 * selection: when the selection is collapsed (or no textarea), every
 * control is disabled and all active highlights drop. Otherwise the
 * tag buttons enable, and any outer wrap layer around the selection
 * lights up its corresponding button so the user can spot what's
 * already applied at a glance.
 *
 * Called by `popover.ts`'s selectionchange listener on every cursor
 * move + by `applyWrap` / `applyUnwrap` post-mutation so the UI stays
 * in sync with the textarea content.
 */
export function refreshStylePopoverState(): void {
  if (!stylePopoverElement) return;
  // Preview mode: every control is disabled and any active highlight
  // is dropped. The popover stays visible (no `hideStylePopover` here)
  // so its content doesn't pop in and out as the user toggles between
  // Edit and Preview — only the interactivity is suppressed.
  if (getIsPreviewMode()) {
    closeFontList();
    stylePopoverElement
      .querySelectorAll<
        HTMLButtonElement | HTMLSelectElement
      >('.dmna-style-btn, .dmna-style-select, .dmna-font-trigger')
      .forEach(el => {
        el.disabled = true;
      });
    stylePopoverElement
      .querySelectorAll('.is-active')
      .forEach(el => el.classList.remove('is-active'));
    return;
  }
  const ta = getPopoverInputElement();
  // "Selection" here means one the buttons can wrap once the tags
  // hanging off its ends are taken away (`snapToStylableSelection` does
  // that on a press): one that cuts into the text counts as none, and
  // closes the popover the same way (the Aa button explains why; see
  // popover.refreshStyleToggle).
  const hasSelection =
    !!ta &&
    !ta.disabled &&
    stylableRange(ta.value, ta.selectionStart, ta.selectionEnd) !== null;

  stylePopoverElement
    .querySelectorAll<
      HTMLButtonElement | HTMLSelectElement
    >('.dmna-style-btn, .dmna-style-select, .dmna-font-trigger')
    .forEach(el => {
      el.disabled = !hasSelection;
    });

  if (!hasSelection || !ta) {
    closeFontList();
    stylePopoverElement
      .querySelectorAll('.is-active')
      .forEach(el => el.classList.remove('is-active'));
    // Selection went away (user moved the cursor, deleted the
    // selected text, or moved focus off the textarea) — auto-close
    // the popover so it doesn't linger as a dead UI panel. Skip the
    // hide while a sub-modal (color / stroke / link / ruby picker)
    // is up: those modals steal focus from the textarea, which fires
    // selectionchange with no live selection and would otherwise
    // race the picker's own close path and tear the popover out from
    // under the user's interaction (Phase 5-h Task 5.31).
    if (
      !isColorPickerShown() &&
      !isStrokePickerShown() &&
      !isLinkPopoverShown() &&
      !isRubyPopoverShown()
    ) {
      hideStylePopover();
    }
    return;
  }

  const sel = panelSelection(ta);
  const activeTags = new Set(
    sel ? layersOf({text: ta.value, ...sel}).map(l => l.tag) : [],
  );

  stylePopoverElement
    .querySelectorAll<HTMLElement>('.dmna-style-btn[data-tag]')
    .forEach(el => {
      const tag = el.dataset.tag;
      el.classList.toggle('is-active', !!tag && activeTags.has(tag));
    });

  // Reflect the selection's outer-<span> color / background-color on
  // the Text / BG swatch tiles so the popover always shows what's
  // currently applied. Works for both swatches the user picked via the
  // (future) color modal and for raw <span style="…"> markup the user
  // typed by hand or pulled in from a server note. The Text swatch
  // falls back to black (the default ink color), BG to a transparent
  // hatch (no fill).
  const {spanProps} = getActiveStyleSnapshot();
  const textSwatch = stylePopoverElement.querySelector<HTMLElement>(
    '.dmna-style-color-text .dmna-style-color-swatch',
  );
  if (textSwatch) {
    const color = spanProps.get('color');
    textSwatch.style.background = color ?? '#000';
  }
  const bgSwatch = stylePopoverElement.querySelector<HTMLElement>(
    '.dmna-style-color-bg .dmna-style-color-swatch',
  );
  if (bgSwatch) {
    const bg = spanProps.get('background-color');
    if (bg) {
      bgSwatch.style.background = bg;
      bgSwatch.classList.remove('dmna-style-color-transparent');
    } else {
      bgSwatch.style.background = '';
      bgSwatch.classList.add('dmna-style-color-transparent');
    }
  }
  // Stroke swatch: the color of the stroke part of the span's
  // text-shadow (a shadow behind it is the Shadow row's, Task 6.32);
  // for a value that can't be split, the first hex in it. Falls back
  // to the transparent hatch without a stroke.
  const strokeSwatch = stylePopoverElement.querySelector<HTMLElement>(
    '.dmna-style-color-stroke .dmna-style-color-swatch',
  );
  // What the text has, from its span or an element around it: the
  // stroke the picker opens on (`selectionStroke`).
  const ts =
    spanProps.get('text-shadow') ??
    (ta && ta.selectionStart !== ta.selectionEnd
      ? (textShadowAt(ta.value, ta.selectionStart, ta.selectionEnd) ??
        undefined)
      : undefined);
  const tsSplit = ts === undefined ? null : splitTextShadow(ts);
  const hasStroke = tsSplit ? tsSplit.stroke.length > 0 : ts !== undefined;
  if (strokeSwatch) {
    const strokeColor = tsSplit
      ? tsSplit.stroke.find(e => e.color)?.color
      : ts?.match(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/)?.[0];
    const shown = strokeColor ? cssColorToHex(strokeColor) : null;
    if (shown) {
      strokeSwatch.style.background = shown;
      strokeSwatch.classList.remove('dmna-style-color-transparent');
    } else {
      strokeSwatch.style.background = '';
      strokeSwatch.classList.add('dmna-style-color-transparent');
    }
  }

  // Highlight Text / Stroke / BG color buttons when the matching
  // property is set on the outer span — same is-active treatment as
  // the tag buttons so the user can see at a glance what's applied.
  stylePopoverElement
    .querySelector('.dmna-style-color-text')
    ?.classList.toggle('is-active', spanProps.has('color'));
  stylePopoverElement
    .querySelector('.dmna-style-color-stroke')
    ?.classList.toggle('is-active', hasStroke);
  stylePopoverElement
    .querySelector('.dmna-style-color-bg')
    ?.classList.toggle('is-active', spanProps.has('background-color'));

  // Sync the Size / Font dropdowns to the current selection. Both
  // controls are now persistent (no placeholder, no one-shot reset),
  // so the selected option always reflects the applied style. Size
  // defaults to 'normal' (no font-size set); Font defaults to the
  // empty leading option (no font-family set).
  const sizeSelect = stylePopoverElement.querySelector<HTMLSelectElement>(
    '.dmna-style-select[data-control="size"]',
  );
  if (sizeSelect) {
    const fontSize = spanProps.get('font-size');
    const match = fontSize
      ? SIZE_OPTIONS.find(o => o.value === fontSize)
      : undefined;
    sizeSelect.value = match ? match.value : 'normal';
  }
  const parts = fontParts();
  if (parts) {
    const fontFamily = spanProps.get('font-family');
    // However it is quoted: `'slab sans'`, `"slab sans"`, `slab sans`.
    const match =
      (fontFamily &&
        FONT_OPTIONS.find(
          o => o.value && fontKey(o.value) === fontKey(fontFamily),
        )) ||
      FONT_OPTIONS[0];
    parts.trigger.textContent = match.label;
    parts.trigger.style.fontFamily = match.preview ?? '';
    parts.list
      .querySelectorAll<HTMLElement>('.dmna-font-option')
      .forEach(row =>
        row.setAttribute(
          'aria-selected',
          String(row.dataset.value === match.value),
        ),
      );
  }
}

export function isStylePopoverShown(): boolean {
  return isShown;
}

export function showStylePopover(): void {
  createStylePopover();
  if (!stylePopoverElement) {
    return;
  }
  // Flip the shown flag BEFORE calling updateStylePopoverPosition —
  // that function's own guard short-circuits on !isShown to save a
  // layout pass per viewport tick while the popover is closed, so
  // calling it pre-flip would no-op and the element would render
  // with no transform (sitting at 0,0). Position first via the flag-
  // then-call ordering, THEN add `.show` to flip display — same
  // anti-flicker pattern as showPopover.
  isShown = true;
  side = null;
  updateStylePopoverPosition();
  // Refresh active highlights + per-button disabled state from the
  // current textarea selection — without this the popover would open
  // showing stale state from the previous selection. With nothing
  // to style the refresh closes the popover again: leave it closed.
  refreshStylePopoverState();
  if (!isShown) {
    return;
  }
  stylePopoverElement.classList.add('show');
}

export function hideStylePopover(): void {
  if (!stylePopoverElement) {
    return;
  }
  closeFontList();
  stylePopoverElement.classList.remove('show');
  isShown = false;
}

export function toggleStylePopover(): void {
  if (isShown) {
    hideStylePopover();
  } else {
    showStylePopover();
  }
}

/**
 * Re-pins the sub-popover next to the note popover. Mirrors the
 * coord math in `popover.updatePopoverPosition` for the note popover's
 * visual rect, then `computeSidePanelPlacement` picks right of it, left
 * of it, or — when neither fits — below it (`is-below`, slide-up), and
 * keeps the side it is on while that still fits.
 *
 * No-op when `isShown` is false — saves a layout/getBoundingClientRect
 * pass on every viewport tick when the user has the sub-popover
 * closed (the common case).
 */
export function updateStylePopoverPosition(): void {
  if (!stylePopoverElement || !isShown) {
    return;
  }
  const activeId = getActiveNoteId();
  if (!activeId) {
    return;
  }
  const note = notes.get(activeId);
  if (!note) {
    return;
  }
  const img = document.getElementById('image') as HTMLImageElement | null;
  if (!img) {
    return;
  }
  const displayRect = getImageDisplayRect(img);
  if (!displayRect) {
    return;
  }
  const boxRectPage = imageToScreenRect(
    note.current,
    displayRect,
    getOriginalWidth(),
  );

  const vv = window.visualViewport;
  const scale = vv ? vv.scale : 1;
  const vvPageLeft = vv ? vv.pageLeft : window.pageXOffset;
  const vvPageTop = vv ? vv.pageTop : window.pageYOffset;
  const visW = (vv ? vv.width : window.innerWidth) * scale;

  const boxVisualLeft = (boxRectPage.left - vvPageLeft) * scale;
  const boxVisualTop = (boxRectPage.top - vvPageTop) * scale;
  const boxVisualWidth = boxRectPage.width * scale;
  const boxVisualHeight = boxRectPage.height * scale;
  const boxCenterVisualX = boxVisualLeft + boxVisualWidth / 2;
  const boxBottomVisualY = boxVisualTop + boxVisualHeight;

  // Note popover's visual anchor — the same placement
  // updatePopoverPosition uses, so the two popovers move as one column.
  const {left: notePopVisualLeft, fit} = computePopoverPlacement({
    boxCenterX: boxCenterVisualX,
    visW,
  });
  const notePopVisualWidth = POPOVER_WIDTH * fit;
  const notePopVisualTop = boxBottomVisualY + POPOVER_OFFSET;

  const placed = computeSidePanelPlacement({
    anchorLeft: notePopVisualLeft,
    anchorWidth: notePopVisualWidth,
    panelWidth: STYLE_POPOVER_WIDTH,
    gap: STYLE_POPOVER_GAP,
    visW,
    current: side,
  });
  side = placed.side;
  stylePopoverElement.classList.toggle('is-below', side === 'below');
  stylePopoverElement.classList.toggle('is-left', side === 'left');

  const styleVisualLeft = placed.left;
  let styleVisualTop = notePopVisualTop;

  if (side === 'below') {
    // Stack under the note popover, horizontally centered on the same
    // box-center anchor so the two popovers form a single vertical
    // column. Note popover height is read from layout (offsetHeight
    // ignores the counter-scale transform, which is exactly what we
    // need — that height IS the visual height of the rendered popover).
    //
    // No viewport-bottom clamp: the visualViewport shrinks when the
    // virtual keyboard is up, and clamping against vvHeight would yank
    // the style popover up over the note popover (the keyboard-blocked
    // region IS where this popover is supposed to live). Instead we
    // anchor unconditionally to notePopBottom + gap; when the stack
    // overflows the visible area the user scrolls the page — same
    // visualViewport-scroll → updatePopoverPosition pipeline that
    // re-pins the note popover also re-pins this one, so a page swipe
    // brings the whole column into view together.
    const notePopEl = document.getElementById('dmna-popover');
    const notePopHeight = notePopEl ? notePopEl.offsetHeight * fit : 0;
    styleVisualTop = notePopVisualTop + notePopHeight + STYLE_POPOVER_GAP;
  }

  const tx = vvPageLeft + styleVisualLeft / scale;
  const ty = vvPageTop + styleVisualTop / scale;
  stylePopoverElement.style.transform = `translate(${tx}px, ${ty}px) scale(${1 / scale})`;
}
