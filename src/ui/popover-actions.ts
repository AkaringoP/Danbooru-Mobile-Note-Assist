/**
 * The note popover's action row (Layer 3 — ui; Task 7.45, split out of
 * `ui/popover`): Commit / Cancel / Delete / History, as text buttons
 * styled like Danbooru's own note dialog buttons (v5.1), and what they
 * do. Commit is off while the text is over the server's length limit.
 */

import {NOTE_BODY_MAX_LENGTH} from '../config';
import {isServerNoteId} from '../types';
import {serverNoteBodyLength} from '../utils/note-body';
import {
  getActiveNoteId,
  notes,
  popoverCancel,
  popoverConfirm,
  popoverDelete,
} from '../state/notes-store';
import {rememberRecentLook} from './embed-presets';
import {isEmbedLook} from './popover-embed';

type PopoverAction = 'confirm' | 'cancel' | 'delete' | 'history';

let inputElement: HTMLTextAreaElement | null = null;
const buttonElements: HTMLButtonElement[] = [];
let commitButtonElement: HTMLButtonElement | null = null;

const COMMIT_TITLE = 'Commit this note locally (sent on ✓ Confirm)';
const COMMIT_OVER_TITLE = `Over Danbooru's ${NOTE_BODY_MAX_LENGTH}-character limit — shorten the note to commit`;

export function isBodyOverLimit(): boolean {
  return (
    !!inputElement &&
    serverNoteBodyLength(inputElement.value) > NOTE_BODY_MAX_LENGTH
  );
}

/**
 * Commit is off for a soft-deleted note and while the body is over the
 * server's limit: Danbooru rejects such a note whole, so letting it be
 * committed only moves the failure to Confirm.
 */
export function refreshCommitButton(): void {
  const btn = commitButtonElement;
  if (!btn) {
    return;
  }
  const activeId = getActiveNoteId();
  const over = isBodyOverLimit();
  btn.disabled = over || !!(activeId && notes.get(activeId)?.isDeleted);
  btn.title = over ? COMMIT_OVER_TITLE : COMMIT_TITLE;
}

/**
 * Commit / Cancel / Delete / History, as text buttons styled like
 * Danbooru's own note dialog buttons (v5.1). "Commit", not "Save": it
 * sets a local checkpoint; nothing reaches the server until ✓ Confirm.
 */
export function createActionButtons(input: HTMLTextAreaElement): HTMLElement {
  inputElement = input;
  const buttons = document.createElement('div');
  buttons.id = 'dmna-popover-buttons';
  const actions: Array<{
    action: PopoverAction;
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
    if (action === 'confirm') {
      commitButtonElement = b;
    }
    buttonElements.push(b);
    buttons.appendChild(b);
  });
  return buttons;
}

/**
 * Routes the action buttons (and the textarea's Ctrl/Cmd+Enter
 * shortcut) to their handlers.
 */
export function handlePopoverAction(action: PopoverAction): void {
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

/**
 * A soft-deleted note: Commit, Cancel and Delete are off. History
 * follows `!isServerNote` instead — a server note's versions are
 * still worth reading after a delete, and a new note has none.
 */
export function refreshActionButtons(
  isDeleted: boolean,
  isServerNote: boolean,
): void {
  for (const b of buttonElements) {
    b.disabled = b.dataset.action === 'history' ? !isServerNote : isDeleted;
  }
}
