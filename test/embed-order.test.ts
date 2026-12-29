/**
 * Unit tests for src/ui/embed-order.ts — the Embed popover's Box ›
 * Order row (v6.0 Task 6.19), driven through the popover it lives in,
 * and the one-step undo of the other notes it re-levels.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

vi.mock('../src/api/posts', () => ({
  fetchPostMeta: vi.fn(() => Promise.resolve({width: 1000, height: 750})),
}));
vi.mock('../src/api/notes', () => ({
  fetchServerNotes: vi.fn(() => Promise.resolve([])),
  apiPreviewNote: vi.fn(),
}));
vi.mock('../src/ui/embed-preview', () => ({
  flushPreviewRequest: vi.fn(),
  setPreviewOriginal: vi.fn(),
  setPreviewPatch: vi.fn(),
}));
vi.mock('../src/ui/embed-layer', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/ui/embed-layer')>()),
  readPaintOrder: vi.fn(),
  readRadiusMetrics: vi.fn(() => null),
}));
vi.mock('../src/ui/toast', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/ui/toast')>()),
  showToast: vi.fn(),
}));

import {
  NotesStoreHooks,
  initNotesStore,
  notes,
  popoverCancel,
  popoverConfirm,
  popoverUndo,
  setActiveNote,
} from '../src/state/notes-store';
import {setView} from '../src/state/post-embed';
import {NoteId, NoteState, asServerNoteId, asTempNoteId} from '../src/types';
import {readPaintOrder} from '../src/ui/embed-layer';
import {
  applyTextUndoSnapshot,
  createPopover,
  dismissActivePopover,
  hidePopover,
  showPopover,
} from '../src/ui/popover';
import {NoteBoxHooks, initNoteBox} from '../src/ui/note-box';
import {selectEmbedRow} from '../src/ui/popover-tabs';
import {showToast} from '../src/ui/toast';
import {readBoxSettings} from '../src/utils/note-box-attrs';

const COVER = asServerNoteId('1');
const TEXT = asServerNoteId('2');
const PATCH = asServerNoteId('3');
const FAR = asServerNoteId('4');
const LEVEL = (n: number, extra = '') =>
  `<div class="note-box-attributes${n ? ` level-${n}` : ''}" style="background-color: #ffffff${extra}"></div>`;

const root = () => document.getElementById('dmna-popover')!;
const rows = () => [...root().querySelectorAll<HTMLElement>('.dmna-order-row')];
const rowIds = () => rows().map(r => r.dataset.noteId);
const row = (id: NoteId) => rows().find(r => r.dataset.noteId === id)!;
const moveBtn = (id: NoteId, step: 1 | -1) =>
  row(id).querySelector<HTMLButtonElement>(
    `.dmna-order-move[data-step="${step}"]`,
  )!;
const orderTab = () =>
  root().querySelector<HTMLButtonElement>('.dmna-row-tab[data-row="order"]')!;
const level = (id: NoteId) =>
  readBoxSettings(notes.get(id)!.current.text).level;
const confirmedLevel = (id: NoteId) =>
  readBoxSettings(notes.get(id)!.confirmedState.text).level;

function addNote(
  id: NoteId,
  body: string,
  rect: Partial<NoteState> = {},
  extra: {isServerNote?: boolean; isDeleted?: boolean} = {},
): void {
  const s: NoteState = {x: 0, y: 0, w: 100, h: 100, text: body, ...rect};
  notes.set(id, {
    current: {...s},
    initialState: {...s},
    confirmedState: {...s},
    isDeleted: extra.isDeleted ?? false,
    isServerNote: extra.isServerNote ?? true,
    everConfirmed: extra.isServerNote === false ? false : true,
    domElement: null,
  });
  vi.mocked(readPaintOrder).mockReturnValue(
    new Map([...notes.keys()].map((k, i) => [k, i])),
  );
}

/** A cover (0), a text note on it (2) and a small patch on both (1). */
function addStack(): void {
  addNote(COVER, LEVEL(0), {w: 300, h: 300});
  addNote(TEXT, `Hello${LEVEL(2)}`, {x: 50, y: 50});
  addNote(PATCH, LEVEL(1), {x: 100, y: 100});
  addNote(FAR, `Far${LEVEL(5)}`, {x: 900, y: 900});
}

