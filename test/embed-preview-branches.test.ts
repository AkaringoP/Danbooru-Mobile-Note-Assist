/**
 * Branch tests for src/ui/embed-preview.ts (Task 7.48): the slider
 * overrides (Edge, a Rotate move), drawing in idle callbacks within
 * their time, and what each entry point does while the view is down
 * or the note is gone.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

const known = vi.hoisted(() => new Map<string, string>());
vi.mock('../src/state/sanitized-html', () => ({
  knownSanitizedHtml: (body: string) => known.get(body) ?? null,
  requestSanitizedHtml: vi.fn(),
  cancelSanitizedRequests: vi.fn(),
  readArticles: vi.fn(),
}));
vi.mock('../src/state/image-state', () => ({
  getOriginalWidth: () => 1000,
  getOriginalHeight: () => 500,
}));
vi.mock('../src/api/posts', () => ({
  fetchPostMeta: vi.fn(() => Promise.resolve({width: 1000, height: 500})),
}));
vi.mock('../src/api/notes', () => ({
  fetchServerNotes: vi.fn(() => Promise.resolve([])),
}));

import {Note, NoteId, NoteState, asServerNoteId} from '../src/types';
import {
  NotesStoreHooks,
  initNotesStore,
  notes,
  setActiveNote,
} from '../src/state/notes-store';
import {
  cancelSanitizedRequests,
  requestSanitizedHtml,
} from '../src/state/sanitized-html';
import {EMBED_LAYER_ID} from '../src/ui/embed-layer';
import {
  PREVIEW_WAITING_CLASS,
  applySanitizedResult,
  flushPreviewRequest,
  hideEmbedPreview,
  rebuildEmbedPreview,
  removePreview,
  imagePxPerNoteEm,
  setPreviewFeather,
  setPreviewPatch,
  setPreviewWholePatch,
  showEmbedPreview,
  syncPreviewBox,
  updateEmbedFontScale,
} from '../src/ui/embed-preview';

const S1 = asServerNoteId('1');
const S2 = asServerNoteId('2');
const S3 = asServerNoteId('3');

function state(x: number, text: string): NoteState {
  return {x, y: 50, w: 100, h: 50, text};
}

function addNote(id: NoteId, s: NoteState, extra: Partial<Note> = {}): Note {
  const note: Note = {
    current: {...s},
    initialState: {...s},
    confirmedState: {...s},
    isDeleted: false,
    isServerNote: !id.startsWith('temp-'),
    everConfirmed: false,
    domElement: document.createElement('div'),
    ...extra,
  };
  notes.set(id, note);
  return note;
}

const layer = () => document.getElementById(EMBED_LAYER_ID)!;
const box = (id: NoteId) =>
  layer().querySelector<HTMLElement>(`[data-note-id="${id}"]`)!;
const inner = (id: NoteId) => box(id).firstElementChild as HTMLElement;
const drawAll = () => vi.runAllTimers();

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('requestIdleCallback', undefined);
  known.clear();
  vi.mocked(requestSanitizedHtml).mockClear();
  vi.mocked(cancelSanitizedRequests).mockClear();
  initNotesStore({
    onActiveChanged: vi.fn(),
    onNoteVisualsChanged: vi.fn(),
    onNoteRenderRequested: vi.fn(),
  } as unknown as NotesStoreHooks);
  notes.clear();
  document.body.innerHTML =
    '<div id="post" style="font-size: 14px">' +
    '<section class="image-container note-container" data-large-width="1000" style="width: 400px">' +
    '<img id="image"></section></div>' +
    '<section id="notes">' +
    '<article data-id="2" data-body="b"></article>' +
    '<article data-id="1" data-body="a"></article>' +
    '<article data-id="3" data-body="c"></article></section>';
});

afterEach(() => {
  hideEmbedPreview();
  setActiveNote(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const COVER =
  '<div class="note-box-attributes" style="background-color: #ffffff"></div>';

describe('slider overrides', () => {
  let note: Note;

  beforeEach(() => {
    known.set(`Hi${COVER}`, `Hi${COVER}`);
    note = addNote(S1, state(0, `Hi${COVER}`));
    showEmbedPreview();
    drawAll();
  });

  it('the Edge slider draws the soft edge while it moves, and goes with it', () => {
    setPreviewFeather(S1, 0.5);
    expect(box(S1).style.boxShadow).toBe('0 0 0.3333em 0.1667em #ffffff');
    expect(note.current.text).toBe(`Hi${COVER}`);

    setPreviewFeather(S1, 0);
    expect(box(S1).style.boxShadow).toBe('');

    setPreviewFeather(S1, null);
    expect(box(S1).style.boxShadow).toBe('');
    expect(inner(S1).getAttribute('style')).toBeNull();
  });

  it('a Rotate move draws the note where its turn puts it, then home again', () => {
    setPreviewPatch(S1, {rotate: 20}, {x: 300, y: 100});
    expect(box(S1).style.left).toBe('30%');
    expect(box(S1).style.top).toBe('20%');

    setPreviewPatch(S1, null, {x: 300, y: 100});
    expect(box(S1).style.left).toBe('0%');
    expect(box(S1).style.top).toBe('10%');
  });

  it('releasing Rotate draws the note home while the size slider is still up', () => {
    setPreviewWholePatch(S1, {fontSize: '140%'});
    setPreviewPatch(S1, {rotate: 20}, {x: 300, y: 100});

    setPreviewPatch(S1, null, {x: 300, y: 100});

    expect(box(S1).style.left).toBe('0%');
    expect(inner(S1).style.fontSize).toBe('140%');
  });

  it('an override on a box not drawn yet shows on its first draw', () => {
    addNote(S2, state(200, `Hi${COVER}`));
    syncPreviewBox(S2);
    setPreviewWholePatch(S2, {fontSize: '140%'});

    drawAll();

    expect(inner(S2).style.fontSize).toBe('140%');
  });

  it('is forgotten with its note', () => {
    setPreviewWholePatch(S1, {fontSize: '140%'});
    removePreview(S1);
    addNote(S1, state(0, `Hi${COVER}`));

    syncPreviewBox(S1);
    drawAll();

    expect(inner(S1).getAttribute('style')).toBeNull();
  });
});

describe('drawing in idle time', () => {
  let runs: IdleRequestCallback[];

  beforeEach(() => {
    runs = [];
    vi.stubGlobal(
      'requestIdleCallback',
      vi.fn((cb: IdleRequestCallback) => {
        runs.push(cb);
        return runs.length;
      }),
    );
    vi.stubGlobal('cancelIdleCallback', vi.fn());
    known.set('a', '<b>A</b>');
    known.set('b', '<b>B</b>');
    addNote(S1, state(0, 'a'));
    addNote(S2, state(200, 'b'));
  });

  const idle = (ms: number) =>
    ({timeRemaining: () => ms, didTimeout: false}) as IdleDeadline;

  it('asks for an idle callback with a deadline', () => {
    showEmbedPreview();
    expect(window.requestIdleCallback).toHaveBeenCalledWith(
      expect.any(Function),
      {timeout: 200},
    );
  });

  it('draws one box when no time is left, and asks for another callback', () => {
    showEmbedPreview();

    runs[0](idle(0));

    expect(box(S2).classList.contains(PREVIEW_WAITING_CLASS)).toBe(false);
    expect(box(S1).classList.contains(PREVIEW_WAITING_CLASS)).toBe(true);
    expect(runs).toHaveLength(2);

    runs[1](idle(0));
    expect(box(S1).classList.contains(PREVIEW_WAITING_CLASS)).toBe(false);
    expect(runs).toHaveLength(2);
  });

  it('draws every box in one callback with time to spare', () => {
    showEmbedPreview();
    runs[0](idle(50));
    expect(layer().querySelectorAll(`.${PREVIEW_WAITING_CLASS}`)).toHaveLength(
      0,
    );
    expect(runs).toHaveLength(1);
  });

  it('cancels the callback when the view goes', () => {
    showEmbedPreview();
    hideEmbedPreview();
    expect(window.cancelIdleCallback).toHaveBeenCalledWith(1);
  });

  it('skips a note that went before its turn', () => {
    showEmbedPreview();
    notes.delete(S2);

    runs[0](idle(50));

    expect(box(S2).classList.contains(PREVIEW_WAITING_CLASS)).toBe(true);
    expect(box(S1).classList.contains(PREVIEW_WAITING_CLASS)).toBe(false);
  });
});

describe('while the view is down or the note is gone', () => {
  it('a rebuild does not bring the view up', () => {
    addNote(S1, state(0, 'a'));
    rebuildEmbedPreview();
    expect(document.getElementById(EMBED_LAYER_ID)).toBeNull();
  });

  it('syncing a note the store doesn’t have adds no box', () => {
    showEmbedPreview();
    syncPreviewBox(S3);
    expect(layer().children).toHaveLength(0);
  });

  it('a waiting request is not sent for a note that is gone', () => {
    const note = addNote(S1, state(0, 'a'));
    known.set('a', 'A');
    showEmbedPreview();
    drawAll();
    vi.mocked(requestSanitizedHtml).mockClear();
    note.current = {...note.current, text: 'typed'};
    syncPreviewBox(S1);
    notes.delete(S1);

    flushPreviewRequest(S1);

    expect(requestSanitizedHtml).not.toHaveBeenCalled();
  });

  it('an answer is dropped while the view is down or the note is gone', () => {
    addNote(S1, state(0, 'a'));
    applySanitizedResult(S1, {kind: 'html', body: 'a', html: '<b>A</b>'});

    showEmbedPreview();
    notes.delete(S1);
    applySanitizedResult(S1, {kind: 'html', body: 'a', html: '<b>A</b>'});

    expect(inner(S1).childNodes).toHaveLength(0);
  });

  it('the font scale is left alone while the view is down', () => {
    updateEmbedFontScale();
    expect(document.getElementById(EMBED_LAYER_ID)).toBeNull();
  });
});

describe('imagePxPerNoteEm', () => {
  const container = () =>
    document.querySelector<HTMLElement>('.note-container')!;

  it('is the base note size over the sample’s width, in original px', () => {
    // 1000 px original drawn 1000 wide: 14; drawn 500 wide: 28.
    expect(imagePxPerNoteEm()).toBe(14);
    container().dataset.largeWidth = '500';
    expect(imagePxPerNoteEm()).toBe(28);
  });

  it('is the base size when the sample’s width is unknown', () => {
    container().removeAttribute('data-large-width');
    expect(imagePxPerNoteEm()).toBe(14);
    document.body.innerHTML = '';
    expect(imagePxPerNoteEm()).toBe(14);
  });
});
