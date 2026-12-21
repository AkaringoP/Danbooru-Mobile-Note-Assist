/**
 * Confirm-time batch send + result handling (Layer 3).
 *
 * Owns the full Confirm flow:
 *   - `runConfirmFlow` (entry from arc-menu's ✅ item)
 *   - tag-popover gating (D9, via injected hook)
 *   - `sendBatch` (DELETE → PUT → POST → post PUT order)
 *   - `applyServerStateToLocal` (re-key temp → server id, refresh
 *     baselines, prune actionLog)
 *   - Retry / Cancel after a failure (D12 + D13), re-classifying on
 *     retry
 *   - in-flight UI lock state (`isSending`)
 *
 * Z5 layer: confirm/ may import state/, api/, types/, config/, but
 * NOT ui/. UI side-effects (close arc menu on send-start, swap
 * floating button icon, render new boxes after POST, refresh visuals
 * after PUT, toast on success, show tag popover) are delegated via
 * `ConfirmFlowHooks` injected by `main.ts` at boot.
 *
 * Three parts are modules of their own (Task 7.46), imported by this
 * one only: `send-result` (the result's types, the failure list and
 * counts), `error-modal` (the Retry / Cancel modal) and `lost-posts`
 * (POSTs whose answer was lost, looked up and adopted).
 *
 * `isSending` is module-private state but exposed via `getIsSending`
 * for cross-module re-entrancy gates (interactions/keyboard.ts and
 * box-click handlers consult it).
 */

import {SCRIPT_NAME} from '../config';
import {
  asServerNoteId,
  ChangeSummary,
  Note,
  NoteId,
  NoteState,
  TagDelta,
  ToastLevel,
} from '../types';
import {clearDraft} from '../state/draft';
import {
  notes,
  actionLog,
  hardDeleteNote,
  setMode,
  setActiveNote,
  setSelectionLocked,
} from '../state/notes-store';
import {apiPostNote, apiPutNote, apiDeleteNote} from '../api/notes';
import {apiUpdatePost} from '../api/posts';
import {ApiError} from '../api/csrf';
import {getView} from '../state/post-embed';
import {
  classifyChanges,
  needsTagPopover,
  pendingEmbedFlag,
  summarizeChanges,
  ClassifiedChanges,
} from './classify';
import {showErrorModal} from './error-modal';
import {
  StoredPost,
  adoptStoredPost,
  findStoredPosts,
  reconcileFailedPosts,
  sameState,
} from './lost-posts';
import {
  FailedPost,
  POST_UPDATE_LABELS,
  SendBatchResult,
  emptyResult,
  postUpdateKind,
} from './send-result';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

// `TagDelta` was inline here in Task 1.7; moved to types.ts in
// Task 1.12 so ui/tag-popover and confirm/batch share a single
// definition without introducing a ui→confirm same-layer import.
// Re-exported below for back-compat with anyone who imports it
// from this module.
export type {TagDelta};

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

/**
 * UI side-effects injected at boot by `main.ts`. confirm/batch.ts
 * stays in Layer 3 (no ui/ imports); each hook documents its expected
 * subscriber.
 */
export interface ConfirmFlowHooks {
  /**
   * UI lock engaged at sendBatch entry. Subscribers:
   *   - ui/arc-menu: `closeMenu()` (idempotent if already closed).
   *   - ui/floating-button: swap the icon to '⏳'. Suppresses the
   *     mode-driven '✏️/📝' swap until `onSendEnd`.
   */
  onSendStart: () => void;

  /**
   * UI lock released. Subscribers:
   *   - ui/floating-button: restore the icon based on the current
   *     mode ('✏️' for active, '📝' for idle).
   */
  onSendEnd: () => void;

  /**
   * A note's geometry/text needs re-rendering. Fires from
   * `applyServerStateToLocal` for new server-id boxes after POST.
   * Subscribers:
   *   - ui/note-box: `renderNoteBox(id)`.
   */
  onNoteRenderRequested: (id: NoteId) => void;

