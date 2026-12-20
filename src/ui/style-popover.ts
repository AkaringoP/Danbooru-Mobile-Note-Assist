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
 * What the controls write to the text is in `ui/style-edits` (the
 * panel re-reads its buttons after every write, `onStyleEdit`), and the
 * Font list in `ui/style-font-list` (Task 7.38).
 */

import {POPOVER_OFFSET, POPOVER_WIDTH} from '../config';
import {getOriginalWidth} from '../state/image-state';
import {getActiveNoteId, notes} from '../state/notes-store';
import {getImageDisplayRect, imageToScreenRect} from '../utils/coords';
import {cssColorToHex} from '../utils/color';
import {textShadowAt} from '../utils/note-box-attrs';
import {stylableRange} from '../utils/note-markup';
import {
  computePopoverPlacement,
  computeSidePanelPlacement,
  type SidePanelSide,
} from '../utils/popover-placement';
import {layersAround} from '../utils/selection-markup';
import {splitTextShadow} from '../utils/text-shadow';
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
import {getPopoverInputElement} from './popover';
import {getIsPreviewMode} from './popover-preview';
import {
  hideRubyPopover,
  isRubyPopoverShown,
  showRubyPopover,
} from './ruby-popover';
import {
  closeStrokePicker,
  isStrokePickerShown,
  showStrokePicker,
} from './stroke-picker';
import {
  applyLinkWrap,
  applyRubyUnwrap,
  applyRubyWrap,
  applySpanStyle,
  applyUnwrap,
  applyWrap,
  getActiveStyleSnapshot,
  onStyleEdit,
  panelSelection,
  removeSpanStyle,
  resetStrokeWrites,
  selectionStroke,
  writeStrokePick,
} from './style-edits';
import {buildFontControl, closeFontList, syncFontList} from './style-font-list';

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

let stylePopoverElement: HTMLElement | null = null;
let isShown = false;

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
      // Closing keeps what the picker did, as ✔ would (Task 7.12).
      closeStrokePicker();
      return;
    }
    resetStrokeWrites();
    showStrokePicker(
      pick => writeStrokePick(pick, false),
      selectionStroke(),
      pick => writeStrokePick(pick, true),
    );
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
  const font = buildFontControl(value => {
    handleSelectChange('font', value);
    refreshStylePopoverState();
  });
  inner.appendChild(buildLabeledSelectRow('Font', font.trigger));
  inner.appendChild(font.list);

  root.appendChild(inner);
  onStyleEdit(refreshStylePopoverState);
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
 * move, and after every write of `ui/style-edits` (`onStyleEdit`) so
 * the UI stays in sync with the textarea content.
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
  // popover-side-stack.refreshStyleToggle).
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
    sel ? layersAround({text: ta.value, ...sel}).map(l => l.tag) : [],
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
  syncFontList(spanProps.get('font-family'));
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