function open(id: NoteId): void {
  setActiveNote(id);
  showPopover(id);
}

beforeAll(() => {
  createPopover();
  initNoteBox({
    attachBodyDrag: vi.fn(),
    attachHandle: vi.fn(),
    consumeBoxClickSuppression: vi.fn(() => false),
    onVisualsUpdated: vi.fn(),
  } as NoteBoxHooks);
});

beforeEach(() => {
  notes.clear();
  initNotesStore({
    onActiveChanged: vi.fn(),
    onNoteRenderRequested: vi.fn(),
    onNoteVisualsChanged: vi.fn(),
    onNoteRemoved: vi.fn(),
    onModeChanged: vi.fn(),
    onViewChanged: vi.fn(),
    onToast: vi.fn(),
    onReopenMenuRequested: vi.fn(),
    hasPendingChanges: vi.fn(() => false),
    onTextUndo: applyTextUndoSnapshot,
    onNotesAdded: vi.fn(),
  } as NotesStoreHooks);
  setActiveNote(null);
  setView('embed');
  selectEmbedRow('order');
  vi.mocked(showToast).mockClear();
});

afterEach(() => {
  hidePopover();
  setActiveNote(null);
  setView('note');
});

describe('the list', () => {
  it('the note and the ones it overlaps, top first', () => {
    addStack();
    open(PATCH);
    expect(rowIds()).toEqual([TEXT, PATCH, COVER]);
    expect(row(PATCH).classList.contains('is-self')).toBe(true);
    expect(row(TEXT).textContent).toContain('Hello');
    expect(row(COVER).textContent).toContain('Cover');
    expect(row(TEXT).querySelector('.dmna-order-aa')).not.toBeNull();
    expect(row(COVER).querySelector('.dmna-order-aa')).toBeNull();
  });

  it('on another row, typing reads no note’s text or place in the page', () => {
    addStack();
    selectEmbedRow('text');
    open(PATCH);
    expect(orderTab().disabled).toBe(false);
    vi.mocked(readPaintOrder).mockClear();
    const textarea = root().querySelector('textarea')!;
    textarea.value += 'x';
    textarea.dispatchEvent(new Event('input', {bubbles: true}));
    expect(readPaintOrder).not.toHaveBeenCalled();
    expect(orderTab().disabled).toBe(false);
    hidePopover();
    open(FAR);
    expect(orderTab().disabled).toBe(true);
    expect(readPaintOrder).not.toHaveBeenCalled();
  });

  it('the top row can’t go up, the bottom row can’t go down', () => {
    addStack();
    open(PATCH);
    expect(moveBtn(TEXT, -1).disabled).toBe(true);
    expect(moveBtn(COVER, 1).disabled).toBe(true);
    expect(moveBtn(PATCH, -1).disabled).toBe(false);
  });

  it('same level and overlapping: later in the page on top, no mark', () => {
    addNote(COVER, LEVEL(1), {w: 300, h: 300});
    addNote(TEXT, `Hi${LEVEL(1)}`, {x: 50, y: 50});
    open(TEXT);
    expect(rowIds()).toEqual([TEXT, COVER]);
    expect(rows().map(r => r.querySelector('.dmna-order-text')!.textContent))
      // The text alone: Danbooru's order on one level is fixed.
      .toEqual(['Hi', 'Cover']);
  });

  it('nothing overlaps: the tab is off and the pane says so', () => {
    addStack();
    open(FAR);
    expect(orderTab().disabled).toBe(true);
    expect(rows()).toHaveLength(0);
    expect(root().querySelector<HTMLElement>('.dmna-order-empty')!.hidden).toBe(
      false,
    );
    open(TEXT);
    expect(orderTab().disabled).toBe(false);
  });

  it('the tab follows even while another row is open', () => {
    addStack();
    selectEmbedRow('color');
    open(FAR);
    expect(orderTab().disabled).toBe(true);
    open(COVER);
    expect(orderTab().disabled).toBe(false);
  });

  it('a deleted note lists nothing', () => {
    addStack();
    notes.get(PATCH)!.isDeleted = true;
    open(PATCH);
    expect(rows()).toHaveLength(0);
    expect(orderTab().disabled).toBe(true);
  });

  it('a tapped row marks its box; a second tap takes it off', () => {
    addStack();
    const box = document.createElement('div');
    notes.get(COVER)!.domElement = box;
    open(PATCH);
    row(COVER).click();
    expect(box.classList.contains('is-order-pick')).toBe(true);
    expect(row(COVER).classList.contains('is-picked')).toBe(true);
    row(COVER).click();
    expect(box.classList.contains('is-order-pick')).toBe(false);
    row(COVER).click();
    hidePopover();
    expect(box.classList.contains('is-order-pick')).toBe(false);
  });
});

