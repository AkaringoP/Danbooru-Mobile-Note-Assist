/**
 * Unit tests for the Confirm popover's Embed notes switch (v6.0 Task
 * 6.23, TASK §3.5): when it shows, how it starts, the summary line and
 * notice, what Submit hands back, and how a value the user set counts
 * as a pending change.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

vi.mock('../src/api/posts', () => ({
  fetchPostEditBase: vi.fn(),
  fetchPostMeta: vi.fn(() => Promise.resolve({width: 1000, height: 750})),
}));
vi.mock('../src/api/notes', () => ({
  fetchServerNotes: vi.fn(() => Promise.resolve([])),
}));
vi.mock('../src/ui/toast', () => ({showToast: vi.fn()}));
vi.mock('../src/ui/floating-button', () => ({
  getButtonMargins: vi.fn(() => ({marginX: 20, marginY: 80})),
  setFloatingButtonPendingCount: vi.fn(),
}));

import {fetchPostEditBase} from '../src/api/posts';
import {hasPendingChanges, pendingEmbedFlag} from '../src/confirm/classify';
import {refreshPendingIndicator} from '../src/interactions/pending-indicator';
import {
  NotesStoreHooks,
  discardAll,
  initNotesStore,
  notes,
  setMode,
} from '../src/state/notes-store';
import {
  getEmbedSwitch,
  resetPostEmbedForTest,
  setEmbedSwitch,
  setServerEmbedded,
  setView,
} from '../src/state/post-embed';
import {ChangeSummary, NoteState, TagDelta, asServerNoteId} from '../src/types';
import {setFloatingButtonPendingCount} from '../src/ui/floating-button';
import {MSG_NOTHING_TO_SUBMIT, showTagPopover} from '../src/ui/tag-popover';
import {showToast} from '../src/ui/toast';

const NEW_ONE: ChangeSummary = {
  created: 1,
  textEdited: 0,
  movedOnly: 0,
  deleted: 0,
  boxAdded: 0,
  tagsClosed: 0,
  embedWork: false,
};
const NEW_COVER: ChangeSummary = {...NEW_ONE, embedWork: true};

const pop = () => document.getElementById('dmna-tag-popover')!;
const section = () =>
  pop().querySelector<HTMLElement>('.dmna-tag-popover-embed')!;
const row = () => pop().querySelector('.dmna-embed-switch-row')!;
const notice = () =>
  pop().querySelector<HTMLElement>('.dmna-tag-popover-embed-notice')!;
const summaryText = () =>
  pop().querySelector('.dmna-tag-popover-summary')!.textContent;
const flagLine = () => pop().querySelector('.dmna-tag-popover-summary-flag');

function addServerNote(id: string, deleted = false): void {
  const s: NoteState = {x: 0, y: 0, w: 10, h: 10, text: 'x'};
  notes.set(asServerNoteId(id), {
    current: {...s},
    initialState: {...s},
    confirmedState: {...s},
    isDeleted: deleted,
    isServerNote: true,
    everConfirmed: false,
    domElement: null,
  });
}

/** Opens the popover; the server reports `embedded`. */
async function open(
  summary: ChangeSummary,
  embedded: boolean,
  withTags = true,
): Promise<{done: Promise<TagDelta | null>}> {
  vi.mocked(fetchPostEditBase).mockResolvedValueOnce({
    tagString: '',
    hasEmbeddedNotes: embedded,
  });
  if (!withTags) {
    setServerEmbedded(embedded);
  }
  const done = showTagPopover(summary, withTags);
  await vi.waitFor(() => expect(pop()?.classList.contains('show')).toBe(true));
  // Wrapped: an async function would wait for a returned promise.
  return {done};
}

function flip(): void {
  row()
    .querySelector<HTMLButtonElement>('.dmna-tag-switch-btn')!
    .dispatchEvent(new MouseEvent('click', {bubbles: true}));
}

function press(action: 'submit' | 'cancel'): void {
  pop()
    .querySelector<HTMLButtonElement>(
      `.dmna-tag-popover-btn[data-action="${action}"]`,
    )!
    .click();
}

const isOn = () => row().classList.contains('is-on');
const shown = () => section().style.display !== 'none';

