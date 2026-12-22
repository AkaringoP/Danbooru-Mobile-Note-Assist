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
 * - **Style keys**  — in the note's textarea, the style panel's tag
 *                     buttons without opening it (v6.7 Task 7.59):
 *                     Ctrl+B / I / U, Ctrl+Shift+X (strikethrough),
 *                     Ctrl+, (sub) and Ctrl+. (sup); Cmd on a Mac.
 *                     Always swallowed there, so the browser's own
 *                     (Ctrl+U: page source, Firefox's Ctrl+B / I)
 *                     never opens over the note.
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
import {endImageEyedrop, isImageEyedropWaiting} from '../ui/image-eyedrop';
import {dismissActivePopover, isPopoverInput} from '../ui/popover';
import {pressStyleShortcut} from '../ui/popover-side-stack';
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
  const styleTag = styleKeyTag(e);
  if (e.key === 'Escape') {
    handleEscape(e);
  } else if (isUndoKey(e)) {
    handleUndo(e);
  } else if (styleTag !== null) {
    handleStyleKey(e, styleTag);
  } else if (isPlainShift(e) && e.code === 'KeyN') {
    handleToggleKey(e);
  } else if (isPlainShift(e) && e.key === 'Enter') {
    handleConfirmKey(e);
  }
}

/** Composing in an IME: the key belongs to the conversion. */
function isComposing(e: KeyboardEvent): boolean {
  return e.isComposing || e.keyCode === 229;
}

/** Shift with no Ctrl, Cmd or Alt: browser shortcuts stay theirs. */
function isPlainShift(e: KeyboardEvent): boolean {
  return e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey;
}

/** A text field of the page other than the note's textarea. */
function isOtherTextField(el: Element | null): boolean {
  return isTextInputElement(el) && !isPopoverInput(el);
}

/**
 * Esc closes the innermost thing open: the note chooser, else the
 * eyedropper's wait (v6.0.1; the note and a picker stay open), else
 * the note, reverted as by Cancel.
 */
function handleEscape(e: KeyboardEvent): void {
  if (isNoteChooserShown()) {
    e.preventDefault();
    hideNoteChooser();
    return;
  }
  if (isImageEyedropWaiting() && !e.isComposing) {
    e.preventDefault();
    endImageEyedrop();
    return;
  }
  if (getActiveNoteId() === null) {
    return;
  }
  // Another field's Esc is its own. On Korean / Japanese / Chinese
  // IMEs Esc cancels the conversion: closing the popover there would
  // hard-delete a fresh note (Phase 5-h Task 5.23).
  if (isOtherTextField(document.activeElement) || isComposing(e)) {
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  dismissActivePopover();
}

/**
 * Ctrl+Z / Cmd+Z: the open note's ↶, except right after typing in its
 * textarea (the browser's text undo keeps the typing) and in any other
 * text field.
 */
function handleUndo(e: KeyboardEvent): void {
  const activeId = getActiveNoteId();
  if (getMode() !== 'active' || activeId === null || isComposing(e)) {
    return;
  }
  const ae = document.activeElement;
  if (isOtherTextField(ae) || (isPopoverInput(ae) && typedNote === activeId)) {
    return;
  }
  e.preventDefault();
  popoverUndo(activeId);
}

/**
 * A style key in the open note's textarea: that tag on or off for the
 * selection. A held key doesn't repeat it. Ctrl+Z after it undoes it
 * (↶), not the typing before it: the browser's undo doesn't know the
 * script's write.
 */
function handleStyleKey(e: KeyboardEvent, tag: string): void {
  if (
    getMode() !== 'active' ||
    getActiveNoteId() === null ||
    !isPopoverInput(document.activeElement) ||
    isComposing(e)
  ) {
    return;
  }
  e.preventDefault();
  if (e.repeat) {
    return;
  }
  typedNote = null;
  pressStyleShortcut(tag);
}

/** Shift+N: Edit on or off, with no note open and no field focused. */
function handleToggleKey(e: KeyboardEvent): void {
  if (
    getActiveNoteId() !== null ||
    isTextInputElement(document.activeElement)
  ) {
    return;
  }
  e.preventDefault();
  if (getIsNativeActive()) {
    // Silent suppression would look like a broken hotkey — surface
    // the same reason `setMode` would have given (the floating
    // button is hidden, so the user can't see the icon swap either).
    showToast(MSG_NATIVE_UI_ACTIVE, 'info');
  } else {
    toggleEditMode();
  }
}

/**
 * Shift+Enter: the menu's Confirm, in active mode with no note open and
 * no field focused (in the textarea it is a line break).
 */
function handleConfirmKey(e: KeyboardEvent): void {
  if (
    getMode() !== 'active' ||
    getActiveNoteId() !== null ||
    isTextInputElement(document.activeElement)
  ) {
    return;
  }
  e.preventDefault();
  void runConfirmFlow();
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

const STYLE_LETTERS: Record<string, string> = {b: 'b', i: 'i', u: 'u'};

/**
 * The tag a style key gives, or null: Ctrl (Cmd) with B, I or U,
 * Shift+X for `s`, `,` for `sub` and `.` for `sup`; never with Alt.
 * Read like Ctrl+Z: the key as typed, its place on a layout without
 * Latin letters. A comma or period counts however it is typed (on some
 * layouts with Shift).
 */
export function styleKeyTag(e: KeyboardEvent): string | null {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) {
    return null;
  }
  const typed = e.key.length === 1 ? e.key.toLowerCase() : '';
  const latin = /^[\x21-\x7e]$/.test(typed);
  const byPlace = (code: string): boolean =>
    !latin && !e.shiftKey && e.code === code;
  if (typed === ',' || byPlace('Comma')) {
    return 'sub';
  }
  if (typed === '.' || byPlace('Period')) {
    return 'sup';
  }
  let letter = '';
  if (/^[a-z]$/.test(typed)) {
    letter = typed;
  } else if (!latin && /^Key[A-Z]$/.test(e.code)) {
    letter = e.code.slice(3).toLowerCase();
  }
  if (e.shiftKey) {
    return letter === 'x' ? 's' : null;
  }
  return STYLE_LETTERS[letter] ?? null;
}