describe('moving a row', () => {
  it('the selected note up: only its level, one ↶ step', () => {
    addStack();
    open(PATCH);
    moveBtn(PATCH, -1).click();
    expect(level(PATCH)).toBe(2);
    expect(level(TEXT)).toBe(2);
    expect(rowIds()).toEqual([PATCH, TEXT, COVER]);
    popoverUndo(PATCH);
    expect(level(PATCH)).toBe(1);
    expect(rowIds()).toEqual([TEXT, PATCH, COVER]);
  });

  it('another row moves the same way', () => {
    addStack();
    open(PATCH);
    moveBtn(COVER, -1).click();
    expect(rowIds()).toEqual([TEXT, COVER, PATCH]);
    expect(level(PATCH)).toBe(1);
  });

  it('other notes raised: current and committed, one ↶ takes all back', () => {
    // The text (0) over the cover (0) by page order; moving it under the
    // cover can't lower it: the cover goes up, and the patch over both.
    addNote(COVER, LEVEL(0), {w: 300, h: 300});
    addNote(TEXT, `Hello${LEVEL(0)}`, {x: 50, y: 50});
    addNote(PATCH, LEVEL(1), {x: 100, y: 100});
    open(TEXT);
    expect(rowIds()).toEqual([PATCH, TEXT, COVER]);
    moveBtn(TEXT, 1).click();
    expect(rowIds()).toEqual([PATCH, COVER, TEXT]);
    expect(level(TEXT)).toBe(0);
    expect(level(COVER)).toBe(1);
    expect(confirmedLevel(COVER)).toBe(1);
    // The newer note: over the cover on one level too.
    expect(level(PATCH)).toBe(1);
    popoverUndo(TEXT);
    expect([level(COVER), level(PATCH), level(TEXT)]).toEqual([0, 1, 0]);
    expect(confirmedLevel(COVER)).toBe(0);
    expect(rowIds()).toEqual([PATCH, TEXT, COVER]);
  });

  it('Cancel takes the other notes back with the selected one', () => {
    addNote(COVER, LEVEL(0), {w: 300, h: 300});
    addNote(TEXT, `Hello${LEVEL(0)}`, {x: 50, y: 50});
    open(TEXT);
    moveBtn(TEXT, 1).click();
    expect(level(COVER)).toBe(1);
    popoverCancel(TEXT);
    expect(level(COVER)).toBe(0);
    expect(confirmedLevel(COVER)).toBe(0);
  });

  it('an outside tap (dismiss) takes them back too', () => {
    addNote(COVER, LEVEL(0), {w: 300, h: 300});
    addNote(TEXT, `Hello${LEVEL(0)}`, {x: 50, y: 50});
    open(TEXT);
    moveBtn(TEXT, 1).click();
    dismissActivePopover();
    expect(level(COVER)).toBe(0);
  });

  it('a new note thrown away takes them back', () => {
    const NEW = asTempNoteId('temp-1');
    addNote(COVER, LEVEL(0), {w: 300, h: 300});
    addNote(NEW, `New${LEVEL(0)}`, {x: 50, y: 50}, {isServerNote: false});
    open(NEW);
    moveBtn(NEW, 1).click();
    expect(level(COVER)).toBe(1);
    popoverCancel(NEW);
    expect(notes.has(NEW)).toBe(false);
    expect(level(COVER)).toBe(0);
  });

  it('after Commit, the other notes stay; ↶ still takes them back', () => {
    addNote(COVER, LEVEL(0), {w: 300, h: 300});
    addNote(TEXT, `Hello${LEVEL(0)}`, {x: 50, y: 50});
    open(TEXT);
    moveBtn(TEXT, 1).click();
    popoverConfirm(TEXT);
    expect(level(COVER)).toBe(1);
    open(TEXT);
    popoverUndo(TEXT); // the commit
    popoverUndo(TEXT); // the move
    expect(level(COVER)).toBe(0);
  });

  it('a note edited again since is left as it is', () => {
    addNote(COVER, LEVEL(0), {w: 300, h: 300});
    addNote(TEXT, `Hello${LEVEL(0)}`, {x: 50, y: 50});
    open(TEXT);
    moveBtn(TEXT, 1).click();
    notes.get(COVER)!.current.text = 'changed';
    popoverCancel(TEXT);
    expect(notes.get(COVER)!.current.text).toBe('changed');
    expect(confirmedLevel(COVER)).toBe(0);
  });

  it('moved back, the notes are as they were saved (Task 7.69)', () => {
    // Single quotes: writing the class again would make them double.
    const cover =
      "Under<div class='note-box-attributes' style='background-color: #fff'></div>";
    addNote(COVER, cover, {w: 300, h: 300});
    addNote(TEXT, 'Over', {x: 50, y: 50});
    open(TEXT);
    moveBtn(TEXT, 1).click();
    expect(level(COVER)).toBe(1);
    moveBtn(TEXT, -1).click();
    expect(rowIds()).toEqual([TEXT, COVER]);
    expect(notes.get(COVER)!.current.text).toBe(cover);
    expect(notes.get(COVER)!.confirmedState.text).toBe(cover);
    expect(notes.get(TEXT)!.current.text).toBe('Over');
  });

  it('an edit made since stays when the level goes back (Task 7.69)', () => {
    addNote(COVER, 'Under', {w: 300, h: 300});
    addNote(TEXT, 'Over', {x: 50, y: 50});
    open(TEXT);
    moveBtn(TEXT, 1).click();
    const c = notes.get(COVER)!;
    c.current.text = c.current.text.replace('Under', 'Edited');
    moveBtn(TEXT, -1).click();
    expect(c.current.text).toBe('Edited');
    expect(c.confirmedState.text).toBe('Under');
  });

  it('a note with no attribute element gets one', () => {
    addNote(COVER, 'Under', {w: 300, h: 300});
    addNote(TEXT, 'Over', {x: 50, y: 50});
    open(TEXT);
    moveBtn(TEXT, 1).click();
    expect(notes.get(COVER)!.current.text).toBe(
      'Under<div class="note-box-attributes level-1" style=""></div>',
    );
  });

  it('out of levels: a toast, nothing changes', () => {
    const ids = [1, 2, 3, 4, 5, 6].map(i => asServerNoteId(String(i)));
    ids.forEach((id, l) => addNote(id, `n${LEVEL(l)}`, {x: l * 5}));
    const X = asServerNoteId('7');
    addNote(X, `x${LEVEL(0)}`, {y: 5});
    // Each paints before the ones under it, so no two can share a level.
    const [bottom, ...rest] = ids;
    vi.mocked(readPaintOrder).mockReturnValue(
      new Map([...rest.reverse(), X, bottom].map((k, i) => [k, i])),
    );
    open(X);
    const before = [...notes.values()].map(n => n.current.text);
    moveBtn(X, -1).click();
    expect(vi.mocked(showToast).mock.lastCall?.[0]).toMatch(/^⚠️ Too many/);
    expect([...notes.values()].map(n => n.current.text)).toEqual(before);
  });

  it('a note that would pass the length limit: a toast, nothing changes', () => {
    addNote(COVER, `${'a'.repeat(4990)}`, {w: 300, h: 300});
    addNote(TEXT, 'Over', {x: 50, y: 50});
    open(TEXT);
    moveBtn(TEXT, 1).click();
    expect(vi.mocked(showToast).mock.lastCall?.[0]).toMatch(/5000/);
    expect(notes.get(COVER)!.current.text).toBe('a'.repeat(4990));
    expect(notes.get(TEXT)!.current.text).toBe('Over');
  });
});

