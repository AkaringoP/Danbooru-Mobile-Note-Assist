/**
 * The note collection (Layer 2 — state): the notes, their undo
 * stacks, and what a note's own state says about it (Task 7.44, split
 * out of `notes-store`, which re-exports what the rest of the script
 * reads).
 *
 * Nothing here changes the mode or the selection: those, and every
 * side effect but one, stay in `notes-store`. The one is the visuals of
 * other notes an edit rewrote, fired through the listener
 * `initNotesStore` sets (`setNoteVisualsListener`).
 */

import {
  ActionLogEntry,
  asTempNoteId,
  Note,
  NoteId,
  NoteState,
  OtherNoteText,
  TextSnapshot,
} from '../types';

let visualsListener: ((id: NoteId) => void) | null = null;

/** `notes-store.initNotesStore` passes its `onNoteVisualsChanged`. */
export function setNoteVisualsListener(fn: (id: NoteId) => void): void {
  visualsListener = fn;
}

/** Live note collection. ui/, confirm/, debug/ read entries directly. */
export const notes: Map<NoteId, Note> = new Map();

/**
 * Per-note action history. Each entry array is a stack: latest action
 * is at the end, `pop()` is the undo target. Wave 3.5 dropped global
 * Undo so all reads are per-note now — `Map<noteId, stack[]>` makes
 * `popoverUndo` / `hardDeleteNote` O(1) instead of an array reverse-
 * scan that grew with total session activity (Phase 6 audit).
 */
export const actionLog: Map<NoteId, ActionLogEntry[]> = new Map();

/** Generates a `temp-` prefixed unique id for a new (unsynced) note. */
export function genNoteId(): NoteId {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return asTempNoteId('temp-' + crypto.randomUUID());
  }
  return asTempNoteId(
    'temp-' + Math.random().toString(36).slice(2) + Date.now().toString(36),
  );
}

/**
 * Whether the note's current state diverges from its initial snapshot.
 * Drives the green ('is-dirty') visual.
 *
 * Split rule (per user feedback):
 *   - New (temp) notes are ALWAYS dirty — green is the "this isn't on
 *     the server yet" distinguisher, regardless of whether `current`
 *     happens to match `initialState`. The earlier scenario "edit,
 *     ✔, revert → blue" applies only to server notes (where the
 *     server's saved state is the natural clean baseline).
 *   - Server notes follow the universal `current ≠ initialState`
 *     rule, so an edit that's been reverted shows as clean blue.
 *
 * (Phase 4 Confirm POSTs every `!isServerNote` note regardless of
 * dirty status, so this is purely a display affordance.)
 */
export function isDirty(note: Note): boolean {
  if (!note.isServerNote) {
    return true;
  }
  const a = note.current;
  const b = note.initialState;
  return (
    a.x !== b.x ||
    a.y !== b.y ||
    a.w !== b.w ||
    a.h !== b.h ||
    a.text !== b.text
  );
}

/**
 * Pushes an action onto this note's per-note undo stack. Lazily
 * creates the stack on first push. Overloaded so `'create'` requires
 * `prevState: null` and the geometry-bearing types require a non-null
 * `NoteState` — replaces the v4.1 `as ActionLogEntry` cast (Phase 5-h
 * Task 5.30) with type-safe dispatch.
 */
export function pushAction(
  noteId: NoteId,
  type: 'create',
  prevState: null,
): void;
export function pushAction(
  noteId: NoteId,
  type: 'edit' | 'delete' | 'transform',
  prevState: NoteState,
): void;
export function pushAction(
  noteId: NoteId,
  type: 'create' | 'edit' | 'delete' | 'transform',
  prevState: NoteState | null,
): void {
  let stack = actionLog.get(noteId);
  if (!stack) {
    stack = [];
    actionLog.set(noteId, stack);
  }
  if (type === 'create') {
    stack.push({noteId, type, prevState: null});
  } else if (prevState !== null) {
    stack.push({noteId, type, prevState});
  }
}

/**
 * Pushes a `'text'` action — separate from `pushAction` because the
 * payload shape is `TextSnapshot`, not `NoteState`, and TypeScript
 * narrows the discriminated union by `type`. Callers are the style-
 * popover mutate helpers (applyWrap / applyUnwrap / applySpanStyle /
 * removeSpanStyle / applyLinkWrap / applyRubyWrap / applyRubyUnwrap),
 * each capturing the textarea value + selection just before they
 * rewrite the textarea.
 */
export function pushTextAction(
  noteId: NoteId,
  prevState: TextSnapshot,
  others: readonly OtherNoteText[] = [],
  at?: {x: number; y: number},
): void {
  let stack = actionLog.get(noteId);
  if (!stack) {
    stack = [];
    actionLog.set(noteId, stack);
  }
  stack.push({
    noteId,
    type: 'text',
    prevState,
    ...(others.length > 0 && {others}),
    ...(at && {at: {...at}}),
  });
}

/**
 * Rewrites other notes' texts for an edit made from the active note
 * (v6.0, the Order row's levels): `current` and `confirmedState` alike,
 * since the user never opened them — a later Cancel on one of them
 * must not take the change back. Returns what changed, for the active
 * note's `'text'` entry (`pushTextAction`'s `others`).
 */
