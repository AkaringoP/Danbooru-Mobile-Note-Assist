/**
 * Unit tests for sending the post's Embed notes flag (v6.0 Task 6.24,
 * TASK §3.5): the post PUT carries it with or without tags, a Confirm
 * with no note changes still opens the popover for it, and a failed
 * flag is named and retried.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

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

import {apiPostNote, fetchServerNotes} from '../src/api/notes';
import {apiUpdatePost} from '../src/api/posts';
import {ApiError} from '../src/api/csrf';
import {
  ConfirmFlowHooks,
  getIsDraftSaveBlocked,
  handleSendResult,
  initConfirmFlow,
  runConfirmFlow,
  sendBatch,
} from '../src/confirm/batch';
import {
  SendBatchResult,
  buildFailureLines,
  postUpdateKind,
} from '../src/confirm/send-result';
import type {ClassifiedChanges} from '../src/confirm/classify';
import {
  NotesStoreHooks,
  actionLog,
  initNotesStore,
  notes,
  setActiveNote,
  setMode,
} from '../src/state/notes-store';
import {
  resetPostEmbedForTest,
  setEmbedSwitch,
  setServerEmbedded,
  setView,
} from '../src/state/post-embed';
import {NoteState, TagDelta, asTempNoteId} from '../src/types';

const NO_TAGS = {tagsToAdd: [], tagsToRemove: [], baseTagString: ''};
const FLAG_ON: TagDelta = {...NO_TAGS, hasEmbeddedNotes: true};
const TAGS: TagDelta = {
  tagsToAdd: ['translated'],
  tagsToRemove: [],
  baseTagString: '1girl',
};

function emptyBatch(): ClassifiedChanges {
  return {
    posts: [],
    puts: [],
    deletes: [],
    dropped: {uncommittedTemps: [], softDeletedTemps: [], unchangedServer: []},
    hasChanges: false,
  };
}

function emptyResult(): SendBatchResult {
  return {
    successful: {posts: [], puts: [], deletes: []},
    failed: {posts: [], puts: [], deletes: [], tagPatch: null},
  };
}

function storeHooks(): NotesStoreHooks {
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

let flow: ConfirmFlowHooks;
const reload = vi.fn();

beforeEach(() => {
  resetPostEmbedForTest();
  notes.clear();
  actionLog.clear();
  initNotesStore(storeHooks());
  setActiveNote(null);
  flow = {
    onSendStart: vi.fn(),
    onSendEnd: vi.fn(),
    onNoteRenderRequested: vi.fn(),
    onNoteVisualsChanged: vi.fn(),
    onToast: vi.fn(),
    showTagPopover: vi.fn(() => Promise.resolve<TagDelta | null>(NO_TAGS)),
  };
  initConfirmFlow(flow);
  vi.mocked(apiPostNote).mockReset();
  vi.mocked(apiUpdatePost).mockReset().mockResolvedValue(undefined);
  vi.mocked(fetchServerNotes).mockReset().mockResolvedValue([]);
  reload.mockReset();
  Object.defineProperty(window.location, 'reload', {
    value: reload,
    configurable: true,
  });
});

afterEach(() => {
  if (document.body.classList.contains('dmna-mode-active')) {
    setMode('idle');
  }
  document.body.classList.remove('dmna-send-success');
  vi.useRealTimers();
});

describe('postUpdateKind', () => {
  it('names what the popover answer changes on the post', () => {
    expect(postUpdateKind(null)).toBeNull();
    expect(postUpdateKind(NO_TAGS)).toBeNull();
    expect(postUpdateKind(TAGS)).toBe('tags');
    expect(postUpdateKind(FLAG_ON)).toBe('flag');
    expect(postUpdateKind({...TAGS, hasEmbeddedNotes: false})).toBe('both');
  });
});

describe('the post PUT', () => {
  it('carries the flag alone, without tag fields', async () => {
    const result = await sendBatch(emptyBatch(), FLAG_ON);
    expect(apiUpdatePost).toHaveBeenCalledTimes(1);
    expect(apiUpdatePost).toHaveBeenCalledWith({hasEmbeddedNotes: true});
    expect(result.failed.tagPatch).toBeNull();
    expect(result.postUpdate).toBe('flag');
  });

  it('carries tags and the flag in one request', async () => {
    const delta = {...TAGS, hasEmbeddedNotes: false};
    await sendBatch(emptyBatch(), delta);
    expect(apiUpdatePost).toHaveBeenCalledTimes(1);
    expect(apiUpdatePost).toHaveBeenCalledWith({
      tags: delta,
      hasEmbeddedNotes: false,
    });
  });

  it('carries tags alone as before', async () => {
    await sendBatch(emptyBatch(), TAGS);
    expect(apiUpdatePost).toHaveBeenCalledWith({tags: TAGS});
  });

  it('is not sent when neither changed', async () => {
    const result = await sendBatch(emptyBatch(), NO_TAGS);
    expect(apiUpdatePost).not.toHaveBeenCalled();
    expect(result.postUpdate).toBeUndefined();
  });

  it('goes after the notes, and is skipped once rate limited', async () => {
    const batch = emptyBatch();
    const s: NoteState = {x: 0, y: 0, w: 10, h: 10, text: 'a'};
    batch.posts = [{noteId: asTempNoteId('temp-rl'), state: s}];
    batch.hasChanges = true;
    vi.mocked(apiPostNote).mockRejectedValueOnce(
      new ApiError('Too Many Requests', 'http', 429),
    );
    const result = await sendBatch(batch, FLAG_ON);
    expect(apiUpdatePost).not.toHaveBeenCalled();
    expect(result.failed.tagPatch).toBe('Skipped — rate limited');
    expect(buildFailureLines(result)).toContain(
      'Embed notes flag: Skipped — rate limited',
    );
  });
});

describe('the failure line names what the PUT carried', () => {
  const failed = (postUpdate?: SendBatchResult['postUpdate']) => {
    const r = emptyResult();
    r.failed.tagPatch = 'boom';
    if (postUpdate) {
      r.postUpdate = postUpdate;
    }
    return buildFailureLines(r);
  };

  it('tags, the flag, or both', () => {
    expect(failed('tags')).toEqual(['Tag PATCH: boom']);
    expect(failed('flag')).toEqual(['Embed notes flag: boom']);
    expect(failed('both')).toEqual(['Tags and Embed notes flag: boom']);
    expect(failed()).toEqual(['Tag PATCH: boom']);
  });
});

describe('a Confirm without note changes', () => {
  it('says there is nothing to send in the Edit view with nothing pending', async () => {
    await runConfirmFlow();
    expect(flow.showTagPopover).not.toHaveBeenCalled();
    expect(flow.onToast).toHaveBeenCalledWith('No changes to send', 'info');
  });

  it('opens the popover in the Embed view', async () => {
    setView('embed');
    await runConfirmFlow();
    expect(flow.showTagPopover).toHaveBeenCalledWith(
      {
        created: 0,
        textEdited: 0,
        movedOnly: 0,
        deleted: 0,
        boxAdded: 0,
        tagsClosed: 0,
        embedWork: false,
      },
      false,
    );
  });

  it('opens the popover in the Edit view for a switch value not sent yet', async () => {
    setServerEmbedded(false);
    setEmbedSwitch(true);
    await runConfirmFlow();
    expect(flow.showTagPopover).toHaveBeenCalledTimes(1);
  });

  it('sends nothing when Submit changes nothing', async () => {
    setView('embed');
    await runConfirmFlow();
    expect(apiUpdatePost).not.toHaveBeenCalled();
    expect(flow.onToast).toHaveBeenCalledWith('No changes to send', 'info');
    expect(reload).not.toHaveBeenCalled();
  });

  it('sends the flag alone in one PUT, then saves and reloads', async () => {
    vi.useFakeTimers();
    setView('embed');
    vi.mocked(flow.showTagPopover).mockResolvedValueOnce(FLAG_ON);
    await runConfirmFlow();
    expect(apiUpdatePost).toHaveBeenCalledTimes(1);
    expect(apiUpdatePost).toHaveBeenCalledWith({hasEmbeddedNotes: true});
    expect(apiPostNote).not.toHaveBeenCalled();
    expect(flow.onToast).toHaveBeenCalledWith('✓ Saved', 'success');
    vi.advanceTimersByTime(1000);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('stays out of the draft until the request is answered, then lets it save again', async () => {
    setView('embed');
    let answer!: () => void;
    vi.mocked(apiUpdatePost).mockReturnValueOnce(
      new Promise(resolve => {
        answer = () => resolve(undefined);
      }),
    );
    vi.mocked(flow.showTagPopover).mockResolvedValueOnce(FLAG_ON);
    vi.useFakeTimers({toFake: ['setTimeout']});
    const done = runConfirmFlow();
    await vi.waitFor(() => expect(apiUpdatePost).toHaveBeenCalled());
    expect(getIsDraftSaveBlocked()).toBe(true);
    answer();
    await done;
    expect(getIsDraftSaveBlocked()).toBe(false);
  });
});

describe('Retry after the flag failed', () => {
  it('sends the flag again; a flag that went through is not re-sent', async () => {
    const result = emptyResult();
    result.failed.tagPatch = 'down';
    result.postUpdate = 'flag';
    vi.useFakeTimers({toFake: ['setTimeout']});
    const done = handleSendResult(result, FLAG_ON);
    await vi.waitFor(() =>
      expect(document.querySelector('#dmna-error-modal.show')).not.toBeNull(),
    );
    expect(
      document.querySelector('#dmna-error-modal-list')!.textContent,
    ).toContain('Embed notes flag: down');
    document
      .querySelector<HTMLButtonElement>(
        '#dmna-error-modal .dmna-error-modal-btn[data-action="retry"]',
      )!
      .click();
    await done;
    expect(apiUpdatePost).toHaveBeenCalledTimes(1);
    expect(apiUpdatePost).toHaveBeenCalledWith({hasEmbeddedNotes: true});
  });

  it('a note failure after the flag went through retries the note only', async () => {
    const id = asTempNoteId('temp-r1');
    const s: NoteState = {x: 0, y: 0, w: 10, h: 10, text: 'a'};
    notes.set(id, {
      current: {...s},
      initialState: {...s, text: ''},
      confirmedState: {...s},
      isDeleted: false,
      isServerNote: false,
      everConfirmed: true,
      domElement: null,
    });
    const result = emptyResult();
    result.failed.posts = [{noteId: id, state: s, error: 'boom'}];
    result.postUpdate = 'flag';
    vi.mocked(apiPostNote).mockResolvedValueOnce({
      id: 900,
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      body: 'a',
    });
    vi.useFakeTimers({toFake: ['setTimeout']});
    const done = handleSendResult(result, FLAG_ON);
    await vi.waitFor(() =>
      expect(document.querySelector('#dmna-error-modal.show')).not.toBeNull(),
    );
    document
      .querySelector<HTMLButtonElement>(
        '#dmna-error-modal .dmna-error-modal-btn[data-action="retry"]',
      )!
      .click();
    await done;
    expect(apiPostNote).toHaveBeenCalledTimes(1);
    expect(apiUpdatePost).not.toHaveBeenCalled();
  });
});
