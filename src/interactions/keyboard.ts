/**
 * Document-level keyboard shortcuts (Layer 4 — interactions).
 *
 * - **Esc**         — dismiss the active popover (matches outside-tap;
 *                     `dismissActivePopover` hard-deletes fresh-new
 *                     notes, reverts the rest). Fires regardless of
 *                     whether the popover textarea has focus, so the
 *                     user can dismiss after their focus drifted to
 *                     body / another element via tab/click. Skipped if
 *                     focus is in some unrelated text input on the
 *                     page (e.g., Danbooru's tag search) so we don't
 *                     hijack the native Esc behavior for that input.
 * - **Shift+N**     — toggle active/idle (mirrors menu Edit). Disabled
 *                     while a popover is open or any text input has
 *                     focus, so it can't fire while the user is
 *                     typing. `e.code === 'KeyN'` keeps the binding
 *                     stable across keyboard layouts and Caps Lock;
 *                     the modifier guard avoids hijacking browser
 *                     shortcuts (Ctrl/Cmd/Alt + Shift+N).
 * - **Shift+Enter** — fire arc-menu Confirm (`runConfirmFlow`, the
 *                     batch send) when in active mode. Same gate as
 *                     Shift+N: no popover, no text-input focus.
 *                     Critically NOT consumed inside the textarea —
 *                     Shift+Enter is the standard "insert newline"
 *                     affordance there (translation lines often span
 *                     multiple lines), so the input-focus guard
 *                     preserves it.
 *
 * - **Ctrl+Z / Cmd+Z** — the popover's ↶ for the open note (v6.1 Task
 *                     7.11), so the last move, resize, style or Commit
 *                     goes back step by step. Right after typing in the
 *                     note's textarea it stays the textarea's own undo
 *                     until the next press anywhere else (a box drag, a
 *                     button); any other text field keeps its own.
 *
 * Sending lock (D11): `getIsSending()` short-circuits everything,
 * preventing keyboard mutation while a Confirm batch is in flight.
 *
 * Modal ownership: when the tag popover (D9) or error modal (D12) is
 * open, those modals' own capture-phase handlers fire first. This
 * handler stays out by checking the body classes those modals set.
 *
 * Native conflict (Phase 1, v4.2, D2): when Danbooru's native
 * translation mode or edit dialog is active, the Shift+N branch
 * preventDefaults the key but routes to a toast instead of
 * `toggleEditMode` — silent suppression would look like a broken
 * hotkey to a user who can't see the (hidden) floating button. The
 * complementary direction (native trigger fired while we're already
 * active) lives in `interactions/native-block`, which swallows both
 * the bare-N keydown and the `#translate` click.
 */

import {MSG_NATIVE_UI_ACTIVE} from '../config';
import {isTextInputElement} from '../utils/dom';
import {getIsSending, runConfirmFlow} from '../confirm/batch';
import {getIsNativeActive} from '../state/native-conflict';
import {
  getActiveNoteId,
  getMode,
  popoverUndo,
  toggleEditMode,
} from '../state/notes-store';
import {NoteId} from '../types';
import {hideNoteChooser, isNoteChooserShown} from '../ui/note-chooser';
import {endColorPick, isPickingColor} from '../ui/embed-color';
import {dismissActivePopover, isPopoverInput} from '../ui/popover';
import {showToast} from '../ui/toast';

let hotkeysBound = false;

/**
 * The note whose textarea was typed in last, until the next press
 * outside that textarea: Ctrl+Z then belongs to the typing.
 */
let typedNote: NoteId | null = null;

function noteTyping(e: Event): void {
  // Typing fires an InputEvent; the script's own writes dispatch a
  // plain Event and leave the browser's undo history behind.
  if (e instanceof InputEvent && isPopoverInput(e.target as Element)) {
    typedNote = getActiveNoteId();
  }
}

function notePress(e: Event): void {
  if (!isPopoverInput(e.target as Element)) {
    typedNote = null;
  }
}

/**
 * Binds the document-level keydown listener (idempotent). Called by
 * `main.ts#init` once at boot.
 */
export function bindGlobalHotkeys(): void {
  if (hotkeysBound) {
    return;
  }
  document.addEventListener('keydown', handleGlobalHotkeys);
  document.addEventListener('input', noteTyping, true);
  document.addEventListener('pointerdown', notePress, true);
  hotkeysBound = true;
}

function handleGlobalHotkeys(e: KeyboardEvent): void {
  // Lock keyboard shortcuts while a Confirm batch is in flight (D11).
  if (getIsSending()) {
    return;
  }
  // Tag popover (D9) and error modal (D12) own Esc / Ctrl-Enter
  // while they're open — their handlers fire first, this one stays
  // out.
  if (
    document.body.classList.contains('dmna-tag-popover-open') ||
    document.body.classList.contains('dmna-error-modal-open')
  ) {
    return;
  }
  if (e.key === 'Escape' && isNoteChooserShown()) {
    e.preventDefault();
    hideNoteChooser();
    return;
  }
  // The eyedropper waiting for a tap (v6.0.1): Esc stops the wait
  // only; the note stays open.
  if (e.key === 'Escape' && isPickingColor() && !e.isComposing) {
    e.preventDefault();
    endColorPick();
    return;
  }
  if (e.key === 'Escape' && getActiveNoteId() !== null) {
    const ae = document.activeElement;
    if (isTextInputElement(ae) && !isPopoverInput(ae)) {
      return;
    }
    // IME composition guard — on Korean / Japanese / Chinese IMEs the
    // user typically hits Esc to cancel an in-progress conversion.
    // Routing that Esc to dismissActivePopover would close the popover
    // (and on a fresh-new note, hard-delete it) instead of letting the
    // IME swallow the keystroke (Phase 5-h Task 5.23).
    if (e.isComposing || e.keyCode === 229) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    dismissActivePopover();
    return;
  }
  if (isUndoKey(e) && getMode() === 'active') {
    const activeId = getActiveNoteId();
    const ae = document.activeElement;
    if (
      activeId === null ||
      e.isComposing ||
      e.keyCode === 229 ||
      (isTextInputElement(ae) && !isPopoverInput(ae)) ||
      (isPopoverInput(ae) && typedNote === activeId)
    ) {
      return;
    }
    e.preventDefault();
    popoverUndo(activeId);
    return;
  }
  if (
    e.shiftKey &&
    e.code === 'KeyN' &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    getActiveNoteId() === null &&
    !isTextInputElement(document.activeElement)
  ) {
    e.preventDefault();
    if (getIsNativeActive()) {
      // Silent suppression would look like a broken hotkey — surface
      // the same reason `setMode` would have given (the floating
      // button is hidden, so the user can't see the icon swap either).
      showToast(MSG_NATIVE_UI_ACTIVE, 'info');
    } else {
      toggleEditMode();
    }
    return;
  }
  if (
    e.shiftKey &&
    e.key === 'Enter' &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey &&
    getMode() === 'active' &&
    getActiveNoteId() === null &&
    !isTextInputElement(document.activeElement)
  ) {
    e.preventDefault();
    void runConfirmFlow();
  }
}

/**
 * Ctrl+Z, or Cmd+Z on a Mac, without Shift (redo) or Alt. The key is
 * read as typed, so a layout with Z elsewhere keeps its own; a layout
 * without Latin letters falls back to the key's place.
 */
function isUndoKey(e: KeyboardEvent): boolean {
  if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) {
    return false;
  }
  if (/^[a-z]$/i.test(e.key)) {
    return e.key.toLowerCase() === 'z';
  }
  return e.code === 'KeyZ';
}
