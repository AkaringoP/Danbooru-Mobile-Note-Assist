/**
 * Per-note popover (v3.0 Phase 3 Wave 3) — textarea + action row + touch-zone/↶
 * side stack, anchored under the active box.
 *
 * Layer 3 (ui). Module-private state owns:
 *   - the lazily-built popover DOM (`popoverElement`,
 *     `popoverInputElement` — see note on dropped `popoverArrowElement`
 *     below)
 *
 * The popover is a single shared element re-bound to whichever note
 * is currently active. Position is recomputed on:
 *   1. `setActiveNote → showPopover`
 *   2. drag/resize move → `updatePopoverPosition`
 *   3. main.ts viewport-update orchestrator (pinch zoom / scroll /
 *      resize)
 *
 * Public surface:
 *   - `createPopover` — idempotent DOM build, called by main.ts at boot
 *     (or lazily on first showPopover)
 *   - `showPopover(id)` / `hidePopover()` — bind to / release a note
 *   - `updatePopoverForActiveNote` — refresh disabled state from
 *     `note.isDeleted`
 *   - `updatePopoverPosition` — re-pin under the active box
 *   - `refreshActivePopover` — combo of textarea-text sync +
 *     disabled-state refresh + reposition. Called by main.ts when
 *     notes-store fires `onNoteRenderRequested` for the active id
 *     (e.g., after popoverUndo's edit branch).
 *   - `dismissActivePopover` — outside-tap dismiss path (Esc routes
 *     here too via interactions/keyboard)
 *
 * Embed view (v6.0, TASK 3.2): the same popover in the same size, with
 * the header replaced by tabs (`ui/popover-tabs`) and one row of
 * controls where the textarea is. `applyPopoverView` switches between
 * the two looks when the popover opens; the view can't change while it
 * is open (switching views clears the selection).
 */

import {NoteId, TextSnapshot, isServerNoteId} from '../types';
import {
  FINE_POINTER_QUERY,
  NOTE_BODY_MAX_LENGTH,
  POPOVER_OFFSET,
  SCRIPT_NAME,
  SCRIPT_VERSION,
} from '../config';
import {
  DisplayRect,
  getImageDisplayRect,
  imageToScreenRect,
} from '../utils/coords';
import {hasNoteText, readBoxLook} from '../utils/box-look';
import {blankNoteCaret} from '../utils/note-box-attrs';
import {serverNoteBodyLength} from '../utils/note-body';
import {firstTextOffset, stylableRange} from '../utils/note-markup';
import {computePopoverPlacement} from '../utils/popover-placement';
import {mapSelectionThroughEdit} from '../utils/selection-map';
import {apiPreviewNote} from '../api/notes';
import {ApiError} from '../api/csrf';
import {getOriginalWidth} from '../state/image-state';
import {getView} from '../state/post-embed';
import {setCoverRadius} from '../state/embed-presets';
import {
  clearTextActionsForNote,
  getActiveNoteId,
  discardFreshNote,
  isCover,
  isUntouchedCover,
  keepActiveNoteEdits,
  notes,
  popoverCancel,
  popoverConfirm,
  popoverDelete,
  popoverUndo,
  pushTextAction,
  rewriteNoteTexts,
  setActiveNote,
  settleFreshCover,
} from '../state/notes-store';
import {createColorRow, endColorPick, refreshColorRow} from './embed-color';
import {OriginalView} from './image-eyedrop';
import {
  closeGradientPad,
  createBoxGradientRow,
  refreshBoxGradientRow,
} from './embed-box-gradient';
import {
  cancelCornersMove,
  createCornersRow,
  refreshCornersRow,
} from './embed-corners';
import {clearOrderPick, createOrderRow, refreshOrderRow} from './embed-order';
import {
  clearPresetModes,
  createPresetsRow,
  refreshPresetsRow,
  rememberRecentLook,
} from './embed-presets';
import {
  cancelRotateMove,
  createRotateRow,
  refreshRotateRow,
} from './embed-rotate';
import {createTextFontRow, refreshTextFontRow} from './embed-text-font';
import {createTextMirrorRow, refreshTextMirrorRow} from './embed-text-mirror';
import {
  cancelBoxEdgeMove,
  createBoxEdgeRow,
  refreshBoxEdgeRow,
} from './embed-box-edge';
import {
  cancelTextSoftenMove,
  createTextSoftenRow,
  refreshTextSoftenRow,
} from './embed-text-soften';
import {createTextShadowRow, refreshTextShadowRow} from './embed-text-shadow';
import {
  cancelTextSizeMove,
  createTextSizeRow,
  refreshTextSizeRow,
} from './embed-text-size';
import {flushPreviewRequest, setPreviewOriginal} from './embed-preview';
import {
  type EmbedRow,
  TEXTAREA_ROW,
  createEmbedTabs,
  fitEmbedTabs,
  getEmbedPane,
  getEmbedRow,
  getEmbedTab,
  selectEmbedTab,
} from './popover-tabs';
import {
  renderNoteBox,
  updateActiveHandleScales,
  updateNoteVisuals,
} from './note-box';
import {
  hideStylePopover,
  refreshStylePopoverState,
  snapToStylableSelection,
  toggleStylePopover,
} from './style-popover';
import {
  clearTextHighlight,
  createTagDim,
  createTextHighlight,
  firstTextLineTop,
  hideTagDim,
  hideTextHighlight,
  showTagDim,
  showTextHighlight,
} from './text-highlight';
import {showToast} from './toast';

// ---------------------------------------------------------------------------
// Module-private state
// ---------------------------------------------------------------------------

let popoverElement: HTMLElement | null = null;
let popoverInputElement: HTMLTextAreaElement | null = null;
// Slides along the top edge so it keeps pointing at the box when the
// popover is clamped against a viewport edge (v5.1).
let popoverArrowElement: HTMLElement | null = null;

// Preview-mode state (Phase 3, v4.2). `previewElement` is the read-only
// div that shows the server-sanitized HTML when isPreviewMode is true;
// it shares the input row's first grid cell with the textarea, only
// one of the two is visible at a time. `previewRequestId` invalidates
// in-flight `apiPreviewNote` calls when the user resets / swaps note
// before the response lands.
let popoverPreviewElement: HTMLElement | null = null;
let popoverModeToggleElement: HTMLButtonElement | null = null;
let popoverStyleToggleElement: HTMLButtonElement | null = null;
let popoverCountElement: HTMLElement | null = null;
let isPreviewMode = false;

// Embed view (v6.0). The count and the help link move between the two
// headers and the credit line with the view, so there is one of each.
let popoverHeaderElement: HTMLElement | null = null;
let popoverEmbedHeaderElement: HTMLElement | null = null;
let popoverHelpLinkElement: HTMLElement | null = null;
let popoverCreditElement: HTMLElement | null = null;
let popoverOriginalToggleElement: HTMLButtonElement | null = null;
/** The textarea had the focus when a tab without it was opened. */
let refocusOnTextRow = false;
/** Set while a Box-tab control's edit goes through the input handler. */
let writingBoxEdit = false;
const MSG_BOX_EDIT_TOO_LONG = `⚠️ The note would pass ${NOTE_BODY_MAX_LENGTH} characters — not changed`;

/**
 * Whether the popover is currently in Preview mode (sanitized HTML
 * shown in place of the textarea). Used by `style-popover` to disable
 * all of its controls while preview is active — style markup edits
 * make no sense when the user isn't looking at the raw textarea.
 */
export function getIsPreviewMode(): boolean {
  return isPreviewMode;
}
let previewRequestId = 0;

/**
 * Public ref to the textarea so the style sub-popover can read the
 * current selection / mutate value when applying wrap or unwrap.
 * Same-layer (ui ↔ ui) sibling access; the pair is small enough that
 * a hook bag would be ceremony.
 */
export function getPopoverInputElement(): HTMLTextAreaElement | null {
  return popoverInputElement;
}