  /**
   * A note's metadata changed (dirty class refresh after PUT-clean).
   * Subscribers:
   *   - ui/note-box: `updateNoteVisuals(id)`.
   */
  onNoteVisualsChanged: (id: NoteId) => void;

  /** Status notification. Subscribers: ui/toast.showToast. */
  onToast: (message: string, level: ToastLevel, err?: unknown) => void;

  /**
   * Opens the Confirm popover: the send summary, plus the translation
   * tag toggles (D9) when `withTags`. Resolves to the user's add/remove
   * delta on submit (empty without tags), or `null` on cancel (which
   * aborts the entire Confirm flow).
   */
  showTagPopover: (
    summary: ChangeSummary,
    withTags: boolean,
  ) => Promise<TagDelta | null>;
}

let hooks: ConfirmFlowHooks | null = null;

/** Wire hooks at boot; called once by `main.ts`. */
export function initConfirmFlow(h: ConfirmFlowHooks): void {
  hooks = h;
}

// ---------------------------------------------------------------------------
// Module-private state
// ---------------------------------------------------------------------------

/**
 * In-flight Confirm send. Locks all interactive paths (keyboard
 * shortcuts, box clicks, menu) so the user can't mutate state while
 * requests are in flight (PLAN.md Phase 4 D11). Read across modules
 * via `getIsSending`.
 */
let isSending = false;

/**
 * `runConfirmFlow` re-entrancy guard, broader than `isSending`. Stays
 * latched across the whole pipeline — Confirm popover wait, sendBatch,
 * applyServerStateToLocal, error modal wait, retry recursion.
 */
let isInConfirmPipeline = false;

/**
 * Lifecycle draft saves are off from the moment the first request is
 * about to go out until the pipeline ends. Before that point nothing
 * has reached the server, so the draft is still the only copy of the
 * user's work and must keep being saved (v5.1 Task 1.2). After it,
 * local state may mirror partial server commits; a snapshot taken
 * there could double-send on the next page entry (Phase 5-h Task
 * 5.21). Read by interactions/lifecycle.
 */
let draftSaveBlocked = false;

/** Cross-module read of the in-flight lock. */
export function getIsSending(): boolean {
  return isSending;
}

/**
 * Cross-module read of the Confirm-pipeline re-entrancy guard. True
 * from `runConfirmFlow` entry through error-modal dismissal / retry
 * resolution.
 */
export function getIsInConfirmPipeline(): boolean {
  return isInConfirmPipeline;
}