beforeEach(() => {
  resetPostEmbedForTest();
  notes.clear();
  vi.mocked(fetchPostEditBase).mockReset();
  vi.mocked(showToast).mockReset();
});

describe('when the switch shows', () => {
  it('not for a plain Edit send on a post that is not embedded', async () => {
    const p = (await open(NEW_ONE, false)).done;
    expect(shown()).toBe(false);
    press('submit');
    expect(await p).not.toHaveProperty('hasEmbeddedNotes');
  });

  it('on an embedded post', async () => {
    const p = (await open(NEW_ONE, true)).done;
    expect(shown()).toBe(true);
    press('cancel');
    await p;
  });

  it('with embed work, in the Embed view, or with a value the user set', async () => {
    let p = (await open(NEW_COVER, false)).done;
    expect(shown()).toBe(true);
    press('cancel');
    await p;

    setView('embed');
    p = (await open(NEW_ONE, false)).done;
    expect(shown()).toBe(true);
    press('cancel');
    await p;

    setView('note');
    setEmbedSwitch(false);
    p = (await open(NEW_ONE, false)).done;
    expect(shown()).toBe(true);
    press('cancel');
    await p;
  });
});

describe('how it starts', () => {
  it('on, ahead of time, when a post that is not embedded gets embed work', async () => {
    const p = (await open(NEW_COVER, false)).done;
    expect(isOn()).toBe(true);
    expect(flagLine()?.textContent).toBe('Embed notes: Off → On');
    expect(summaryText()).toBe('New 1Embed notes: Off → On');
    press('submit');
    expect(await p).toMatchObject({hasEmbeddedNotes: true});
    // Left alone, it is not the user's value.
    expect(getEmbedSwitch()).toBeNull();
  });

  it('off without embed work, even in the Embed view', async () => {
    setView('embed');
    const p = (await open(NEW_ONE, false)).done;
    expect(isOn()).toBe(false);
    expect(flagLine()).toBeNull();
    press('submit');
    expect(await p).not.toHaveProperty('hasEmbeddedNotes');
  });

  it('on and unchanged on an embedded post: nothing to send', async () => {
    const p = (await open(NEW_COVER, true)).done;
    expect(isOn()).toBe(true);
    expect(flagLine()).toBeNull();
    press('submit');
    expect(await p).not.toHaveProperty('hasEmbeddedNotes');
  });

  it('a value the user set stands over embed work', async () => {
    setEmbedSwitch(false);
    const p = (await open(NEW_COVER, false)).done;
    expect(isOn()).toBe(false);
    press('submit');
    expect(await p).not.toHaveProperty('hasEmbeddedNotes');
  });
});

describe('switching it', () => {
  it('turns it on, sets the summary line live, and hands the value back', async () => {
    setView('embed');
    const p = (await open(NEW_ONE, false)).done;
    flip();
    expect(isOn()).toBe(true);
    expect(row().querySelector('button')!.getAttribute('aria-checked')).toBe(
      'true',
    );
    expect(flagLine()?.textContent).toBe('Embed notes: Off → On');
    expect(getEmbedSwitch()).toBe(true);
    flip();
    expect(flagLine()).toBeNull();
    flip();
    press('submit');
    expect(await p).toMatchObject({hasEmbeddedNotes: true});
  });

  it('can turn an embedded post off: On → Off', async () => {
    const p = (await open(NEW_ONE, true)).done;
    flip();
    expect(flagLine()?.textContent).toBe('Embed notes: On → Off');
    press('submit');
    expect(await p).toMatchObject({hasEmbeddedNotes: false});
  });

  it('turning off the switch embed work turned on sends nothing', async () => {
    const p = (await open(NEW_COVER, false)).done;
    flip();
    press('submit');
    expect(await p).not.toHaveProperty('hasEmbeddedNotes');
    expect(getEmbedSwitch()).toBe(false);
  });

  it('the value outlives Cancel, and the next popover starts from it', async () => {
    setView('embed');
    let p = (await open(NEW_ONE, false)).done;
    flip();
    press('cancel');
    expect(await p).toBeNull();
    expect(getEmbedSwitch()).toBe(true);

    setView('note');
    p = (await open(NEW_ONE, false)).done;
    expect(shown()).toBe(true);
    expect(isOn()).toBe(true);
    press('cancel');
    await p;
  });
});