/**
 * The original-view toggle, for an eyedropper that hides the note while
 * it waits; null outside the Embed view, where no note is drawn.
 */
export function getEyedropOriginalView(): OriginalView | null {
  return getView() === 'embed' ? originalView : null;
}

const originalView: OriginalView = {
  isOn: () =>
    popoverOriginalToggleElement?.getAttribute('aria-pressed') === 'true',
  set: on => setOriginalShown(on),
};

/**
 * Re-evaluate the Aa side-stack button's disabled state and ask the
 * style sub-popover to refresh its own active highlights. Called on
 * any textarea selection change.
 */
const STYLE_TITLE = 'Markup styles';
const STYLE_EMPTY_TOAST = 'Select the text to style first';
const STYLE_BLOCKED_TOAST = 'Select only the note text, not part of a tag';
const STYLE_BLOCKED_TITLE = `${STYLE_BLOCKED_TOAST}. Hold to see the text.`;

/**
 * Sets the Aa button from the textarea's selection: "empty" with
 * nothing selected, on for a selection the style buttons can wrap,
 * "blocked" for one that cuts into a tag. Empty and blocked look off
 * but are not `disabled`: a disabled button gets no pointer events,
 * and pressing these says what to select (blocked also shows where the
 * text is).
 */
function refreshStyleToggle(): void {
  const input = popoverInputElement;
  const toggle = popoverStyleToggleElement;
  if (!input || !toggle) {
    return;
  }
  const collapsed = input.selectionStart === input.selectionEnd;
  const blocked =
    !collapsed &&
    stylableRange(input.value, input.selectionStart, input.selectionEnd) ===
      null;
  // Really off only when the text can't be edited (a deleted note).
  toggle.disabled = input.disabled;
  toggle.classList.toggle('is-empty', collapsed);
  toggle.classList.toggle('is-blocked', blocked);
  if (collapsed || blocked) {
    toggle.setAttribute('aria-disabled', 'true');
  } else {
    toggle.removeAttribute('aria-disabled');
  }
  toggle.title = blocked
    ? STYLE_BLOCKED_TITLE
    : collapsed
      ? STYLE_EMPTY_TOAST
      : STYLE_TITLE;
}

function onTextareaSelectionChanged(): void {
  refreshStyleToggle();
  refreshStylePopoverState();
}

/**
 * Document-level selectionchange handler — only kept bound while the
 * popover is shown (Phase 5-h Task 5.31). v4.2 had this attached at
 * boot, so every text selection on the surrounding Danbooru page
 * triggered our callback (cheap but unnecessary). Module-level
 * reference (rather than re-creating per show/hide) so add/remove
 * stay symmetric.
 */
function selectionChangeHandler(): void {
  if (document.activeElement === popoverInputElement) {
    onTextareaSelectionChanged();
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Builds the popover DOM and wires its input + button events.
 * Idempotent — re-calling is a no-op once the element exists.
 *
 * Called by `showPopover` lazily on first activation, and may also
 * be called by main.ts at boot to front-load the DOM cost.
 */
export function createPopover(): void {
  if (popoverElement) {
    return;
  }
  const root = document.createElement('div');
  root.id = 'dmna-popover';

  const arrow = document.createElement('div');
  arrow.id = 'dmna-popover-arrow';
  root.appendChild(arrow);
  popoverArrowElement = arrow;

  root.appendChild(createHeader());

  // Embed view: tabs in place of the header above, and a pane per row
  // in the textarea's grid cell (added to the input row below).
  const embedTabs = createEmbedTabs(root, onEmbedTabChanged);
  root.appendChild(embedTabs.header);
  popoverEmbedHeaderElement = embedTabs.header;

  const inputRow = document.createElement('div');
  inputRow.id = 'dmna-popover-input-row';
  const input = createTextarea();
  inputRow.appendChild(input);
  inputRow.appendChild(createTextHighlight(input));
  inputRow.appendChild(createTagDim());
  inputRow.appendChild(createPreview());
  for (const pane of embedTabs.panes) {
    inputRow.appendChild(pane);
  }
  createEmbedRows();
  inputRow.appendChild(createSideStack());
  root.appendChild(inputRow);

  root.appendChild(createActionButtons());
  root.appendChild(createCredit());

  document.body.appendChild(root);

  popoverElement = root;
  popoverInputElement = input;
}

/**
 * Header row (Phase 3, v4.2) — hosts the Preview/Edit mode toggle on
 * the left and a "view help" wiki link on the right, mirroring
 * Danbooru's own Editing-note dialog header.
 */
function createHeader(): HTMLElement {
  const header = document.createElement('div');
  header.id = 'dmna-popover-header';
  const modeToggle = document.createElement('button');
  modeToggle.type = 'button';
  modeToggle.id = 'dmna-popover-mode-toggle';
  modeToggle.className = 'dmna-popover-mode-toggle';
  // textContent flips through handleModeToggle / enterEditMode as
  // the user moves between modes — initial state is Edit, so the
  // visible affordance is "go to Preview."
  modeToggle.textContent = '👁 Preview';
  modeToggle.setAttribute('aria-label', 'Toggle Preview / Edit');
  modeToggle.title = 'Toggle preview / edit';
  modeToggle.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    void handleModeToggle();
  });
  header.appendChild(modeToggle);

  // "123 / 5000" — the body length as the server will count it, so a
  // translation that is too long shows up before Confirm fails on it.
  const count = document.createElement('span');
  count.className = 'dmna-popover-count';
  count.setAttribute('aria-live', 'polite');
  header.appendChild(count);
  popoverCountElement = count;

  const helpLink = document.createElement('a');
  helpLink.id = 'dmna-popover-help-link';
  helpLink.className = 'dmna-popover-help-link';
  helpLink.href = 'https://danbooru.donmai.us/wiki_pages/help:notes';
  helpLink.target = '_blank';
  helpLink.rel = 'noopener noreferrer';
  helpLink.textContent = 'view help';
  header.appendChild(helpLink);

  popoverModeToggleElement = modeToggle;
  popoverHeaderElement = header;
  popoverHelpLinkElement = helpLink;
  return header;
}

function createTextarea(): HTMLTextAreaElement {
  const input = document.createElement('textarea');
  input.id = 'dmna-popover-input';
  // 4 rows matches the side-stack's 3-button layout (eye / undo /
  // style) — keeping textarea ≥ side-stack lets grid `align-items:
  // stretch` resolve cleanly (Phase 4 v4.2, D10).
  input.rows = 4;
  input.placeholder = 'Note...';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.addEventListener('input', e => {
    const activeId = getActiveNoteId();
    if (!activeId) {
      return;
    }
    const note = notes.get(activeId);
    if (note) {
      note.current.text = input.value;
      updateNoteVisuals(activeId);
      // Typing is a trusted event and the Embed preview waits for a
      // pause; the script's own edits (style buttons, ↶) dispatch an
      // untrusted one and are shown at once (D4). A Box-tab control's
      // edit shows on the image without the server, so it waits too.
      if (!e.isTrusted && !writingBoxEdit) {
        flushPreviewRequest(activeId);
      }
    }
    updateCharCount();
    clearTextHighlight();
    refreshTagDim();
    refreshEmbedRows(false);
  });
  // A tap leaves the caret where it lands, inside the box settings
  // element when that is all the text holds.
  input.addEventListener('click', () => caretBeforeBoxSettings(input));
  // Ctrl/Cmd+Enter inside the textarea = ✔. Bare Enter still inserts
  // a newline. Esc is handled at document level
  // (interactions/keyboard) so it works whether or not the textarea
  // has focus.
  //
  // IME composition guard (`!e.isComposing` + Safari's `keyCode !==
  // 229` fallback): on Korean / Japanese / Chinese IMEs the user
  // sometimes hits Ctrl+Enter to commit the in-progress conversion.
  // Without this guard the shortcut routes to ✔ with the half-typed
  // composition still in the textarea, committing partial Hangul /
  // Kana / Pinyin to the server (Phase 5-h Task 5.23).
  input.addEventListener('keydown', e => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      if (e.isComposing || e.keyCode === 229) {
        return;
      }
      e.preventDefault();
      handlePopoverAction('confirm');
    }
  });
  return input;
}

