/**
 * Unit tests for src/confirm/batch.ts.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi — no explicit imports.
 */

import {
  Note,
  NoteState,
  TagDelta,
  asServerNoteId,
  asTempNoteId,
} from '../src/types';
import {
  actionLog,
  createNewNote,
  getActiveNoteId,
  initNotesStore,
  isSelectionLocked,
  notes,
  NotesStoreHooks,
  setActiveNote,
  setMode,
} from '../src/state/notes-store';
import type {
  ClassifiedChanges,
  PendingDelete,
  PendingPost,
  PendingPut,
} from '../src/confirm/classify';

// ---------------------------------------------------------------------------
// Mocks for batch.ts external deps
// ---------------------------------------------------------------------------

vi.mock('../src/api/notes', () => ({
  apiPostNote: vi.fn(),
  apiPutNote: vi.fn(),
  apiDeleteNote: vi.fn(),
  fetchServerNotes: vi.fn(() => Promise.resolve([])),
}));
vi.mock('../src/api/posts', () => ({
  apiUpdatePost: vi.fn(() => Promise.resolve()),
  fetchPostMeta: vi.fn(() => Promise.resolve({width: 1000, height: 750})),
}));

import {
  apiDeleteNote,
  apiPostNote,
  apiPutNote,
  fetchServerNotes,
} from '../src/api/notes';
import {apiUpdatePost} from '../src/api/posts';
import {ApiError} from '../src/api/csrf';

import {
  ConfirmFlowHooks,
  applyServerStateToLocal,
  getIsDraftSaveBlocked,
  getIsSending,
  handleSendResult,
  initConfirmFlow,
  runConfirmFlow,
  sendBatch,
} from '../src/confirm/batch';
import {
  SendBatchResult,
  buildFailureLines,
  countSendResult,
} from '../src/confirm/send-result';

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