/** Whether lifecycle draft saves must be skipped (see `draftSaveBlocked`). */
export function getIsDraftSaveBlocked(): boolean {
  return draftSaveBlocked;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Mirrors v3.1.1's `String(err.message || err)`. Falls through cleanly
 * when err isn't an Error (e.g., a thrown string) and when `.message`
 * is empty.
 */
function errMessage(err: unknown): string {
  return String((err as {message?: unknown})?.message || err);
}

// ---------------------------------------------------------------------------
// UI lock
// ---------------------------------------------------------------------------

/**
 * Engages the in-flight UI lock: ⏳ icon, body class, menu close.
 * setMode-driven icon swap is paused for the duration — endSendingUI
 * restores from the current `mode`.
 */
function startSendingUI(): void {
  isSending = true;
  document.body.classList.add('dmna-sending');
  hooks!.onSendStart();
}

/** Reverses startSendingUI. */
function endSendingUI(): void {
  isSending = false;
  document.body.classList.remove('dmna-sending');
  hooks!.onSendEnd();
}

// ---------------------------------------------------------------------------
// sendBatch — DELETE → PUT → POST → tag PATCH
// ---------------------------------------------------------------------------

/**
 * Sends the classified batch in DELETE → PUT → POST → post PUT order.
 * Sequential within each group so a partial failure has a deterministic
 * "which item broke" answer. The post PUT carries the tag delta and the
 * Embed notes flag (v6.0), whichever changed, and is skipped when
 * neither did.
 *
 * Always engages and releases the UI lock (try/finally); never throws —
 * caller reads the result object. `handleSendResult` interprets it.
 */
export async function sendBatch(
  classified: ClassifiedChanges,
  tagDelta: TagDelta | null,
): Promise<SendBatchResult> {
  const result = emptyResult();
  // Once Danbooru answers 429, every further request deepens the
  // penalty (its limiter charges limited callers), so the rest of the
  // batch is skipped and left for Retry (v5.1 Task 4.3).
  let rateLimited = false;
  const noteFailure = (label: string, err: unknown): string => {
    // The error modal shows result.failed[...].error (a compact
    // string). Log the full Error here so its stack trace is
    // available in the console for cross-referencing — useful
    // when triaging "what actually went wrong" across multiple
    // partial failures in one batch.
    console.error(`[${SCRIPT_NAME}] ${label} failed`, err);
    if (err instanceof ApiError && err.status === 429) {
      rateLimited = true;
    }
    return errMessage(err);
  };
  startSendingUI();
  try {
    for (const item of classified.deletes) {
      if (rateLimited) {
        result.failed.deletes.push({
          ...item,
          error: RATE_LIMIT_SKIP,
          skipped: true,
        });
        continue;
      }
      try {
        await apiDeleteNote(item.serverId);
        result.successful.deletes.push(item);
      } catch (err) {
        const error = noteFailure(`DELETE note ${item.serverId}`, err);
        result.failed.deletes.push({...item, error});
      }
    }
    for (const item of classified.puts) {
      if (rateLimited) {
        result.failed.puts.push({
          ...item,
          error: RATE_LIMIT_SKIP,
          skipped: true,
        });
        continue;
      }
      try {
        await apiPutNote(item.serverId, item.state);
        result.successful.puts.push(item);
      } catch (err) {
        const error = noteFailure(`PUT note ${item.serverId}`, err);
        result.failed.puts.push({...item, error});
      }
    }
    for (const item of classified.posts) {
      if (rateLimited) {
        result.failed.posts.push({
          ...item,
          error: RATE_LIMIT_SKIP,
          skipped: true,
        });
        continue;
      }
      try {
        const serverResponse = await apiPostNote(item.state);
        result.successful.posts.push({...item, serverResponse});
      } catch (err) {
        const error = noteFailure(`POST temp ${item.noteId}`, err);
        result.failed.posts.push({...item, error, unverified: !isRefusal(err)});
      }
    }
    const kind = postUpdateKind(tagDelta);
    if (tagDelta && kind) {
      result.postUpdate = kind;
      if (rateLimited) {
        result.failed.tagPatch = RATE_LIMIT_SKIP;
      } else {
        try {
          await apiUpdatePost({
            ...(kind !== 'flag' && {tags: tagDelta}),
            ...(kind !== 'tags' && {
              hasEmbeddedNotes: tagDelta.hasEmbeddedNotes,
            }),
          });
        } catch (err) {
          result.failed.tagPatch = noteFailure(POST_UPDATE_LABELS[kind], err);
        }
      }
    }
    result.rateLimited = rateLimited;
  } finally {
    endSendingUI();
  }
  return result;
}

// ---------------------------------------------------------------------------
// Result handling (D12 + D13)
//
// sendBatch() returns; this layer interprets the result:
//
//   - Apply locally what server-confirmed: temp notes that POSTed get
//     re-keyed under their server id and reborn as server notes;
//     PUT'd server notes drop their accumulated dirty/log state;
//     DELETE'd notes leave the local Map. This is the "no double
//     send" guarantee — a Retry from the error modal re-runs
//     classifyChanges and the already-confirmed items are now in the
//     appropriate "skip" buckets.
//
//   - Full success → clear actionLog, toast, brief delay, reload. The
//     reload is deliberate: Danbooru's native note overlays come from
//     server data, and a fresh page is the cheapest way to put them
//     in sync with our just-committed changes.
//
//   - Any failure → error modal. User picks Retry (re-classify and
//     re-send) or Cancel (stay in active mode with the partial state,
//     which now reflects the server's truth).
// ---------------------------------------------------------------------------

/**
 * Reflects sendBatch's successful results onto the local notes Map +
 * actionLog. Failed items are left untouched (their actionLog entries
 * are preserved so per-note ↶ keeps working until the user gives up
 * via Cancel).
 *
 * Exported for unit tests; module-internal otherwise.
 */
export function applyServerStateToLocal(result: SendBatchResult): void {
  // POST: temp note becomes a server note. Replace in-place rather
  // than mutate the existing entry, because the noteId itself is
  // changing (temp- → server numeric id) and the closures inside
  // the rendered DOM/handlers were captured against the old id.
  // Cheaper to re-render than to surgery the closures.
  for (const item of result.successful.posts) {
    const sr = item.serverResponse;
    if (!sr || typeof sr.id !== 'number') {
      continue;
    }
    const serverId = asServerNoteId(sr.id);
    // Use the server's normalized values (post-clamp / post-round)
    // as the new local baseline rather than the locally-rounded copy
    // we sent. Otherwise a Retry path that follows a sibling failure
    // can mis-classify this note as "dirty" because our sent rect
    // and the server's stored rect differ by a pixel (Phase 6 audit
    // C3). Falls back to item.state for any field the server didn't
    // echo, which keeps the path safe across API shape changes.
    const baselineState: NoteState = {
      x: typeof sr.x === 'number' ? sr.x : Math.round(item.state.x),
      y: typeof sr.y === 'number' ? sr.y : Math.round(item.state.y),
      w: typeof sr.width === 'number' ? sr.width : Math.round(item.state.w),
      h: typeof sr.height === 'number' ? sr.height : Math.round(item.state.h),
      text: typeof sr.body === 'string' ? sr.body : item.state.text || '',
    };
    // Drop the temp side first (DOM gone, Map gone, actionLog
    // entries gone). Then add the fresh server-note entry under
    // the new id and render it.
    hardDeleteNote(item.noteId);
    const newNote: Note = {
      current: {...baselineState},
      initialState: {...baselineState},
      confirmedState: {...baselineState},
      isDeleted: false,
      isServerNote: true,
      everConfirmed: true,
      domElement: null,
    };
    notes.set(serverId, newNote);
    hooks!.onNoteRenderRequested(serverId);
  }
  // PUT: the just-sent state is now the server's truth. Reset
  // initialState so the next isDirty/classifyChanges sees a clean
  // baseline. Strip any actionLog history for this note (it can no
  // longer be undone — it's persisted).
  for (const item of result.successful.puts) {
    const note = notes.get(item.noteId);
    if (!note) {
      continue;
    }
    note.initialState = {...note.current};
    note.confirmedState = {...note.current};
    actionLog.delete(item.noteId);
    hooks!.onNoteVisualsChanged(item.noteId);
  }
  // DELETE: nuke locally too.
  for (const item of result.successful.deletes) {
    hardDeleteNote(item.noteId);
  }
}

/** A 4xx answer: the server refused the request, so nothing was stored. */
function isRefusal(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    err.kind === 'http' &&
    err.status !== null &&
    err.status < 500
  );
}