/**
 * Preview-mode read-only sibling of the textarea (Phase 3, v4.2).
 * Lives in the same grid cell — only one of the two is `display`d at
 * a time. `innerHTML` is set from Danbooru's `sanitized_body`, so XSS
 * is the server's responsibility (D5).
 */
function createPreview(): HTMLElement {
  const preview = document.createElement('div');
  preview.id = 'dmna-popover-preview';
  preview.style.display = 'none';
  popoverPreviewElement = preview;
  return preview;
}

/**
 * The Embed rows with a pane of their own, in tab order: how each
 * builds its controls and catches up with the active note. The tab
 * header's names are `popover-tabs`'s; this is the one list of what the
 * rows do. A `Record`, so a row added to the header and missing here
 * doesn't compile; its key order is the order rows are built and
 * refreshed in.
 */
interface EmbedRowParts {
  create: (pane: HTMLElement) => void;
  /** `noteChanged`: another note was bound. */
  refresh: (noteChanged: boolean) => void;
}

const EMBED_ROW_PARTS: Record<Exclude<EmbedRow, 'text'>, EmbedRowParts> = {
  color: {
    // Under the swatches, one line: the Gradient switch, then the Edge
    // slider (Task 7.17) or the gradient's controls (Task 7.19).
    create: pane => {
      createColorRow(pane, writeBoxEdit, originalView);
      const bottom = document.createElement('div');
      bottom.className = 'dmna-color-bottom';
      pane.appendChild(bottom);
      createBoxEdgeRow(bottom, writeBoxEdit);
      createBoxGradientRow(pane, bottom, writeBoxEdit, () =>
        refreshColorRow(false),
      );
    },
    refresh: noteChanged => {
      refreshBoxGradientRow(noteChanged);
      refreshColorRow(noteChanged);
      refreshBoxEdgeRow(noteChanged);
    },
  },
  corners: {
    create: pane => createCornersRow(pane, writeBoxEdit),
    refresh: refreshCornersRow,
  },
  rotate: {
    create: pane =>
      createRotateRow(pane, (next, moveTo) =>
        writeBoxEdits(next, new Map(), moveTo),
      ),
    refresh: refreshRotateRow,
  },
  order: {
    create: pane => createOrderRow(pane, writeBoxEdits),
    refresh: refreshOrderRow,
  },
  presets: {
    create: pane => createPresetsRow(pane, writeBoxEdits),
    refresh: refreshPresetsRow,
  },
  size: {
    create: pane =>
      createTextSizeRow(pane, writeBoxEdit, () => popoverInputElement),
    refresh: refreshTextSizeRow,
  },
  font: {
    // The fonts above the Mirror buttons (Task 7.3). A font is HTML:
    // the image shows it once the server answers.
    // Under them, Mirror beside Soften (Task 7.16): both shown at once.
    create: pane => {
      createTextFontRow(pane, writeAndAsk, () => popoverInputElement);
      const bottom = document.createElement('div');
      bottom.className = 'dmna-font-row-bottom';
      const mirror = document.createElement('div');
      mirror.className = 'dmna-mirror-col';
      const soften = document.createElement('div');
      soften.className = 'dmna-soften-col';
      bottom.append(mirror, soften);
      pane.appendChild(bottom);
      createTextMirrorRow(mirror, writeBoxEdit);
      createTextSoftenRow(soften, writeBoxEdit);
    },
    refresh: noteChanged => {
      refreshTextFontRow();
      refreshTextMirrorRow();
      refreshTextSoftenRow(noteChanged);
    },
  },
  shadow: {
    // A shadow is HTML: the image shows it once the server answers.
    create: pane => createTextShadowRow(pane, writeAndAsk),
    refresh: () => refreshTextShadowRow(),
  },
};

/**
 * `writeBoxEdit`, then asks the server at once: for a value the image
 * shows only from the answered HTML (a font, a shadow).
 */
function writeAndAsk(next: string): boolean {
  const id = getActiveNoteId();
  if (!id || !writeBoxEdit(next)) {
    return false;
  }
  flushPreviewRequest(id);
  return true;
}

/** Builds each Embed row's controls into its pane. */
function createEmbedRows(): void {
  for (const [row, {create}] of Object.entries(EMBED_ROW_PARTS)) {
    const pane = getEmbedPane(row as EmbedRow);
    if (pane) {
      create(pane);
    }
  }
}

/**
 * Right-side button stack, top to bottom: original view (Embed only),
 * touch zones (hold-to-show), ↶ (per-note undo) and Aa.
 *
 * Aa also follows the textarea's selection (`selectionchange`): it
 * flips its enable state and keeps the style panel's active-tag
 * highlights current. That page-wide listener is bound and unbound by
 * show/hide (Phase 5-h Task 5.31), so it doesn't run while the popover
 * is closed.
 */
function createSideStack(): HTMLElement {
  const sideStack = document.createElement('div');
  sideStack.id = 'dmna-popover-side-stack';
  sideStack.appendChild(createOriginalButton());
  sideStack.appendChild(createZoneButton());
  sideStack.appendChild(createUndoButton());
  sideStack.appendChild(createStyleToggle());
  return sideStack;
}

/**
 * Embed view only (D17): shows the image under the selected note in
 * place of its preview, to read the text a cover hides. The opposite
 * of Edit's 👁 Preview, hence its own icon.
 */
function createOriginalButton(): HTMLButtonElement {
  const origBtn = document.createElement('button');
  origBtn.type = 'button';
  origBtn.id = 'dmna-popover-orig';
  origBtn.className = 'dmna-popover-side-btn';
  origBtn.appendChild(createOriginalIcon());
  origBtn.setAttribute('aria-label', 'Show original');
  origBtn.setAttribute('aria-pressed', 'false');
  origBtn.title = 'Show the image under this note';
  // Like Aa: the textarea keeps its focus, so looking at the original
  // while typing doesn't drop the keyboard.
  origBtn.addEventListener('mousedown', e => e.preventDefault());
  origBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    setOriginalShown(origBtn.getAttribute('aria-pressed') !== 'true');
  });
  popoverOriginalToggleElement = origBtn;
  return origBtn;
}

/**
 * Hold-to-show touch-zone debug button. Press-and-hold mirrors the
 * v2.6 affordance (matches user muscle memory for "where do those
 * invisible corner zones really extend?"). Pointer-capture ensures the
 * up event lands on the button even if the user drags off it during
 * the hold.
 */
function createZoneButton(): HTMLButtonElement {
  const eyeBtn = document.createElement('button');
  eyeBtn.type = 'button';
  eyeBtn.id = 'dmna-popover-eye';
  eyeBtn.className = 'dmna-popover-side-btn';
  eyeBtn.appendChild(createZoneIcon());
  eyeBtn.setAttribute('aria-label', 'Show touch zones (press and hold)');
  eyeBtn.title = 'Show touch zones (hold)';
  eyeBtn.addEventListener('pointerdown', e => {
    if (eyeBtn.disabled) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    try {
      eyeBtn.setPointerCapture(e.pointerId);
    } catch (_err) {
      // Non-capturing fallback — debug zones still toggle correctly
      // via the document-level pointerup below.
    }
    document.body.classList.add('dmna-show-debug-zones');
    eyeBtn.classList.add('is-pressed');
  });
  const releaseEye = (e: PointerEvent): void => {
    document.body.classList.remove('dmna-show-debug-zones');
    eyeBtn.classList.remove('is-pressed');
    try {
      eyeBtn.releasePointerCapture(e.pointerId);
    } catch (_err) {
      // Already released.
    }
  };
  eyeBtn.addEventListener('pointerup', releaseEye);
  eyeBtn.addEventListener('pointercancel', releaseEye);
  return eyeBtn;
}

