/**
 * The note popover's side buttons (Layer 3 — ui; Task 7.45, split out
 * of `ui/popover`): the original view (Embed only, built by
 * `popover-embed`), the touch zones, ↶ and Aa, top to bottom.
 *
 * Aa follows the textarea's selection: empty, stylable or blocked
 * (`utils/note-markup.stylableRange`). The page-wide `selectionchange`
 * listener that keeps it current is on only while the popover is
 * (`watchTextareaSelection`).
 */

import {stylableRange} from '../utils/note-markup';
import {getActiveNoteId, popoverUndo} from '../state/notes-store';
import {createOriginalButton} from './popover-embed';
import {createUndoIcon, createZoneIcon} from './popover-icons';
import {getIsPreviewMode} from './popover-preview';
import {toggleTagWrap} from './style-edits';
import {
  refreshStylePopoverState,
  snapToStylableSelection,
  toggleStylePopover,
} from './style-popover';
import {hideTextHighlight, showTextHighlight} from './text-highlight';
import {showToast} from './toast';

let inputElement: HTMLTextAreaElement | null = null;
let styleToggleElement: HTMLButtonElement | null = null;
let zoneButtonElement: HTMLButtonElement | null = null;
let undoButtonElement: HTMLButtonElement | null = null;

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
export function refreshStyleToggle(): void {
  const input = inputElement;
  const toggle = styleToggleElement;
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

/**
 * Re-evaluate the Aa side-stack button's disabled state and ask the
 * style sub-popover to refresh its own active highlights. Called on
 * any textarea selection change.
 */
export function onTextareaSelectionChanged(): void {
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
  if (document.activeElement === inputElement) {
    onTextareaSelectionChanged();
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
export function createSideStack(input: HTMLTextAreaElement): HTMLElement {
  inputElement = input;
  const sideStack = document.createElement('div');
  sideStack.id = 'dmna-popover-side-stack';
  sideStack.appendChild(createOriginalButton());
  sideStack.appendChild(createZoneButton());
  sideStack.appendChild(createUndoButton());
  sideStack.appendChild(createStyleToggle());
  return sideStack;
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
  zoneButtonElement = eyeBtn;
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
  undoButtonElement = undoBtn;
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
    if (!isBlocked() || getIsPreviewMode() || e.button !== 0) {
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
      if (getIsPreviewMode()) {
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
  styleToggleElement = styleBtn;
  return styleBtn;
}

/**
 * A style key pressed in the textarea (Ctrl+B …, Task 7.59): the tag's
 * button pressed, without opening the panel. With nothing stylable
 * selected it says what to select, as Aa does; nothing in Preview or
 * for a deleted note.
 */
export function pressStyleShortcut(tag: string): void {
  const input = inputElement;
  if (!input || input.disabled || getIsPreviewMode()) {
    return;
  }
  if (input.selectionStart === input.selectionEnd) {
    showToast(STYLE_EMPTY_TOAST, 'info');
    return;
  }
  // Tags hanging off the ends of the selection are left out, as on a
  // button press.
  if (!snapToStylableSelection()) {
    showTextHighlight();
    hideTextHighlight();
    showToast(STYLE_BLOCKED_TOAST, 'info');
    return;
  }
  toggleTagWrap(tag);
}

/** The page-wide `selectionchange` listener: on while the popover is. */
export function watchTextareaSelection(on: boolean): void {
  if (on) {
    document.addEventListener('selectionchange', selectionChangeHandler);
  } else {
    document.removeEventListener('selectionchange', selectionChangeHandler);
  }
}

/**
 * A soft-deleted note: the touch zones are off and ↶, its only live
 * action, is highlighted.
 */
export function refreshSideButtons(isDeleted: boolean): void {
  if (zoneButtonElement) {
    zoneButtonElement.disabled = isDeleted;
  }
  undoButtonElement?.classList.toggle('is-highlighted', isDeleted);
}