const RATE_LIMIT_SKIP = 'Skipped — rate limited';
const NOT_RESENT = 'not re-sent — the server could not be checked';
const UNVERIFIED_TOAST = "⚠️ Can't check the server — try again";

/**
 * Sends a classified batch, first looking up any temp note whose
 * earlier POST may have been stored (`Note.uncertainPosts`): found →
 * adopted (later edits become a PUT) and the batch is re-classified;
 * the server can't be asked → those POSTs are held back (`skipped`,
 * still unverified). PUT / DELETE / tags are always sent — only POST is
 * not idempotent. Used by Confirm and by Retry, so neither a Cancel in
 * between nor a draft restore leads to a re-POST. The send lock covers
 * the check. Skips `sendBatch` entirely when nothing is left to send.
 */
async function sendChecked(
  classified: ClassifiedChanges,
  tagDelta: TagDelta | null,
): Promise<SendBatchResult> {
  const flagged = classified.posts.filter(
    p => notes.get(p.noteId)?.uncertainPosts?.length,
  );
  let batch = classified;
  let heldBack: FailedPost[] = [];
  if (flagged.length > 0) {
    startSendingUI();
    let found: StoredPost[] | null;
    try {
      found = await findStoredPosts(flagged);
    } finally {
      endSendingUI();
    }
    if (!found) {
      hooks!.onToast(UNVERIFIED_TOAST, 'warning');
      heldBack = flagged.map(p => ({
        ...p,
        error: NOT_RESENT,
        unverified: true,
        skipped: true,
      }));
      batch = {
        ...classified,
        posts: classified.posts.filter(p => !flagged.includes(p)),
      };
    } else if (found.length > 0) {
      for (const stored of found) {
        const id = adoptStoredPost(stored);
        if (id) {
          hooks!.onNoteRenderRequested(id);
        }
      }
      batch = classifyChanges();
    }
  }
  const hasRequests =
    batch.posts.length > 0 ||
    batch.puts.length > 0 ||
    batch.deletes.length > 0 ||
    postUpdateKind(tagDelta) !== null;
  const result = hasRequests ? await sendBatch(batch, tagDelta) : emptyResult();
  result.failed.posts.push(...heldBack);
  return result;
}