/**
 * ↶ per-note undo (Wave 3.5). Pops the most recent actionLog entry for
 * the active note and reverses it.
 */
function createUndoButton(): HTMLButtonElement {
  const undoBtn = document.createElement('button');
  undoBtn.type = 'button';
  undoBtn.id = 'dmna-popover-undo';
  undoBtn.className = 'dmna-popover-side-btn';
  undoBtn.appendChild(createUndoIcon());
  undoBtn.setAttribute('aria-label', 'Undo last change to this note');
  undoBtn.title = 'Undo last change';
  undoBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    const activeId = getActiveNoteId();
    if (activeId) {
      popoverUndo(activeId);
    }
  });
  return undoBtn;
}

/**
 * Aa style-popover toggle (Phase 4, v4.2). Opens / closes the sibling
 * sub-popover that hosts the markup buttons. Disabled by default —
 * only enables when the textarea has a non-collapsed selection, since
 * the wrap behavior needs something to wrap.
 */
function createStyleToggle(): HTMLButtonElement {
  const styleBtn = document.createElement('button');
  styleBtn.type = 'button';
  styleBtn.id = 'dmna-popover-style-toggle';
  styleBtn.className = 'dmna-popover-side-btn';
  styleBtn.textContent = 'Aa';
  styleBtn.disabled = true;
  styleBtn.setAttribute('aria-label', 'Toggle style markup popover');
  styleBtn.title = STYLE_TITLE;
  // Preserve the textarea's visible selection across the toggle:
  // canceling mousedown's default keeps focus on the textarea instead
  // of shifting it to this button, so the browser doesn't fade the
  // selection highlight (and the user doesn't feel like the block
  // got dropped under them).
  styleBtn.addEventListener('mousedown', e => e.preventDefault());
  const isBlocked = (): boolean => styleBtn.classList.contains('is-blocked');
  // Blocked: press and hold marks the rendered text instead of
  // opening the styles. Capture keeps the release on the button if
  // the finger slides off, as on the touch-zone button. There is no
  // text to mark while Preview covers the textarea.
  const isEmpty = (): boolean => styleBtn.classList.contains('is-empty');
  // The press already said why; the click that ends it stays quiet.
  let saidOnPress = false;
  styleBtn.addEventListener('pointerdown', e => {
    saidOnPress = false;
    // The live selection: `selectionchange` is queued, and a press
    // right after selecting could read the state from before it.
    refreshStyleToggle();
    if (!isBlocked() || isPreviewMode || e.button !== 0) {
      return;
    }
    try {
      styleBtn.setPointerCapture(e.pointerId);
    } catch (_err) {
      // Without capture a release off the button leaves the marks up
      // until the next press or edit.
    }
    showTextHighlight();
    showToast(STYLE_BLOCKED_TOAST, 'info');
    saidOnPress = true;
  });
  styleBtn.addEventListener('pointerup', hideTextHighlight);
  styleBtn.addEventListener('pointercancel', hideTextHighlight);
  styleBtn.addEventListener('lostpointercapture', hideTextHighlight);
  styleBtn.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    const saidAlready = saidOnPress;
    saidOnPress = false;
    refreshStyleToggle();
    if (isEmpty() || isBlocked()) {
      if (isPreviewMode) {
        return;
      }
      if (isEmpty()) {
        showToast(STYLE_EMPTY_TOAST, 'info');
      } else if (!saidAlready) {
        // No press came first (keyboard): flash the marks, say it now.
        showTextHighlight();
        hideTextHighlight();
        showToast(STYLE_BLOCKED_TOAST, 'info');
      }
      return;
    }
    // Tags hanging off the ends of the selection are left out (v6.0.1).
    snapToStylableSelection();
    toggleStylePopover();
  });
  popoverStyleToggleElement = styleBtn;
  return styleBtn;
}

/**
 * Commit / Cancel / Delete / History, as text buttons styled like
 * Danbooru's own note dialog buttons (v5.1). "Commit", not "Save": it
 * sets a local checkpoint; nothing reaches the server until ✓ Confirm.
 */
function createActionButtons(): HTMLElement {
  const buttons = document.createElement('div');
  buttons.id = 'dmna-popover-buttons';
  const actions: Array<{
    action: 'confirm' | 'cancel' | 'delete' | 'history';
    label: string;
    title: string;
  }> = [
    {action: 'confirm', label: 'Commit', title: COMMIT_TITLE},
    {action: 'cancel', label: 'Cancel', title: 'Discard uncommitted edits'},
    {action: 'delete', label: 'Delete', title: 'Delete this note'},
    {action: 'history', label: 'History', title: 'Open the version history'},
  ];
  actions.forEach(({action, label, title}) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dmna-popover-btn';
    b.dataset.action = action;
    b.setAttribute('aria-label', label);
    b.title = title;
    b.textContent = label;
    b.addEventListener('click', e => {
      e.preventDefault();
      e.stopPropagation();
      handlePopoverAction(action);
    });
    buttons.appendChild(b);
  });
  return buttons;
}

/**
 * Footer credit line — small muted "{NAME} v{VERSION}" at the
 * bottom-right. Out of the typing/action flow but visible enough for
 * "which version is this?" troubleshooting.
 */
function createCredit(): HTMLElement {
  const credit = document.createElement('div');
  credit.className = 'dmna-popover-credit';
  credit.textContent = `${SCRIPT_NAME} v${SCRIPT_VERSION}`;
  popoverCreditElement = credit;
  return credit;
}

/**
 * Shows the popover bound to the given note. Replaces the input
 * value with the note's current text. Idempotent — calling it on
 * the same note re-positions but won't blow away unsaved typing
 * (the input is only overwritten on note swap).
 */
export function showPopover(noteId: NoteId): void {
  createPopover();
  const note = notes.get(noteId);
  if (!note || !popoverElement || !popoverInputElement) {
    return;
  }
  applyPopoverView();
  const newNote = popoverInputElement.dataset.boundNoteId !== noteId;
  if (newNote) {
    // The original view belongs to the note it was turned on for.
    setOriginalShown(false);
    refocusOnTextRow = false;
    popoverInputElement.value = note.current.text || '';
    popoverInputElement.dataset.boundNoteId = noteId;
    updateCharCount();
    // Note swap (or first show) drops any leftover Preview mode from
    // the previous note. v4.2 Phase 3.
    resetPreviewMode();
    // Same swap also closes the style sub-popover (v4.2 Phase 4
    // D9) — its position math is keyed to the previous active note.
    hideStylePopover();
    clearTextHighlight();
    refreshStyleToggle();
    // A new cover opens on its box (TASK 3.2): the original under it
    // can still be seen before the text is written.
    if (isEmbedLook() && isUntouchedCover(note)) {
      selectEmbedTab('box');
    }
    refreshEmbedRows(true);
  }
  updatePopoverForActiveNote();
  // Pre-position BEFORE reveal. If we add `.show` first the popover
  // renders at its previous transform (or at (0, 0) on first show)
  // for one frame before updatePopoverPosition runs, producing a
  // visible flicker / jump to the box anchor. Setting transform
  // while still display:none means the inline style is in place by
  // the time the show class flips display to block.
  updatePopoverPosition();
  updateActiveHandleScales();
  popoverElement.classList.add('show');
  // Hide the floating button while the popover is up so it can't be
  // tapped open and trigger ✓ Confirm prematurely. CSS in STYLES
  // does the actual hide.
  document.body.classList.add('dmna-note-popover-open');
  document.addEventListener('selectionchange', selectionChangeHandler);
  refreshTagDim();
  if (isEmbedLook()) {
    fitEmbedTabs();
  }
  if (newNote && isTextareaShown()) {
    scrollToNoteText();
    // After the press that opened the note: its mousedown would take
    // the focus back.
    const id = getActiveNoteId();
    requestAnimationFrame(() => {
      if (id !== null && getActiveNoteId() === id) {
        caretToNoteTextWithMouse();
      }
    });
  }
}

