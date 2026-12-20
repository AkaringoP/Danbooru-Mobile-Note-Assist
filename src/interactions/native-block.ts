/**
 * Capture-phase blockers for Danbooru's native translation-mode entry
 * points, so a session in our active mode can't accidentally spawn the
 * native editor and stack two overlays on the same image (PLAN D2,
 * Phase 1, v4.2).
 *
 * Layer 4 (interactions). Two entry points are blocked while our
 * overlay is in active mode:
 *
 *   1. Bare `n` keydown. The `#translate` sidebar link is registered
 *      as a `data-shortcut="n"` element in shortcuts.js's
 *      initialize_data_shortcuts — a bubble-phase document keydown
 *      listener. Our capture-phase preventDefault + stopPropagation
 *      swallows the event before that handler runs. Which keydowns
 *      count is Danbooru's own rule (`isDanbooruN`, Task 7.22), so the
 *      block covers exactly the keys that would open the native
 *      editor: the key that types `n` on any layout, and keys typed
 *      into a field, a `<select>` or a dialog are left alone.
 *
 *   2. Click on the `#translate` link itself (the sidebar "Add notes"
 *      label). notes.js's `Note.initialize_all` registers a delegated
 *      `$(document).on("click.danbooru", "#translate", ...)` handler
 *      — same bubble phase, same capture-phase block. `closest()`
 *      catches clicks on any descendant text inside the link.
 *
 * Active-mode-only: when our overlay is idle, native is the user's
 * legitimate path and this module stays out of the way. The reverse
 * direction (native already active, our active-mode entry attempted)
 * is handled in `state/notes-store.setMode`.
 */

import {getMode} from '../state/notes-store';
import {showToast} from '../ui/toast';

let bound = false;

// Cooldown for the block-toast — matches the `info` preset duration so
// a fast follow-up trigger (double-tap on #translate, repeated `n`
// keypress, or any mix) doesn't stack overlapping flashes. Shared
// across click + keydown handlers because they're the same logical
// "you can't trigger native while we're active" event from the user's
// perspective.
const BLOCK_TOAST_COOLDOWN_MS = 2500;
const BLOCK_TOAST_MESSAGE = 'Edit mode is on — turn it off first';
let lastBlockToastAt = 0;

function maybeShowBlockToast(): void {
  const now = Date.now();
  if (now - lastBlockToastAt > BLOCK_TOAST_COOLDOWN_MS) {
    lastBlockToastAt = now;
    showToast(BLOCK_TOAST_MESSAGE, 'info');
  }
}

/**
 * Installs the two document capture-phase listeners. Idempotent — a
 * second call is a no-op. Caller is `main.ts#init`, alongside
 * `bindGlobalHotkeys`.
 */
export function bindNativeBlockers(): void {
  if (bound) {
    return;
  }
  document.addEventListener('keydown', handleKeydown, true);
  document.addEventListener('click', handleClick, true);
  bound = true;
}

// Input types that take no typed text, as in Danbooru's shortcuts.js
// (`NON_TEXT_INPUT_TYPES`). Radio buttons and range sliders are not
// listed there: they use the arrow keys, so Danbooru counts them as
// fields and ignores keys pressed in them.
const NON_TEXT_INPUT_TYPES = [
  'button',
  'checkbox',
  'color',
  'file',
  'image',
  'reset',
  'submit',
];

/** Danbooru's `Shortcuts.isEditable`: keys pressed here are typed. */
function isEditable(el: Element): boolean {
  return (
    (el as HTMLElement).isContentEditable === true ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    (el instanceof HTMLInputElement && !NON_TEXT_INPUT_TYPES.includes(el.type))
  );
}

/**
 * Whether Danbooru's shortcuts.js would read this keydown as its bare
 * `n` shortcut (`matchShortcut` + `isShortcut`, 2026-12): the key the
 * layout types, lowercased, so Caps Lock counts and Dvorak's `n` key
 * is the one, not the key in N's place; for a non-Latin letter (Korean
 * `ㅜ`, Russian `т`) the key's place instead. Shift, Ctrl, Alt and Cmd
 * make it another shortcut. Keys typed into a field or pressed in a
 * dialog, keys already handled (`defaultPrevented`) and keys of an IME
 * conversion are not shortcuts there, so they are left alone here.
 */
function isDanbooruN(e: KeyboardEvent): boolean {
  if (
    e.defaultPrevented ||
    e.isComposing ||
    e.keyCode === 229 ||
    typeof e.key !== 'string' ||
    e.shiftKey ||
    e.ctrlKey ||
    e.altKey ||
    e.metaKey
  ) {
    return false;
  }
  const target = e.target;
  if (
    target instanceof Element &&
    (isEditable(target) || target.closest('dialog, .ui-dialog') !== null)
  ) {
    return false;
  }
  const isLetter = e.key.length === 1 && /^\p{Letter}$/u.test(e.key);
  const position = /^Key([A-Z])$/.exec(e.code)?.[1];
  const typed = (isLetter && e.key.charCodeAt(0) > 0x7e && position) || e.key;
  return typed.toLowerCase() === 'n';
}

function handleKeydown(e: KeyboardEvent): void {
  if (getMode() !== 'active') {
    return;
  }
  if (isDanbooruN(e)) {
    e.preventDefault();
    e.stopPropagation();
    maybeShowBlockToast();
  }
}

function handleClick(e: MouseEvent): void {
  if (getMode() !== 'active') {
    return;
  }
  const target = e.target as Element | null;
  if (target && typeof target.closest === 'function') {
    if (target.closest('#translate')) {
      e.preventDefault();
      e.stopPropagation();
      maybeShowBlockToast();
    }
  }
}