/**
 * Post-sendBatch orchestration. Updates local state to mirror what
 * the server confirmed, then either:
 *   - All clear: clears actionLog, toasts, reloads after 1s.
 *   - Any failure: shows the error modal. On Retry, re-classifies
 *     (the just-applied successes are now skip-bucket entries) and
 *     re-sends, recursing through this same handler. On Cancel, the
 *     user is left in active mode with the local state already
 *     mirroring the server's partial-success truth.
 *
 * The retry path passes `tagDelta` along only when the previous
 * attempt's tag PATCH actually failed — if it had succeeded (or
 * wasn't needed), we skip it on retry rather than re-PATCHing a
 * no-op delta.
 */
/**
 * Exported for unit tests; module-internal otherwise.
 */
export async function handleSendResult(
  sent: SendBatchResult,
  tagDelta: TagDelta | null,
): Promise<void> {
  const result = await reconcileFailedPosts(sent);
  applyServerStateToLocal(result);
  // Remember, across Cancel and drafts, what each temp note sent with
  // an unknown outcome. Never cleared until the note is adopted or
  // posted: a later refusal doesn't prove an earlier POST wasn't stored.
  for (const p of result.failed.posts) {
    const note = notes.get(p.noteId);
    if (note && p.unverified && !p.skipped) {
      const known = note.uncertainPosts ?? [];
      if (!known.some(s => sameState(s, p.state))) {
        note.uncertainPosts = [...known, {...p.state}];
      }
    }
  }

  const hasFailures =
    result.failed.posts.length > 0 ||
    result.failed.puts.length > 0 ||
    result.failed.deletes.length > 0 ||
    result.failed.tagPatch !== null;

  if (!hasFailures) {
    // Defensive: applyServerStateToLocal stripped per-note entries
    // for committed items, but unchangedServer notes / drift could
    // theoretically still leave entries. Clear the rest — the
    // session is done.
    actionLog.clear();
    // Defensive draft clear — runConfirmFlow already cleared on
    // entry, but the success path is the natural "all done" gate
    // before the reload. The 1-second reload sleep below leaves a
    // tiny window where a lifecycle handler could otherwise save a
    // stale draft from the now-committed state; clearing here keeps
    // a redundant restore prompt from popping on the next entry.
    clearDraft();
    // Turns the pending highlight green until the reload (styles.ts).
    document.body.classList.add('dmna-send-success');
    hooks!.onToast('✓ Saved', 'success');
    // Brief pause so the user sees the success toast before the
    // page swaps. setMode('idle') is overkill (reload nukes
    // everything anyway) but keeps state consistent if reload
    // races against something unexpected.
    setTimeout(() => {
      setMode('idle');
      window.location.reload();
    }, 1000);
    return;
  }

  const choice = await showErrorModal(result);
  if (choice !== 'retry') {
    return;
  }

  const classified = classifyChanges();
  const retryTagDelta = result.failed.tagPatch ? tagDelta : null;
  if (!classified.hasChanges && !retryTagDelta) {
    // Nothing left to retry — this is rare (would mean failures
    // self-resolved between modal and click), but bail cleanly
    // rather than spin sendBatch on an empty payload.
    hooks!.onToast('Nothing left to retry', 'info');
    return;
  }

  const retryResult = await sendChecked(classified, retryTagDelta);
  await handleSendResult(retryResult, retryTagDelta);
}