/** Hides the popover without destroying it. */
export function hidePopover(): void {
  if (popoverElement) {
    popoverElement.classList.remove('show');
  }
  hideTagDim();
  if (popoverInputElement) {
    delete popoverInputElement.dataset.boundNoteId;
  }
  document.body.classList.remove('dmna-note-popover-open');
  document.removeEventListener('selectionchange', selectionChangeHandler);
  clearTextHighlight();
  endColorPick();
  closeGradientPad();
  setOriginalShown(false);
  clearOrderPick();
  clearPresetModes();
  // A slider let go after this writes nothing (it checks the note it
  // began for); its preview override goes now.
  cancelCornersMove();
  cancelRotateMove();
  cancelTextSizeMove();
  cancelTextSoftenMove();
  cancelBoxEdgeMove();
  refocusOnTextRow = false;
  // Preview mode is per-session-of-this-popover; close drops it so a
  // future open starts in Edit mode (v4.2 Phase 3).
  resetPreviewMode();
  // Style sub-popover follows the note popover's lifecycle — it has
  // no meaning without a note popover to attach to (v4.2 Phase 4 D9).
  hideStylePopover();
}

/**
 * Reflects the active note's `isDeleted` and `isServerNote` state
 * onto the popover's controls.
 *
 * - Soft-deleted note: textarea, Commit / Cancel / Delete and the
 *   touch-zone button disabled. ↶ is highlighted as the only live action. Re-enabled when popoverUndo
 *   restores the note (`isDeleted` flips back to false).
 * - History 📜 (Phase 2, v4.2): disable mirrors `!isServerNote`, not
 *   `isDeleted` — viewing the version history of a server note still
 *   makes sense after deletion (Q to user 2026-05-13), and a temp
 *   note has no server-side history to point at.
 */
