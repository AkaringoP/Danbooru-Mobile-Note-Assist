/**
 * Draft snapshots (Layer 2 — state; v4.1 force-quit / OS-kill recovery,
 * Task 7.44 split out of `notes-store`): the live collection to a
 * snapshot and back. `state/draft` owns localStorage and the schema
 * and knows nothing of the store; this module sits above the store and
 * goes through its mode and selection functions, so a restore runs the
 * same steps (and hooks) as the user's own actions.
 */

import {
  ActionLogEntry,
  asServerNoteId,
  asTempNoteId,
  Note,
  NoteId,
  OtherNoteText,
} from '../types';
import {fetchPostMeta} from '../api/posts';
import {MSG_IMAGE_INFO_FAILED} from '../config';
import {DraftSnapshot, SerializedNote} from './draft';
import {freshNoteHasWork, isFreshNote} from './note-collection';
import {
  actionLog,
  discardAll,
  getActiveNoteId,
  getMode,
  notes,
  notesStoreHooks,
  setActiveNote,
  setMode,
} from './notes-store';
import {getEmbedSwitch, setEmbedSwitch} from './post-embed';

/**
 * Whether the current state is worth persisting as a draft.
 *
 * v4.1.0 used `mode === 'active' && notes.size > 0`, which surfaced
 * a misleading Restore prompt for two no-work cases:
 *   - all boxes are server-side with no local edits (round-trips via
 *     `fetchServerNotes` on the next entry anyway)
 *   - the user opened a fresh-new temp box but never typed into it
 *     (just exercising the popover) — saving it would restore an
 *     empty rectangle nobody asked for
 *
 * v4.1.1 tightens the gate: save iff there's actually user work to
 * preserve. "User work" = anything `hasPendingChanges` covers (the
 * Confirm-flush-bound bucket: dirty server edits, soft-deletes,
 * committed temps), plus a fresh-new temp with non-empty text (typed
 * input that hasn't been ✔'d yet — Confirm would silently drop it
 * but losing the user's typing to a force-quit is the wrong default).
 */
export function hasContentToSave(): boolean {
  if (getMode() !== 'active') return false;
  if (notes.size === 0) return false;
  if (notesStoreHooks().hasPendingChanges()) return true;
  for (const note of notes.values()) {
    if (isFreshNote(note) && !note.isDeleted && freshNoteHasWork(note)) {
      return true;
    }
  }
  return false;
}

/**
 * Produces a JSON-serializable snapshot of the live collection +
 * mode + active selection. Spreads each top-level value so the
 * snapshot is decoupled from subsequent live mutations — caller
 * (typically a lifecycle handler in main.ts) doesn't have to worry
 * about saveDraft running concurrently with state writes.
 *
 * `Note.domElement` is stripped — DOM refs can't be JSON-serialized
 * meaningfully and the first post-restore render produces fresh
 * boxes anyway. Branded NoteIds appear as plain strings post-
 * serialize; `applyDraftSnapshot` re-brands at the load boundary.
 */
export function serializeForDraft(): DraftSnapshot {
  const serializedNotes: Array<[string, SerializedNote]> = [];
  for (const [id, note] of notes.entries()) {
    serializedNotes.push([
      id,
      {
        current: {...note.current},
        initialState: {...note.initialState},
        confirmedState: {...note.confirmedState},
        isDeleted: note.isDeleted,
        isServerNote: note.isServerNote,
        everConfirmed: note.everConfirmed,
        ...(note.uncertainPosts?.length
          ? {uncertainPosts: note.uncertainPosts.map(s => ({...s}))}
          : {}),
      },
    ]);
  }
  const serializedActionLog: Array<[string, ActionLogEntry[]]> = [];
  for (const [id, stack] of actionLog.entries()) {
    serializedActionLog.push([id, stack.map(e => ({...e}))]);
  }
  const embedSwitch = getEmbedSwitch();
  return {
    mode: getMode(),
    activeNoteId: getActiveNoteId(),
    notes: serializedNotes,
    actionLog: serializedActionLog,
    ...(embedSwitch !== null && {embedSwitch}),
  };
}