// ---------------------------------------------------------------------------
// runConfirmFlow — top-level entry
// ---------------------------------------------------------------------------

/**
 * Phase 4 entrypoint — orchestrates classify → tag-popover →
 * sendBatch → handleSendResult. Called from `handleMenuAction
 * ('confirm')` (the arc menu's ✅ item). Async but the caller doesn't
 * await; the flow runs to completion in its own task.
 *
 * Re-entrancy: the `isSending` guard at the top covers the rare race
 * where a second Confirm click slips through (the floating button is
 * pointer-events:none during send, but defensive). Modal-open phases
 * are guarded by their own backdrops covering the floating button.
 */
export async function runConfirmFlow(): Promise<void> {
  if (isSending || isInConfirmPipeline) {
    return;
  }
  isInConfirmPipeline = true;
  try {
    // Close any open popover before showing modals or starting sends —
    // the popover is positioned above boxes but below modals; leaving
    // it open would visually layer awkwardly behind a tag modal, and
    // its textarea stays editable until sendBatch's CSS lock kicks in.
    setActiveNote(null);
    // What is read next is what gets summarized and sent: nothing may
    // be opened or made behind the Confirm popover (v6.0).
    setSelectionLocked(true);

    const classified = classifyChanges();
    // Without note changes the popover still opens for the Embed notes
    // flag alone (v6.0): in the Embed view, or with a switch value that
    // differs from the server's. Otherwise there is nothing to send.
    if (
      !classified.hasChanges &&
      getView() !== 'embed' &&
      pendingEmbedFlag() === null
    ) {
      hooks!.onToast('No changes to send', 'info');
      return;
    }

    // Always ask, even for a move-only batch: the summary is the last
    // chance to notice a box moved by accident (v5.1 Task 2.4).
    const tagDelta = await hooks!.showTagPopover(
      summarizeChanges(classified),
      needsTagPopover(classified),
    );
    if (tagDelta === null) {
      // User canceled — abort the entire Confirm flow. State
      // unchanged, user back in active mode.
      return;
    }
    if (!classified.hasChanges && postUpdateKind(tagDelta) === null) {
      hooks!.onToast('No changes to send', 'info');
      return;
    }

    // The first request is about to go out: authority passes to the
    // server. A force-quit from here on shouldn't surface a "Restore?"
    // prompt with mixed local/server state on next page entry;
    // fetchServerNotes is the canonical recovery path (PLAN D4 + D6).
    clearDraft();
    draftSaveBlocked = true;
    const result = await sendChecked(classified, tagDelta);
    await handleSendResult(result, tagDelta);
  } finally {
    isInConfirmPipeline = false;
    draftSaveBlocked = false;
    setSelectionLocked(false);
  }
}