export function updatePopoverForActiveNote(): void {
  if (!popoverElement || !popoverInputElement) {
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
  const isDeleted = !!note.isDeleted;
  popoverInputElement.disabled = isDeleted;
  popoverElement.querySelectorAll('.dmna-popover-btn').forEach(b => {
    const btn = b as HTMLButtonElement;
    btn.disabled =
      btn.dataset.action === 'history' ? !note.isServerNote : isDeleted;
  });
  const eyeBtn = popoverElement.querySelector('#dmna-popover-eye');
  if (eyeBtn instanceof HTMLButtonElement) {
    eyeBtn.disabled = isDeleted;
  }
  refreshStyleToggle();
  refreshCommitButton();
  refreshEmbedRows(false);
  const undoBtn = popoverElement.querySelector('#dmna-popover-undo');
  if (undoBtn) {
    undoBtn.classList.toggle('is-highlighted', isDeleted);
  }
}

/**
 * Re-projects the active box's image-space rect to display space and
 * pins the popover under it. Counter-scales the popover so its
 * visual size stays constant under pinch zoom — the same trick the
 * floating button uses, but with anchoring math. Horizontal clamp,
 * narrow-screen shrink and the arrow slide come from
 * `computePopoverPlacement`.
 *
 * No `.show` check: showPopover deliberately calls this BEFORE
 * adding the show class so the transform is in place when the
 * popover first becomes visible (avoiding a flicker from the
 * previous-or-default position). The activeNoteId guard below is
 * the real "should we be running this" check — activeNoteId and
 * popover-shown are kept in sync by setActiveNote.
 */
export function updatePopoverPosition(cachedRect?: DisplayRect): void {
  if (!popoverElement) {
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
  let displayRect = cachedRect ?? null;
  if (!displayRect) {
    const img = document.getElementById('image') as HTMLImageElement | null;
    displayRect = img ? getImageDisplayRect(img) : null;
  }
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

  // Box's visual rect in screen px.
  const boxVisualLeft = (boxRectPage.left - vvPageLeft) * scale;
  const boxVisualTop = (boxRectPage.top - vvPageTop) * scale;
  const boxCenterVisualX = boxVisualLeft + (boxRectPage.width * scale) / 2;
  const boxBottomVisualY = boxVisualTop + boxRectPage.height * scale;

  const {left, fit, arrowLeft} = computePopoverPlacement({
    boxCenterX: boxCenterVisualX,
    visW,
  });
  const popVisualTop = boxBottomVisualY + POPOVER_OFFSET;

  // Convert visual coords back to document coords for the transform.
  const tx = vvPageLeft + left / scale;
  const ty = vvPageTop + popVisualTop / scale;
  popoverElement.style.transform = `translate(${tx}px, ${ty}px) scale(${fit / scale})`;
  if (popoverArrowElement) {
    popoverArrowElement.style.left = `${arrowLeft}px`;
  }
}

/**
 * Sync the popover to the currently active note's state: replace
 * textarea text from `note.current.text` (when the popover is
 * already bound to this note), refresh the disabled flags, and
 * re-position. Caller is expected to have already verified that the
 * triggering note id matches `getActiveNoteId()`.
 *
 * Wires `notes-store.popoverUndo`'s edit/delete/transform branches
 * to the popover via main.ts's `onNoteRenderRequested` subscriber —
 * the v3.1.1 inline `popoverInputElement.value = …` write lived
 * inside notes-store, which the modular split moves to here so
 * state/ doesn't reach into ui DOM refs.
 */
export function refreshActivePopover(): void {
  if (!popoverElement || !popoverInputElement) {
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
  if (popoverInputElement.dataset.boundNoteId === activeId) {
    popoverInputElement.value = note.current.text || '';
    updateCharCount();
    // Setting the value fires no input or selectionchange event.
    clearTextHighlight();
    refreshTagDim();
    onTextareaSelectionChanged();
  }
  updatePopoverForActiveNote();
  updatePopoverPosition();
}

/**
 * Whether `el` is the popover's textarea. Used by
 * `interactions/keyboard.ts` to gate the global Esc handler — text
 * inputs elsewhere on the page should keep their native Esc, but
 * the popover textarea routes Esc to dismiss-active-popover.
 */
export function isPopoverInput(el: Element | null): boolean {
  return el !== null && el === popoverInputElement;
}

/**
 * Restore the popover textarea's value + selection from a `TextSnapshot`
 * captured before a style-popover mutation. Called by main.ts's
 * `onTextUndo` hook subscriber when `popoverUndo` pops a `'text'`
 * entry. No-op when the textarea isn't currently bound to this note
 * (the user moved active selection away before pressing ↶) — the
 * snapshot still pops off the stack in notes-store, which is the
 * deliberate trade-off: the snapshot is per-note, but the textarea
 * only renders the active one, so cross-note text undo would be a
 * confusing UI.
 */
export function applyTextUndoSnapshot(
  noteId: NoteId,
  snapshot: TextSnapshot,
): void {
  if (!popoverInputElement) return;
  if (popoverInputElement.dataset.boundNoteId !== noteId) return;
  popoverInputElement.value = snapshot.text;
  popoverInputElement.focus();
  popoverInputElement.setSelectionRange(
    snapshot.selectionStart,
    snapshot.selectionEnd,
  );
  // On the Box tab, ↶ takes back a box setting, which the image shows
  // without the server: the preview request waits for the pause, as
  // the edit's did, so tapping ↶ a few times asks once.
  writingBoxEdit = isEmbedLook() && getEmbedTab() === 'box';
  try {
    popoverInputElement.dispatchEvent(new Event('input', {bubbles: true}));
  } finally {
    writingBoxEdit = false;
  }
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(
  tag: string,
  attrs: Record<string, string | number>,
): SVGElement {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/**
 * Undo icon: the line runs down the right side, curves over the top and
 * ends in an arrowhead pointing left (9 o'clock). The ↶ glyph rendered
 * small and differed per font.
 */
function createUndoIcon(): SVGElement {
  const svg = svgEl('svg', {
    class: 'dmna-undo-icon',
    viewBox: '0 0 24 24',
    width: 22,
    height: 22,
    'aria-hidden': 'true',
    focusable: 'false',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  svg.appendChild(svgEl('path', {d: 'M4.5 8 H11 A8 8 0 0 1 19 16 V19.5'}));
  svg.appendChild(svgEl('path', {d: 'M8.5 4 L4.5 8 L8.5 12'}));
  return svg;
}

/**
 * Original-view icon: a framed picture (the image itself), as opposed
 * to the eye of Edit's Preview, which shows the note's result. Two
 * drawings, switched by the button's `.is-on` (STYLES): the picture
 * with a note's box over most of it (its left and bottom edges show)
 * while the note is drawn on the image, the picture alone while the
 * image shows through. The picture is in the same place in both, so
 * only the box comes and goes.
 */
function createOriginalIcon(): SVGElement {
  const svg = svgEl('svg', {
    class: 'dmna-orig-icon',
    viewBox: '0 0 24 24',
    width: 22,
    height: 22,
    'aria-hidden': 'true',
    focusable: 'false',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 1.6,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
  });
  const sun = {cx: 8.5, cy: 10, r: 1.5};
  const hills = 'M4 17 L9.5 12.5 L13 15.5 L16 13 L20 16.5';

  const covered = svgEl('g', {class: 'dmna-orig-covered'});
  // What the box leaves of the picture: its left and bottom edges and
  // the foot of the hills. They stop short of the box, so the box needs
  // nothing under it and reads on the idle and the pressed color alike.
  covered.appendChild(
    svgEl('path', {
      d: 'M5.8 5 H5 A2 2 0 0 0 3 7 V17 A2 2 0 0 0 5 19 H19 A2 2 0 0 0 20.8 17.9',
    }),
  );
  covered.appendChild(svgEl('path', {d: 'M4 17 L5.8 15.5'}));
  covered.appendChild(
    svgEl('rect', {
      x: 8,
      y: 1,
      width: 15,
      height: 15,
      rx: 2,
      ry: 2,
      fill: 'currentColor',
      stroke: 'none',
    }),
  );
  svg.appendChild(covered);

  const plain = svgEl('g', {class: 'dmna-orig-plain'});
  plain.appendChild(
    svgEl('rect', {x: 3, y: 5, width: 18, height: 14, rx: 2, ry: 2}),
  );
  plain.appendChild(svgEl('circle', sun));
  plain.appendChild(svgEl('path', {d: hills}));
  svg.appendChild(plain);
  return svg;
}

/**
 * Touch-zone button icon: a dashed box (the note box's zones) with a
 * small eye on its top-right corner. The plain 👁 read as a second "Preview"
 * next to the header toggle (v5.1). Built with DOM calls — innerHTML
 * stays for sanitized note HTML only.
 */
function createZoneIcon(): SVGElement {
  const svg = svgEl('svg', {
    class: 'dmna-zone-icon',
    viewBox: '0 0 24 24',
    width: 22,
    height: 22,
    'aria-hidden': 'true',
    focusable: 'false',
  });
  // The box outline stops short of the corner the eye sits on, so the
  // eye needs no fill and works on both the idle and the pressed color.
  svg.appendChild(
    svgEl('path', {
      d: 'M9.5 7.5 H2.5 V21.5 H16.5 V14',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.6,
      'stroke-dasharray': '2.6 2',
    }),
  );
  svg.appendChild(
    svgEl('path', {
      d: 'M10.5 6.5 Q16.5 0.8 22.5 6.5 Q16.5 12.2 10.5 6.5 Z',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.5,
      'stroke-linejoin': 'round',
    }),
  );
  svg.appendChild(
    svgEl('circle', {cx: 16.5, cy: 6.5, r: 2.1, fill: 'currentColor'}),
  );
  return svg;
}

/** Refreshes the header's "length / limit" label from the textarea. */
function updateCharCount(): void {
  if (!popoverCountElement || !popoverInputElement) {
    return;
  }
  const length = serverNoteBodyLength(popoverInputElement.value);
  popoverCountElement.textContent = `${length} / ${NOTE_BODY_MAX_LENGTH}`;
  popoverCountElement.classList.toggle(
    'is-over',
    length > NOTE_BODY_MAX_LENGTH,
  );
  refreshCommitButton();
}

const COMMIT_TITLE = 'Commit this note locally (sent on ✓ Confirm)';
const COMMIT_OVER_TITLE = `Over Danbooru's ${NOTE_BODY_MAX_LENGTH}-character limit — shorten the note to commit`;

function isBodyOverLimit(): boolean {
  return (
    !!popoverInputElement &&
    serverNoteBodyLength(popoverInputElement.value) > NOTE_BODY_MAX_LENGTH
  );
}

/**
 * Commit is off for a soft-deleted note and while the body is over the
 * server's limit: Danbooru rejects such a note whole, so letting it be
 * committed only moves the failure to Confirm.
 */
function refreshCommitButton(): void {
  const btn = popoverElement?.querySelector<HTMLButtonElement>(
    '.dmna-popover-btn[data-action="confirm"]',
  );
  if (!btn) {
    return;
  }
  const activeId = getActiveNoteId();
  const over = isBodyOverLimit();
  btn.disabled = over || !!(activeId && notes.get(activeId)?.isDeleted);
  btn.title = over ? COMMIT_OVER_TITLE : COMMIT_TITLE;
}

/**
 * Toggles the popover's drag-in-progress dim. Called by
 * `interactions/drag-resize` from onInteractionMove's first-movement
 * branch (set to true) and from onInteractionEnd (set to false).
 *
 * Lives here, not interactions, so popoverElement stays
 * module-private to ui/popover.
 */
export function setPopoverInteracting(interacting: boolean): void {
  if (popoverElement) {
    popoverElement.style.opacity = interacting ? '0.25' : '';
  }
}

/**
 * Focuses the popover textarea iff the active-note still matches the
 * caller's expected id. Used by `interactions/image-pointer.
 * spawnDefaultBoxAtClient` to autofocus right after spawn — the
 * `expectedId` guard handles the unlikely case where the user
 * dismissed the popover within the same frame.
 */
export function focusActiveNoteInput(expectedId: NoteId): void {
  if (
    popoverInputElement &&
    getActiveNoteId() === expectedId &&
    isTextareaShown()
  ) {
    popoverInputElement.focus();
  }
}

// ---------------------------------------------------------------------------
// Embed view
// ---------------------------------------------------------------------------

function isEmbedLook(): boolean {
  return !!popoverElement?.classList.contains('is-embed');
}

/** False in the Embed view while a row other than the text is open. */
function isTextareaShown(): boolean {
  return !isEmbedLook() || getEmbedRow() === TEXTAREA_ROW;
}

/**
 * Gives the popover the look of the current view. In the Embed view
 * "view help" and the body length sit at the left of the credit line
 * (the tab header has no room to spare: the row names fill it); in the
 * Edit view both are back in the header, in their v5.3.2 order.
 */
function applyPopoverView(): void {
  const root = popoverElement;
  const count = popoverCountElement;
  const help = popoverHelpLinkElement;
  if (
    !root ||
    !count ||
    !help ||
    !popoverHeaderElement ||
    !popoverEmbedHeaderElement ||
    !popoverCreditElement
  ) {
    return;
  }
  const embed = getView() === 'embed';
  if (root.classList.contains('is-embed') === embed) {
    return;
  }
  root.classList.toggle('is-embed', embed);
  if (embed) {
    popoverCreditElement.prepend(help, count);
  } else {
    popoverHeaderElement.append(count, help);
  }
  // The textarea is another size in the other view: the dim follows.
  refreshTagDim();
}

/**
 * The textarea just came up (a note opened, or the Embed text row):
 * the line the note's text starts on is the first one shown. A note's
 * text often begins with a long box settings or style tag, and the
 * textarea shows four or five lines (both views since v6.1, Task 7.8).
 */
function scrollToNoteText(): void {
  const input = popoverInputElement;
  if (!input || !isTextareaShown()) {
    return;
  }
  const top = firstTextLineTop();
  if (top !== null) {
    input.scrollTop = top;
  }
}

/**
 * The tag dim (`ui/text-highlight`) follows the textarea's text while
 * the popover is up and not in Preview, in both views (the Edit view
 * since v6.1, Task 7.8); CSS shows it only where the textarea is.
 */
function refreshTagDim(): void {
  if (popoverElement?.classList.contains('show') && !isPreviewMode) {
    showTagDim();
  } else {
    hideTagDim();
  }
}

/**
 * With a mouse, the textarea comes up ready to write at the note's
 * text: focus, and the caret before its first character (the Edit view
 * too since v6.1, Task 7.8). Not on a touch screen, where focus puts
 * the keyboard up over a note that may only be read.
 */
function caretToNoteTextWithMouse(): void {
  const input = popoverInputElement;
  if (
    !input ||
    input.disabled ||
    isPreviewMode ||
    !isTextareaShown() ||
    !popoverElement?.classList.contains('show') ||
    !window.matchMedia?.(FINE_POINTER_QUERY).matches
  ) {
    return;
  }
  const at = firstTextOffset(input.value);
  if (at === null) {
    return;
  }
  input.focus({preventScroll: true});
  input.setSelectionRange(at, at);
  scrollToNoteText();
}

/**
 * Another tab or row was opened (`ui/popover-tabs`). A row without the
 * textarea takes the focus off it, which puts the keyboard down; back
 * on the text row the focus returns if it was there. The Box tab has
 * no Aa, so the style popover closes with it.
 */
function onEmbedTabChanged(): void {
  const input = popoverInputElement;
  if (!input) {
    return;
  }
  // A field of the row just closed (the Color row's HEX) is hidden now:
  // it lets the focus go, which applies what it holds.
  const focused = document.activeElement;
  if (
    focused instanceof HTMLInputElement &&
    popoverElement?.contains(focused)
  ) {
    focused.blur();
  }
  if (getEmbedRow() === TEXTAREA_ROW) {
    // A note with nothing to read yet opens ready to write.
    const write = isEmbedLook() && !input.disabled && !hasNoteText(input.value);
    const refocus = refocusOnTextRow && isEmbedLook();
    if (refocus || write) {
      input.focus();
    }
    if (write) {
      const at = blankNoteCaret(input.value) ?? 0;
      input.setSelectionRange(at, at);
    }
    refocusOnTextRow = false;
    // Back in the row it left: the caret stays where it was.
    refreshTagDim();
    scrollToNoteText();
    if (!refocus && !write) {
      caretToNoteTextWithMouse();
    }
  } else {
    if (document.activeElement === input) {
      refocusOnTextRow = true;
      input.blur();
    }
    clearTextHighlight();
  }
  if (getEmbedTab() === 'box') {
    hideStylePopover();
  }
  if (isEmbedLook()) {
    fitEmbedTabs();
    // These rows read layout or build lists only while shown.
    refreshEmbedRows(false);
  }
}

/**
 * After a drag or resize of the active note: the rows that read its
 * rectangle — whether the Order tab is on, the Order list, the Corners
 * drawing — catch up. Nothing else refreshes them, since the text
 * didn't change.
 */
export function refreshEmbedRowsAfterGesture(): void {
  if (
    popoverInputElement &&
    popoverInputElement.dataset.boundNoteId === getActiveNoteId()
  ) {
    refreshEmbedRows(false);
  }
}

/**
 * Brings the Box and Text rows' controls up to the active note's text
 * (Embed view only). `noteChanged`: another note was bound.
 */
function refreshEmbedRows(noteChanged: boolean): void {
  if (isEmbedLook()) {
    for (const {refresh} of Object.values(EMBED_ROW_PARTS)) {
      refresh(noteChanged);
    }
  }
}

/**
 * A Box-tab control's edit: replaces the textarea's text as one ↶
 * step, the selection kept on the characters it was on. The image shows box settings
 * without the server (`embed-preview`), so the preview request waits
 * for the usual pause instead of going out at once. Returns whether
 * the text changed.
 */
function writeBoxEdit(next: string): boolean {
  return writeBoxEdits(next, new Map());
}

/**
 * `writeBoxEdit` that also rewrites other notes' texts (the Order
 * row's levels), in the same ↶ step. The textarea gets `next` even
 * when only other notes change, so the rows refresh. `moveTo` also
 * moves the note there in that step (a rotation kept in bounds).
 */
function writeBoxEdits(
  next: string,
  others: ReadonlyMap<NoteId, (text: string) => string>,
  moveTo?: {x: number; y: number},
): boolean {
  const input = popoverInputElement;
  const id = getActiveNoteId();
  if (
    !input ||
    !id ||
    input.dataset.boundNoteId !== id ||
    input.disabled ||
    (next === input.value && others.size === 0)
  ) {
    return false;
  }
  // A control that would take the note past the limit is refused:
  // the server rejects such a note whole. One that shortens it, or
  // keeps it as long, still goes in (Clear on a note over the limit).
  const nextLength = serverNoteBodyLength(next);
  if (
    nextLength > NOTE_BODY_MAX_LENGTH &&
    nextLength > serverNoteBodyLength(input.value)
  ) {
    showToast(MSG_BOX_EDIT_TOO_LONG, 'warning');
    return false;
  }
  const changed = rewriteNoteTexts(others);
  if (next === input.value && changed.length === 0) {
    return false;
  }
  const {selectionStart, selectionEnd} = input;
  const note = notes.get(id);
  const moving =
    moveTo &&
    note &&
    (moveTo.x !== note.current.x || moveTo.y !== note.current.y)
      ? note
      : null;
  pushTextAction(
    id,
    {text: input.value, selectionStart, selectionEnd},
    changed,
    moving ? {x: moving.current.x, y: moving.current.y} : undefined,
  );
  if (moving && moveTo) {
    moving.current.x = moveTo.x;
    moving.current.y = moveTo.y;
    renderNoteBox(id);
    updatePopoverPosition();
  }
  rememberCoverRadius(input.value, next);
  const textChanged = next !== input.value;
  const before = input.value;
  input.value = next;
  input.setSelectionRange(
    ...mapSelectionThroughEdit(before, next, selectionStart, selectionEnd),
  );
  writingBoxEdit = true;
  try {
    input.dispatchEvent(new Event('input', {bubbles: true}));
  } finally {
    writingBoxEdit = false;
  }
  if (textChanged) {
    rememberRecentLook(next);
  }
  return true;
}

/**
 * In the Embed view the text of a note without any goes before its box
 * settings element (TASK 3.2: 79% of live notes with both have it in
 * that order), so a collapsed caret there moves to the start — inside
 * the empty `div` there that gives it the page's text color, when the
 * box has the page's background (v6.5, `blankNoteCaret`). A selection
 * is left alone: it is how the element is edited by hand.
 */
function caretBeforeBoxSettings(input: HTMLTextAreaElement): void {
  if (
    !isEmbedLook() ||
    input.selectionStart !== input.selectionEnd ||
    hasNoteText(input.value)
  ) {
    return;
  }
  const at = blankNoteCaret(input.value) ?? 0;
  if (input.selectionStart !== at) {
    input.setSelectionRange(at, at);
  }
}

/**
 * A Box-tab edit that changed the corners sets those a new cover takes
 * (D6). One that left them as they were sets nothing.
 */
function rememberCoverRadius(before: string, after: string): void {
  const was = readBoxLook(before).borderRadius;
  const now = readBoxLook(after).borderRadius;
  if (now !== undefined && now !== was) {
    setCoverRadius(now);
  }
}

/**
 * The original-view toggle: on, the selected note's preview is not
 * drawn and the image shows through its outline.
 */
function setOriginalShown(on: boolean): void {
  const btn = popoverOriginalToggleElement;
  if (!btn) {
    return;
  }
  if (on === (btn.getAttribute('aria-pressed') === 'true')) {
    return;
  }
  btn.setAttribute('aria-pressed', String(on));
  btn.classList.toggle('is-on', on);
  btn.setAttribute('aria-label', on ? 'Show the note' : 'Show original');
  btn.title = on ? 'Show the note again' : 'Show the image under this note';
  setPreviewOriginal(on ? getActiveNoteId() : null);
}

/**
 * "Tap outside the popover" dismiss path. Routes to either a hard
 * delete (fresh-new note: cancel creation) or a state revert
 * (✔'d / server note: cancel uncommitted edits, like the ✖ button).
 * A fresh cover is the exception: once changed it is kept as a
 * checkpoint (`settleFreshCover`, TASK 3.2).
 *
 * "Fresh new" = `!isServerNote && !everConfirmed`. The earlier
 * version inferred this from `confirmedState === initialState`, but
 * that mis-classified the case "user ✔'d an empty box without
 * changes" as fresh-new (since the two states were still equal
 * post-confirm) and hard-deleted the box on the next outside-tap.
 * The explicit `everConfirmed` flag is the source of truth — set by
 * popoverConfirm and untouched elsewhere.
 *
 * Used by `interactions/image-pointer.handleImageClick` (Task 1.13)
 * when an image click lands while a popover is open: instead of
 * spawning a second box, the click dismisses the active popover.
 * The user has to dismiss first, then tap again to create another
 * note — matching v2.6's "tap empty image cancels" UX.
 */
/**
 * An outside tap (v6.0.1): closes the popover keeping the note's edits
 * (`keepActiveNoteEdits`). Kept in the Embed view, the note's look is
 * the Recent preset, as after ✔.
 */
export function keepActivePopover(): void {
  const activeId = getActiveNoteId();
  const note = activeId === null ? undefined : notes.get(activeId);
  const text = note?.current.text;
  const embed = isEmbedLook();
  if (keepActiveNoteEdits() && embed && text !== undefined) {
    rememberRecentLook(text);
  }
}

export function dismissActivePopover(): void {
  const activeId = getActiveNoteId();
  if (activeId === null) {
    return;
  }
  const note = notes.get(activeId);
  if (!note) {
    setActiveNote(null);
    return;
  }
  const isFreshNew = !note.isServerNote && !note.everConfirmed;
  if (isFreshNew && isCover(note)) {
    settleFreshCover(activeId);
  } else if (isFreshNew) {
    discardFreshNote(activeId);
  } else {
    note.current = {...note.confirmedState};
    // Same revert semantics as popoverCancel — strip 'text' snapshots
    // so a later ↶ doesn't resurrect the canceled markup (Phase 5-h
    // Task 5.22).
    clearTextActionsForNote(activeId);
    renderNoteBox(activeId);
    setActiveNote(null);
  }
}

// ---------------------------------------------------------------------------
// Private dispatchers
// ---------------------------------------------------------------------------

/**
 * Routes the popover's three action buttons (and the textarea's
 * Ctrl/Cmd+Enter shortcut) to their handlers. Internal — only the
 * createPopover wiring invokes it.
 */
/**
 * Toggles the popover between Edit (textarea) and Preview (sanitized
 * HTML) modes. Edit → Preview is async — awaits `apiPreviewNote` and
 * shows a brief "…" loading affordance on the toggle button; failure
 * surfaces a toast and leaves the popover in Edit mode untouched.
 * Preview → Edit is synchronous (no server round-trip needed).
 *
 * `previewRequestId` is the cancel token: a `resetPreviewMode` call
 * (note swap, popover close) bumps it so a late-arriving response
 * doesn't slam stale HTML into a now-Edit-mode preview slot.
 */
async function handleModeToggle(): Promise<void> {
  if (
    !popoverPreviewElement ||
    !popoverInputElement ||
    !popoverModeToggleElement
  ) {
    return;
  }
  if (isPreviewMode) {
    enterEditMode();
    return;
  }
  const myReq = ++previewRequestId;
  popoverModeToggleElement.disabled = true;
  popoverModeToggleElement.textContent = '…';
  try {
    const activeId = getActiveNoteId();
    const note = activeId ? notes.get(activeId) : undefined;
    if (!note) {
      throw new Error('No active note to preview');
    }
    const res = await apiPreviewNote({
      ...note.current,
      text: popoverInputElement.value,
    });
    if (myReq !== previewRequestId) {
      return;
    }
    // Defensive sink-side gate even though apiPreviewNote already
    // throws on a malformed response — one of the two `innerHTML`
    // writes (the other is the Embed preview), so any future
    // regression that bypasses the api-layer check still fails closed
    // here (Phase 5-h Task 5.25).
    if (typeof res.sanitized_body !== 'string') {
      throw new Error('Malformed preview response');
    }
    popoverPreviewElement.innerHTML = res.sanitized_body;
    clearTextHighlight();
    hideTagDim();
    popoverInputElement.style.display = 'none';
    popoverPreviewElement.style.display = 'block';
    isPreviewMode = true;
    popoverModeToggleElement.textContent = '✎ Edit';
    // Disable every control in the style sub-popover — markup edits
    // are meaningless while the user is viewing the rendered preview.
    refreshStylePopoverState();
  } catch (err) {
    if (myReq === previewRequestId) {
      const reason = err instanceof ApiError ? err.detail : '';
      showToast(
        reason ? `⚠️ Preview failed — ${reason}` : '⚠️ Preview failed',
        'error',
        err,
      );
      popoverModeToggleElement.textContent = '👁 Preview';
    }
  } finally {
    if (myReq === previewRequestId) {
      popoverModeToggleElement.disabled = false;
    }
  }
}

function enterEditMode(): void {
  if (
    !popoverPreviewElement ||
    !popoverInputElement ||
    !popoverModeToggleElement
  ) {
    return;
  }
  popoverPreviewElement.style.display = 'none';
  popoverInputElement.style.display = '';
  popoverPreviewElement.innerHTML = '';
  popoverModeToggleElement.textContent = '👁 Preview';
  popoverModeToggleElement.disabled = false;
  isPreviewMode = false;
  // Re-enable the style sub-popover's controls now that we're back
  // on the editable textarea.
  refreshStylePopoverState();
  refreshTagDim();
}

/**
 * Resets the popover to Edit mode and invalidates any in-flight
 * `apiPreviewNote` call. Used by `hidePopover` and by `showPopover`
 * on note swap so a fresh popover entry never inherits the previous
 * note's preview state.
 */
function resetPreviewMode(): void {
  previewRequestId++;
  enterEditMode();
}

function handlePopoverAction(
  action: 'confirm' | 'cancel' | 'delete' | 'history',
): void {
  const activeId = getActiveNoteId();
  if (!activeId) {
    return;
  }
  if (action === 'confirm') {
    // Ctrl/Cmd+Enter reaches here without the (disabled) button.
    if (isBodyOverLimit()) {
      return;
    }
    const note = notes.get(activeId);
    if (isEmbedLook() && note && !note.isDeleted) {
      rememberRecentLook(note.current.text);
    }
    popoverConfirm(activeId);
  } else if (action === 'cancel') {
    popoverCancel(activeId);
  } else if (action === 'delete') {
    popoverDelete(activeId);
  } else if (action === 'history') {
    // The button is disabled for temp notes (see
    // `updatePopoverForActiveNote`); the guard here is defensive in
    // case the click somehow lands. ServerNoteId is the same string
    // as the numeric note id Danbooru's URL expects.
    if (isServerNoteId(activeId)) {
      window.open(
        `https://danbooru.donmai.us/note_versions?search[note_id]=${activeId}`,
        '_blank',
      );
    }
  }
}
