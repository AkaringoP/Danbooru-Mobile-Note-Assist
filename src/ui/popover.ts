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
 * controls where the textarea is (`ui/popover-embed` builds and
 * refreshes them and writes their edits). `applyPopoverView` switches
 * between the two looks when the popover opens; the view can't change
 * while it is open (switching views clears the selection).
 *
 * Preview (`ui/popover-preview`) and the side buttons' icons
 * (`ui/popover-icons`) are modules of their own (Task 7.31).
 * So are the side buttons (`ui/popover-side-stack`, with Aa) and the
 * action row (`ui/popover-actions`, Commit / Cancel / Delete /
 * History; Task 7.45).
 */

import {NoteId, TextSnapshot} from '../types';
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
import {hasNoteText} from '../utils/box-look';
import {blankNoteCaret} from '../utils/note-box-attrs';
import {serverNoteBodyLength} from '../utils/note-body';
import {firstTextOffset} from '../utils/note-markup';
import {computePopoverPlacement} from '../utils/popover-placement';
import {getOriginalWidth} from '../state/image-state';
import {getView} from '../state/post-embed';
import {
  clearTextActionsForNote,
  getActiveNoteId,
  discardFreshNote,
  isCover,
  isUntouchedCover,
  keepActiveNoteEdits,
  notes,
  setActiveNote,
  settleFreshCover,
} from '../state/notes-store';
import {rememberRecentLook} from './embed-presets';
import {flushPreviewRequest} from './embed-preview';
import {
  TEXTAREA_ROW,
  createEmbedTabs,
  fitEmbedTabs,
  getEmbedRow,
  getEmbedTab,
  selectEmbedTab,
} from './popover-tabs';
import {
  renderNoteBox,
  updateActiveHandleScales,
  updateNoteVisuals,
} from './note-box';
import {hideStylePopover, refreshStylePopoverState} from './style-popover';
import {
  clearTextHighlight,
  createTagDim,
  createTextHighlight,
  firstTextLineTop,
  hideTagDim,
  showTagDim,
} from './text-highlight';
import {
  caretBeforeBoxSettings,
  closeEmbedRows,
  createEmbedRows,
  dispatchTextInput,
  isEmbedLook,
  isWritingBoxEdit,
  refreshEmbedRows,
  setOriginalShown,
} from './popover-embed';
import {
  createActionButtons,
  handlePopoverAction,
  refreshActionButtons,
  refreshCommitButton,
} from './popover-actions';
import {
  createSideStack,
  onTextareaSelectionChanged,
  refreshSideButtons,
  refreshStyleToggle,
  watchTextareaSelection,
} from './popover-side-stack';
import {
  createPreviewParts,
  getIsPreviewMode,
  resetPreviewMode,
} from './popover-preview';

// ---------------------------------------------------------------------------
// Module-private state
// ---------------------------------------------------------------------------

let popoverElement: HTMLElement | null = null;
let popoverInputElement: HTMLTextAreaElement | null = null;
// Slides along the top edge so it keeps pointing at the box when the
// popover is clamped against a viewport edge (v5.1).
let popoverArrowElement: HTMLElement | null = null;

let popoverCountElement: HTMLElement | null = null;

// Embed view (v6.0). The count and the help link move between the two
// headers and the credit line with the view, so there is one of each.
let popoverHeaderElement: HTMLElement | null = null;
let popoverEmbedHeaderElement: HTMLElement | null = null;
let popoverHelpLinkElement: HTMLElement | null = null;
let popoverCreditElement: HTMLElement | null = null;
/** The textarea had the focus when a tab without it was opened. */
let refocusOnTextRow = false;
/**
 * Public ref to the textarea so the style sub-popover can read the
 * current selection / mutate value when applying wrap or unwrap.
 * Same-layer (ui ↔ ui) sibling access; the pair is small enough that
 * a hook bag would be ceremony.
 */
export function getPopoverInputElement(): HTMLTextAreaElement | null {
  return popoverInputElement;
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

  const input = createTextarea();
  const preview = createPreviewParts(input, onPreviewModeChanged);
  root.appendChild(createHeader(preview.toggle));

  // Embed view: tabs in place of the header above, and a pane per row
  // in the textarea's grid cell (added to the input row below).
  const embedTabs = createEmbedTabs(root, onEmbedTabChanged);
  root.appendChild(embedTabs.header);
  popoverEmbedHeaderElement = embedTabs.header;

  const inputRow = document.createElement('div');
  inputRow.id = 'dmna-popover-input-row';
  inputRow.appendChild(input);
  inputRow.appendChild(createTextHighlight(input));
  inputRow.appendChild(createTagDim());
  inputRow.appendChild(preview.preview);
  for (const pane of embedTabs.panes) {
    inputRow.appendChild(pane);
  }
  createEmbedRows(root, input, () => updatePopoverPosition());
  inputRow.appendChild(createSideStack(input));
  root.appendChild(inputRow);

  root.appendChild(createActionButtons(input));
  root.appendChild(createCredit());

  document.body.appendChild(root);

  popoverElement = root;
  popoverInputElement = input;
}

/** Preview opened or closed: the style panel and the tag dim follow. */
function onPreviewModeChanged(): void {
  refreshStylePopoverState();
  refreshTagDim();
}

/**
 * Header row (Phase 3, v4.2) — hosts the Preview/Edit mode toggle on
 * the left and a "view help" wiki link on the right, mirroring
 * Danbooru's own Editing-note dialog header.
 */
function createHeader(modeToggle: HTMLButtonElement): HTMLElement {
  const header = document.createElement('div');
  header.id = 'dmna-popover-header';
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
      if (!e.isTrusted && !isWritingBoxEdit()) {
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
  watchTextareaSelection(true);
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
  watchTextareaSelection(false);
  clearTextHighlight();
  closeEmbedRows();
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
  refreshActionButtons(isDeleted, note.isServerNote);
  refreshSideButtons(isDeleted);
  refreshStyleToggle();
  refreshCommitButton();
  refreshEmbedRows(false);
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
  dispatchTextInput(isEmbedLook() && getEmbedTab() === 'box');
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
  if (popoverElement?.classList.contains('show') && !getIsPreviewMode()) {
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
    getIsPreviewMode() ||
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
