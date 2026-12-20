/**
 * The note popover's Preview (Layer 3 — ui, Phase 3 v4.2): the header's
 * 👁 Preview / ✎ Edit toggle and the read-only element that shows the
 * note as Danbooru's sanitizer returns it, in the textarea's grid cell —
 * only one of the two is shown at a time.
 *
 * Edit → Preview asks the server (`apiPreviewNote`) and shows "…" on
 * the toggle meanwhile; a failure says so in a toast and stays in Edit.
 * Preview → Edit needs no request. `resetPreviewMode` (note swap,
 * popover close) bumps `previewRequestId`, so a late answer doesn't put
 * stale HTML into a popover back in Edit.
 *
 * `ui/popover` owns the textarea and passes it in, with what follows a
 * mode change (the style panel's controls, the tag dim); this module
 * imports neither it nor `ui/style-popover`, which asks it
 * `getIsPreviewMode`.
 */

import {ApiError} from '../api/csrf';
import {apiPreviewNote} from '../api/notes';
import {getActiveNoteId, notes} from '../state/notes-store';
import {clearTextHighlight} from './text-highlight';
import {showToast} from './toast';

const PREVIEW_LABEL = '👁 Preview';
const EDIT_LABEL = '✎ Edit';

let inputElement: HTMLTextAreaElement | null = null;
let previewElement: HTMLElement | null = null;
let toggleElement: HTMLButtonElement | null = null;
let onModeChanged: () => void = () => {};
let isPreviewMode = false;
let previewRequestId = 0;

export interface PreviewParts {
  /** The header's Preview / Edit toggle. */
  toggle: HTMLButtonElement;
  /** Goes in the textarea's grid cell. */
  preview: HTMLElement;
}

/**
 * Builds the toggle and the preview element for `input`. `modeChanged`
 * runs after every switch, `getIsPreviewMode` already telling the new
 * mode.
 */
export function createPreviewParts(
  input: HTMLTextAreaElement,
  modeChanged: () => void,
): PreviewParts {
  inputElement = input;
  onModeChanged = modeChanged;

  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.id = 'dmna-popover-mode-toggle';
  toggle.className = 'dmna-popover-mode-toggle';
  // The label names the mode a press goes to; it starts in Edit.
  toggle.textContent = PREVIEW_LABEL;
  toggle.setAttribute('aria-label', 'Toggle Preview / Edit');
  toggle.title = 'Toggle preview / edit';
  toggle.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    void handleModeToggle();
  });
  toggleElement = toggle;

  // `innerHTML` is set from Danbooru's `sanitized_body`, so XSS is the
  // server's responsibility (D5).
  const preview = document.createElement('div');
  preview.id = 'dmna-popover-preview';
  preview.style.display = 'none';
  previewElement = preview;

  return {toggle, preview};
}

/**
 * Whether the popover shows the Preview in place of the textarea. The
 * style panel turns its controls off then: markup edits make no sense
 * while the raw text isn't shown.
 */
export function getIsPreviewMode(): boolean {
  return isPreviewMode;
}

/**
 * Back to Edit, dropping any preview request on its way, so a popover
 * opened again or bound to another note never starts in the previous
 * one's Preview.
 */
export function resetPreviewMode(): void {
  previewRequestId++;
  enterEditMode();
}

async function handleModeToggle(): Promise<void> {
  const preview = previewElement;
  const input = inputElement;
  const toggle = toggleElement;
  if (!preview || !input || !toggle) {
    return;
  }
  if (isPreviewMode) {
    enterEditMode();
    return;
  }
  const myReq = ++previewRequestId;
  toggle.disabled = true;
  toggle.textContent = '…';
  try {
    const activeId = getActiveNoteId();
    const note = activeId ? notes.get(activeId) : undefined;
    if (!note) {
      throw new Error('No active note to preview');
    }
    const res = await apiPreviewNote({...note.current, text: input.value});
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
    preview.innerHTML = res.sanitized_body;
    clearTextHighlight();
    input.style.display = 'none';
    preview.style.display = 'block';
    isPreviewMode = true;
    toggle.textContent = EDIT_LABEL;
    onModeChanged();
  } catch (err) {
    if (myReq === previewRequestId) {
      const reason = err instanceof ApiError ? err.detail : '';
      showToast(
        reason ? `⚠️ Preview failed — ${reason}` : '⚠️ Preview failed',
        'error',
        err,
      );
      toggle.textContent = PREVIEW_LABEL;
    }
  } finally {
    if (myReq === previewRequestId) {
      toggle.disabled = false;
    }
  }
}

function enterEditMode(): void {
  const preview = previewElement;
  const input = inputElement;
  const toggle = toggleElement;
  if (!preview || !input || !toggle) {
    return;
  }
  preview.style.display = 'none';
  input.style.display = '';
  preview.innerHTML = '';
  toggle.textContent = PREVIEW_LABEL;
  toggle.disabled = false;
  isPreviewMode = false;
  onModeChanged();
}
