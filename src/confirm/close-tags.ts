/**
 * Closes the tags the notes about to be sent leave open (Layer 3 —
 * confirm; Task 7.67), since Danbooru refuses such a body.
 *
 * Only a note whose body goes out as new text is touched: the server
 * takes an old body with open tags back unchanged (a move, a resize).
 * The change is made to the note itself, not to a copy for the
 * request, so the local copy stays what the server has after a send
 * that failed in part. The Confirm summary shows how many.
 */

import {NOTE_BODY_MAX_LENGTH} from '../config';
import {notes} from '../state/notes-store';
import {serverNoteBodyLength} from '../utils/note-body';
import {closeNoteTags} from '../utils/note-tags';
import {NoteId} from '../types';
import {classifyChanges} from './classify';

/** Returns the notes it changed. */
export function closeTagsToSend(): NoteId[] {
  const {posts, puts} = classifyChanges();
  const changed: NoteId[] = [];
  for (const {noteId} of [...posts, ...puts.filter(p => p.textChanged)]) {
    const note = notes.get(noteId)!;
    const text = note.current.text;
    const closed = closeNoteTags(text);
    if (
      closed === text ||
      // Too long to be stored: the server's answer about the open tag
      // tells the user more.
      serverNoteBodyLength(closed) > NOTE_BODY_MAX_LENGTH
    ) {
      continue;
    }
    note.current.text = closed;
    if (note.confirmedState.text === text) {
      note.confirmedState.text = closed;
    }
    changed.push(noteId);
  }
  return changed;
}
