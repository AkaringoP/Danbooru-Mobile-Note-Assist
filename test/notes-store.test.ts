/**
 * Unit tests for src/state/notes-store.ts.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi — no explicit imports.
 */

import {
  ActionLogEntry,
  Note,
  NoteState,
  asServerNoteId,
  asTempNoteId,
} from '../src/types';
import {
  NotesStoreHooks,
  actionLog,
  areNotesLoading,
  createNewNote,
  createTempNote,
  discardAll,
  genNoteId,
  getActiveNoteId,
  getMode,
  hardDeleteNote,
  initNotesStore,
  isDirty,
  notes,
  popoverCancel,
  popoverConfirm,
  popoverDelete,
  popoverUndo,
  pushTextAction,
  pushAction,
  rewriteNoteTexts,
  selectView,
  setActiveNote,
  setMode,
  toggleEditMode,
} from '../src/state/notes-store';
import {
  applyDraftSnapshot,
  hasContentToSave,
  serializeForDraft,
} from '../src/state/draft-snapshot';
import {
  getEmbedSwitch,
  getView,
  resetPostEmbedForTest,
  setEmbedSwitch,
} from '../src/state/post-embed';
import {isServerNoteId} from '../src/types';
import type {DraftSnapshot} from '../src/state/draft';

// ---------------------------------------------------------------------------
// Mocks for the api/* deps that enterActiveMode awaits
// ---------------------------------------------------------------------------

vi.mock('../src/api/posts', () => ({
  fetchPostMeta: vi.fn(() => Promise.resolve()),
}));
vi.mock('../src/api/notes', () => ({
  fetchServerNotes: vi.fn(() => Promise.resolve([])),
}));

const native = vi.hoisted(() => ({active: false}));
vi.mock('../src/state/native-conflict', () => ({
  getIsNativeActive: () => native.active,
}));

import {fetchPostMeta} from '../src/api/posts';
import {fetchServerNotes, ServerNoteDescriptor} from '../src/api/notes';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const BASE: NoteState = {x: 0, y: 0, w: 100, h: 100, text: ''};

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    current: {...BASE},
    initialState: {...BASE},
    confirmedState: {...BASE},
    isDeleted: false,
    isServerNote: false,
    everConfirmed: false,
    domElement: null,
    ...overrides,
  };
}

function makeHooks(): NotesStoreHooks {
  return {
    onActiveChanged: vi.fn(),
    onNoteRenderRequested: vi.fn(),
    onNoteVisualsChanged: vi.fn(),
    onNoteRemoved: vi.fn(),
    onModeChanged: vi.fn(),
    onViewChanged: vi.fn(),
    onToast: vi.fn(),
    onReopenMenuRequested: vi.fn(),
    hasPendingChanges: vi.fn(() => false),
    onTextUndo: vi.fn(),
    onNotesAdded: vi.fn(),
  };
}

let hooks: NotesStoreHooks;

beforeEach(() => {
  notes.clear();
  actionLog.clear();
  hooks = makeHooks();
  initNotesStore(hooks);
  setActiveNote(null);
  native.active = false;
  vi.mocked(fetchPostMeta).mockReset().mockResolvedValue({width: 0, height: 0});
  vi.mocked(fetchServerNotes).mockReset().mockResolvedValue([]);
});

afterEach(() => {
  // Drain any in-flight enterActiveMode by transitioning to idle. The
  // module-level mode/gen counters leak across tests otherwise.
  if (getMode() === 'active') {
    setMode('idle');
  }
});

// ---------------------------------------------------------------------------
// genNoteId
// ---------------------------------------------------------------------------

describe('genNoteId', () => {
  it('returns a TempNoteId starting with "temp-"', () => {
    const id = genNoteId();
    expect(typeof id).toBe('string');
    expect(id.startsWith('temp-')).toBe(true);
  });

  it('returns distinct ids on successive calls', () => {
    const a = genNoteId();
    const b = genNoteId();
    expect(a).not.toBe(b);
  });
});

// ---------------------------------------------------------------------------
// isDirty — split rule (temp always dirty / server compares 5 axes)
// ---------------------------------------------------------------------------