export function rewriteNoteTexts(
  edits: ReadonlyMap<NoteId, (text: string) => string>,
): OtherNoteText[] {
  const changed: OtherNoteText[] = [];
  for (const [id, edit] of edits) {
    const note = notes.get(id);
    if (!note) {
      continue;
    }
    const before = {
      current: note.current.text,
      confirmed: note.confirmedState.text,
    };
    const after = {
      current: edit(before.current),
      confirmed: edit(before.confirmed),
    };
    if (
      after.current === before.current &&
      after.confirmed === before.confirmed
    ) {
      continue;
    }
    note.current.text = after.current;
    note.confirmedState.text = after.confirmed;
    changed.push({id, before, after});
    visualsListener?.(id);
  }
  return changed;
}

/**
 * Takes back other notes' texts, latest first. A text that changed
 * again since (the note was opened and edited) is left alone.
 */
export function restoreNoteTexts(others: readonly OtherNoteText[]): void {
  for (const {id, before, after} of [...others].reverse()) {
    const note = notes.get(id);
    if (!note) {
      continue;
    }
    if (note.current.text === after.current) {
      note.current.text = before.current;
    }
    if (note.confirmedState.text === after.confirmed) {
      note.confirmedState.text = before.confirmed;
    }
    visualsListener?.(id);
  }
}

/**
 * Strips every `'text'` snapshot from this note's stack while leaving
 * geometry-bearing entries (`create` / `edit` / `delete` / `transform`)
 * intact. Called from the cancel/dismiss revert paths (popoverCancel +
 * ui/popover.dismissActivePopover): both revert `current` back to
 * `confirmedState`, which makes the in-progress style-mutation
 * snapshots unreachable — leaving them on the stack would let a later
 * ↶ resurrect a markup the user just canceled (Phase 5-h Task 5.22).
 * Other notes those edits rewrote are taken back with them (v6.0).
 */
export function clearTextActionsForNote(noteId: NoteId): void {
  const stack = actionLog.get(noteId);
  if (!stack) {
    return;
  }
  for (const e of [...stack].reverse()) {
    if (e.type === 'text' && e.others) {
      restoreNoteTexts(e.others);
    }
  }
  const filtered = stack.filter(e => e.type !== 'text');
  if (filtered.length === 0) {
    actionLog.delete(noteId);
  } else {
    actionLog.set(noteId, filtered);
  }
}

export function differsFromConfirmed(note: Note): boolean {
  const a = note.current;
  const b = note.confirmedState;
  return (
    a.text !== b.text ||
    a.x !== b.x ||
    a.y !== b.y ||
    a.w !== b.w ||
    a.h !== b.h
  );
}

/** Whether a `'text'` step of the note rewrote other notes. */
export function hasPendingOthers(noteId: NoteId): boolean {
  return (actionLog.get(noteId) ?? []).some(
    e => e.type === 'text' && !!e.others?.length,
  );
}

/** A new note never ✔'d. */
export function isFreshNote(note: Note): boolean {
  return !note.isServerNote && !note.everConfirmed;
}

/**
 * Made in the Embed view: it starts with a box settings element, where
 * a box made in the Edit view starts blank.
 */
export function isCover(note: Note): boolean {
  return note.initialState.text !== '';
}

/** A fresh cover the user hasn't changed in any way yet. */
export function isUntouchedCover(note: Note): boolean {
  return isFreshNote(note) && isCover(note) && !freshNoteHasWork(note);
}

/**
 * Whether a fresh note holds work worth keeping: typed text for a text
 * box; for a cover, any change — text, box settings, place or size —
 * since it is never blank.
 */
export function freshNoteHasWork(note: Note): boolean {
  if (!isCover(note)) {
    return note.current.text.trim() !== '';
  }
  const a = note.current;
  const b = note.initialState;
  return (
    a.text !== b.text ||
    a.x !== b.x ||
    a.y !== b.y ||
    a.w !== b.w ||
    a.h !== b.h
  );
}

/**
 * ✔ semantics without the selection change. Other notes the edits of
 * this checkpoint rewrote move from their `'text'` entries onto the
 * `'edit'` entry: a later Cancel or dismiss (which drops `'text'`
 * entries) must not take back what was committed, and ↶ of the
 * checkpoint takes them back with it.
 */
export function commitCheckpoint(noteId: NoteId, note: Note): void {
  const others = takeOthersFromTextActions(noteId);
  let stack = actionLog.get(noteId);
  if (!stack) {
    stack = [];
    actionLog.set(noteId, stack);
  }
  stack.push({
    noteId,
    type: 'edit',
    prevState: {...note.confirmedState},
    ...(others.length > 0 && {others}),
  });
  note.confirmedState = {...note.current};
  note.everConfirmed = true;
}

/** Oldest first, as `restoreNoteTexts` expects one entry's list. */
function takeOthersFromTextActions(noteId: NoteId): OtherNoteText[] {
  const taken: OtherNoteText[] = [];
  for (const e of actionLog.get(noteId) ?? []) {
    if (e.type === 'text' && e.others) {
      taken.push(...e.others);
      delete e.others;
    }
  }
  return taken;
}