describe('the notice about other notes', () => {
  it('counts every note the post will have when turning on', async () => {
    addServerNote('1');
    addServerNote('2');
    addServerNote('3', true);
    const p = (await open(NEW_COVER, false)).done;
    expect(notice().hidden).toBe(false);
    expect(notice().textContent).toBe(
      'All 3 notes on this post will be drawn on the image',
    );
    flip();
    expect(notice().hidden).toBe(true);
    press('cancel');
    await p;
  });

  it('one note: singular', async () => {
    addServerNote('1');
    const p = (await open({...NEW_COVER, created: 0, textEdited: 1}, false))
      .done;
    expect(notice().textContent).toBe(
      'The note on this post will be drawn on the image',
    );
    press('cancel');
    await p;
  });

  it('not when the send makes the only notes, nor on an embedded post', async () => {
    let p = (await open(NEW_COVER, false)).done;
    expect(notice().hidden).toBe(true);
    press('cancel');
    await p;

    addServerNote('1');
    p = (await open(NEW_COVER, true)).done;
    expect(notice().hidden).toBe(true);
    press('cancel');
    await p;
  });
});

describe('the server flag', () => {
  it('comes with the tags', async () => {
    const p = (await open(NEW_COVER, true)).done;
    expect(fetchPostEditBase).toHaveBeenCalledTimes(1);
    expect(isOn()).toBe(true);
    press('cancel');
    await p;
  });

  it('a move-only send uses the one read on entry', async () => {
    const p = (
      await open({...NEW_COVER, created: 0, movedOnly: 1}, true, false)
    ).done;
    expect(fetchPostEditBase).not.toHaveBeenCalled();
    expect(isOn()).toBe(true);
    expect(shown()).toBe(true);
    press('cancel');
    await p;
  });

  it('is fetched for a move-only send when it is unknown and could matter', async () => {
    setView('embed');
    vi.mocked(fetchPostEditBase).mockResolvedValueOnce({
      tagString: 'ignored',
      hasEmbeddedNotes: true,
    });
    const p = showTagPopover({...NEW_ONE, created: 0, movedOnly: 1}, false);
    await vi.waitFor(() => expect(pop().classList.contains('show')).toBe(true));
    expect(fetchPostEditBase).toHaveBeenCalledTimes(1);
    expect(isOn()).toBe(true);
    press('submit');
    expect(await p).toEqual({
      tagsToAdd: [],
      tagsToRemove: [],
      baseTagString: '',
    });
  });

  it("a failed fetch without tags says the post couldn't load", async () => {
    setView('embed');
    vi.mocked(fetchPostEditBase).mockRejectedValueOnce(new Error('down'));
    const p = await showTagPopover(
      {...NEW_ONE, created: 0, movedOnly: 1},
      false,
    );
    expect(p).toBeNull();
    expect(showToast).toHaveBeenCalledWith(
      "⚠️ Couldn't load the post — try again",
      'error',
      expect.any(Error),
    );
  });
});

describe('a value the user set is a pending change', () => {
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
      hasPendingChanges,
      onTextUndo: vi.fn(),
      onNotesAdded: vi.fn(),
    };
  }

  beforeEach(() => {
    initNotesStore(storeHooks());
    vi.mocked(setFloatingButtonPendingCount).mockClear();
  });

  afterEach(() => setMode('idle'));

  it('while it differs from the server', () => {
    setServerEmbedded(false);
    expect(pendingEmbedFlag()).toBeNull();
    expect(hasPendingChanges()).toBe(false);
    setEmbedSwitch(true);
    expect(pendingEmbedFlag()).toBe(true);
    expect(hasPendingChanges()).toBe(true);
    setEmbedSwitch(false);
    expect(pendingEmbedFlag()).toBeNull();
    expect(hasPendingChanges()).toBe(false);
  });

  it('counts one on the button', () => {
    setMode('active');
    setServerEmbedded(true);
    setEmbedSwitch(false);
    refreshPendingIndicator();
    expect(setFloatingButtonPendingCount).toHaveBeenLastCalledWith(1);
    expect(document.body.classList.contains('dmna-has-pending')).toBe(true);
  });

  it('goes when the changes are discarded', () => {
    setServerEmbedded(false);
    setEmbedSwitch(true);
    discardAll();
    expect(getEmbedSwitch()).toBeNull();
  });
});