/**
 * Restores a draft snapshot into the live collection. The trust
 * boundary for rebranding JSON-stripped NoteIds — every `string` id
 * coming out of the snapshot is routed through `rebrandNoteId`
 * before it touches the typed Map keys.
 *
 * Caller (main.ts boot path, Task 3.2) decides when this is safe.
 * Typical flow: idle mode at boot → user taps "Restore" on the
 * prompt → applyDraftSnapshot. Less-typical (mode already active):
 * tear-down still runs cleanly, setMode is a no-op, populate +
 * render proceed.
 *
 * Order:
 *   1. Tear down current state.
 *   2. Populate Map + actionLog from snapshot.
 *   3. Await `fetchPostMeta` before rendering. v4.1.1 fix: at first
 *      page entry `originalWidth` is 0 until `enterActiveMode`'s
 *      async meta fetch lands, but v4.1.0 rendered immediately after
 *      setMode — so boxes plotted with a zero denominator in the
 *      coord transform, producing wildly off geometry and overlap
 *      that looked like some boxes had been dropped. Pre-fetching
 *      here guarantees a valid denominator at render time.
 *   4. setMode(snapshot.mode). enterActiveMode dedupes the in-flight
 *      meta fetch via `getPostMetaPromise`, then fetches server
 *      notes — `addServerNote` no-ops for ids already in the Map,
 *      so draft wins for shared ids and server-side additions since
 *      the save get picked up.
 *   5. Render every restored box, then re-establish active selection.
 */
export async function applyDraftSnapshot(
  snapshot: DraftSnapshot,
): Promise<void> {
  // 1. Tear down
  discardAll();

  // 2. Populate. Re-brand at the load boundary.
  setEmbedSwitch(snapshot.embedSwitch ?? null);
  for (const [rawId, snote] of snapshot.notes) {
    const noteId = rebrandNoteId(rawId);
    const note: Note = {
      current: {...snote.current},
      initialState: {...snote.initialState},
      confirmedState: {...snote.confirmedState},
      isDeleted: snote.isDeleted,
      isServerNote: snote.isServerNote,
      everConfirmed: snote.everConfirmed,
      ...(snote.uncertainPosts?.length
        ? {uncertainPosts: snote.uncertainPosts.map(s => ({...s}))}
        : {}),
      domElement: null,
    };
    notes.set(noteId, note);
  }
  for (const [rawId, entries] of snapshot.actionLog) {
    const noteId = rebrandNoteId(rawId);
    // Each entry carries its own noteId field too — rebrand both the
    // Map key and the inner reference for consistency. Switch on
    // `type` so TypeScript narrows the discriminated union per arm
    // (Phase 5-h Task 5.30) instead of needing the prior
    // `as ActionLogEntry` cast on a spread.
    const rebranded: ActionLogEntry[] = entries.map(e => {
      switch (e.type) {
        case 'create':
          return {noteId, type: 'create', prevState: null};
        case 'edit':
          return {
            noteId,
            type: 'edit',
            prevState: e.prevState,
            ...rebrandOthers(e.others),
          };
        case 'delete':
          return {noteId, type: 'delete', prevState: e.prevState};
        case 'transform':
          return {noteId, type: 'transform', prevState: e.prevState};
        case 'text':
          return {
            noteId,
            type: 'text',
            prevState: e.prevState,
            ...rebrandOthers(e.others),
            ...(e.at && {at: {...e.at}}),
          };
      }
    });
    actionLog.set(noteId, rebranded);
  }

  // 3. Pre-fetch post meta when restoring into active mode, so the
  //    image-space → display-space transform has a non-zero
  //    denominator at render time (v4.1.1).
  if (snapshot.mode === 'active') {
    try {
      await fetchPostMeta();
    } catch (err) {
      notesStoreHooks().onToast(MSG_IMAGE_INFO_FAILED, 'error', err);
    }
  }

  // 4. Mode transition. setMode handles body class / activeModeGen /
  //    onModeChanged hook itself.
  setMode(snapshot.mode);

  // 5. Render restored boxes in one pass + re-establish active selection.
  if (notes.size > 0) {
    notesStoreHooks().onNotesAdded([...notes.keys()]);
  }
  if (snapshot.activeNoteId !== null) {
    const activeId = rebrandNoteId(snapshot.activeNoteId);
    if (notes.has(activeId)) {
      setActiveNote(activeId);
    }
  }
}

/**
 * Rebrands a stringified NoteId at the draft-load boundary. The
 * `temp-` prefix is the runtime tell — `genNoteId` is the sole
 * producer of temp ids, and server ids are numeric (never start
 * with `temp-`). Plain `string` → branded `NoteId`.
 */
function rebrandNoteId(rawId: string): NoteId {
  return rawId.startsWith('temp-')
    ? asTempNoteId(rawId)
    : asServerNoteId(rawId);
}

function rebrandOthers(others: readonly OtherNoteText[] | undefined): {
  others?: OtherNoteText[];
} {
  if (!others?.length) {
    return {};
  }
  return {
    others: others.map(o => ({
      id: rebrandNoteId(o.id),
      before: {...o.before},
      after: {...o.after},
    })),
  };
}