function makeStoreHooks(): NotesStoreHooks {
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

function makeFlowHooks(): ConfirmFlowHooks {
  return {
    onSendStart: vi.fn(),
    onSendEnd: vi.fn(),
    onNoteRenderRequested: vi.fn(),
    onNoteVisualsChanged: vi.fn(),
    onToast: vi.fn(),
    showTagPopover: vi.fn(() =>
      Promise.resolve<TagDelta | null>({
        tagsToAdd: [],
        tagsToRemove: [],
        baseTagString: '',
      }),
    ),
  };
}

function makeEmptyResult(): SendBatchResult {
  return {
    successful: {posts: [], puts: [], deletes: []},
    failed: {posts: [], puts: [], deletes: [], tagPatch: null},
  };
}

function makeEmptyClassified(): ClassifiedChanges {
  return {
    posts: [],
    puts: [],
    deletes: [],
    dropped: {
      uncommittedTemps: [],
      softDeletedTemps: [],
      unchangedServer: [],
    },
    hasChanges: false,
  };
}

let storeHooks: NotesStoreHooks;
let flowHooks: ConfirmFlowHooks;

beforeEach(() => {
  notes.clear();
  actionLog.clear();
  storeHooks = makeStoreHooks();
  initNotesStore(storeHooks);
  setActiveNote(null);
  flowHooks = makeFlowHooks();
  initConfirmFlow(flowHooks);
  // Don't reset document.body — confirm-batch's error-modal singleton
  // (module-level errorModalElement) is created lazily and reused
  // across runs. Wiping body would detach it without clearing the
  // module reference, and createErrorModal's idempotent check would
  // then skip re-attachment. Backdrop/modal classes are toggled per
  // open/close, so leaving the element parked in body is fine.
  vi.mocked(apiPostNote).mockReset();
  vi.mocked(apiPutNote).mockReset();
  vi.mocked(apiDeleteNote).mockReset();
  vi.mocked(apiUpdatePost).mockReset().mockResolvedValue(undefined);
  vi.mocked(fetchServerNotes).mockReset().mockResolvedValue([]);
});

afterEach(() => {
  if (document.body.classList.contains('dmna-mode-active')) {
    setMode('idle');
  }
  vi.useRealTimers();
});

/** Resolves once the error modal is open (reconciliation awaits first). */
async function waitForErrorModal(): Promise<void> {
  await vi.waitFor(() => {
    expect(document.querySelector('#dmna-error-modal.show')).not.toBeNull();
  });
}

// ---------------------------------------------------------------------------
// getIsSending — UI lock state across sendBatch
// ---------------------------------------------------------------------------

describe('getIsSending', () => {
  it('is false at module load + idle state', () => {
    expect(getIsSending()).toBe(false);
  });

  it('flips true during sendBatch and back to false on completion', async () => {
    vi.mocked(apiDeleteNote).mockImplementation(async () => {
      // While the await is pending, isSending should already be true.
      expect(getIsSending()).toBe(true);
      return null;
    });

    const classified: ClassifiedChanges = {
      ...makeEmptyClassified(),
      deletes: [
        {
          noteId: asServerNoteId('1'),
          serverId: asServerNoteId('1'),
        } satisfies PendingDelete,
      ],
      hasChanges: true,
    };

    const promise = sendBatch(classified, null);
    expect(getIsSending()).toBe(true); // still true mid-flight
    await promise;
    expect(getIsSending()).toBe(false);
    expect(flowHooks.onSendStart).toHaveBeenCalledTimes(1);
    expect(flowHooks.onSendEnd).toHaveBeenCalledTimes(1);
  });

  it('flips back to false even if a request rejects (try/finally)', async () => {
    vi.mocked(apiDeleteNote).mockRejectedValue(new Error('boom'));
    const classified: ClassifiedChanges = {
      ...makeEmptyClassified(),
      deletes: [{noteId: asServerNoteId('2'), serverId: '2'} as PendingDelete],
      hasChanges: true,
    };

    const result = await sendBatch(classified, null);
    expect(getIsSending()).toBe(false);
    expect(result.failed.deletes.length).toBe(1);
    expect(result.failed.deletes[0].error).toContain('boom');
  });
});

// ---------------------------------------------------------------------------
// applyServerStateToLocal — D12 re-key, PUT reset, DELETE hard
// ---------------------------------------------------------------------------

describe('applyServerStateToLocal — D12 re-key', () => {
  it('POST success re-keys temp → server id, replaces note, fires render hook', () => {
    const tempId = asTempNoteId('temp-rekey-1');
    const tempState: NoteState = {x: 50, y: 60, w: 70, h: 80, text: 'body'};
    notes.set(tempId, makeNote({current: tempState, initialState: tempState}));
    actionLog.set(tempId, [{noteId: tempId, type: 'create', prevState: null}]);

    const result = makeEmptyResult();
    result.successful.posts = [
      {
        noteId: tempId,
        state: tempState,
        serverResponse: {
          id: 555,
          x: 50,
          y: 60,
          width: 70,
          height: 80,
          body: 'body',
        },
      },
    ];

    applyServerStateToLocal(result);

    const newId = asServerNoteId(555);
    expect(notes.has(tempId)).toBe(false);
    expect(actionLog.has(tempId)).toBe(false);
    const newNote = notes.get(newId)!;
    expect(newNote).toBeDefined();
    expect(newNote.isServerNote).toBe(true);
    expect(newNote.everConfirmed).toBe(true);
    expect(newNote.current).toEqual(tempState);
    expect(newNote.initialState).toEqual(tempState);
    expect(newNote.confirmedState).toEqual(tempState);
    expect(flowHooks.onNoteRenderRequested).toHaveBeenCalledWith(newId);
  });

  it('POST success uses server-echoed values when they differ from sent state (audit C3)', () => {
    const tempId = asTempNoteId('temp-rekey-2');
    const sent: NoteState = {x: 100, y: 200, w: 50, h: 30, text: 'sent'};
    notes.set(tempId, makeNote({current: sent}));
    const result = makeEmptyResult();
    result.successful.posts = [
      {
        noteId: tempId,
        state: sent,
        serverResponse: {
          id: 100,
          x: 99, // server normalized (rounded etc.)
          y: 199,
          width: 49,
          height: 29,
          body: 'sent',
        },
      },
    ];

    applyServerStateToLocal(result);

    const newNote = notes.get(asServerNoteId(100))!;
    expect(newNote.current).toEqual({
      x: 99,
      y: 199,
      w: 49,
      h: 29,
      text: 'sent',
    });
  });

  it('POST success skips items with null serverResponse', () => {
    const tempId = asTempNoteId('temp-skip-null');
    notes.set(tempId, makeNote());
    const result = makeEmptyResult();
    result.successful.posts = [
      {
        noteId: tempId,
        state: {...BASE},
        serverResponse: null,
      },
    ];

    applyServerStateToLocal(result);

    expect(notes.has(tempId)).toBe(true); // not re-keyed
    expect(flowHooks.onNoteRenderRequested).not.toHaveBeenCalled();
  });

  it('POST success skips items with non-numeric serverResponse.id', () => {
    const tempId = asTempNoteId('temp-skip-nan');
    notes.set(tempId, makeNote());
    const result = makeEmptyResult();
    result.successful.posts = [
      {
        noteId: tempId,
        state: {...BASE},
        serverResponse: {id: undefined, x: 0, y: 0, width: 0, height: 0},
      },
    ];

    applyServerStateToLocal(result);

    expect(notes.has(tempId)).toBe(true);
  });

  it('PUT success resets initialState/confirmedState + clears actionLog + fires visuals hook', () => {
    const id = asServerNoteId('300');
    const sent: NoteState = {x: 5, y: 5, w: 50, h: 50, text: 'PUT'};
    notes.set(
      id,
      makeNote({
        isServerNote: true,
        current: sent,
        initialState: {...BASE},
        confirmedState: {...BASE},
      }),
    );
    actionLog.set(id, [{noteId: id, type: 'edit', prevState: {...BASE}}]);

    const result = makeEmptyResult();
    result.successful.puts = [
      {
        noteId: id,
        serverId: '300',
        state: sent,
        textChanged: true,
      } as PendingPut,
    ];

    applyServerStateToLocal(result);

    const note = notes.get(id)!;
    expect(note.initialState).toEqual(sent);
    expect(note.confirmedState).toEqual(sent);
    expect(actionLog.has(id)).toBe(false);
    expect(flowHooks.onNoteVisualsChanged).toHaveBeenCalledWith(id);
  });

  it('DELETE success hard-deletes the note', () => {
    const id = asServerNoteId('400');
    notes.set(id, makeNote({isServerNote: true, isDeleted: true}));
    actionLog.set(id, [{noteId: id, type: 'delete', prevState: {...BASE}}]);

    const result = makeEmptyResult();
    result.successful.deletes = [
      {noteId: id, serverId: '400'} as PendingDelete,
    ];

    applyServerStateToLocal(result);

    expect(notes.has(id)).toBe(false);
    expect(actionLog.has(id)).toBe(false);
  });

  it('mixed POST + PUT + DELETE flow: each bucket processed independently', () => {
    const tempId = asTempNoteId('temp-mixed');
    const putId = asServerNoteId('500');
    const delId = asServerNoteId('501');
    notes.set(tempId, makeNote());
    notes.set(
      putId,
      makeNote({
        isServerNote: true,
        current: {...BASE, x: 1},
        initialState: {...BASE},
      }),
    );
    notes.set(delId, makeNote({isServerNote: true, isDeleted: true}));

    const result = makeEmptyResult();
    result.successful.posts = [
      {
        noteId: tempId,
        state: {...BASE},
        serverResponse: {
          id: 600,
          x: 0,
          y: 0,
          width: 100,
          height: 100,
          body: '',
        },
      },
    ];
    result.successful.puts = [
      {
        noteId: putId,
        serverId: '500',
        state: {...BASE, x: 1},
        textChanged: false,
      } as PendingPut,
    ];
    result.successful.deletes = [
      {noteId: delId, serverId: '501'} as PendingDelete,
    ];

    applyServerStateToLocal(result);

    expect(notes.has(tempId)).toBe(false);
    expect(notes.has(asServerNoteId(600))).toBe(true);
    expect(notes.get(putId)!.initialState.x).toBe(1);
    expect(notes.has(delId)).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// runConfirmFlow — 3 abort branches + happy path
// ---------------------------------------------------------------------------

describe('runConfirmFlow — abort branches', () => {
  it('classified.hasChanges === false → toast "No changes to send" + early return', async () => {
    // Empty notes Map → classifyChanges() returns hasChanges=false.
    await runConfirmFlow();

    expect(flowHooks.onToast).toHaveBeenCalledWith(
      'No changes to send',
      'info',
    );
    expect(flowHooks.showTagPopover).not.toHaveBeenCalled();
    expect(apiPostNote).not.toHaveBeenCalled();
    expect(apiPutNote).not.toHaveBeenCalled();
    expect(apiDeleteNote).not.toHaveBeenCalled();
  });

  it('showTagPopover returns null (cancel or fetch failure) → silent abort, no sendBatch', async () => {
    // Seed a temp note that will trigger needsTagPopover (POST).
    const tempId = asTempNoteId('temp-abort-1');
    notes.set(
      tempId,
      makeNote({isServerNote: false, everConfirmed: true, isDeleted: false}),
    );
    vi.mocked(flowHooks.showTagPopover).mockResolvedValueOnce(null);

    await runConfirmFlow();

    expect(flowHooks.showTagPopover).toHaveBeenCalledTimes(1);
    expect(apiPostNote).not.toHaveBeenCalled();
    expect(flowHooks.onToast).not.toHaveBeenCalled();
  });

  it('nothing can be selected or made while the popover waits (v6.0 audit)', async () => {
    const tempId = asTempNoteId('temp-lock-1');
    const other = asServerNoteId('77');
    notes.set(
      tempId,
      makeNote({isServerNote: false, everConfirmed: true, isDeleted: false}),
    );
    notes.set(other, makeNote({isServerNote: true}));
    let during: unknown[] = [];
    vi.mocked(flowHooks.showTagPopover).mockImplementationOnce(async () => {
      setActiveNote(other);
      during = [
        isSelectionLocked(),
        getActiveNoteId(),
        createNewNote({x: 0, y: 0, w: 10, h: 10}),
        notes.size,
      ];
      return null;
    });

    await runConfirmFlow();

    expect(during).toEqual([true, null, null, 2]);
    expect(isSelectionLocked()).toBe(false);
    setActiveNote(other);
    expect(getActiveNoteId()).toBe(other);
    setActiveNote(null);
  });

  it('closes open tags before the summary and sends them closed (Task 7.67)', async () => {
    vi.useFakeTimers();
    const id = asServerNoteId('88');
    notes.set(
      id,
      makeNote({
        isServerNote: true,
        everConfirmed: true,
        current: {...BASE, text: '<b>typed'},
      }),
    );
    vi.mocked(apiPutNote).mockResolvedValue(undefined);

    await runConfirmFlow();

    expect(flowHooks.onNoteVisualsChanged).toHaveBeenCalledWith(id);
    expect(flowHooks.showTagPopover).toHaveBeenCalledWith(
      expect.objectContaining({textEdited: 1, tagsClosed: 1}),
      true,
    );
    expect(apiPutNote).toHaveBeenCalledWith(
      id,
      expect.objectContaining({text: '<b>typed</b>'}),
    );
    vi.useRealTimers();
  });

  it('happy path: classify → showTagPopover (delta) → sendBatch → handleSendResult (success)', async () => {
    vi.useFakeTimers();
    const tempId = asTempNoteId('temp-happy-1');
    notes.set(
      tempId,
      makeNote({isServerNote: false, everConfirmed: true, isDeleted: false}),
    );
    vi.mocked(flowHooks.showTagPopover).mockResolvedValueOnce({
      tagsToAdd: ['translated'],
      tagsToRemove: [],
      baseTagString: '1girl translation_request',
    });
    vi.mocked(apiPostNote).mockResolvedValue({
      id: 700,
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      body: '',
    });

    const reloadSpy = vi.fn();
    Object.defineProperty(window.location, 'reload', {
      value: reloadSpy,
      configurable: true,
    });

    await runConfirmFlow();

    expect(apiPostNote).toHaveBeenCalledTimes(1);
    expect(apiUpdatePost).toHaveBeenCalledWith({
      tags: {
        tagsToAdd: ['translated'],
        tagsToRemove: [],
        baseTagString: '1girl translation_request',
      },
    });
    expect(flowHooks.onToast).toHaveBeenCalledWith('✓ Saved', 'success');
    expect(notes.has(asServerNoteId(700))).toBe(true);

    // setTimeout(reload, 1000) — drive timer
    vi.advanceTimersByTime(1000);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
  });

  it('isSending guard: re-entry while a previous flow is mid-flight is a silent no-op', async () => {
    // The first flow succeeds and schedules the 1 s reload: keep that
    // timer fake, or it fires after the test environment is gone.
    vi.useFakeTimers();
    let resolveDelete!: () => void;
    vi.mocked(apiDeleteNote).mockReturnValueOnce(
      new Promise<null>(r => {
        resolveDelete = () => r(null);
      }),
    );
    const id = asServerNoteId('800');
    notes.set(id, makeNote({isServerNote: true, isDeleted: true}));

    const first = runConfirmFlow();
    // Start a second invocation while first is mid-DELETE.
    await Promise.resolve();
    const second = runConfirmFlow();
    await second;
    // Second should have early-returned without invoking showTagPopover
    // a second time (or any additional API call).
    expect(apiDeleteNote).toHaveBeenCalledTimes(1);

    resolveDelete();
    await first;
  });
});

// ---------------------------------------------------------------------------
// runConfirmFlow — send summary (Task 2.4)
// ---------------------------------------------------------------------------

describe('runConfirmFlow — send summary', () => {
  it('a move-only batch still asks, with a summary and no tags', async () => {
    const id = asServerNoteId('610');
    notes.set(
      id,
      makeNote({
        isServerNote: true,
        current: {...BASE, x: 40},
      }),
    );
    vi.mocked(flowHooks.showTagPopover).mockResolvedValueOnce(null);

    await runConfirmFlow();

    expect(flowHooks.showTagPopover).toHaveBeenCalledWith(
      {
        created: 0,
        textEdited: 0,
        movedOnly: 1,
        deleted: 0,
        boxAdded: 0,
        tagsClosed: 0,
        embedWork: false,
      },
      false,
    );
    expect(apiPutNote).not.toHaveBeenCalled();
  });

  it('the summary counts every bucket the batch will send', async () => {
    notes.set(
      asTempNoteId('temp-sum-1'),
      makeNote({isServerNote: false, everConfirmed: true}),
    );
    notes.set(
      asTempNoteId('temp-sum-2'),
      makeNote({isServerNote: false, everConfirmed: true}),
    );
    notes.set(
      asTempNoteId('temp-sum-dropped'),
      makeNote({isServerNote: false, everConfirmed: false}),
    );
    notes.set(
      asServerNoteId('611'),
      makeNote({isServerNote: true, current: {...BASE, text: 'new'}}),
    );
    notes.set(
      asServerNoteId('612'),
      makeNote({isServerNote: true, current: {...BASE, y: 9}}),
    );
    notes.set(
      asServerNoteId('613'),
      makeNote({isServerNote: true, isDeleted: true}),
    );
    notes.set(
      asServerNoteId('614'),
      makeNote({isServerNote: true, isDeleted: true}),
    );
    vi.mocked(flowHooks.showTagPopover).mockResolvedValueOnce(null);

    await runConfirmFlow();

    expect(flowHooks.showTagPopover).toHaveBeenCalledWith(
      {
        created: 2,
        textEdited: 1,
        movedOnly: 1,
        deleted: 2,
        boxAdded: 0,
        tagsClosed: 0,
        embedWork: false,
      },
      true,
    );
  });
});

// ---------------------------------------------------------------------------
// runConfirmFlow — draft handoff (Task 1.2)
// ---------------------------------------------------------------------------

describe('runConfirmFlow — draft handoff', () => {
  const KEY = 'dmna_draft_123';

  beforeEach(() => {
    window.history.pushState(null, '', '/posts/123');
    localStorage.setItem(KEY, 'existing draft');
  });

  afterEach(() => {
    localStorage.clear();
  });

  function seedCommittedTemp(id: string): void {
    notes.set(
      asTempNoteId(id),
      makeNote({isServerNote: false, everConfirmed: true, isDeleted: false}),
    );
  }

  it('keeps the draft and allows saves while the Confirm popover is open', async () => {
    vi.useFakeTimers();
    seedCommittedTemp('temp-handoff-1');
    let resolvePopover!: (d: TagDelta | null) => void;
    vi.mocked(flowHooks.showTagPopover).mockReturnValueOnce(
      new Promise(r => {
        resolvePopover = r;
      }),
    );
    let atFirstRequest: {draft: string | null; blocked: boolean} | null = null;
    vi.mocked(apiPostNote).mockImplementation(async () => {
      atFirstRequest = {
        draft: localStorage.getItem(KEY),
        blocked: getIsDraftSaveBlocked(),
      };
      return {id: 701, x: 0, y: 0, width: 100, height: 100, body: ''};
    });

    const flow = runConfirmFlow();
    await Promise.resolve();
    expect(getIsDraftSaveBlocked()).toBe(false);
    // A second Confirm meanwhile opens nothing.
    await runConfirmFlow();
    expect(flowHooks.showTagPopover).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(KEY)).toBe('existing draft');

    resolvePopover({tagsToAdd: [], tagsToRemove: [], baseTagString: ''});
    await flow;

    expect(atFirstRequest).toEqual({draft: null, blocked: true});
    expect(getIsDraftSaveBlocked()).toBe(false);
  });

  it('keeps saves blocked while the error modal waits, then releases', async () => {
    seedCommittedTemp('temp-handoff-2');
    vi.mocked(apiPostNote).mockRejectedValue(new Error('boom'));

    const flow = runConfirmFlow();
    await vi.waitFor(() => {
      expect(document.querySelector('#dmna-error-modal.show')).not.toBeNull();
    });
    expect(getIsDraftSaveBlocked()).toBe(true);
    (
      document.querySelector(
        '#dmna-error-modal .dmna-error-modal-btn[data-action="cancel"]',
      ) as HTMLButtonElement
    ).click();
    await flow;

    expect(getIsDraftSaveBlocked()).toBe(false);
  });

  it('cancelling the Confirm popover never clears the draft', async () => {
    seedCommittedTemp('temp-handoff-3');
    vi.mocked(flowHooks.showTagPopover).mockResolvedValueOnce(null);

    await runConfirmFlow();

    expect(localStorage.getItem(KEY)).toBe('existing draft');
    expect(getIsDraftSaveBlocked()).toBe(false);
  });

  it('"No changes to send" never clears the draft', async () => {
    await runConfirmFlow();

    expect(localStorage.getItem(KEY)).toBe('existing draft');
  });
});

// ---------------------------------------------------------------------------
// POST reconciliation before re-sending (Task 1.4)
// ---------------------------------------------------------------------------

describe('runConfirmFlow — POST reconciliation', () => {
  const STATE: NoteState = {x: 10, y: 20, w: 100, h: 50, text: 'hello'};
  const ON_SERVER = {
    id: 777,
    x: 10,
    y: 20,
    width: 100,
    height: 50,
    body: 'hello',
  };

  function seedCommittedTemp(id: string): void {
    notes.set(
      asTempNoteId(id),
      makeNote({
        current: {...STATE},
        initialState: {...STATE},
        confirmedState: {...STATE},
        isServerNote: false,
        everConfirmed: true,
      }),
    );
  }

  async function modal(): Promise<void> {
    await vi.waitFor(() => {
      expect(document.querySelector('#dmna-error-modal.show')).not.toBeNull();
    });
  }

  function click(action: 'retry' | 'cancel'): void {
    (
      document.querySelector(
        `#dmna-error-modal .dmna-error-modal-btn[data-action="${action}"]`,
      ) as HTMLButtonElement
    ).click();
  }

  function modalText(): string {
    return document.querySelector('#dmna-error-modal-list')?.textContent ?? '';
  }

  it('a lost-response POST the server stored is adopted without an error modal', async () => {
    vi.useFakeTimers();
    seedCommittedTemp('temp-lost-1');
    vi.mocked(apiPostNote).mockRejectedValueOnce(new Error('Failed to fetch'));
    vi.mocked(fetchServerNotes).mockResolvedValueOnce([ON_SERVER]);

    await runConfirmFlow();

    expect(apiPostNote).toHaveBeenCalledTimes(1);
    expect(document.querySelector('#dmna-error-modal.show')).toBeNull();
    expect(notes.has(asTempNoteId('temp-lost-1'))).toBe(false);
    const adopted = notes.get(asServerNoteId(777));
    expect(adopted?.isServerNote).toBe(true);
    expect(adopted?.current).toEqual(STATE);
    expect(flowHooks.onToast).toHaveBeenCalledWith('✓ Saved', 'success');
  });

  it('server notes known before the send are not adopted', async () => {
    seedCommittedTemp('temp-lost-2');
    notes.set(
      asServerNoteId(777),
      makeNote({
        current: {...STATE},
        initialState: {...STATE},
        confirmedState: {...STATE},
        isServerNote: true,
      }),
    );
    vi.mocked(apiPostNote).mockRejectedValueOnce(new Error('Failed to fetch'));
    vi.mocked(fetchServerNotes).mockResolvedValueOnce([ON_SERVER]);

    const flow = runConfirmFlow();
    await modal();
    expect(notes.has(asTempNoteId('temp-lost-2'))).toBe(true);
    click('cancel');
    await flow;
  });

  it('when the server cannot be asked, Retry holds the POST back', async () => {
    seedCommittedTemp('temp-lost-3');
    vi.mocked(apiPostNote).mockRejectedValue(new Error('Failed to fetch'));
    vi.mocked(fetchServerNotes).mockRejectedValue(new Error('offline'));

    const flow = runConfirmFlow();
    await modal();
    expect(modalText()).toContain('(server state unverified)');
    click('retry');
    await modal();
    expect(apiPostNote).toHaveBeenCalledTimes(1);
    expect(flowHooks.onToast).toHaveBeenCalledWith(
      "⚠️ Can't check the server — try again",
      'warning',
    );
    expect(modalText()).toContain('(server state unverified)');
    click('cancel');
    await flow;
    expect(notes.has(asTempNoteId('temp-lost-3'))).toBe(true);
  });

  it('Retry still re-sends PUT / DELETE while a POST is held back', async () => {
    seedCommittedTemp('temp-lost-4');
    const putId = asServerNoteId('321');
    notes.set(
      putId,
      makeNote({
        current: {...STATE, text: 'edited'},
        initialState: {...STATE},
        confirmedState: {...STATE, text: 'edited'},
        isServerNote: true,
      }),
    );
    vi.mocked(apiPostNote).mockRejectedValue(new Error('Failed to fetch'));
    vi.mocked(apiPutNote)
      .mockRejectedValueOnce(new Error('Failed to fetch'))
      .mockResolvedValue(null);
    vi.mocked(fetchServerNotes).mockRejectedValue(new Error('offline'));

    const flow = runConfirmFlow();
    await modal();
    click('retry');
    await modal();
    expect(apiPutNote).toHaveBeenCalledTimes(2);
    expect(apiPostNote).toHaveBeenCalledTimes(1);
    click('cancel');
    await flow;
  });

  it('a POST the server refused (4xx) is re-sent on Retry without a check', async () => {
    vi.useFakeTimers({shouldAdvanceTime: true});
    seedCommittedTemp('temp-lost-5');
    vi.mocked(apiPostNote)
      .mockRejectedValueOnce(new ApiError('HTTP 422', 'http', 422))
      .mockResolvedValueOnce({...ON_SERVER, id: 778});

    const flow = runConfirmFlow();
    await modal();
    expect(modalText()).not.toContain('unverified');
    click('retry');
    await flow;

    expect(fetchServerNotes).not.toHaveBeenCalled();
    expect(apiPostNote).toHaveBeenCalledTimes(2);
    expect(notes.has(asServerNoteId(778))).toBe(true);
  });

  it('Cancel, then Confirm again: an unverified POST is checked first, not re-sent (review #1)', async () => {
    vi.useFakeTimers({shouldAdvanceTime: true});
    seedCommittedTemp('temp-lost-6');
    vi.mocked(apiPostNote).mockRejectedValueOnce(
      new ApiError('Failed to fetch', 'network', null),
    );
    vi.mocked(fetchServerNotes)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce([ON_SERVER]);

    const first = runConfirmFlow();
    await modal();
    expect(modalText()).toContain('(server state unverified)');
    click('cancel');
    await first;
    expect(notes.get(asTempNoteId('temp-lost-6'))!.uncertainPosts).toEqual([
      STATE,
    ]);

    await runConfirmFlow();

    expect(apiPostNote).toHaveBeenCalledTimes(1);
    expect(notes.has(asServerNoteId(777))).toBe(true);
    expect(notes.has(asTempNoteId('temp-lost-6'))).toBe(false);
  });

  it('Confirm again while the server still cannot be asked: nothing is POSTed', async () => {
    seedCommittedTemp('temp-lost-7');
    vi.mocked(apiPostNote).mockRejectedValue(
      new ApiError('Failed to fetch', 'network', null),
    );
    vi.mocked(fetchServerNotes).mockRejectedValue(new Error('offline'));

    const first = runConfirmFlow();
    await modal();
    click('cancel');
    await first;

    const second = runConfirmFlow();
    await modal();
    expect(apiPostNote).toHaveBeenCalledTimes(1);
    expect(modalText()).toContain('not re-sent');
    expect(getIsSending()).toBe(false);
    click('cancel');
    await second;
  });

  function seedUncertainTemp(id: string, current: NoteState): void {
    notes.set(
      asTempNoteId(id),
      makeNote({
        current: {...current},
        initialState: {...STATE},
        confirmedState: {...current},
        isServerNote: false,
        everConfirmed: true,
        uncertainPosts: [{...STATE}],
      }),
    );
  }

  it('a restored copy already loaded as a server note is adopted, not re-POSTed (review A)', async () => {
    vi.useFakeTimers({shouldAdvanceTime: true});
    seedUncertainTemp('temp-lost-9', STATE);
    notes.set(
      asServerNoteId(777),
      makeNote({
        current: {...STATE, text: 'hello'},
        initialState: {...STATE, text: 'hello'},
        confirmedState: {...STATE, text: 'hello'},
        isServerNote: true,
      }),
    );
    vi.mocked(fetchServerNotes).mockResolvedValueOnce([ON_SERVER]);

    await runConfirmFlow();

    expect(apiPostNote).not.toHaveBeenCalled();
    expect(apiPutNote).not.toHaveBeenCalled();
    expect(notes.has(asTempNoteId('temp-lost-9'))).toBe(false);
    expect(notes.has(asServerNoteId(777))).toBe(true);
  });

  it('an edited local copy of that server note is not a candidate', async () => {
    seedUncertainTemp('temp-lost-10', STATE);
    notes.set(
      asServerNoteId(777),
      makeNote({
        current: {...STATE, text: 'mine now'},
        initialState: {...STATE},
        confirmedState: {...STATE, text: 'mine now'},
        isServerNote: true,
      }),
    );
    vi.mocked(fetchServerNotes).mockResolvedValue([ON_SERVER]);
    vi.mocked(apiPostNote).mockRejectedValue(
      new ApiError('HTTP 422', 'http', 422),
    );
    vi.mocked(apiPutNote).mockResolvedValue(null);

    const flow = runConfirmFlow();
    await modal();
    expect(apiPostNote).toHaveBeenCalledTimes(1);
    click('cancel');
    await flow;
  });

  it('edits made after the lost POST go out as a PUT on the stored note (review B)', async () => {
    vi.useFakeTimers({shouldAdvanceTime: true});
    seedUncertainTemp('temp-lost-11', {...STATE, text: 'hello, fixed'});
    vi.mocked(fetchServerNotes).mockResolvedValueOnce([ON_SERVER]);
    vi.mocked(apiPutNote).mockResolvedValue(null);

    await runConfirmFlow();

    expect(apiPostNote).not.toHaveBeenCalled();
    expect(apiPutNote).toHaveBeenCalledTimes(1);
    expect(vi.mocked(apiPutNote).mock.calls[0][0]).toBe('777');
    expect(vi.mocked(apiPutNote).mock.calls[0][1].text).toBe('hello, fixed');
  });

  it('the pre-send check holds the send lock (review C)', async () => {
    seedUncertainTemp('temp-lost-12', STATE);
    let lockedDuringCheck = false;
    vi.mocked(fetchServerNotes).mockImplementationOnce(async () => {
      lockedDuringCheck = getIsSending();
      throw new Error('offline');
    });

    const flow = runConfirmFlow();
    await modal();
    expect(lockedDuringCheck).toBe(true);
    expect(getIsSending()).toBe(false);
    click('cancel');
    await flow;
  });

  it('a timed-out POST the server commits late is found on Retry (review #2)', async () => {
    vi.useFakeTimers({shouldAdvanceTime: true});
    seedCommittedTemp('temp-lost-8');
    vi.mocked(apiPostNote).mockRejectedValueOnce(
      new ApiError('Request timed out after 20 s', 'timeout', null),
    );
    vi.mocked(fetchServerNotes)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([ON_SERVER]);

    const flow = runConfirmFlow();
    await modal();
    expect(modalText()).toContain('(server state unverified)');
    click('retry');
    await flow;

    expect(apiPostNote).toHaveBeenCalledTimes(1);
    expect(notes.has(asServerNoteId(777))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// sendBatch — stop on 429 (Task 4.3)
// ---------------------------------------------------------------------------

describe('sendBatch — rate limit', () => {
  const RL = new ApiError('HTTP 429 Too Many Requests', 'http', 429);

  function post(id: string): PendingPost {
    return {noteId: asTempNoteId(id), state: {...BASE, text: id}};
  }

  it('stops at the first 429 and marks the rest skipped, tags included', async () => {
    vi.mocked(apiPostNote)
      .mockResolvedValueOnce({id: 1, x: 0, y: 0, width: 100, height: 100})
      .mockRejectedValueOnce(RL);
    const classified: ClassifiedChanges = {
      ...makeEmptyClassified(),
      posts: [post('temp-rl-1'), post('temp-rl-2'), post('temp-rl-3')],
      hasChanges: true,
    };

    const result = await sendBatch(classified, {
      tagsToAdd: ['translated'],
      tagsToRemove: [],
      baseTagString: '',
    });

    expect(apiPostNote).toHaveBeenCalledTimes(2);
    expect(apiUpdatePost).not.toHaveBeenCalled();
    expect(result.rateLimited).toBe(true);
    expect(result.successful.posts.map(p => p.noteId)).toEqual(['temp-rl-1']);
    expect(result.failed.posts.map(p => [p.noteId, p.error])).toEqual([
      ['temp-rl-2', 'HTTP 429 Too Many Requests'],
      ['temp-rl-3', 'Skipped — rate limited'],
    ]);
    expect(result.failed.tagPatch).toBe('Skipped — rate limited');
  });

  it('a 429 on DELETE skips the PUTs and POSTs after it', async () => {
    vi.mocked(apiDeleteNote).mockRejectedValueOnce(RL);
    const classified: ClassifiedChanges = {
      ...makeEmptyClassified(),
      deletes: [{noteId: asServerNoteId('1'), serverId: asServerNoteId('1')}],
      puts: [
        {
          noteId: asServerNoteId('2'),
          serverId: asServerNoteId('2'),
          state: {...BASE},
          textChanged: false,
        },
      ],
      posts: [post('temp-rl-4')],
      hasChanges: true,
    };

    const result = await sendBatch(classified, null);

    expect(apiPutNote).not.toHaveBeenCalled();
    expect(apiPostNote).not.toHaveBeenCalled();
    expect(result.failed.puts[0].error).toBe('Skipped — rate limited');
    expect(result.failed.posts[0].error).toBe('Skipped — rate limited');
  });

  it('other errors keep the batch going', async () => {
    vi.mocked(apiPostNote)
      .mockRejectedValueOnce(new ApiError('HTTP 422', 'http', 422))
      .mockResolvedValueOnce({id: 2, x: 0, y: 0, width: 100, height: 100});
    const classified: ClassifiedChanges = {
      ...makeEmptyClassified(),
      posts: [post('temp-rl-5'), post('temp-rl-6')],
      hasChanges: true,
    };

    const result = await sendBatch(classified, null);

    expect(apiPostNote).toHaveBeenCalledTimes(2);
    expect(result.rateLimited).toBeFalsy();
  });

  it('the error modal tells the user to wait', async () => {
    const result = makeEmptyResult();
    result.rateLimited = true;
    result.failed.posts = [
      {...post('temp-rl-7'), error: 'Skipped — rate limited', skipped: true},
    ];
    const promise = handleSendResult(result, null);
    await waitForErrorModal();
    expect(
      document.querySelector('#dmna-error-modal-summary')?.textContent,
    ).toContain('Rate limited by Danbooru — wait about a minute, then Retry.');
    expect(fetchServerNotes).not.toHaveBeenCalled();
    (
      document.querySelector(
        '#dmna-error-modal .dmna-error-modal-btn[data-action="cancel"]',
      ) as HTMLButtonElement
    ).click();
    await promise;
  });
});

// ---------------------------------------------------------------------------
// handleSendResult — success vs partial vs all-fail
// ---------------------------------------------------------------------------

describe('handleSendResult', () => {
  it('full success: clears actionLog + fires success toast + setTimeout reload (1s)', async () => {
    vi.useFakeTimers();
    actionLog.set(asServerNoteId('900'), [
      {noteId: asServerNoteId('900'), type: 'edit', prevState: {...BASE}},
    ]);
    const reloadSpy = vi.fn();
    Object.defineProperty(window.location, 'reload', {
      value: reloadSpy,
      configurable: true,
    });

    const result = makeEmptyResult();
    await handleSendResult(result, null);

    expect(actionLog.size).toBe(0);
    expect(flowHooks.onToast).toHaveBeenCalledWith('✓ Saved', 'success');
    expect(document.body.classList.contains('dmna-send-success')).toBe(true);

    expect(reloadSpy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(reloadSpy).toHaveBeenCalledTimes(1);
    document.body.classList.remove('dmna-send-success');
  });

  it('partial failure: opens error modal, no reload, no actionLog clear', async () => {
    actionLog.set(asServerNoteId('1000'), [
      {noteId: asServerNoteId('1000'), type: 'edit', prevState: {...BASE}},
    ]);

    const result = makeEmptyResult();
    result.failed.posts = [
      {
        noteId: asTempNoteId('temp-fail'),
        state: {...BASE},
        error: 'boom',
      } as PendingPost & {error: string},
    ];

    // Schedule modal-cancel: as soon as the modal renders, click cancel.
    const promise = handleSendResult(result, null);
    await waitForErrorModal();
    const cancelBtn = document.querySelector(
      '#dmna-error-modal .dmna-error-modal-btn[data-action="cancel"]',
    ) as HTMLButtonElement | null;
    expect(cancelBtn).not.toBeNull();
    cancelBtn!.click();

    await promise;
    // actionLog NOT cleared on cancel
    expect(actionLog.has(asServerNoteId('1000'))).toBe(true);
    // No success toast
    expect(flowHooks.onToast).not.toHaveBeenCalledWith('✓ Saved', 'success');
  });

  it('partial failure → Retry path: re-classifies + re-sends; tagDelta dropped if tagPatch had succeeded', async () => {
    // Seed a temp note that classifyChanges() would route to posts on retry.
    const tempId = asTempNoteId('temp-retry-1');
    notes.set(
      tempId,
      makeNote({isServerNote: false, everConfirmed: true, isDeleted: false}),
    );

    // First result: tagPatch succeeded, but a POST failed. The stored
    // failed POST is for the still-pending temp note.
    const result = makeEmptyResult();
    result.failed.posts = [
      {
        noteId: tempId,
        state: {...BASE},
        error: 'boom',
      } as PendingPost & {error: string},
    ];

    // The retry's sendBatch should use null tagDelta (tagPatch had
    // succeeded — no need to re-PATCH).
    vi.mocked(apiPostNote).mockResolvedValueOnce({
      id: 1100,
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      body: '',
    });

    const promise = handleSendResult(result, {
      tagsToAdd: ['translated'],
      tagsToRemove: [],
      baseTagString: '1girl translation_request',
    });
    await waitForErrorModal();
    const retryBtn = document.querySelector(
      '#dmna-error-modal .dmna-error-modal-btn[data-action="retry"]',
    ) as HTMLButtonElement | null;
    expect(retryBtn).not.toBeNull();
    retryBtn!.click();

    // Drive the retry sendBatch through.
    vi.useFakeTimers();
    const reloadSpy = vi.fn();
    Object.defineProperty(window.location, 'reload', {
      value: reloadSpy,
      configurable: true,
    });
    await promise;
    expect(apiPostNote).toHaveBeenCalledTimes(1);
    // tagPatch should NOT be called again (it had succeeded the first time)
    expect(apiUpdatePost).not.toHaveBeenCalled();
    // The retry POSTed the temp → it's now the server note
    expect(notes.has(asServerNoteId(1100))).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(reloadSpy).toHaveBeenCalled();
  });

  it('partial failure → Retry path: tagPatch failure carries delta forward into retry', async () => {
    // No notes left to send — only tagPatch failed last time. Retry
    // should re-attempt the tag PATCH with the original delta.
    const result = makeEmptyResult();
    result.failed.tagPatch = 'tag boom';

    vi.mocked(apiUpdatePost).mockResolvedValueOnce(undefined as unknown);

    const promise = handleSendResult(result, {
      tagsToAdd: ['translated'],
      tagsToRemove: [],
      baseTagString: '1girl translation_request',
    });
    await waitForErrorModal();
    const retryBtn = document.querySelector(
      '#dmna-error-modal .dmna-error-modal-btn[data-action="retry"]',
    ) as HTMLButtonElement | null;
    cancelOrRetry(retryBtn, 'retry');

    vi.useFakeTimers();
    const reloadSpy = vi.fn();
    Object.defineProperty(window.location, 'reload', {
      value: reloadSpy,
      configurable: true,
    });
    await promise;
    expect(apiUpdatePost).toHaveBeenCalledWith({
      tags: {
        tagsToAdd: ['translated'],
        tagsToRemove: [],
        baseTagString: '1girl translation_request',
      },
    });
    vi.advanceTimersByTime(1000);
    expect(reloadSpy).toHaveBeenCalled();
  });

  it('partial failure → Retry path with nothing left → "Nothing left to retry" toast', async () => {
    // tagPatch was the only failure, but caller passes null tagDelta:
    // retryTagDelta = result.failed.tagPatch ? tagDelta : null = null.
    // newClassified is empty (no notes seeded). So retry has nothing.
    const result = makeEmptyResult();
    result.failed.tagPatch = 'tag boom';

    const promise = handleSendResult(result, null);
    await waitForErrorModal();
    const retryBtn = document.querySelector(
      '#dmna-error-modal .dmna-error-modal-btn[data-action="retry"]',
    ) as HTMLButtonElement | null;
    cancelOrRetry(retryBtn, 'retry');

    await promise;
    expect(flowHooks.onToast).toHaveBeenCalledWith(
      'Nothing left to retry',
      'info',
    );
  });
});

function cancelOrRetry(
  btn: HTMLButtonElement | null,
  action: 'retry' | 'cancel',
): void {
  expect(btn).not.toBeNull();
  expect(btn!.dataset.action).toBe(action);
  btn!.click();
}

// ---------------------------------------------------------------------------
// buildFailureLines + countSendResult (display formatting)
// ---------------------------------------------------------------------------

describe('buildFailureLines', () => {
  it('returns empty array on no failures', () => {
    expect(buildFailureLines(makeEmptyResult())).toEqual([]);
  });

  it('orders deletes → puts → posts → tagPatch (matches sendBatch send order)', () => {
    const result = makeEmptyResult();
    result.failed.deletes = [
      {
        noteId: asServerNoteId('1'),
        serverId: '1',
        error: 'd-err',
      } as PendingDelete & {error: string},
    ];
    result.failed.puts = [
      {
        noteId: asServerNoteId('2'),
        serverId: '2',
        state: {...BASE},
        textChanged: false,
        error: 'p-err',
      } as PendingPut & {error: string},
    ];
    result.failed.posts = [
      {
        noteId: asTempNoteId('temp-x'),
        state: {...BASE},
        error: 'po-err',
      } as PendingPost & {error: string},
    ];
    result.failed.tagPatch = 'tag-err';

    const lines = buildFailureLines(result);
    expect(lines).toEqual([
      'DELETE note 1: d-err',
      'PUT note 2: p-err',
      'POST new note: po-err',
      'Tag PATCH: tag-err',
    ]);
  });
});

describe('countSendResult', () => {
  it('all empty → 0/0', () => {
    expect(countSendResult(makeEmptyResult())).toEqual({
      successCount: 0,
      failureCount: 0,
    });
  });

  it('counts success + failure across groups; tagPatch failure adds 1 to failureCount', () => {
    const result = makeEmptyResult();
    result.successful.posts = [
      {} as PendingPost & {serverResponse: null},
      {} as PendingPost & {serverResponse: null},
    ];
    result.successful.puts = [{} as PendingPut];
    result.successful.deletes = [{} as PendingDelete];
    result.failed.deletes = [
      {} as PendingDelete & {error: string},
      {} as PendingDelete & {error: string},
    ];
    result.failed.tagPatch = 'tag failed';

    expect(countSendResult(result)).toEqual({
      successCount: 4, // 2 posts + 1 put + 1 delete
      failureCount: 3, // 2 delete failures + 1 tagPatch
    });
  });
});

// ---------------------------------------------------------------------------
// Branches the flows above don't reach (Task 7.33)
// ---------------------------------------------------------------------------

describe('sendBatch — error text and the delete loop', () => {
  const RL = new ApiError('HTTP 429 Too Many Requests', 'http', 429);

  function del(id: string): PendingDelete {
    return {noteId: asServerNoteId(id), serverId: asServerNoteId(id)};
  }

  it('a 429 on the first DELETE skips the DELETEs after it', async () => {
    vi.mocked(apiDeleteNote).mockRejectedValueOnce(RL);
    const result = await sendBatch(
      {...makeEmptyClassified(), deletes: [del('11'), del('12')]},
      null,
    );
    expect(apiDeleteNote).toHaveBeenCalledTimes(1);
    expect(result.failed.deletes).toEqual([
      {...del('11'), error: 'HTTP 429 Too Many Requests'},
      {...del('12'), error: 'Skipped — rate limited', skipped: true},
    ]);
    expect(result.rateLimited).toBe(true);
  });

  it('a failed DELETE that is no 429 lets the next one go', async () => {
    vi.mocked(apiDeleteNote)
      .mockRejectedValueOnce(new ApiError('HTTP 404', 'http', 404))
      .mockResolvedValueOnce(undefined);
    const result = await sendBatch(
      {...makeEmptyClassified(), deletes: [del('13'), del('14')]},
      null,
    );
    expect(result.failed.deletes.map(d => d.serverId)).toEqual(['13']);
    expect(result.successful.deletes.map(d => d.serverId)).toEqual(['14']);
    expect(result.rateLimited).toBe(false);
  });

  it('a thrown string is the error text', async () => {
    vi.mocked(apiDeleteNote).mockRejectedValueOnce('plain failure');
    const result = await sendBatch(
      {...makeEmptyClassified(), deletes: [del('15')]},
      null,
    );
    expect(result.failed.deletes[0].error).toBe('plain failure');
  });

  it('an Error without a message falls back to its string form', async () => {
    vi.mocked(apiDeleteNote).mockRejectedValueOnce(new Error(''));
    const result = await sendBatch(
      {...makeEmptyClassified(), deletes: [del('16')]},
      null,
    );
    expect(result.failed.deletes[0].error).toBe('Error');
  });

  it('a thrown null is the error text "null"', async () => {
    vi.mocked(apiDeleteNote).mockRejectedValueOnce(null);
    const result = await sendBatch(
      {...makeEmptyClassified(), deletes: [del('17')]},
      null,
    );
    expect(result.failed.deletes[0].error).toBe('null');
  });
});

describe('applyServerStateToLocal — fallbacks', () => {
  it('a POST answer without geometry or body keeps the sent values, rounded', () => {
    const tempId = asTempNoteId('temp-echo-1');
    notes.set(tempId, makeNote({everConfirmed: true}));
    const result = makeEmptyResult();
    result.successful.posts = [
      {
        noteId: tempId,
        state: {x: 10.4, y: 20.6, w: 30.5, h: 40.2, text: 'kept'},
        serverResponse: {id: 501} as never,
      },
    ];

    applyServerStateToLocal(result);

    const expected = {x: 10, y: 21, w: 31, h: 40, text: 'kept'};
    const note = notes.get(asServerNoteId(501));
    expect(note?.current).toEqual(expected);
    expect(note?.initialState).toEqual(expected);
    expect(note?.confirmedState).toEqual(expected);
  });

  it('a sent state without text becomes an empty body', () => {
    const tempId = asTempNoteId('temp-echo-2');
    notes.set(tempId, makeNote({everConfirmed: true}));
    const result = makeEmptyResult();
    result.successful.posts = [
      {
        noteId: tempId,
        state: {x: 1, y: 2, w: 3, h: 4} as NoteState,
        serverResponse: {id: 502} as never,
      },
    ];

    applyServerStateToLocal(result);

    expect(notes.get(asServerNoteId(502))?.current.text).toBe('');
  });

  it('a POST answer without a numeric id leaves the temp note alone', () => {
    const tempId = asTempNoteId('temp-echo-3');
    notes.set(tempId, makeNote({everConfirmed: true}));
    const result = makeEmptyResult();
    result.successful.posts = [
      {
        noteId: tempId,
        state: {...BASE},
        serverResponse: {id: '503'} as never,
      },
    ];

    applyServerStateToLocal(result);

    expect(notes.has(tempId)).toBe(true);
    expect(notes.has(asServerNoteId(503))).toBe(false);
    expect(flowHooks.onNoteRenderRequested).not.toHaveBeenCalled();
  });

  it('a PUT for a note that is gone is skipped', () => {
    const result = makeEmptyResult();
    const kept = asServerNoteId('504');
    notes.set(
      kept,
      makeNote({
        isServerNote: true,
        current: {...BASE, text: 'new'},
      }),
    );
    result.successful.puts = [
      {
        noteId: asServerNoteId('999'),
        serverId: asServerNoteId('999'),
        state: {...BASE},
        textChanged: false,
      },
      {noteId: kept, serverId: kept, state: {...BASE}, textChanged: true},
    ];

    applyServerStateToLocal(result);

    expect(notes.has(asServerNoteId('999'))).toBe(false);
    expect(flowHooks.onNoteVisualsChanged).toHaveBeenCalledTimes(1);
    expect(flowHooks.onNoteVisualsChanged).toHaveBeenCalledWith(kept);
    expect(notes.get(kept)?.initialState.text).toBe('new');
  });
});

describe('handleSendResult — unknown POST outcomes are remembered', () => {
  const SENT: NoteState = {x: 5, y: 6, w: 70, h: 80, text: 'lost'};

  function failedPost(
    id: string,
    extra: {unverified?: boolean; skipped?: boolean} = {unverified: true},
  ): PendingPost & {error: string; unverified?: boolean; skipped?: boolean} {
    return {noteId: asTempNoteId(id), state: {...SENT}, error: 'x', ...extra};
  }

  async function sendAndCancel(result: SendBatchResult): Promise<void> {
    const promise = handleSendResult(result, null);
    await waitForErrorModal();
    (
      document.querySelector(
        '#dmna-error-modal .dmna-error-modal-btn[data-action="cancel"]',
      ) as HTMLButtonElement
    ).click();
    await promise;
  }

  it('adds the sent state once, and a new one next to it', async () => {
    const id = asTempNoteId('temp-unk-1');
    notes.set(id, makeNote({everConfirmed: true}));
    const result = makeEmptyResult();
    result.failed.posts = [failedPost('temp-unk-1')];

    await sendAndCancel(result);
    expect(notes.get(id)?.uncertainPosts).toEqual([SENT]);

    await sendAndCancel(result);
    expect(notes.get(id)?.uncertainPosts).toEqual([SENT]);

    const other = {...SENT, text: 'lost again'};
    result.failed.posts = [{...failedPost('temp-unk-1'), state: other}];
    await sendAndCancel(result);
    expect(notes.get(id)?.uncertainPosts).toEqual([SENT, other]);
  });

  it('a stored copy is not the live state', async () => {
    const id = asTempNoteId('temp-unk-2');
    notes.set(id, makeNote({everConfirmed: true}));
    const result = makeEmptyResult();
    const fp = failedPost('temp-unk-2');
    result.failed.posts = [fp];

    await sendAndCancel(result);
    fp.state.text = 'changed afterwards';
    expect(notes.get(id)?.uncertainPosts?.[0].text).toBe('lost');
  });

  it('refused or skipped POSTs are not remembered', async () => {
    const a = asTempNoteId('temp-unk-3');
    const b = asTempNoteId('temp-unk-4');
    notes.set(a, makeNote({everConfirmed: true}));
    notes.set(b, makeNote({everConfirmed: true}));
    const result = makeEmptyResult();
    result.failed.posts = [
      failedPost('temp-unk-3', {unverified: false}),
      failedPost('temp-unk-4', {unverified: true, skipped: true}),
    ];

    await sendAndCancel(result);

    expect(notes.get(a)?.uncertainPosts).toBeUndefined();
    expect(notes.get(b)?.uncertainPosts).toBeUndefined();
    expect(fetchServerNotes).not.toHaveBeenCalled();
  });

  it('a failed POST whose note is gone is passed over', async () => {
    const result = makeEmptyResult();
    result.failed.posts = [failedPost('temp-unk-gone')];
    await sendAndCancel(result);
    expect(notes.has(asTempNoteId('temp-unk-gone'))).toBe(false);
  });

  it('a POST of this batch without a numeric id is no excluded id', async () => {
    const tempId = asTempNoteId('temp-unk-5');
    notes.set(tempId, makeNote({everConfirmed: true}));
    vi.mocked(fetchServerNotes).mockResolvedValueOnce([
      {id: 600, x: 5, y: 6, width: 70, height: 80, body: 'lost'},
    ]);
    const result = makeEmptyResult();
    result.successful.posts = [
      {
        noteId: asTempNoteId('temp-unk-6'),
        state: {...BASE},
        serverResponse: {id: '600'} as never,
      },
      {
        noteId: asTempNoteId('temp-unk-7'),
        state: {...BASE},
      } as never,
    ];
    result.failed.posts = [failedPost('temp-unk-5')];
    vi.useFakeTimers();

    await handleSendResult(result, null);

    expect(notes.has(tempId)).toBe(false);
    expect(notes.get(asServerNoteId(600))?.current).toEqual(SENT);
    expect(flowHooks.onToast).toHaveBeenCalledWith('✓ Saved', 'success');
    document.body.classList.remove('dmna-send-success');
  });
  it('a note this batch created is not taken for a lost POST', async () => {
    const created = asTempNoteId('temp-unk-8');
    const lost = asTempNoteId('temp-unk-9');
    notes.set(created, makeNote({everConfirmed: true}));
    notes.set(lost, makeNote({everConfirmed: true}));
    vi.mocked(fetchServerNotes).mockResolvedValueOnce([
      {id: 620, x: 5, y: 6, width: 70, height: 80, body: 'lost'},
    ]);
    const result = makeEmptyResult();
    result.successful.posts = [
      {
        noteId: created,
        state: {...SENT},
        serverResponse: {id: 620, x: 5, y: 6, width: 70, height: 80},
      },
    ];
    result.failed.posts = [failedPost('temp-unk-9')];

    await sendAndCancel(result);

    expect(notes.get(asServerNoteId(620))?.current).toEqual(SENT);
    expect(notes.has(lost)).toBe(true);
    expect(notes.get(lost)?.uncertainPosts).toEqual([SENT]);
  });
});

describe('runConfirmFlow — a stored copy without a body', () => {
  it('is adopted with an empty text', async () => {
    vi.useFakeTimers();
    const empty: NoteState = {x: 3, y: 4, w: 50, h: 60, text: ''};
    const id = asTempNoteId('temp-nobody-1');
    notes.set(
      id,
      makeNote({
        current: {...empty},
        initialState: {...empty},
        confirmedState: {...empty},
        everConfirmed: true,
        uncertainPosts: [{...empty}],
      }),
    );
    vi.mocked(fetchServerNotes).mockResolvedValueOnce([
      {id: 610, x: 3, y: 4, width: 50, height: 60} as never,
    ]);

    await runConfirmFlow();

    expect(apiPostNote).not.toHaveBeenCalled();
    expect(notes.has(id)).toBe(false);
    expect(notes.get(asServerNoteId(610))?.current).toEqual(empty);
    document.body.classList.remove('dmna-send-success');
  });
});

describe('error modal — keys and a second opening', () => {
  function failing(id: string): SendBatchResult {
    const result = makeEmptyResult();
    result.failed.puts = [
      {
        noteId: asServerNoteId(id),
        serverId: asServerNoteId(id),
        state: {...BASE},
        textChanged: false,
        error: 'boom',
      },
    ];
    return result;
  }

  function key(init: KeyboardEventInit): KeyboardEvent {
    const e = new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      ...init,
    });
    document.body.dispatchEvent(e);
    return e;
  }

  function isOpen(): boolean {
    return document.querySelector('#dmna-error-modal.show') !== null;
  }

  it('Esc cancels', async () => {
    const promise = handleSendResult(failing('700'), null);
    await waitForErrorModal();
    const e = key({key: 'Escape'});
    await promise;
    expect(e.defaultPrevented).toBe(true);
    expect(isOpen()).toBe(false);
    expect(document.body.classList.contains('dmna-error-modal-open')).toBe(
      false,
    );
    expect(apiPutNote).not.toHaveBeenCalled();
  });

  it('Ctrl+Enter and Cmd+Enter retry', async () => {
    for (const mod of [{ctrlKey: true}, {metaKey: true}]) {
      vi.mocked(apiPutNote).mockReset().mockResolvedValueOnce(undefined);
      const id = asServerNoteId(mod.ctrlKey ? '701' : '702');
      notes.set(
        id,
        makeNote({isServerNote: true, current: {...BASE, text: 'edited'}}),
      );
      vi.useFakeTimers();
      const promise = handleSendResult(failing(id), null);
      await vi.waitFor(() => expect(isOpen()).toBe(true));
      const e = key({key: 'Enter', ...mod});
      await promise;
      expect(e.defaultPrevented).toBe(true);
      expect(apiPutNote).toHaveBeenCalledTimes(1);
      vi.useRealTimers();
      notes.delete(id);
      document.body.classList.remove('dmna-send-success');
    }
  });

  it('other keys and a bare Enter leave it open', async () => {
    const promise = handleSendResult(failing('703'), null);
    await waitForErrorModal();
    for (const init of [{key: 'Enter'}, {key: 'a', ctrlKey: true}]) {
      const e = key(init);
      expect(e.defaultPrevented).toBe(false);
      expect(isOpen()).toBe(true);
    }
    key({key: 'Escape'});
    await promise;
  });

  it('after it closes, its keys are no longer caught', async () => {
    const promise = handleSendResult(failing('704'), null);
    await waitForErrorModal();
    key({key: 'Escape'});
    await promise;
    expect(key({key: 'Escape'}).defaultPrevented).toBe(false);
  });

  it('a second opening cancels the first', async () => {
    const first = handleSendResult(failing('705'), null);
    await waitForErrorModal();
    const second = handleSendResult(failing('706'), null);
    await first;
    expect(isOpen()).toBe(true);
    expect(
      document.querySelector('#dmna-error-modal-list')?.textContent,
    ).toContain('PUT note 706');
    key({key: 'Escape'});
    await second;
    expect(apiPutNote).not.toHaveBeenCalled();
  });

  it('a button pressed with no modal waiting does nothing', () => {
    const btn = document.querySelector(
      '#dmna-error-modal .dmna-error-modal-btn[data-action="retry"]',
    ) as HTMLButtonElement;
    expect(btn).not.toBeNull();
    btn.click();
    expect(apiPutNote).not.toHaveBeenCalled();
    expect(flowHooks.onToast).not.toHaveBeenCalled();
  });
});