describe('isDirty — split rule', () => {
  it('temp note is always dirty even when current === initialState', () => {
    expect(isDirty(makeNote({isServerNote: false}))).toBe(true);
  });

  it('server note with current === initialState is clean', () => {
    expect(isDirty(makeNote({isServerNote: true}))).toBe(false);
  });

  it('server note with x diff is dirty', () => {
    expect(
      isDirty(
        makeNote({
          isServerNote: true,
          current: {...BASE, x: 1},
          initialState: {...BASE},
        }),
      ),
    ).toBe(true);
  });

  it('server note with y diff is dirty', () => {
    expect(
      isDirty(
        makeNote({
          isServerNote: true,
          current: {...BASE, y: 1},
          initialState: {...BASE},
        }),
      ),
    ).toBe(true);
  });

  it('server note with w diff is dirty', () => {
    expect(
      isDirty(
        makeNote({
          isServerNote: true,
          current: {...BASE, w: 1},
          initialState: {...BASE},
        }),
      ),
    ).toBe(true);
  });

  it('server note with h diff is dirty', () => {
    expect(
      isDirty(
        makeNote({
          isServerNote: true,
          current: {...BASE, h: 1},
          initialState: {...BASE},
        }),
      ),
    ).toBe(true);
  });

  it('server note with text diff is dirty', () => {
    expect(
      isDirty(
        makeNote({
          isServerNote: true,
          current: {...BASE, text: 'edited'},
          initialState: {...BASE, text: ''},
        }),
      ),
    ).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// pushAction — per-type prevState shape, lazy stack creation
// ---------------------------------------------------------------------------

describe('pushAction', () => {
  it('lazily creates the per-note stack on first push', () => {
    const id = asTempNoteId('temp-push-1');
    expect(actionLog.has(id)).toBe(false);
    pushAction(id, 'create', null);
    expect(actionLog.get(id)?.length).toBe(1);
  });

  it("'create' pushes an entry with prevState=null", () => {
    const id = asTempNoteId('temp-push-create');
    pushAction(id, 'create', null);
    const entry = actionLog.get(id)![0];
    expect(entry.type).toBe('create');
    expect(entry.prevState).toBeNull();
    expect(entry.noteId).toBe(id);
  });

  it("'edit' pushes an entry with NoteState prevState", () => {
    const id = asServerNoteId('100');
    const prev: NoteState = {...BASE, text: 'before'};
    pushAction(id, 'edit', prev);
    const entry = actionLog.get(id)![0];
    expect(entry.type).toBe('edit');
    expect(entry.prevState).toEqual(prev);
  });

  it("'delete' pushes an entry with NoteState prevState", () => {
    const id = asServerNoteId('101');
    const prev: NoteState = {...BASE, x: 50};
    pushAction(id, 'delete', prev);
    const entry = actionLog.get(id)![0];
    expect(entry.type).toBe('delete');
    expect(entry.prevState).toEqual(prev);
  });

  it("'transform' pushes an entry with NoteState prevState", () => {
    const id = asServerNoteId('102');
    const prev: NoteState = {...BASE, w: 200, h: 200};
    pushAction(id, 'transform', prev);
    const entry = actionLog.get(id)![0];
    expect(entry.type).toBe('transform');
    expect(entry.prevState).toEqual(prev);
  });

  it('pushes onto the existing stack on subsequent calls (latest is tail)', () => {
    const id = asTempNoteId('temp-push-stack');
    pushAction(id, 'create', null);
    pushAction(id, 'edit', {...BASE, text: 'first'});
    pushAction(id, 'edit', {...BASE, text: 'second'});
    const stack = actionLog.get(id)!;
    expect(stack.length).toBe(3);
    expect(stack[0].type).toBe('create');
    expect(stack[2].type).toBe('edit');
    expect(
      (stack[2] as ActionLogEntry & {prevState: NoteState}).prevState.text,
    ).toBe('second');
  });
});

// ---------------------------------------------------------------------------
// setActiveNote — onActiveChanged firing rules
// ---------------------------------------------------------------------------

describe('setActiveNote', () => {
  it('null → null is idempotent (no firing)', () => {
    setActiveNote(null);
    expect(hooks.onActiveChanged).not.toHaveBeenCalled();
  });

  it('null → id fires onActiveChanged(null, id)', () => {
    const id = asTempNoteId('temp-active-1');
    setActiveNote(id);
    expect(hooks.onActiveChanged).toHaveBeenCalledTimes(1);
    expect(hooks.onActiveChanged).toHaveBeenCalledWith(null, id);
    expect(getActiveNoteId()).toBe(id);
  });

  it('id → null fires onActiveChanged(prev, null)', () => {
    const id = asTempNoteId('temp-active-2');
    setActiveNote(id);
    vi.mocked(hooks.onActiveChanged).mockClear();
    setActiveNote(null);
    expect(hooks.onActiveChanged).toHaveBeenCalledTimes(1);
    expect(hooks.onActiveChanged).toHaveBeenCalledWith(id, null);
  });

  it('id → other id fires onActiveChanged(prev, next)', () => {
    const a = asTempNoteId('temp-active-a');
    const b = asTempNoteId('temp-active-b');
    setActiveNote(a);
    vi.mocked(hooks.onActiveChanged).mockClear();
    setActiveNote(b);
    expect(hooks.onActiveChanged).toHaveBeenCalledWith(a, b);
  });

  it('same id → same id is idempotent', () => {
    const id = asTempNoteId('temp-active-same');
    setActiveNote(id);
    vi.mocked(hooks.onActiveChanged).mockClear();
    setActiveNote(id);
    expect(hooks.onActiveChanged).not.toHaveBeenCalled();
  });
});

describe('setActiveNote — over the 5000 limit, the box stays selected', () => {
  const OVER = 'x'.repeat(5001);

  it('a fresh new box over the limit is neither switched away from nor committed', () => {
    const a = createTempNote({...BASE});
    const b = createTempNote({...BASE, x: 200});
    popoverConfirm(b);
    setActiveNote(a);
    notes.get(a)!.current.text = OVER;
    vi.mocked(hooks.onActiveChanged).mockClear();

    setActiveNote(b);

    expect(getActiveNoteId()).toBe(a);
    expect(notes.get(a)!.everConfirmed).toBe(false);
    expect(hooks.onActiveChanged).not.toHaveBeenCalled();
    expect(hooks.onToast).toHaveBeenCalledWith(
      expect.stringMatching(/5000/),
      'warning',
    );
  });

  it('an edited server note over the limit stays selected too', () => {
    const server = asServerNoteId('77');
    notes.set(server, makeNote({isServerNote: true}));
    const other = createTempNote({...BASE, x: 300});
    popoverConfirm(other);
    setActiveNote(server);
    notes.get(server)!.current.text = OVER;

    setActiveNote(other);

    expect(getActiveNoteId()).toBe(server);
  });

  it('exactly 5000 switches normally', () => {
    const a = createTempNote({...BASE});
    const b = createTempNote({...BASE, x: 200});
    popoverConfirm(b);
    setActiveNote(a);
    notes.get(a)!.current.text = 'x'.repeat(5000);

    setActiveNote(b);

    expect(getActiveNoteId()).toBe(b);
  });

  it('Cancel and Delete still close an over-limit box', () => {
    const server = asServerNoteId('78');
    notes.set(server, makeNote({isServerNote: true}));
    setActiveNote(server);
    notes.get(server)!.current.text = OVER;
    popoverCancel(server);
    expect(getActiveNoteId()).toBeNull();
    expect(notes.get(server)!.current.text).toBe('');

    const fresh = createTempNote({...BASE});
    setActiveNote(fresh);
    notes.get(fresh)!.current.text = OVER;
    popoverDelete(fresh);
    expect(getActiveNoteId()).toBeNull();
    expect(notes.has(fresh)).toBe(false);
  });
});

describe('setActiveNote — leaving a fresh new box (Task 1.6)', () => {
  it('switching to another note checkpoints typed text like ✔', () => {
    const a = createTempNote({...BASE, text: ''});
    const b = createTempNote({...BASE, x: 200});
    popoverConfirm(b);
    setActiveNote(a);
    notes.get(a)!.current.text = 'typed, no ✔';

    setActiveNote(b);

    const note = notes.get(a)!;
    expect(note.everConfirmed).toBe(true);
    expect(note.confirmedState.text).toBe('typed, no ✔');
    expect(actionLog.get(a)!.map(e => e.type)).toEqual(['create', 'edit']);
    expect(getActiveNoteId()).toBe(b);
    expect(hooks.onActiveChanged).toHaveBeenLastCalledWith(a, b);
  });

  it('the auto-checkpoint can be undone with ↶', () => {
    const a = createTempNote({...BASE});
    const b = createTempNote({...BASE, x: 200});
    setActiveNote(a);
    notes.get(a)!.current.text = 'typed';
    setActiveNote(b);

    popoverUndo(a);

    expect(notes.get(a)!.current.text).toBe('');
    expect(notes.get(a)!.confirmedState.text).toBe('');
  });

  it('a blank new box is removed on switch', () => {
    const a = createTempNote({...BASE});
    const b = createTempNote({...BASE, x: 200});
    setActiveNote(a);
    notes.get(a)!.current.text = '   ';
    vi.mocked(hooks.onActiveChanged).mockClear();

    setActiveNote(b);

    expect(notes.has(a)).toBe(false);
    expect(actionLog.has(a)).toBe(false);
    expect(hooks.onNoteRemoved).toHaveBeenCalledWith(a);
    expect(getActiveNoteId()).toBe(b);
    expect(hooks.onActiveChanged).toHaveBeenLastCalledWith(null, b);
  });

  it('committed temps and server notes switch unchanged', () => {
    const temp = createTempNote({...BASE, text: 'x'});
    popoverConfirm(temp);
    const server = asServerNoteId('42');
    notes.set(server, makeNote({isServerNote: true}));
    const other = createTempNote({...BASE, x: 300});
    popoverConfirm(other);

    setActiveNote(temp);
    notes.get(temp)!.current.text = 'edited';
    setActiveNote(server);
    expect(notes.get(temp)!.confirmedState.text).toBe('x');
    expect(actionLog.get(temp)!.map(e => e.type)).toEqual(['create', 'edit']);

    notes.get(server)!.current.text = 'edited';
    setActiveNote(other);
    expect(notes.get(server)!.everConfirmed).toBe(false);
    expect(actionLog.has(server)).toBe(false);
  });

  it('clearing the selection (null) leaves a fresh new box as it was', () => {
    const a = createTempNote({...BASE});
    setActiveNote(a);
    notes.get(a)!.current.text = 'typed';

    setActiveNote(null);

    expect(notes.get(a)!.everConfirmed).toBe(false);
    expect(actionLog.get(a)!.map(e => e.type)).toEqual(['create']);
  });
});

// ---------------------------------------------------------------------------
// discardAll
// ---------------------------------------------------------------------------

describe('discardAll', () => {
  it('clears notes + actionLog + active selection and fires onNoteRemoved per note', () => {
    const a = asTempNoteId('temp-discard-a');
    const b = asTempNoteId('temp-discard-b');
    notes.set(a, makeNote());
    notes.set(b, makeNote());
    pushAction(a, 'create', null);
    setActiveNote(a);
    vi.mocked(hooks.onNoteRemoved).mockClear();
    vi.mocked(hooks.onActiveChanged).mockClear();

    discardAll();

    expect(notes.size).toBe(0);
    expect(actionLog.size).toBe(0);
    expect(getActiveNoteId()).toBeNull();
    expect(hooks.onNoteRemoved).toHaveBeenCalledTimes(2);
    expect(hooks.onActiveChanged).toHaveBeenCalledWith(a, null);
  });
});

// ---------------------------------------------------------------------------
// hardDeleteNote
// ---------------------------------------------------------------------------

describe('hardDeleteNote', () => {
  it('removes the note + actionLog entries + fires onNoteRemoved', () => {
    const id = asTempNoteId('temp-hard-1');
    notes.set(id, makeNote());
    pushAction(id, 'create', null);

    hardDeleteNote(id);

    expect(notes.has(id)).toBe(false);
    expect(actionLog.has(id)).toBe(false);
    expect(hooks.onNoteRemoved).toHaveBeenCalledWith(id);
  });

  it('clears active selection when deleting the active note', () => {
    const id = asTempNoteId('temp-hard-active');
    notes.set(id, makeNote());
    setActiveNote(id);
    vi.mocked(hooks.onActiveChanged).mockClear();

    hardDeleteNote(id);

    expect(getActiveNoteId()).toBeNull();
    expect(hooks.onActiveChanged).toHaveBeenCalledWith(id, null);
  });

  it('leaves active selection alone when deleting a non-active note', () => {
    const active = asTempNoteId('temp-hard-keep-active');
    const target = asTempNoteId('temp-hard-target');
    notes.set(active, makeNote());
    notes.set(target, makeNote());
    setActiveNote(active);
    vi.mocked(hooks.onActiveChanged).mockClear();

    hardDeleteNote(target);

    expect(getActiveNoteId()).toBe(active);
    expect(hooks.onActiveChanged).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// Loading server notes / createTempNote
// ---------------------------------------------------------------------------

describe('loading server notes', () => {
  async function load(...loaded: ServerNoteDescriptor[]): Promise<void> {
    vi.mocked(fetchServerNotes).mockResolvedValueOnce(loaded);
    setMode('active');
    await vi.waitFor(() =>
      expect(notes.has(asServerNoteId(loaded[0].id))).toBe(true),
    );
    await Promise.resolve();
  }

  function makeServerDescriptor(
    overrides: Partial<ServerNoteDescriptor> = {},
  ): ServerNoteDescriptor {
    return {
      id: 555,
      x: 10,
      y: 20,
      width: 30,
      height: 40,
      body: 'hello',
      ...overrides,
    } as ServerNoteDescriptor;
  }

  it('inserts a server note with all three state copies and isServerNote=true', async () => {
    await load(makeServerDescriptor());
    const id = asServerNoteId(555);
    const note = notes.get(id)!;
    expect(note.isServerNote).toBe(true);
    expect(note.everConfirmed).toBe(false);
    expect(note.isDeleted).toBe(false);
    expect(note.current).toEqual({x: 10, y: 20, w: 30, h: 40, text: 'hello'});
    expect(note.initialState).toEqual(note.current);
    expect(note.confirmedState).toEqual(note.current);
    expect(hooks.onNotesAdded).toHaveBeenCalledWith([id]);
  });

  it('skips an id it already has', async () => {
    await load(
      makeServerDescriptor({id: 100}),
      makeServerDescriptor({id: 100, body: 'changed'}),
    );
    expect(notes.size).toBe(1);
    expect(notes.get(asServerNoteId(100))!.current.text).toBe('hello');
    expect(hooks.onNotesAdded).toHaveBeenCalledWith([asServerNoteId(100)]);
  });

  it('coerces missing body to empty string', async () => {
    await load(makeServerDescriptor({id: 200, body: undefined}));
    expect(notes.get(asServerNoteId(200))!.current.text).toBe('');
  });
});

describe('createTempNote', () => {
  it('creates a TempNoteId-keyed note + 1 create action + render hook', () => {
    const state: NoteState = {x: 5, y: 5, w: 50, h: 50, text: 'tmp'};
    const id = createTempNote(state);

    expect(id.startsWith('temp-')).toBe(true);
    const note = notes.get(id)!;
    expect(note.isServerNote).toBe(false);
    expect(note.everConfirmed).toBe(false);
    expect(note.isDeleted).toBe(false);
    expect(note.current).toEqual(state);
    expect(note.initialState).toEqual(state);
    expect(note.confirmedState).toEqual(state);
    expect(actionLog.get(id)).toHaveLength(1);
    expect(actionLog.get(id)![0].type).toBe('create');
    expect(actionLog.get(id)![0].prevState).toBeNull();
    expect(hooks.onNoteRenderRequested).toHaveBeenCalledWith(id);
  });

  it('returns distinct ids on successive calls', () => {
    const a = createTempNote({...BASE});
    const b = createTempNote({...BASE});
    expect(a).not.toBe(b);
  });
});

// ---------------------------------------------------------------------------
// popoverConfirm — ✔ checkpoint commit + edit log push
// ---------------------------------------------------------------------------

describe('popoverConfirm', () => {
  it('pushes an edit entry with the prior confirmedState and copies current → confirmedState', () => {
    const id = asServerNoteId('300');
    const initial: NoteState = {...BASE, text: 'initial'};
    notes.set(
      id,
      makeNote({
        isServerNote: true,
        current: {...BASE, text: 'edited'},
        initialState: initial,
        confirmedState: initial,
      }),
    );
    setActiveNote(id);
    vi.mocked(hooks.onActiveChanged).mockClear();
    vi.mocked(hooks.onNoteVisualsChanged).mockClear();

    popoverConfirm(id);

    const note = notes.get(id)!;
    expect(note.confirmedState).toEqual({...BASE, text: 'edited'});
    expect(note.everConfirmed).toBe(true);
    const stack = actionLog.get(id)!;
    expect(stack[stack.length - 1].type).toBe('edit');
    expect(
      (stack[stack.length - 1] as ActionLogEntry & {prevState: NoteState})
        .prevState,
    ).toEqual(initial);
    expect(hooks.onActiveChanged).toHaveBeenCalledWith(id, null);
    // B4 (v4.1 Phase 4): visuals refresh is handled via the
    // onActiveChanged path; popoverConfirm / popoverDelete no longer
    // fire the redundant onNoteVisualsChanged they used to in v3.1.1.
    expect(hooks.onNoteVisualsChanged).not.toHaveBeenCalled();
  });

  it('is a no-op when the noteId is missing from the Map', () => {
    const ghost = asServerNoteId('999');
    popoverConfirm(ghost);
    expect(actionLog.has(ghost)).toBe(false);
    expect(hooks.onNoteVisualsChanged).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// popoverCancel — ✖ revert / hardDelete fresh-new
// ---------------------------------------------------------------------------

describe('popoverCancel', () => {
  it('hard-deletes a fresh-new temp note (!isServerNote && !everConfirmed)', () => {
    const id = asTempNoteId('temp-cancel-fresh');
    notes.set(id, makeNote({isServerNote: false, everConfirmed: false}));
    pushAction(id, 'create', null);
    setActiveNote(id);
    vi.mocked(hooks.onNoteRemoved).mockClear();

    popoverCancel(id);

    expect(notes.has(id)).toBe(false);
    expect(actionLog.has(id)).toBe(false);
    expect(hooks.onNoteRemoved).toHaveBeenCalledWith(id);
  });

  it('reverts current → confirmedState on a confirmed temp note', () => {
    const id = asTempNoteId('temp-cancel-confirmed');
    const confirmed: NoteState = {...BASE, x: 1, text: 'committed'};
    notes.set(
      id,
      makeNote({
        isServerNote: false,
        everConfirmed: true,
        current: {...BASE, x: 99, text: 'pending'},
        confirmedState: confirmed,
      }),
    );
    setActiveNote(id);
    vi.mocked(hooks.onActiveChanged).mockClear();
    vi.mocked(hooks.onNoteRenderRequested).mockClear();

    popoverCancel(id);

    expect(notes.get(id)!.current).toEqual(confirmed);
    expect(hooks.onNoteRenderRequested).toHaveBeenCalledWith(id);
    expect(hooks.onActiveChanged).toHaveBeenCalledWith(id, null);
    // Note still in collection
    expect(notes.has(id)).toBe(true);
  });

  it('reverts current → confirmedState on a server note', () => {
    const id = asServerNoteId('400');
    const confirmed: NoteState = {...BASE, x: 5, text: 'server'};
    notes.set(
      id,
      makeNote({
        isServerNote: true,
        everConfirmed: false,
        current: {...BASE, x: 99},
        confirmedState: confirmed,
        initialState: confirmed,
      }),
    );
    setActiveNote(id);

    popoverCancel(id);

    expect(notes.get(id)!.current).toEqual(confirmed);
    expect(notes.has(id)).toBe(true);
  });

  it('is a no-op for a missing noteId', () => {
    popoverCancel(asTempNoteId('temp-ghost'));
    expect(hooks.onNoteRenderRequested).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// popoverDelete — 🗑 routing (fresh-new hard / confirmed soft)
// ---------------------------------------------------------------------------

describe('popoverDelete', () => {
  it('hard-deletes a fresh-new temp note', () => {
    const id = asTempNoteId('temp-del-fresh');
    notes.set(id, makeNote({isServerNote: false, everConfirmed: false}));
    pushAction(id, 'create', null);

    popoverDelete(id);

    expect(notes.has(id)).toBe(false);
    expect(hooks.onNoteRemoved).toHaveBeenCalledWith(id);
  });

  it('soft-deletes a confirmed temp note + pushes a delete action', () => {
    const id = asTempNoteId('temp-del-confirmed');
    notes.set(
      id,
      makeNote({
        isServerNote: false,
        everConfirmed: true,
        current: {...BASE, text: 'committed'},
      }),
    );
    setActiveNote(id);
    vi.mocked(hooks.onActiveChanged).mockClear();

    popoverDelete(id);

    expect(notes.get(id)!.isDeleted).toBe(true);
    const stack = actionLog.get(id)!;
    expect(stack[stack.length - 1].type).toBe('delete');
    expect(
      (stack[stack.length - 1] as ActionLogEntry & {prevState: NoteState})
        .prevState.text,
    ).toBe('committed');
    expect(hooks.onActiveChanged).toHaveBeenCalledWith(id, null);
    // B4 (v4.1 Phase 4): visuals refresh is handled via the
    // onActiveChanged path; popoverConfirm / popoverDelete no longer
    // fire the redundant onNoteVisualsChanged they used to in v3.1.1.
    expect(hooks.onNoteVisualsChanged).not.toHaveBeenCalled();
  });

  it('soft-deletes a server note (always confirmed-equivalent)', () => {
    const id = asServerNoteId('500');
    notes.set(id, makeNote({isServerNote: true, everConfirmed: false}));

    popoverDelete(id);

    expect(notes.get(id)!.isDeleted).toBe(true);
    expect(actionLog.get(id)![0].type).toBe('delete');
  });
});

// ---------------------------------------------------------------------------
// popoverUndo — action-type-specific reverse
// ---------------------------------------------------------------------------

describe('popoverUndo', () => {
  it('emits Nothing-to-undo toast on empty stack', () => {
    const id = asTempNoteId('temp-undo-empty');
    notes.set(id, makeNote());

    popoverUndo(id);

    expect(hooks.onToast).toHaveBeenCalledWith(
      'Nothing to undo for this note',
      'info',
    );
    expect(notes.has(id)).toBe(true);
  });

  it("'create' undo hard-deletes the note (cancels creation)", () => {
    const id = createTempNote({...BASE});
    vi.mocked(hooks.onNoteRemoved).mockClear();

    popoverUndo(id);

    expect(notes.has(id)).toBe(false);
    expect(hooks.onNoteRemoved).toHaveBeenCalledWith(id);
  });

  it("'edit' undo restores current AND confirmedState to the prevState snapshot", () => {
    const id = asServerNoteId('600');
    const prior: NoteState = {...BASE, text: 'priorCommit'};
    notes.set(
      id,
      makeNote({
        isServerNote: true,
        current: {...BASE, text: 'newCommit'},
        confirmedState: {...BASE, text: 'newCommit'},
        initialState: prior,
      }),
    );
    pushAction(id, 'edit', prior);

    popoverUndo(id);

    const note = notes.get(id)!;
    expect(note.current).toEqual(prior);
    expect(note.confirmedState).toEqual(prior);
    expect(hooks.onNoteRenderRequested).toHaveBeenCalledWith(id);
  });

  it("'delete' undo flips isDeleted=false and restores current", () => {
    const id = asServerNoteId('601');
    const stateAtDelete: NoteState = {...BASE, x: 7};
    notes.set(
      id,
      makeNote({
        isServerNote: true,
        isDeleted: true,
        current: {...BASE, x: 999},
      }),
    );
    pushAction(id, 'delete', stateAtDelete);

    popoverUndo(id);

    const note = notes.get(id)!;
    expect(note.isDeleted).toBe(false);
    expect(note.current).toEqual(stateAtDelete);
    expect(hooks.onNoteRenderRequested).toHaveBeenCalledWith(id);
  });

  it("'transform' undo restores geometry only — text and confirmedState untouched", () => {
    const id = asServerNoteId('602');
    const beforeDrag: NoteState = {...BASE, x: 1, y: 1, w: 10, h: 10};
    notes.set(
      id,
      makeNote({
        isServerNote: true,
        current: {x: 99, y: 99, w: 50, h: 50, text: 'typed-after-drag'},
        confirmedState: {...BASE, text: 'priorConfirm'},
      }),
    );
    pushAction(id, 'transform', beforeDrag);

    popoverUndo(id);

    const note = notes.get(id)!;
    expect(note.current.x).toBe(1);
    expect(note.current.y).toBe(1);
    expect(note.current.w).toBe(10);
    expect(note.current.h).toBe(10);
    // text preserved (not from prevState, not from confirmedState)
    expect(note.current.text).toBe('typed-after-drag');
    // confirmedState untouched
    expect(note.confirmedState.text).toBe('priorConfirm');
    expect(hooks.onNoteRenderRequested).toHaveBeenCalledWith(id);
  });

  it('pops the latest entry only (subsequent undo gets the prior entry)', () => {
    const id = asServerNoteId('603');
    notes.set(id, makeNote({isServerNote: true}));
    const e1: NoteState = {...BASE, x: 1};
    const e2: NoteState = {...BASE, x: 2};
    pushAction(id, 'edit', e1);
    pushAction(id, 'edit', e2);

    popoverUndo(id);
    expect(notes.get(id)!.current).toEqual(e2);

    popoverUndo(id);
    expect(notes.get(id)!.current).toEqual(e1);
  });

  it('cleans up the empty stack after the last entry is popped', () => {
    const id = asServerNoteId('604');
    notes.set(id, makeNote({isServerNote: true}));
    pushAction(id, 'edit', {...BASE});

    popoverUndo(id);

    expect(actionLog.has(id)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// setMode + enterActiveMode (gen-counter cancellation)
// ---------------------------------------------------------------------------

describe('setMode — basic transitions', () => {
  it('idle → idle is idempotent (no firing)', () => {
    setMode('idle');
    expect(hooks.onModeChanged).not.toHaveBeenCalled();
  });

  it('idle → active fires onModeChanged("active")', () => {
    setMode('active');
    expect(hooks.onModeChanged).toHaveBeenCalledWith('active');
    expect(document.body.classList.contains('dmna-mode-active')).toBe(true);
  });

  it('active → idle runs discardAll, removes body class, fires onModeChanged("idle")', async () => {
    setMode('active');
    // Seed a note so discardAll has something to remove.
    const id = asTempNoteId('temp-mode-cleanup');
    notes.set(id, makeNote());
    vi.mocked(hooks.onNoteRemoved).mockClear();
    vi.mocked(hooks.onModeChanged).mockClear();

    setMode('idle');

    expect(hooks.onModeChanged).toHaveBeenCalledWith('idle');
    expect(document.body.classList.contains('dmna-mode-active')).toBe(false);
    expect(notes.size).toBe(0);
    expect(hooks.onNoteRemoved).toHaveBeenCalledWith(id);

    // Drain microtasks so the in-flight enterActiveMode (started by the
    // earlier setMode('active')) hits its gen check and exits silently.
    await Promise.resolve();
    await Promise.resolve();
  });
});

describe('enterActiveMode — gen-counter cancellation', () => {
  it('a fast off-toggle while fetchPostMeta is in flight adds no server note', async () => {
    let resolveMeta!: (v: {width: number; height: number}) => void;
    vi.mocked(fetchPostMeta).mockReturnValueOnce(
      new Promise<{width: number; height: number}>(r => {
        resolveMeta = r;
      }),
    );
    vi.mocked(fetchServerNotes).mockResolvedValue([
      {
        id: 1,
        x: 0,
        y: 0,
        width: 10,
        height: 10,
        body: '',
      } as ServerNoteDescriptor,
    ]);

    setMode('active');
    setMode('idle'); // bumps gen → next await tick cancels

    resolveMeta({width: 0, height: 0});
    await Promise.resolve();
    await Promise.resolve();

    // Should NOT have hit fetchServerNotes (mode/gen mismatch caught
    // it after fetchPostMeta resolved).
    expect(fetchServerNotes).not.toHaveBeenCalled();
    expect(notes.size).toBe(0);
  });

  it('a fast off-toggle while fetchServerNotes is in flight adds no server note', async () => {
    let resolveServerNotes!: (notes: ServerNoteDescriptor[]) => void;
    vi.mocked(fetchServerNotes).mockReturnValueOnce(
      new Promise<ServerNoteDescriptor[]>(r => {
        resolveServerNotes = r;
      }),
    );

    setMode('active');
    // Allow fetchPostMeta to resolve and enterActiveMode to advance to
    // the fetchServerNotes await.
    await Promise.resolve();
    await Promise.resolve();

    setMode('idle'); // gen bumps before fetchServerNotes resolves

    resolveServerNotes([
      {
        id: 99,
        x: 0,
        y: 0,
        width: 10,
        height: 10,
        body: '',
      } as ServerNoteDescriptor,
    ]);
    await Promise.resolve();
    await Promise.resolve();

    expect(notes.size).toBe(0);
    expect(notes.has(asServerNoteId(99))).toBe(false);
  });

  it('happy path: fetches resolve while gen unchanged → server notes are added', async () => {
    vi.mocked(fetchServerNotes).mockResolvedValueOnce([
      {
        id: 7,
        x: 1,
        y: 2,
        width: 3,
        height: 4,
        body: 'srv',
      } as ServerNoteDescriptor,
    ]);

    setMode('active');
    // Drain the two awaits inside enterActiveMode.
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(notes.has(asServerNoteId(7))).toBe(true);
    expect(notes.get(asServerNoteId(7))!.current).toEqual({
      x: 1,
      y: 2,
      w: 3,
      h: 4,
      text: 'srv',
    });
  });

  it('fetchPostMeta rejection emits a toast and aborts (no server-note fetch)', async () => {
    const err = new Error('meta down');
    vi.mocked(fetchPostMeta).mockRejectedValueOnce(err);

    setMode('active');
    await Promise.resolve();
    await Promise.resolve();

    expect(hooks.onToast).toHaveBeenCalledWith(
      "⚠️ Couldn't load image info — try again",
      'error',
      err,
    );
    expect(fetchServerNotes).not.toHaveBeenCalled();
  });

  it('fetchServerNotes rejection emits a toast and leaves the collection empty', async () => {
    const err = new Error('notes down');
    vi.mocked(fetchServerNotes).mockRejectedValueOnce(err);

    setMode('active');
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(hooks.onToast).toHaveBeenCalledWith(
      "⚠️ Couldn't load notes — try again",
      'error',
      err,
    );
    expect(notes.size).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// Draft serialization helpers (v4.1)
// ---------------------------------------------------------------------------

describe('enterActiveMode — batch render (Task 3.5)', () => {
  it('adds every server note, then fires one onNotesAdded and no per-note renders', async () => {
    const descriptors = Array.from({length: 50}, (_, i) => ({
      id: 3000 + i,
      x: i,
      y: i,
      width: 10,
      height: 10,
      body: 'n' + i,
    }));
    vi.mocked(fetchServerNotes).mockResolvedValueOnce(descriptors);

    setMode('active');
    await vi.waitFor(() => expect(hooks.onNotesAdded).toHaveBeenCalled());

    expect(notes.size).toBe(50);
    expect(hooks.onNoteRenderRequested).not.toHaveBeenCalled();
    expect(hooks.onNotesAdded).toHaveBeenCalledTimes(1);
    expect(vi.mocked(hooks.onNotesAdded).mock.calls[0][0]).toHaveLength(50);
  });

  it('notes already in the collection (restored draft) are kept and not re-announced', async () => {
    const id = asServerNoteId('3100');
    notes.set(
      id,
      makeNote({isServerNote: true, current: {...BASE, text: 'mine'}}),
    );
    vi.mocked(fetchServerNotes).mockResolvedValueOnce([
      {id: 3100, x: 0, y: 0, width: 1, height: 1, body: 'server'},
      {id: 3101, x: 0, y: 0, width: 1, height: 1, body: 'new'},
    ]);

    setMode('active');
    await vi.waitFor(() => expect(hooks.onNotesAdded).toHaveBeenCalled());

    expect(notes.get(id)!.current.text).toBe('mine');
    expect(hooks.onNotesAdded).toHaveBeenCalledWith(['3101']);
  });
});

describe('no new note while the notes load (Task 7.14)', () => {
  const RECT = {x: 10, y: 10, w: 50, h: 50};

  it('until the notes are in, a new note is refused; then it is made', async () => {
    let resolveNotes!: (n: ServerNoteDescriptor[]) => void;
    vi.mocked(fetchServerNotes).mockReturnValueOnce(
      new Promise<ServerNoteDescriptor[]>(r => {
        resolveNotes = r;
      }),
    );
    setMode('active');
    expect(areNotesLoading()).toBe(true);
    expect(createNewNote(RECT)).toBeNull();
    await vi.waitFor(() => expect(fetchServerNotes).toHaveBeenCalled());
    expect(createNewNote(RECT)).toBeNull();
    expect(notes.size).toBe(0);

    resolveNotes([{id: 9, x: 0, y: 0, width: 5, height: 5, body: 'old'}]);
    await vi.waitFor(() => expect(areNotesLoading()).toBe(false));
    expect(createNewNote(RECT)).not.toBeNull();
    expect(notes.size).toBe(2);
  });

  it('a failed load lets notes be made, as before', async () => {
    vi.mocked(fetchServerNotes).mockRejectedValueOnce(new Error('down'));
    setMode('active');
    await vi.waitFor(() => expect(areNotesLoading()).toBe(false));
    expect(createNewNote(RECT)).not.toBeNull();
  });

  it('a draft restored into Edit shows its notes at once and waits for the rest', async () => {
    let resolveNotes!: (n: ServerNoteDescriptor[]) => void;
    vi.mocked(fetchServerNotes).mockReturnValueOnce(
      new Promise<ServerNoteDescriptor[]>(r => {
        resolveNotes = r;
      }),
    );
    const draftNote = {
      current: {...RECT, text: 'draft'},
      initialState: {...RECT, text: ''},
      confirmedState: {...RECT, text: 'draft'},
      isDeleted: false,
      isServerNote: false,
      everConfirmed: true,
    };
    await applyDraftSnapshot({
      mode: 'active',
      activeNoteId: null,
      notes: [['temp-draft-1', draftNote]],
      actionLog: [],
    });

    expect(notes.size).toBe(1);
    expect(hooks.onNotesAdded).toHaveBeenCalledWith(['temp-draft-1']);
    expect(areNotesLoading()).toBe(true);
    expect(createNewNote(RECT)).toBeNull();

    resolveNotes([{id: 9, x: 0, y: 0, width: 5, height: 5, body: 'old'}]);
    await vi.waitFor(() => expect(areNotesLoading()).toBe(false));
    expect([...notes.keys()].sort()).toEqual(['9', 'temp-draft-1']);
    expect(createNewNote(RECT)).not.toBeNull();
  });

  it('turning off ends the wait; a stale load does not end a new one', async () => {
    let resolveFirst!: (n: ServerNoteDescriptor[]) => void;
    vi.mocked(fetchServerNotes)
      .mockReturnValueOnce(
        new Promise<ServerNoteDescriptor[]>(r => {
          resolveFirst = r;
        }),
      )
      .mockReturnValueOnce(new Promise<ServerNoteDescriptor[]>(() => {}));
    setMode('active');
    await vi.waitFor(() => expect(fetchServerNotes).toHaveBeenCalledTimes(1));
    setMode('idle');
    expect(areNotesLoading()).toBe(false);
    setMode('active');
    await vi.waitFor(() => expect(fetchServerNotes).toHaveBeenCalledTimes(2));
    resolveFirst([]);
    await Promise.resolve();
    await Promise.resolve();
    expect(areNotesLoading()).toBe(true);
  });
});

describe('hasContentToSave', () => {
  it('returns false in idle mode', () => {
    // Module starts idle after beforeEach
    expect(getMode()).toBe('idle');
    expect(hasContentToSave()).toBe(false);
  });

  it('returns false in active mode with empty notes Map', async () => {
    setMode('active');
    // Drain async tail — notes Map stays empty (fetchServerNotes returns [])
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    expect(notes.size).toBe(0);
    expect(hasContentToSave()).toBe(false);
  });

  it('returns true in active mode when a fresh-new temp has text typed', async () => {
    setMode('active');
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();

    // v4.1.1: a fresh-new temp without text is a no-op trial state
    // (saving would surface a misleading Restore prompt). With text
    // it counts as user work even before Confirm.
    const id = asTempNoteId('temp-hcts-1');
    notes.set(id, {
      current: {x: 0, y: 0, w: 10, h: 10, text: 'typed input'},
      initialState: {x: 0, y: 0, w: 10, h: 10, text: ''},
      confirmedState: {x: 0, y: 0, w: 10, h: 10, text: ''},
      isDeleted: false,
      isServerNote: false,
      everConfirmed: false,
      domElement: null,
    });

    expect(hasContentToSave()).toBe(true);
  });
});

describe('serializeForDraft', () => {
  const BASE_STATE = {x: 1, y: 2, w: 3, h: 4, text: 'hello'};

  it('produces a snapshot containing each note in serialized form', () => {
    const id = asTempNoteId('temp-ser-1');
    notes.set(id, {
      current: {...BASE_STATE},
      initialState: {...BASE_STATE},
      confirmedState: {...BASE_STATE},
      isDeleted: false,
      isServerNote: false,
      everConfirmed: false,
      domElement: null,
    });

    const snap = serializeForDraft();

    expect(snap.notes).toHaveLength(1);
    expect(snap.notes[0][0]).toBe(id);
    expect(snap.notes[0][1].current).toEqual(BASE_STATE);
  });

  it('strips Note.domElement from each serialized entry', () => {
    const id = asTempNoteId('temp-ser-dom');
    const el = document.createElement('div');
    notes.set(id, {
      current: {...BASE_STATE},
      initialState: {...BASE_STATE},
      confirmedState: {...BASE_STATE},
      isDeleted: false,
      isServerNote: false,
      everConfirmed: false,
      domElement: el,
    });

    const snap = serializeForDraft();
    const serializedNote = snap.notes[0][1];

    expect('domElement' in serializedNote).toBe(false);
  });

  it('deep-clones NoteState — mutating note.current.x after serialize does not affect snapshot', () => {
    const id = asTempNoteId('temp-ser-clone');
    const note = {
      current: {x: 10, y: 0, w: 5, h: 5, text: ''},
      initialState: {x: 10, y: 0, w: 5, h: 5, text: ''},
      confirmedState: {x: 10, y: 0, w: 5, h: 5, text: ''},
      isDeleted: false,
      isServerNote: false,
      everConfirmed: false,
      domElement: null,
    };
    notes.set(id, note);

    const snap = serializeForDraft();
    note.current.x = 999;

    expect(snap.notes[0][1].current.x).toBe(10);
  });

  it('carries actionLog entries with cloned objects — mutating an entry post-serialize does not affect snapshot', () => {
    const id = asTempNoteId('temp-ser-log');
    notes.set(id, {
      current: {...BASE_STATE},
      initialState: {...BASE_STATE},
      confirmedState: {...BASE_STATE},
      isDeleted: false,
      isServerNote: false,
      everConfirmed: false,
      domElement: null,
    });
    pushAction(id, 'edit', {...BASE_STATE, x: 5});
    const originalStack = actionLog.get(id)!;

    const snap = serializeForDraft();
    // Mutate the original entry after serialize
    (originalStack[0] as {type: string}).type = 'transform';

    expect(snap.actionLog[0][1][0].type).toBe('edit');
  });

  it('carries mode and activeNoteId from current state', () => {
    const id = asTempNoteId('temp-ser-active');
    notes.set(id, {
      current: {...BASE_STATE},
      initialState: {...BASE_STATE},
      confirmedState: {...BASE_STATE},
      isDeleted: false,
      isServerNote: false,
      everConfirmed: false,
      domElement: null,
    });
    setActiveNote(id);

    const snap = serializeForDraft();

    expect(snap.activeNoteId).toBe(id);
  });
});

describe('draft round-trip of uncertainPosts (review #1)', () => {
  it('serializes the sent states and restores them', async () => {
    const id = createTempNote({...BASE, text: 'x'});
    popoverConfirm(id);
    notes.get(id)!.uncertainPosts = [{...BASE, text: 'x'}];
    const snap = serializeForDraft();
    expect(snap.notes[0][1].uncertainPosts).toEqual([{...BASE, text: 'x'}]);

    await applyDraftSnapshot(snap);

    expect(notes.get(id)!.uncertainPosts).toEqual([{...BASE, text: 'x'}]);
  });

  it('leaves the field out when there is nothing uncertain', () => {
    popoverConfirm(createTempNote({...BASE, text: 'x'}));
    expect('uncertainPosts' in serializeForDraft().notes[0][1]).toBe(false);
  });
});

describe('applyDraftSnapshot', () => {
  it('clears existing state before populating — onNoteRemoved fires for each prior note', async () => {
    const prior = asTempNoteId('temp-prior');
    notes.set(prior, {
      current: {x: 0, y: 0, w: 1, h: 1, text: ''},
      initialState: {x: 0, y: 0, w: 1, h: 1, text: ''},
      confirmedState: {x: 0, y: 0, w: 1, h: 1, text: ''},
      isDeleted: false,
      isServerNote: false,
      everConfirmed: false,
      domElement: null,
    });
    vi.mocked(hooks.onNoteRemoved).mockClear();

    const snap: DraftSnapshot = {
      mode: 'idle',
      activeNoteId: null,
      notes: [],
      actionLog: [],
    };
    await applyDraftSnapshot(snap);

    expect(hooks.onNoteRemoved).toHaveBeenCalledWith(prior);
    expect(notes.has(prior)).toBe(false);
  });

  it('rebrands temp- prefix ids as TempNoteId', async () => {
    const snap: DraftSnapshot = {
      mode: 'idle',
      activeNoteId: null,
      notes: [
        [
          'temp-rebrand-1',
          {
            current: {x: 0, y: 0, w: 1, h: 1, text: ''},
            initialState: {x: 0, y: 0, w: 1, h: 1, text: ''},
            confirmedState: {x: 0, y: 0, w: 1, h: 1, text: ''},
            isDeleted: false,
            isServerNote: false,
            everConfirmed: false,
          },
        ],
      ],
      actionLog: [],
    };
    await applyDraftSnapshot(snap);

    const key = [...notes.keys()][0];
    expect(key).toMatch(/^temp-/);
    expect(isServerNoteId(key)).toBe(false);
  });

  it('rebrands numeric ids as ServerNoteId', async () => {
    const snap: DraftSnapshot = {
      mode: 'idle',
      activeNoteId: null,
      notes: [
        [
          '9999',
          {
            current: {x: 0, y: 0, w: 1, h: 1, text: ''},
            initialState: {x: 0, y: 0, w: 1, h: 1, text: ''},
            confirmedState: {x: 0, y: 0, w: 1, h: 1, text: ''},
            isDeleted: false,
            isServerNote: true,
            everConfirmed: false,
          },
        ],
      ],
      actionLog: [],
    };
    await applyDraftSnapshot(snap);

    const key = [...notes.keys()][0];
    expect(isServerNoteId(key)).toBe(true);
    expect(key).toBe('9999');
  });

  it('renders restored notes in one batch (onNotesAdded), not per note', async () => {
    vi.mocked(hooks.onNoteRenderRequested).mockClear();
    const snap: DraftSnapshot = {
      mode: 'idle',
      activeNoteId: null,
      notes: [
        [
          'temp-render-a',
          {
            current: {x: 0, y: 0, w: 1, h: 1, text: ''},
            initialState: {x: 0, y: 0, w: 1, h: 1, text: ''},
            confirmedState: {x: 0, y: 0, w: 1, h: 1, text: ''},
            isDeleted: false,
            isServerNote: false,
            everConfirmed: false,
          },
        ],
        [
          'temp-render-b',
          {
            current: {x: 0, y: 0, w: 1, h: 1, text: ''},
            initialState: {x: 0, y: 0, w: 1, h: 1, text: ''},
            confirmedState: {x: 0, y: 0, w: 1, h: 1, text: ''},
            isDeleted: false,
            isServerNote: false,
            everConfirmed: false,
          },
        ],
      ],
      actionLog: [],
    };
    await applyDraftSnapshot(snap);

    expect(hooks.onNoteRenderRequested).not.toHaveBeenCalled();
    expect(hooks.onNotesAdded).toHaveBeenCalledTimes(1);
    expect(hooks.onNotesAdded).toHaveBeenCalledWith([
      'temp-render-a',
      'temp-render-b',
    ]);
  });

  it('calls setMode with snapshot.mode — verified via onModeChanged hook', async () => {
    // Start in idle, snapshot is also idle — setMode is a no-op for same mode.
    // Use a snapshot with 'active' to force the transition and observe the hook.
    vi.mocked(hooks.onModeChanged).mockClear();
    const snap: DraftSnapshot = {
      mode: 'active',
      activeNoteId: null,
      notes: [],
      actionLog: [],
    };
    await applyDraftSnapshot(snap);

    expect(hooks.onModeChanged).toHaveBeenCalledWith('active');
  });

  it('does not call setActiveNote when snapshot.activeNoteId is not in restored Map', async () => {
    // Drain any previous active mode
    if (getMode() === 'active') {
      setMode('idle');
    }
    vi.mocked(hooks.onActiveChanged).mockClear();

    const snap: DraftSnapshot = {
      mode: 'idle',
      // Points to a note that is not in snapshot.notes
      activeNoteId: 'temp-missing-from-notes',
      notes: [],
      actionLog: [],
    };
    await applyDraftSnapshot(snap);

    // setActiveNote(id) would have fired onActiveChanged(null, id);
    // since the id is not in the restored Map, it should not be called.
    const activeCalls = vi
      .mocked(hooks.onActiveChanged)
      .mock.calls.filter(([, next]) => next !== null);
    expect(activeCalls).toHaveLength(0);
  });

  it('round-trip: seed → serializeForDraft → discardAll → applyDraftSnapshot → state matches', async () => {
    // Seed state
    const id1 = asTempNoteId('temp-rt-1');
    const id2 = asServerNoteId('8888');
    const state1 = {x: 5, y: 6, w: 7, h: 8, text: 'one'};
    const state2 = {x: 9, y: 10, w: 11, h: 12, text: 'two'};

    notes.set(id1, {
      current: {...state1},
      initialState: {...state1},
      confirmedState: {...state1},
      isDeleted: false,
      isServerNote: false,
      everConfirmed: false,
      domElement: null,
    });
    notes.set(id2, {
      current: {...state2},
      initialState: {...state2},
      confirmedState: {...state2},
      isDeleted: false,
      isServerNote: true,
      everConfirmed: false,
      domElement: null,
    });
    pushAction(id1, 'create', null);
    setActiveNote(id1);

    // We need to set mode to active for serializeForDraft to include it,
    // but to avoid async fetch side effects we set mode field manually
    // via the snapshot rather than calling setMode('active') here.
    const snap = serializeForDraft();
    // Override mode to idle so applyDraftSnapshot doesn't trigger active fetch
    snap.mode = 'idle';
    snap.activeNoteId = null;

    discardAll();
    expect(notes.size).toBe(0);

    await applyDraftSnapshot(snap);

    // Notes should be restored with matching keys
    expect(notes.has(id1)).toBe(true);
    expect(notes.has(id2)).toBe(true);
    expect(notes.get(id1)!.current).toEqual(state1);
    expect(notes.get(id2)!.current).toEqual(state2);
    // actionLog restored
    expect(actionLog.has(id1)).toBe(true);
    expect(actionLog.get(id1)![0].type).toBe('create');
    // mode
    expect(getMode()).toBe('idle');
  });
});

describe('applyDraftSnapshot — what a draft brings back', () => {
  const STATE = {x: 1, y: 2, w: 30, h: 40, text: 'kept'};
  const stored = (isServerNote: boolean) => ({
    current: {...STATE},
    initialState: {...STATE},
    confirmedState: {...STATE},
    isDeleted: false,
    isServerNote,
    everConfirmed: false,
  });

  it('keeps delete and transform steps with their states, under the new id', async () => {
    const prev = {...STATE, x: 9};
    const snap: DraftSnapshot = {
      mode: 'idle',
      activeNoteId: null,
      notes: [['4321', stored(true)]],
      actionLog: [
        [
          '4321',
          [
            {
              noteId: asServerNoteId('4321'),
              type: 'transform',
              prevState: prev,
            },
            {noteId: asServerNoteId('4321'), type: 'delete', prevState: STATE},
          ],
        ],
      ],
    };

    await applyDraftSnapshot(snap);

    const id = asServerNoteId('4321');
    expect(actionLog.get(id)).toEqual([
      {noteId: id, type: 'transform', prevState: prev},
      {noteId: id, type: 'delete', prevState: STATE},
    ]);
  });

  it('selects the note that was open when it is in the draft', async () => {
    const snap: DraftSnapshot = {
      mode: 'idle',
      activeNoteId: 'temp-open-1',
      notes: [['temp-open-1', stored(false)]],
      actionLog: [],
    };

    await applyDraftSnapshot(snap);

    expect(getActiveNoteId()).toBe(asTempNoteId('temp-open-1'));
  });
});

describe('hasContentToSave — edits the Confirm would send', () => {
  it('is true for a server note with pending changes, without a fresh note', async () => {
    setMode('active');
    await Promise.resolve();
    notes.set(asServerNoteId('77'), makeNote({isServerNote: true}));
    vi.mocked(hooks.hasPendingChanges).mockReturnValue(true);

    expect(hasContentToSave()).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// selectView — arc menu Edit / Embed (v6.0 Task 6.8)
// ---------------------------------------------------------------------------

describe('selectView (Task 6.8)', () => {
  function toasts(): string[] {
    return vi.mocked(hooks.onToast).mock.calls.map(c => c[0]);
  }

  it('enters active mode in the Embed view with no notes on the post', () => {
    selectView('embed');

    expect(getMode()).toBe('active');
    expect(getView()).toBe('embed');
    expect(notes.size).toBe(0);
    expect(toasts()).toEqual(['Embed mode on']);
  });

  it('enters the Edit view from Edit, as before', () => {
    selectView('note');

    expect(getMode()).toBe('active');
    expect(getView()).toBe('note');
    expect(toasts()).toEqual(['Edit mode on']);
  });

  it('stays idle in the Edit view while the native editor is open', () => {
    native.active = true;

    selectView('embed');

    expect(getMode()).toBe('idle');
    expect(getView()).toBe('note');
    expect(hooks.onModeChanged).not.toHaveBeenCalled();
  });

  it('switches the view only, keeping notes, undo and the draft content', () => {
    selectView('note');
    const id = createTempNote({...BASE, text: 'kept'});
    popoverConfirm(id);
    const before = serializeForDraft();
    vi.mocked(hooks.onToast).mockClear();

    selectView('embed');

    expect(getMode()).toBe('active');
    expect(getView()).toBe('embed');
    expect(hooks.onViewChanged).toHaveBeenCalledWith('embed');
    expect(serializeForDraft()).toEqual(before);
    expect(toasts()).toEqual(['Embed mode on']);

    selectView('note');
    expect(getView()).toBe('note');
    expect(serializeForDraft()).toEqual(before);
  });

  it('turns off on the current view, through the discard prompt', () => {
    selectView('embed');
    vi.mocked(hooks.hasPendingChanges).mockReturnValue(true);
    const confirmSpy = vi.fn(() => false);
    vi.stubGlobal('confirm', confirmSpy);

    selectView('embed');
    expect(getMode()).toBe('active');
    expect(hooks.onReopenMenuRequested).toHaveBeenCalled();

    confirmSpy.mockReturnValue(true);
    selectView('embed');
    expect(getMode()).toBe('idle');
    expect(getView()).toBe('note');
    expect(toasts()).toContain('Embed mode off');
    vi.unstubAllGlobals();
  });

  it('turns off from the Embed view with the Edit toggle (double-tap, Shift+N)', () => {
    selectView('embed');
    vi.mocked(hooks.onToast).mockClear();

    toggleEditMode();

    expect(getMode()).toBe('idle');
    expect(getView()).toBe('note');
    expect(toasts()).toEqual(['Embed mode off']);
    toggleEditMode();
    expect(getView()).toBe('note');
  });

  it("clears the selection, keeping an edited note's text", () => {
    selectView('note');
    const id = asServerNoteId('41');
    notes.set(id, makeNote({isServerNote: true, everConfirmed: true}));
    setActiveNote(id);
    notes.get(id)!.current.text = 'typed';

    selectView('embed');

    expect(getActiveNoteId()).toBeNull();
    expect(hooks.onActiveChanged).toHaveBeenLastCalledWith(id, null);
    expect(notes.get(id)!.current.text).toBe('typed');
  });

  it('settles a fresh new box like selecting another note', () => {
    selectView('note');
    const blank = createTempNote({...BASE});
    setActiveNote(blank);
    selectView('embed');
    expect(notes.has(blank)).toBe(false);

    const typed = createTempNote({...BASE, x: 200});
    setActiveNote(typed);
    notes.get(typed)!.current.text = 'typed';
    selectView('note');
    expect(notes.get(typed)!.everConfirmed).toBe(true);
    expect(actionLog.get(typed)!.map(e => e.type)).toEqual(['create', 'edit']);
  });

  it('refuses to switch while the selected note is over the length limit', () => {
    selectView('note');
    const id = createTempNote({...BASE});
    setActiveNote(id);
    notes.get(id)!.current.text = 'x'.repeat(5001);
    vi.mocked(hooks.onToast).mockClear();

    selectView('embed');

    expect(getView()).toBe('note');
    expect(getActiveNoteId()).toBe(id);
    expect(hooks.onViewChanged).not.toHaveBeenCalled();
    expect(vi.mocked(hooks.onToast).mock.calls[0][1]).toBe('warning');
  });
});

describe('the Embed notes switch in drafts (v6.0 Task 6.24)', () => {
  const empty = (): DraftSnapshot => ({
    mode: 'idle',
    activeNoteId: null,
    notes: [],
    actionLog: [],
  });

  beforeEach(() => resetPostEmbedForTest());

  it('is saved only when the user set it', () => {
    expect('embedSwitch' in serializeForDraft()).toBe(false);
    setEmbedSwitch(false);
    expect(serializeForDraft().embedSwitch).toBe(false);
    setEmbedSwitch(true);
    expect(serializeForDraft().embedSwitch).toBe(true);
  });

  it('comes back with the draft', async () => {
    await applyDraftSnapshot({...empty(), embedSwitch: false});
    expect(getEmbedSwitch()).toBe(false);
    await applyDraftSnapshot({...empty(), embedSwitch: true});
    expect(getEmbedSwitch()).toBe(true);
  });

  it('a draft without it leaves the switch to the batch', async () => {
    setEmbedSwitch(true);
    await applyDraftSnapshot(empty());
    expect(getEmbedSwitch()).toBeNull();
  });
});

describe("a 'text' step's earlier position (v6.0 Task 6.25)", () => {
  it('↶ puts the note back where it was, and a draft keeps it', async () => {
    const id = asServerNoteId('40');
    const s = {x: 10, y: 20, w: 30, h: 40, text: 'turned'};
    notes.set(id, {
      current: {...s, x: 15},
      initialState: {...s},
      confirmedState: {...s},
      isDeleted: false,
      isServerNote: true,
      everConfirmed: false,
      domElement: null,
    });
    pushTextAction(
      id,
      {text: 'plain', selectionStart: 0, selectionEnd: 0},
      [],
      {x: 10, y: 20},
    );
    const snap = serializeForDraft();
    popoverUndo(id);
    expect(notes.get(id)!.current).toMatchObject({x: 10, y: 20, text: 'plain'});
    expect(hooks.onNoteRenderRequested).toHaveBeenCalledWith(id);

    await applyDraftSnapshot(snap);
    expect(actionLog.get(id)![0]).toMatchObject({at: {x: 10, y: 20}});
  });
});

// ---------------------------------------------------------------------------
// Other notes an edit rewrote (v6.0 audit): Commit keeps them
// ---------------------------------------------------------------------------

describe('other notes an edit rewrote', () => {
  const A = asServerNoteId('1');
  const B = asServerNoteId('2');
  const server = (text: string) =>
    makeNote({
      current: {...BASE, text},
      initialState: {...BASE, text},
      confirmedState: {...BASE, text},
      isServerNote: true,
    });
  const texts = () => [
    notes.get(A)!.current.text,
    notes.get(B)!.current.text,
    notes.get(B)!.confirmedState.text,
  ];

  /** What an Order move does: A and B rewritten in one ↶ step. */
  function move(suffix: string): void {
    const a = notes.get(A)!;
    const changed = rewriteNoteTexts(new Map([[B, (t: string) => t + suffix]]));
    pushTextAction(
      A,
      {text: a.current.text, selectionStart: 0, selectionEnd: 0},
      changed,
    );
    a.current.text += suffix;
  }

  beforeEach(() => {
    notes.set(A, server('a'));
    notes.set(B, server('b'));
    setActiveNote(A);
  });

  it('Cancel before Commit takes them back', () => {
    move('+');
    popoverCancel(A);
    expect(texts()).toEqual(['a', 'b', 'b']);
  });

  it('Commit, reopen, Cancel: they stay', () => {
    move('+');
    popoverConfirm(A);
    setActiveNote(A);
    popoverCancel(A);
    expect(texts()).toEqual(['a+', 'b+', 'b+']);
  });

  it('Commit, then a second move cancelled: only the second goes back', () => {
    move('+');
    popoverConfirm(A);
    setActiveNote(A);
    move('!');
    popoverCancel(A);
    expect(texts()).toEqual(['a+', 'b+', 'b+']);
  });

  it('↶ of the Commit takes them back with the note', () => {
    move('+');
    move('!');
    popoverConfirm(A);
    popoverUndo(A);
    expect(texts()).toEqual(['a', 'b', 'b']);
  });

  it('a draft keeps them: ↶ after a restore takes them back', async () => {
    move('+');
    const snap = serializeForDraft();
    snap.mode = 'idle';
    snap.activeNoteId = null;
    discardAll();
    await applyDraftSnapshot(JSON.parse(JSON.stringify(snap)));
    popoverUndo(A);
    expect(texts()).toEqual(['a', 'b', 'b']);
  });

  it('a draft keeps the committed ones on the checkpoint', async () => {
    move('+');
    popoverConfirm(A);
    const snap = serializeForDraft();
    snap.mode = 'idle';
    snap.activeNoteId = null;
    discardAll();
    await applyDraftSnapshot(JSON.parse(JSON.stringify(snap)));
    popoverCancel(A);
    expect(texts()).toEqual(['a+', 'b+', 'b+']);
    popoverUndo(A);
    expect(texts()).toEqual(['a', 'b', 'b']);
  });
});