describe('dragging a row (Task 7.4)', () => {
  /** Lays the rows out 52px apart in a 156px-tall list at the top. */
  const layout = () => {
    const list = root().querySelector<HTMLElement>('.dmna-order-list')!;
    list.getBoundingClientRect = () =>
      ({top: 0, bottom: 300, left: 0, right: 300}) as DOMRect;
    rows().forEach((r, i) => {
      Object.defineProperty(r, 'offsetTop', {value: i * 52});
      Object.defineProperty(r, 'offsetHeight', {value: 52});
    });
  };
  const pointer = (
    type: string,
    target: EventTarget,
    clientY: number,
    pointerType = 'mouse',
  ) =>
    target.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        button: 0,
        pointerId: 1,
        pointerType,
        clientX: 100,
        clientY,
      }),
    );
  const label = (id: NoteId) =>
    row(id).querySelector<HTMLElement>('.dmna-order-text')!;

  it('a mouse drags the top row to the bottom: one ↶ step', () => {
    addStack();
    open(PATCH);
    layout();
    expect(rowIds()).toEqual([TEXT, PATCH, COVER]);
    pointer('pointerdown', label(TEXT), 30);
    pointer('pointermove', document, 36);
    expect(row(TEXT).classList.contains('is-lifted')).toBe(true);
    pointer('pointermove', document, 140);
    // Its center (26 + 110) is past the cover's middle (130).
    expect(row(COVER).style.transform).toBe('translateY(-52px)');
    expect(row(PATCH).style.transform).toBe('translateY(-52px)');
    pointer('pointerup', document, 140);
    expect(rowIds()).toEqual([PATCH, COVER, TEXT]);
    expect(rows().every(r => !r.style.transform)).toBe(true);
    popoverUndo(PATCH);
    expect(rowIds()).toEqual([TEXT, PATCH, COVER]);
    expect(level(TEXT)).toBe(2);
  });

  it('the click that ends a drag picks nothing; a plain click still picks', () => {
    addStack();
    open(PATCH);
    layout();
    pointer('pointerdown', label(COVER), 120);
    pointer('pointermove', document, 126);
    pointer('pointerup', document, 126);
    row(COVER).click();
    expect(row(COVER).classList.contains('is-picked')).toBe(false);
    expect(rowIds()).toEqual([TEXT, PATCH, COVER]);
    pointer('pointerdown', label(COVER), 120);
    pointer('pointerup', document, 120);
    row(COVER).click();
    expect(row(COVER).classList.contains('is-picked')).toBe(true);
  });

  it('a finger lifts the row only after resting on it', () => {
    vi.useFakeTimers();
    try {
      addStack();
      open(PATCH);
      layout();
      // Moving first: the list scrolls, nothing lifts.
      pointer('pointerdown', label(TEXT), 30, 'touch');
      pointer('pointermove', document, 50, 'touch');
      vi.advanceTimersByTime(400);
      expect(row(TEXT).classList.contains('is-lifted')).toBe(false);
      pointer('pointerup', document, 50, 'touch');
      // Resting: it lifts and follows.
      pointer('pointerdown', label(TEXT), 30, 'touch');
      vi.advanceTimersByTime(299);
      expect(row(TEXT).classList.contains('is-lifted')).toBe(false);
      vi.advanceTimersByTime(1);
      expect(row(TEXT).classList.contains('is-lifted')).toBe(true);
      pointer('pointermove', document, 90, 'touch');
      expect(row(PATCH).style.transform).toBe('translateY(-52px)');
      pointer('pointerup', document, 90, 'touch');
      expect(rowIds()).toEqual([PATCH, TEXT, COVER]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('pointercancel puts every row back and writes nothing', () => {
    addStack();
    open(PATCH);
    layout();
    const before = notes.get(PATCH)!.current.text;
    pointer('pointerdown', label(TEXT), 30);
    pointer('pointermove', document, 140);
    pointer('pointercancel', document, 140);
    expect(row(TEXT).classList.contains('is-lifted')).toBe(false);
    expect(rows().every(r => !r.style.transform)).toBe(true);
    expect(rowIds()).toEqual([TEXT, PATCH, COVER]);
    expect(notes.get(PATCH)!.current.text).toBe(before);
    expect(level(TEXT)).toBe(2);
  });

  it('▲ ▼ never start a drag', () => {
    addStack();
    open(PATCH);
    layout();
    pointer('pointerdown', moveBtn(COVER, -1), 120);
    pointer('pointermove', document, 20);
    expect(root().querySelector('.is-lifted')).toBeNull();
    pointer('pointerup', document, 20);
    expect(rowIds()).toEqual([TEXT, PATCH, COVER]);
  });
});
