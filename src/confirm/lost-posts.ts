/**
 * POSTs whose answer was lost (Layer 3 — confirm; v5.1, Task 7.46
 * split out of `confirm/batch`). A POST that failed without a refusal
 * may have been stored: these look such notes up among the post's live
 * notes (`confirm/reconcile.matchCommittedPosts`) and adopt the ones
 * found, so a Retry or a later Confirm never POSTs them twice.
 */

import {SCRIPT_NAME} from '../config';
import {
  asServerNoteId,
  isServerNoteId,
  Note,
  NoteId,
  NoteState,
} from '../types';
import {fetchServerNotes, ServerNoteDescriptor} from '../api/notes';
import {hardDeleteNote, isDirty, notes} from '../state/notes-store';
import {PendingPost} from './classify';
import {matchCommittedPosts} from './reconcile';
import {SendBatchResult, SuccessfulPost} from './send-result';

/**
 * Splits POSTs into the ones the server already stored (lost response)
 * and the rest, by matching them against the post's live notes. Server
 * ids already in the local collection or in `extraKnownIds` (created by
 * this batch) are never candidates. Resolves `null` when the live notes
 * can't be fetched.
 */
async function findCommittedPosts<T extends PendingPost>(
  posts: T[],
  extraKnownIds: number[],
): Promise<{committed: SuccessfulPost[]; rest: T[]} | null> {
  let serverNotes;
  try {
    serverNotes = await fetchServerNotes();
  } catch (err) {
    console.warn(`[${SCRIPT_NAME}] could not verify failed POSTs`, err);
    return null;
  }
  const known = new Set<string>([
    ...[...notes.keys()].filter(isServerNoteId),
    ...extraKnownIds.map(String),
  ]);
  const pairs = matchCommittedPosts(posts, serverNotes, known);
  const matched = new Set<PendingPost>(pairs.map(p => p.post));
  return {
    committed: pairs.map(({post, serverNote}) => ({
      noteId: post.noteId,
      state: post.state,
      serverResponse: serverNote,
    })),
    rest: posts.filter(p => !matched.has(p)),
  };
}

/**
 * Adopts failed POSTs that the server stored anyway (lost response) as
 * successes. Only POSTs whose outcome is unknown are looked up; when the
 * live notes can't be fetched they simply stay unverified.
 */
export async function reconcileFailedPosts(
  result: SendBatchResult,
): Promise<SendBatchResult> {
  const uncertain = result.failed.posts.filter(p => p.unverified && !p.skipped);
  if (uncertain.length === 0) {
    return result;
  }
  const createdIds = result.successful.posts.flatMap(p =>
    typeof p.serverResponse?.id === 'number' ? [p.serverResponse.id] : [],
  );
  const found = await findCommittedPosts(uncertain, createdIds);
  if (!found || found.committed.length === 0) {
    return result;
  }
  const adopted = new Set(found.committed.map(c => c.noteId));
  return {
    ...result,
    successful: {
      ...result.successful,
      posts: [...result.successful.posts, ...found.committed],
    },
    failed: {
      ...result.failed,
      posts: result.failed.posts.filter(p => !adopted.has(p.noteId)),
    },
  };
}

export function sameState(a: NoteState, b: NoteState): boolean {
  return (
    a.x === b.x &&
    a.y === b.y &&
    a.w === b.w &&
    a.h === b.h &&
    a.text === b.text
  );
}

export interface StoredPost {
  noteId: NoteId;
  sent: NoteState;
  serverNote: ServerNoteDescriptor;
}

/**
 * Looks for the notes that `uncertainPosts` may have created. A stored
 * copy can already be loaded locally as an ordinary server note (a
 * draft restore loads it), so clean local server notes are candidates
 * too; edited or soft-deleted ones are not. One match per temp note.
 * Resolves `null` when the live notes can't be fetched.
 */
export async function findStoredPosts(
  flagged: PendingPost[],
): Promise<StoredPost[] | null> {
  let serverNotes;
  try {
    serverNotes = await fetchServerNotes();
  } catch (err) {
    console.warn(`[${SCRIPT_NAME}] could not check unverified POSTs`, err);
    return null;
  }
  const excluded = new Set<string>(
    [...notes.entries()]
      .filter(([id, n]) => isServerNoteId(id) && (n.isDeleted || isDirty(n)))
      .map(([id]) => id),
  );
  const attempts = flagged.flatMap(p =>
    (notes.get(p.noteId)?.uncertainPosts ?? []).map(state => ({
      noteId: p.noteId,
      state,
    })),
  );
  const pairs = matchCommittedPosts(attempts, serverNotes, excluded);
  return pairs
    .filter(
      (m, i) => pairs.findIndex(o => o.post.noteId === m.post.noteId) === i,
    )
    .map(({post, serverNote}) => ({
      noteId: post.noteId,
      sent: post.state,
      serverNote,
    }));
}

/**
 * Replaces a temp note with the server note its lost POST created — or
 * folds it into that note when it is already loaded. Edits made after
 * the POST stay on the note, so the next classification sends them as
 * a PUT; an unedited note takes the server's (normalized) values.
 * Returns the server note's id, for the caller to render; null when the
 * temp note is gone.
 */
export function adoptStoredPost({
  noteId,
  sent,
  serverNote: sn,
}: StoredPost): NoteId | null {
  const temp = notes.get(noteId);
  if (!temp) {
    return null;
  }
  const serverId = asServerNoteId(sn.id);
  const stored: NoteState = {
    x: sn.x,
    y: sn.y,
    w: sn.width,
    h: sn.height,
    text: sn.body ?? '',
  };
  const edited = !sameState(temp.current, sent);
  const note: Note = notes.get(serverId) ?? {
    current: {...stored},
    initialState: {...stored},
    confirmedState: {...stored},
    isDeleted: false,
    isServerNote: true,
    everConfirmed: true,
    domElement: null,
  };
  if (edited) {
    note.current = {...temp.current};
    note.confirmedState = {...temp.current};
    note.everConfirmed = true;
  }
  hardDeleteNote(noteId);
  notes.set(serverId, note);
  return serverId;
}
