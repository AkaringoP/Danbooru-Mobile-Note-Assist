/**
 * Unit tests for src/state/note-collection.ts: a temp id without
 * crypto.randomUUID, other notes' texts rewritten and taken back when
 * a note is gone or changed again, and whether a note's text steps
 * rewrote others.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi — no explicit imports.
 */

import {
  actionLog,
  genNoteId,
  hasPendingOthers,
  notes,
  pushAction,
  pushTextAction,
  restoreNoteTexts,
  rewriteNoteTexts,
} from '../src/state/note-collection';
import {Note, NoteId, NoteState, asServerNoteId} from '../src/types';

const A = asServerNoteId('1');
const B = asServerNoteId('2');
const GONE = asServerNoteId('99');
const SNAP = {text: 'a', selectionStart: 0, selectionEnd: 0};

function addNote(id: NoteId, text: string): Note {
  const s: NoteState = {x: 0, y: 0, w: 10, h: 10, text};
  const note: Note = {
    current: {...s},
    initialState: {...s},
    confirmedState: {...s},
    isDeleted: false,
    isServerNote: true,
    everConfirmed: true,
    domElement: null,
  };
  notes.set(id, note);
  return note;
}

beforeEach(() => {
  notes.clear();
  actionLog.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('genNoteId', () => {
  it('without crypto.randomUUID still makes distinct temp ids a draft accepts', () => {
    vi.stubGlobal('crypto', {});
    const a = genNoteId();
    const b = genNoteId();
    expect(a).toMatch(/^temp-[A-Za-z0-9-]+$/);
    expect(b).not.toBe(a);
  });
});

describe('rewriteNoteTexts and restoreNoteTexts', () => {
  const upper = (t: string) => t.toUpperCase();

  it('a note no longer in the post is skipped both ways', () => {
    addNote(A, 'a');
    const changed = rewriteNoteTexts(
      new Map([
        [GONE, upper],
        [A, upper],
      ]),
    );
    expect(changed.map(c => c.id)).toEqual([A]);

    notes.delete(A);
    expect(() => restoreNoteTexts(changed)).not.toThrow();
  });

  it('takes back only what has not changed again since', () => {
    const a = addNote(A, 'a');
    const changed = rewriteNoteTexts(new Map([[A, upper]]));
    a.confirmedState.text = 'committed later';

    restoreNoteTexts(changed);

    expect(a.current.text).toBe('a');
    expect(a.confirmedState.text).toBe('committed later');
  });

  it('and the other way round: current edited again, confirmed taken back', () => {
    const a = addNote(A, 'a');
    const changed = rewriteNoteTexts(new Map([[A, upper]]));
    a.current.text = 'typed later';

    restoreNoteTexts(changed);

    expect(a.current.text).toBe('typed later');
    expect(a.confirmedState.text).toBe('a');
  });
});

describe('hasPendingOthers', () => {
  it('false with no steps, with steps that rewrote nothing, true once one did', () => {
    addNote(A, 'a');
    addNote(B, 'b');
    expect(hasPendingOthers(A)).toBe(false);

    pushAction(A, 'edit', notes.get(A)!.current);
    pushTextAction(A, SNAP);
    expect(hasPendingOthers(A)).toBe(false);

    const others = rewriteNoteTexts(new Map([[B, (t: string) => t + '!']]));
    pushTextAction(A, SNAP, others);
    expect(hasPendingOthers(A)).toBe(true);
    expect(hasPendingOthers(B)).toBe(false);
  });
});
