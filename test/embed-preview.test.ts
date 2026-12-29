/**
 * Unit tests for src/ui/embed-preview.ts — keeping the Embed preview
 * boxes in step with the notes (v6.0 Task 6.12).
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

import {
  Note,
  NoteId,
  NoteState,
  asServerNoteId,
  asTempNoteId,
} from '../src/types';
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
import {EMBED_LAYER_ID, UNCONFIRMED_CLASS} from '../src/ui/embed-layer';
import {
  PREVIEW_ACTIVE_CLASS,
  PREVIEW_DELETED_CLASS,
  PREVIEW_DIRTY_CLASS,
  PREVIEW_ORIGINAL_CLASS,
  PREVIEW_WAITING_CLASS,
  applySanitizedResult,
  flushPreviewRequest,
  hideEmbedPreview,
  rebuildEmbedPreview,
  removePreview,
  setPreviewOriginal,
  setPreviewPatch,
  setPreviewWholePatch,
  showEmbedPreview,
  syncPreviewBox,
  updateEmbedFontScale,
} from '../src/ui/embed-preview';

const S1 = asServerNoteId('1');
const S2 = asServerNoteId('2');
const S3 = asServerNoteId('3');
const T = asTempNoteId('temp-a');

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
const order = () =>
  [...layer().children].map(b => (b as HTMLElement).dataset.noteId);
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

describe('entering the view', () => {
  it('makes a box per note by id, new notes last', () => {
    addNote(T, state(0, 'new'));
    addNote(S1, state(10, 'a'));
    addNote(S2, state(20, 'b'));
    showEmbedPreview();
    expect(order()).toEqual(['1', '2', 'temp-a']);
  });

  it('places the boxes at once and draws them in idle time', () => {
    known.set('a', '<b>A</b>');
    addNote(S1, state(100, 'a'));
    showEmbedPreview();
    expect(box(S1).style.left).toBe('10%');
    expect(inner(S1).childNodes).toHaveLength(0);
    expect(box(S1).classList.contains(PREVIEW_WAITING_CLASS)).toBe(true);

    drawAll();
    expect(inner(S1).querySelector('b')!.textContent).toBe('A');
    expect(box(S1).classList.contains(PREVIEW_WAITING_CLASS)).toBe(false);
  });

  it('asks for a body it doesn’t know and shows its text meanwhile', () => {
    addNote(T, state(0, '<i>x</i>'));
    showEmbedPreview();
    drawAll();
    expect(requestSanitizedHtml).toHaveBeenCalledWith(T, state(0, '<i>x</i>'));
    expect(box(T).classList.contains(UNCONFIRMED_CLASS)).toBe(true);
    expect(inner(T).textContent).toBe('x');
  });

  it('draws a box early when the note changes before its turn', () => {
    known.set('a', 'A');
    const note = addNote(S1, state(0, 'a'));
    showEmbedPreview();
    note.current = state(200, 'a');
    syncPreviewBox(S1);
    expect(box(S1).style.left).toBe('20%');
    expect(box(S1).classList.contains(PREVIEW_WAITING_CLASS)).toBe(true);
    drawAll();
    expect(inner(S1).textContent).toBe('A');
  });

  it('does nothing on a page without .note-container', () => {
    document.body.innerHTML = '';
    addNote(S1, state(0, 'a'));
    showEmbedPreview();
    syncPreviewBox(S1);
    expect(document.getElementById(EMBED_LAYER_ID)).toBeNull();
  });
});

describe('keeping boxes in step', () => {
  let note: Note;

  beforeEach(() => {
    known.set('a', '<b>A</b>');
    note = addNote(S1, state(0, 'a'));
    showEmbedPreview();
    drawAll();
  });

  it('leaves a box alone when nothing it shows changed', () => {
    const before = inner(S1).firstChild;
    syncPreviewBox(S1);
    expect(inner(S1).firstChild).toBe(before);
  });

  it('redraws a box whose note moved', () => {
    const before = inner(S1).firstChild;
    note.current = state(500, 'a');
    syncPreviewBox(S1);
    expect(box(S1).style.left).toBe('50%');
    expect(inner(S1).firstChild).not.toBe(before);
  });

  it('only moves the box during a drag, and redraws it after', () => {
    const before = inner(S1).firstChild;
    note.domElement!.classList.add('is-interacting');
    note.current = state(300, 'a');
    syncPreviewBox(S1);
    expect(box(S1).style.left).toBe('30%');
    expect(inner(S1).firstChild).toBe(before);

    note.domElement!.classList.remove('is-interacting');
    syncPreviewBox(S1);
    expect(inner(S1).firstChild).not.toBe(before);
  });

  it('keeps the shown HTML, untouched, while new text waits', () => {
    const before = inner(S1).firstChild;
    note.current = state(0, 'a2');
    syncPreviewBox(S1);
    expect(inner(S1).firstChild).toBe(before);
    expect(box(S1).classList.contains(UNCONFIRMED_CLASS)).toBe(false);
  });

  it('draws an answer for the body the note has, and drops a stale one', () => {
    note.current = state(0, 'a2');
    syncPreviewBox(S1);
    applySanitizedResult(S1, {kind: 'html', body: 'old', html: '<i>X</i>'});
    expect(inner(S1).querySelector('i')).toBeNull();
    applySanitizedResult(S1, {kind: 'html', body: 'a2', html: '<i>A2</i>'});
    expect(inner(S1).querySelector('i')!.textContent).toBe('A2');
  });

  it('shows the text unconfirmed when the request failed', () => {
    note.current = state(0, 'a2');
    syncPreviewBox(S1);
    applySanitizedResult(S1, {kind: 'failed', body: 'a2', error: null});
    expect(box(S1).classList.contains(UNCONFIRMED_CLASS)).toBe(true);
    expect(inner(S1).textContent).toBe('a2');
  });

  it('mirrors the note’s state in classes', () => {
    note.current = state(0, 'a');
    note.isDeleted = true;
    syncPreviewBox(S1);
    expect(box(S1).classList.contains(PREVIEW_DELETED_CLASS)).toBe(true);

    note.isDeleted = false;
    note.current = state(1, 'a');
    setActiveNote(S1);
    syncPreviewBox(S1);
    expect(box(S1).classList.contains(PREVIEW_DIRTY_CLASS)).toBe(true);
    expect(box(S1).classList.contains(PREVIEW_ACTIVE_CLASS)).toBe(true);
    expect(box(S1).classList.contains(PREVIEW_DELETED_CLASS)).toBe(false);
  });

  it('removes a box', () => {
    removePreview(S1);
    expect(layer().children).toHaveLength(0);
  });
});

describe('asking for typed text (Task 6.13)', () => {
  let note: Note;
  const type = (text: string) => {
    note.current = {...note.current, text};
    syncPreviewBox(S1);
  };

  beforeEach(() => {
    known.set('a', '<b>A</b>');
    note = addNote(S1, state(0, 'a'));
    showEmbedPreview();
    drawAll();
    vi.mocked(requestSanitizedHtml).mockClear();
  });

  it('asks once the typing pauses for 500 ms, for the text then', () => {
    type('ab');
    vi.advanceTimersByTime(400);
    type('abc');
    vi.advanceTimersByTime(499);
    expect(requestSanitizedHtml).not.toHaveBeenCalled();
    note.current = {...note.current, x: 10};
    vi.advanceTimersByTime(1);
    expect(requestSanitizedHtml).toHaveBeenCalledTimes(1);
    expect(requestSanitizedHtml).toHaveBeenCalledWith(S1, state(10, 'abc'));
  });

  it('asks at once when flushed (Aa, Commit), and only once', () => {
    type('ab');
    flushPreviewRequest(S1);
    expect(requestSanitizedHtml).toHaveBeenCalledWith(S1, state(0, 'ab'));
    vi.advanceTimersByTime(1000);
    flushPreviewRequest(S1);
    expect(requestSanitizedHtml).toHaveBeenCalledTimes(1);
  });

  it('stops waiting when the text goes back to one it knows (Cancel)', () => {
    type('ab');
    type('a');
    vi.advanceTimersByTime(1000);
    expect(requestSanitizedHtml).not.toHaveBeenCalled();
    expect(inner(S1).querySelector('b')!.textContent).toBe('A');
  });

  it('drops an answer that comes after the text moved on', () => {
    type('ab');
    flushPreviewRequest(S1);
    type('abc');
    applySanitizedResult(S1, {kind: 'html', body: 'ab', html: '<i>AB</i>'});
    expect(inner(S1).querySelector('i')).toBeNull();
    expect(inner(S1).querySelector('b')!.textContent).toBe('A');
  });

  it('lets unconfirmed plain text follow the typing', () => {
    type('ab');
    applySanitizedResult(S1, {kind: 'failed', body: 'ab', error: null});
    type('abc');
    expect(inner(S1).textContent).toBe('abc');
  });

  it('does not ask again for text it asked about when the note moves', () => {
    type('ab');
    flushPreviewRequest(S1);
    note.current = {...note.current, x: 300};
    syncPreviewBox(S1);
    vi.advanceTimersByTime(1000);
    expect(requestSanitizedHtml).toHaveBeenCalledTimes(1);
    expect(box(S1).style.left).toBe('30%');
  });

  it('forgets what waits when the box or the view goes', () => {
    type('ab');
    removePreview(S1);
    vi.advanceTimersByTime(1000);
    showEmbedPreview();
    drawAll();
    vi.mocked(requestSanitizedHtml).mockClear();
    type('abc');
    hideEmbedPreview();
    vi.advanceTimersByTime(1000);
    expect(requestSanitizedHtml).not.toHaveBeenCalled();
  });
});

describe('original view (D17, Task 6.15)', () => {
  const isOriginal = (id: NoteId) =>
    box(id).classList.contains(PREVIEW_ORIGINAL_CLASS);

  beforeEach(() => {
    known.set('a', '<b>A</b>');
    known.set('b', '<b>B</b>');
    addNote(S1, state(0, 'a'));
    addNote(S2, state(200, 'b'));
    showEmbedPreview();
    drawAll();
  });

  afterEach(() => setPreviewOriginal(null));

  it('marks one note at a time and keeps what the box holds', () => {
    setPreviewOriginal(S1);
    expect([isOriginal(S1), isOriginal(S2)]).toEqual([true, false]);
    expect(inner(S1).querySelector('b')!.textContent).toBe('A');
    setPreviewOriginal(S2);
    expect([isOriginal(S1), isOriginal(S2)]).toEqual([false, true]);
    setPreviewOriginal(null);
    expect([isOriginal(S1), isOriginal(S2)]).toEqual([false, false]);
  });

  it('stays on through redraws of the box', () => {
    const note = notes.get(S1)!;
    setPreviewOriginal(S1);
    note.current = state(300, 'a');
    syncPreviewBox(S1);
    expect(isOriginal(S1)).toBe(true);
    expect(box(S1).style.left).toBe('30%');
  });

  it('stays on when the boxes are built again', () => {
    setPreviewOriginal(S1);
    rebuildEmbedPreview();
    expect(isOriginal(S1)).toBe(true);
  });

  it('is forgotten with the note', () => {
    setPreviewOriginal(S1);
    removePreview(S1);
    addNote(S1, state(0, 'a'));
    syncPreviewBox(S1);
    expect(isOriginal(S1)).toBe(false);
  });

  it('does nothing while the view is down', () => {
    hideEmbedPreview();
    expect(() => setPreviewOriginal(S1)).not.toThrow();
  });
});

describe('notes added while the view is up', () => {
  beforeEach(() => {
    addNote(S2, state(0, 'b'));
    addNote(S3, state(0, 'c'));
    addNote(T, state(0, 'new'));
    showEmbedPreview();
  });

  it('go in by id, on the page or not, before new notes', () => {
    const S10 = asServerNoteId('10');
    addNote(S10, state(0, 'x'));
    syncPreviewBox(S10);
    addNote(S1, state(0, 'a'));
    syncPreviewBox(S1);
    expect(order()).toEqual(['1', '2', '3', '10', 'temp-a']);
  });

  it('go last when they are new', () => {
    const T2 = asTempNoteId('temp-b');
    addNote(T2, state(0, 'x'));
    syncPreviewBox(T2);
    expect(order()).toEqual(['2', '3', 'temp-a', 'temp-b']);
  });

  it('are put in order by a rebuild', () => {
    addNote(S1, state(0, 'a'));
    rebuildEmbedPreview();
    expect(order()).toEqual(['1', '2', '3', 'temp-a']);
  });
});

describe('leaving the view', () => {
  it('takes the layer away, stops requests and ignores later changes', () => {
    addNote(S1, state(0, 'a'));
    showEmbedPreview();
    hideEmbedPreview();
    expect(document.getElementById(EMBED_LAYER_ID)).toBeNull();
    expect(cancelSanitizedRequests).toHaveBeenCalled();
    syncPreviewBox(S1);
    drawAll();
    expect(document.getElementById(EMBED_LAYER_ID)).toBeNull();
  });
});

describe('updateEmbedFontScale, like Note.Box.scale_all', () => {
  it('sets the image’s shown width over data-large-width on the layer', () => {
    showEmbedPreview();
    updateEmbedFontScale();
    expect(layer().style.getPropertyValue('--note-font-size')).toBe('40%');
  });

  it('leaves it to Danbooru without data-large-width', () => {
    document
      .querySelector('.note-container')!
      .removeAttribute('data-large-width');
    showEmbedPreview();
    updateEmbedFontScale();
    expect(layer().style.getPropertyValue('--note-font-size')).toBe('');
  });
});

describe('box settings show at once (Task 6.16)', () => {
  const COVER = (color: string) =>
    `<div class="note-box-attributes" style="background-color: ${color}"></div>`;
  let note: Note;
  const edit = (text: string) => {
    note.current = {...note.current, text};
    syncPreviewBox(S1);
  };

  beforeEach(() => {
    known.set(`Hi${COVER('#ffffff')}`, `<b>Hi</b>${COVER('#ffffff')}`);
    note = addNote(S1, state(0, `Hi${COVER('#ffffff')}`));
    showEmbedPreview();
    drawAll();
    vi.mocked(requestSanitizedHtml).mockClear();
  });

  it('a new color is on the box before the server answers, the HTML kept', () => {
    edit(`Hi${COVER('#fabdfe')}`);

    expect(box(S1).style.backgroundColor).toBe('#fabdfe');
    expect(inner(S1).querySelector('b')!.textContent).toBe('Hi');
    expect(box(S1).classList.contains(UNCONFIRMED_CLASS)).toBe(false);
    expect(requestSanitizedHtml).not.toHaveBeenCalled();

    vi.advanceTimersByTime(500);
    expect(requestSanitizedHtml).toHaveBeenCalledTimes(1);
    applySanitizedResult(S1, {
      kind: 'html',
      body: `Hi${COVER('#fabdfe')}`,
      html: `<b>Hi</b>${COVER('#fabdfe')}`,
    });
    expect(box(S1).style.backgroundColor).toBe('#fabdfe');
  });

  it('↶ back to the known text draws its HTML again, asking nothing', () => {
    edit(`Hi${COVER('#fabdfe')}`);
    edit(`Hi${COVER('#ffffff')}`);
    vi.advanceTimersByTime(1000);

    expect(box(S1).style.backgroundColor).toBe('#ffffff');
    expect(requestSanitizedHtml).not.toHaveBeenCalled();
  });

  it('typing keeps the box as it is; a box change while typing shows at once', () => {
    edit(`Hi!${COVER('#ffffff')}`);
    const shown = inner(S1).firstChild;
    edit(`Hi!!${COVER('#ffffff')}`);
    expect(inner(S1).firstChild).toBe(shown);

    edit(`Hi!!${COVER('#000000')}`);
    expect(box(S1).style.backgroundColor).toBe('#000000');
    // The HTML shown is still the last one the server gave.
    expect(inner(S1).querySelector('b')!.textContent).toBe('Hi');
  });

  it('taking the color out shows the default at once', () => {
    edit('Hi');
    expect(box(S1).style.backgroundColor).toBe('');
  });

  it('plain text shown meanwhile gets the box settings too', () => {
    addNote(S2, state(200, `New${COVER('#123456')}`));
    syncPreviewBox(S2);
    drawAll();

    expect(box(S2).classList.contains(UNCONFIRMED_CLASS)).toBe(true);
    expect(box(S2).style.backgroundColor).toBe('#123456');
  });
});

describe('the whole-note style shows at once (Task 6.20)', () => {
  const COVER =
    '<div class="note-box-attributes" style="background-color: #ffffff"></div>';
  let note: Note;
  const edit = (text: string) => {
    note.current = {...note.current, text};
    syncPreviewBox(S1);
  };

  beforeEach(() => {
    known.set(`Hi${COVER}`, `Hi${COVER}`);
    note = addNote(S1, state(0, `Hi${COVER}`));
    showEmbedPreview();
    drawAll();
    vi.mocked(requestSanitizedHtml).mockClear();
  });

  it('a box drawn from its own HTML gets nothing of its own', () => {
    expect(inner(S1).getAttribute('style')).toBeNull();
  });

  it('alignment and No wrap are on the box before the server answers', () => {
    const shown = inner(S1).firstChild;
    edit(`<div style="text-align: left; white-space: nowrap">Hi</div>${COVER}`);

    expect(inner(S1).style.textAlign).toBe('left');
    expect(inner(S1).style.whiteSpace).toBe('nowrap');
    expect(inner(S1).firstChild?.textContent).toBe(shown?.textContent);
    expect(requestSanitizedHtml).not.toHaveBeenCalled();
  });

  it('the slider’s size shows while it moves and goes with it', () => {
    setPreviewWholePatch(S1, {fontSize: '140%'});
    expect(inner(S1).style.fontSize).toBe('140%');
    expect(note.current.text).toBe(`Hi${COVER}`);

    setPreviewWholePatch(S1, null);
    expect(inner(S1).getAttribute('style')).toBeNull();
  });

  it('keeps the box settings override of the same note', () => {
    setPreviewWholePatch(S1, {fontSize: '140%'});
    edit(`Hi${COVER.replace('#ffffff', '#000000')}`);
    expect(box(S1).style.backgroundColor).toBe('#000000');
    expect(inner(S1).style.fontSize).toBe('140%');
  });
});

describe('clearing another note’s override (Task 6.22)', () => {
  it('a late release on one note leaves the other note’s drag alone', () => {
    const COVER =
      '<div class="note-box-attributes" style="background-color: #ffffff"></div>';
    known.set(`Hi${COVER}`, `Hi${COVER}`);
    addNote(S1, state(0, `Hi${COVER}`));
    addNote(S2, state(1, `Hi${COVER}`));
    showEmbedPreview();
    drawAll();
    setPreviewPatch(S1, {rotate: 20});
    const turned = box(S1).style.transform;
    expect(turned).toContain('rotate');

    setPreviewPatch(S2, null);
    setPreviewWholePatch(S2, null);
    expect(box(S1).style.transform).toBe(turned);

    setPreviewPatch(S1, null);
    expect(box(S1).style.transform).not.toContain('rotate');
  });
});
