/**
 * The Confirm error modal (Layer 3 — confirm; D12 + D13, Task 7.46
 * split out of `confirm/batch`): what failed, and a choice between
 * Retry and Cancel. Esc is Cancel and Ctrl/Cmd+Enter Retry; a second
 * opening answers the first with Cancel.
 */

import {
  SendBatchResult,
  buildFailureLines,
  countSendResult,
} from './send-result';

const RATE_LIMIT_NOTE =
  'Rate limited by Danbooru — wait about a minute, then Retry.';

let errorModalElement: HTMLElement | null = null;
let errorModalBackdropElement: HTMLElement | null = null;
let pendingErrorModalResolver: ((choice: 'retry' | 'cancel') => void) | null =
  null;

/** Cross-module read of the in-flight lock. */

/**
 * Builds the error modal DOM (idempotent). Body content (failure
 * list) is filled in per-open by `openErrorModal`.
 */
function createErrorModal(): void {
  if (errorModalElement) {
    return;
  }
  errorModalBackdropElement = document.createElement('div');
  errorModalBackdropElement.id = 'dmna-error-modal-backdrop';
  errorModalBackdropElement.addEventListener('click', () => {
    submitErrorModal('cancel');
  });

  errorModalElement = document.createElement('div');
  errorModalElement.id = 'dmna-error-modal';
  errorModalElement.addEventListener('click', e => e.stopPropagation());

  const header = document.createElement('div');
  header.className = 'dmna-error-modal-header';
  header.textContent = 'Confirm — partial failure';
  errorModalElement.appendChild(header);

  const summary = document.createElement('div');
  summary.className = 'dmna-error-modal-summary';
  summary.id = 'dmna-error-modal-summary';
  errorModalElement.appendChild(summary);

  const list = document.createElement('div');
  list.className = 'dmna-error-modal-list';
  list.id = 'dmna-error-modal-list';
  errorModalElement.appendChild(list);

  const buttons = document.createElement('div');
  buttons.id = 'dmna-error-modal-buttons';

  const retryBtn = document.createElement('button');
  retryBtn.type = 'button';
  retryBtn.className = 'dmna-error-modal-btn';
  retryBtn.dataset.action = 'retry';
  retryBtn.textContent = 'Retry';
  retryBtn.addEventListener('click', () => submitErrorModal('retry'));

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'dmna-error-modal-btn';
  cancelBtn.dataset.action = 'cancel';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.addEventListener('click', () => submitErrorModal('cancel'));

  buttons.appendChild(retryBtn);
  buttons.appendChild(cancelBtn);
  errorModalElement.appendChild(buttons);

  document.body.appendChild(errorModalBackdropElement);
  document.body.appendChild(errorModalElement);
}

/** Reveals the error modal with the given result's failure list. */
function openErrorModal(result: SendBatchResult): void {
  createErrorModal();
  const {successCount, failureCount} = countSendResult(result);
  const total = successCount + failureCount;
  const summaryEl = errorModalElement!.querySelector(
    '#dmna-error-modal-summary',
  );
  if (summaryEl) {
    summaryEl.textContent =
      `${successCount} of ${total} operation(s) succeeded; ` +
      `${failureCount} failed.` +
      (result.rateLimited ? ` ${RATE_LIMIT_NOTE}` : '');
  }
  const listEl = errorModalElement!.querySelector('#dmna-error-modal-list');
  if (listEl) {
    listEl.textContent = '';
    buildFailureLines(result).forEach(line => {
      const div = document.createElement('div');
      div.className = 'dmna-error-modal-list-item';
      div.textContent = line;
      listEl.appendChild(div);
    });
  }
  document.body.classList.add('dmna-error-modal-open');
  errorModalBackdropElement!.classList.add('show');
  errorModalElement!.classList.add('show');
  document.addEventListener('keydown', errorModalKeyHandler, true);
}

/** Hides the error modal without destroying it. */
function closeErrorModal(): void {
  document.body.classList.remove('dmna-error-modal-open');
  if (errorModalBackdropElement) {
    errorModalBackdropElement.classList.remove('show');
  }
  if (errorModalElement) {
    errorModalElement.classList.remove('show');
  }
  document.removeEventListener('keydown', errorModalKeyHandler, true);
}

/** Resolves the in-flight `showErrorModal()` promise. */
function submitErrorModal(choice: 'retry' | 'cancel'): void {
  const resolver = pendingErrorModalResolver;
  if (!resolver) {
    return;
  }
  pendingErrorModalResolver = null;
  closeErrorModal();
  resolver(choice);
}

/**
 * PC keyboard shortcuts inside the error modal: Esc = Cancel,
 * Ctrl/Cmd+Enter = Retry. Capture-phase + stopPropagation to preempt
 * any other Esc handler that might still be live.
 */
function errorModalKeyHandler(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault();
    e.stopPropagation();
    submitErrorModal('cancel');
  } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    submitErrorModal('retry');
  }
}

/** Opens the error modal and waits for the user's choice. */
export function showErrorModal(
  result: SendBatchResult,
): Promise<'retry' | 'cancel'> {
  return new Promise(resolve => {
    if (pendingErrorModalResolver) {
      const stale = pendingErrorModalResolver;
      pendingErrorModalResolver = null;
      stale('cancel');
    }
    pendingErrorModalResolver = resolve;
    openErrorModal(result);
  });
}