describe('a Confirm for the flag alone (Task 6.24)', () => {
  const NOTHING: ChangeSummary = {...NEW_ONE, created: 0};

  it('reads the flag afresh, even when it was read on entry', async () => {
    setView('embed');
    setServerEmbedded(false);
    vi.mocked(fetchPostEditBase).mockResolvedValueOnce({
      tagString: '1girl',
      hasEmbeddedNotes: true,
    });
    const p = showTagPopover(NOTHING, false);
    await vi.waitFor(() => expect(pop().classList.contains('show')).toBe(true));
    expect(fetchPostEditBase).toHaveBeenCalledTimes(1);
    expect(isOn()).toBe(true);
    expect(flagLine()).toBeNull();
    press('cancel');
    await p;
  });

  it('says there are no note changes, and shows the flag line once switched', async () => {
    setView('embed');
    vi.mocked(fetchPostEditBase).mockResolvedValueOnce({
      tagString: '',
      hasEmbeddedNotes: false,
    });
    const p = showTagPopover(NOTHING, false);
    await vi.waitFor(() => expect(pop().classList.contains('show')).toBe(true));
    expect(summaryText()).toBe('No note changes');
    expect(isOn()).toBe(false);
    flip();
    expect(summaryText()).toBe('No note changesEmbed notes: Off → On');
    press('submit');
    expect((await p)?.hasEmbeddedNotes).toBe(true);
  });

  it('dims Submit until the switch is moved; a press says why and keeps the popover (v6.6)', async () => {
    setView('embed');
    vi.mocked(fetchPostEditBase).mockResolvedValueOnce({
      tagString: '',
      hasEmbeddedNotes: false,
    });
    const p = showTagPopover(NOTHING, false);
    await vi.waitFor(() => expect(pop().classList.contains('show')).toBe(true));
    const submit = () =>
      pop().querySelector<HTMLButtonElement>('[data-action="submit"]')!;
    expect(submit().classList.contains('is-disabled')).toBe(true);
    expect(submit().getAttribute('aria-disabled')).toBe('true');
    expect(submit().disabled).toBe(false);
    let settled = false;
    void p.then(() => (settled = true));
    press('submit');
    await Promise.resolve();
    expect(showToast).toHaveBeenCalledWith(MSG_NOTHING_TO_SUBMIT, 'info');
    expect(pop().classList.contains('show')).toBe(true);
    expect(settled).toBe(false);
    // Ctrl+Enter is a Submit too.
    document.dispatchEvent(
      new KeyboardEvent('keydown', {key: 'Enter', ctrlKey: true}),
    );
    expect(pop().classList.contains('show')).toBe(true);
    flip();
    expect(submit().classList.contains('is-disabled')).toBe(false);
    expect(submit().hasAttribute('aria-disabled')).toBe(false);
    flip();
    expect(submit().classList.contains('is-disabled')).toBe(true);
    flip();
    press('submit');
    expect((await p)?.hasEmbeddedNotes).toBe(true);
  });

  it('Submit is not dimmed with note changes, the switch left alone', async () => {
    setView('embed');
    const p = (await open(NEW_ONE, false)).done;
    const submit = pop().querySelector('[data-action="submit"]')!;
    expect(submit.classList.contains('is-disabled')).toBe(false);
    press('submit');
    expect(await p).not.toHaveProperty('hasEmbeddedNotes');
  });

  it('a send with note changes keeps the old summary', async () => {
    const p = (await open(NEW_ONE, false)).done;
    expect(summaryText()).toBe('New 1');
    press('cancel');
    await p;
  });

  it("a failed read sends nothing and says the post couldn't load", async () => {
    setView('embed');
    setServerEmbedded(true);
    vi.mocked(fetchPostEditBase).mockRejectedValueOnce(new Error('down'));
    expect(await showTagPopover(NOTHING, false)).toBeNull();
    expect(showToast).toHaveBeenCalledWith(
      "⚠️ Couldn't load the post — try again",
      'error',
      expect.any(Error),
    );
  });
});
