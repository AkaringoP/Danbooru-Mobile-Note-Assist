/**
 * Unit tests for src/ui/embed-corners.ts — the Embed popover's Box ›
 * Corners row (v6.0 Task 6.18), driven through the popover it lives in.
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
  readRadiusMetrics: vi.fn(),
}));

import {
  NotesStoreHooks,
  initNotesStore,
  notes,
  popoverUndo,
  setActiveNote,
} from '../src/state/notes-store';
import {setView} from '../src/state/post-embed';
import {NoteId, NoteState, asServerNoteId} from '../src/types';
import {readRadiusMetrics} from '../src/ui/embed-layer';
import {setPreviewPatch} from '../src/ui/embed-preview';
import {
  applyTextUndoSnapshot,
  createPopover,
  hidePopover,
  showPopover,
} from '../src/ui/popover';
import {selectEmbedRow} from '../src/ui/popover-tabs';
import {readBoxSettings} from '../src/utils/note-box-attrs';

const A = asServerNoteId('1');
const B = asServerNoteId('2');
/** 200 × 100 shown, 1em = 7px. */
const METRICS = {width: 200, height: 100, fontPx: 7};
const RADIUS = (r: string) =>
  `<div class="note-box-attributes" style="border-radius: ${r}"></div>`;

const root = () => document.getElementById('dmna-popover')!;
const pick = (p: string) =>
  root().querySelector<HTMLButtonElement>(
    `.dmna-corner-pick[data-pick="${p}"]`,
  )!;
const onPicks = () =>
  [...root().querySelectorAll<HTMLButtonElement>('.dmna-corner-pick')]
    .filter(b => b.classList.contains('is-on'))
    .map(b => b.dataset.pick);
const slider = (axis: 'h' | 'v') =>
  root().querySelector<HTMLInputElement>(
    `.dmna-corner-slider[data-axis="${axis}"]`,
  )!;
const link = () =>
  root().querySelector<HTMLButtonElement>('.dmna-corner-link')!;
const custom = () => root().querySelector<HTMLElement>('.dmna-corner-custom')!;
const text = (id: NoteId = A) => notes.get(id)!.current.text;
const radius = (id: NoteId = A) =>
  readBoxSettings(text(id)).values['border-radius'] ?? null;

function addNote(id: NoteId, body: string, isDeleted = false): void {
  const s: NoteState = {x: 0, y: 0, w: 100, h: 100, text: body};
  notes.set(id, {
    current: {...s},
    initialState: {...s},
    confirmedState: {...s},
    isDeleted,
    isServerNote: true,
    everConfirmed: false,
    domElement: null,
  });
}

function open(id: NoteId = A): void {
  setActiveNote(id);
  showPopover(id);
}

function slide(axis: 'h' | 'v', value: number): void {
  slider(axis).value = String(value);
  slider(axis).dispatchEvent(new Event('input', {bubbles: true}));
}

function release(axis: 'h' | 'v'): void {
  slider(axis).dispatchEvent(new Event('change', {bubbles: true}));
}

beforeAll(() => {
  createPopover();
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
  selectEmbedRow('corners');
  vi.mocked(readRadiusMetrics).mockReturnValue(METRICS);
  vi.mocked(setPreviewPatch).mockClear();
});

afterEach(() => {
  hidePopover();
  setActiveNote(null);
  setView('note');
});

describe('the picks', () => {
  it('every corner is picked when a note opens', () => {
    addNote(A, 'Hi');
    open();
    expect(onPicks()).toEqual([
      'tl',
      't',
      'tr',
      'l',
      'all',
      'r',
      'bl',
      'b',
      'br',
    ]);
  });

  it('from every corner a pick stands alone, then picks add up (Task 7.13)', () => {
    addNote(A, 'Hi');
    open();
    const ALL = ['tl', 't', 'tr', 'l', 'all', 'r', 'bl', 'b', 'br'];
    pick('bl').click(); // 1
    expect(onPicks()).toEqual(['bl']);
    pick('tl').click(); // 2: added
    expect(onPicks()).toEqual(['tl', 'l', 'bl']);
    pick('br').click(); // 3
    expect(onPicks()).toEqual(['tl', 'l', 'bl', 'b', 'br']);
    pick('tr').click(); // 4: four is every corner
    expect(onPicks()).toEqual(ALL);
    pick('tl').click(); // 5: from every corner, alone
    expect(onPicks()).toEqual(['tl']);
    pick('r').click(); // 6: a side adds its two
    expect(onPicks()).toEqual(['tl', 't', 'tr', 'r', 'br']);
    pick('br').click(); // 7: a picked corner goes out
    expect(onPicks()).toEqual(['tl', 't', 'tr']);
    pick('all').click(); // 8
    expect(onPicks()).toEqual(ALL);
    pick('bl').click(); // 9
    expect(onPicks()).toEqual(['bl']);
  });

  it('a side whose corners are both picked takes them out; one of them, adds', () => {
    addNote(A, 'Hi');
    open();
    pick('tl').click();
    pick('tr').click();
    pick('br').click();
    pick('r').click();
    expect(onPicks()).toEqual(['tl']);
    pick('t').click();
    expect(onPicks()).toEqual(['tl', 't', 'tr']);
  });

  it('a pick that would leave none picks every corner', () => {
    addNote(A, 'Hi');
    open();
    pick('br').click();
    pick('br').click();
    expect(onPicks()).toHaveLength(9);
    pick('l').click();
    pick('l').click();
    expect(onPicks()).toHaveLength(9);
  });

  it('the center picks every corner; the sliders always have one', () => {
    addNote(A, 'Hi');
    open();
    pick('all').click();
    expect(onPicks()).toHaveLength(9);
    pick('r').click();
    expect(slider('h').disabled).toBe(false);
    expect(link().disabled).toBe(false);
    pick('all').click();
    expect(onPicks()).toHaveLength(9);
  });

  it('another note starts with every corner picked', () => {
    addNote(A, 'Hi');
    addNote(B, 'Ho');
    open();
    pick('t').click();
    open(B);
    expect(onPicks()).toHaveLength(9);
  });
});

describe('showing the radius', () => {
  it('no radius: both sliders at 0, linked', () => {
    addNote(A, 'Hi');
    open();
    expect(slider('h').value).toBe('0');
    expect(slider('v').value).toBe('0');
    expect(link().classList.contains('is-on')).toBe(true);
  });

  it('a circle is linked; the sliders show it against the shorter side', () => {
    addNote(A, `Hi${RADIUS('25px')}`);
    open();
    // 25px as drawn, of a 50 px half side.
    expect(slider('h').value).toBe('50');
    expect(link().classList.contains('is-on')).toBe(true);
  });

  it('an ellipse is unlinked, each axis against its own side', () => {
    addNote(A, `Hi${RADIUS('25% / 10%')}`);
    open();
    expect(link().classList.contains('is-on')).toBe(false);
    expect(slider('h').value).toBe('50');
    expect(slider('v').value).toBe('20');
  });

  it('a pick never changes the link', () => {
    addNote(A, 'Hi');
    open();
    link().click();
    expect(link().classList.contains('is-on')).toBe(false);
    for (const p of ['tl', 't', 'all', 'r', 'br']) {
      pick(p).click();
      expect(link().classList.contains('is-on')).toBe(false);
    }
    link().click();
    pick('b').click();
    expect(link().classList.contains('is-on')).toBe(true);
  });

  it('an oval corner among round ones: unlinked whatever is picked', () => {
    addNote(A, `Hi${RADIUS('25% 10px 10px 10px / 10% 10px 10px 10px')}`);
    open();
    expect(link().classList.contains('is-on')).toBe(false);
    pick('tl').click();
    expect(onPicks()).toEqual(['tl']);
    expect(link().classList.contains('is-on')).toBe(false);
  });

  it('the link changes no pick', () => {
    addNote(A, 'Hi');
    open();
    pick('t').click();
    const before = onPicks();
    link().click();
    expect(onPicks()).toEqual(before);
    link().click();
    expect(onPicks()).toEqual(before);
  });

  it('another note sets the link from its own corners', () => {
    addNote(A, 'Hi');
    addNote(B, `Hi${RADIUS('25% / 10%')}`);
    open();
    expect(link().classList.contains('is-on')).toBe(true);
    open(B);
    expect(link().classList.contains('is-on')).toBe(false);
    link().click();
    open(A);
    expect(link().classList.contains('is-on')).toBe(true);
  });

  it('picked corners that differ are marked mixed; one alone is not', () => {
    addNote(A, `Hi${RADIUS('1em 2em 1em 2em')}`);
    open();
    expect(slider('h').classList.contains('is-mixed')).toBe(true);
    pick('t').click();
    pick('b').click();
    pick('tl').click();
    expect(slider('h').classList.contains('is-mixed')).toBe(false);
    expect(slider('h').value).toBe('14');
  });

  it('a radius the row can’t read turns it off and says so', () => {
    addNote(A, `Hi${RADIUS('calc(1em + 2px)')}`);
    open();
    expect(custom().hidden).toBe(false);
    expect(slider('h').disabled).toBe(true);
    expect(pick('all').disabled).toBe(true);
  });

  it('a deleted note: everything off', () => {
    addNote(A, `Hi${RADIUS('1em')}`, true);
    open();
    expect(slider('h').disabled).toBe(true);
    expect(link().disabled).toBe(true);
    expect(custom().hidden).toBe(true);
  });
});

describe('moving a slider', () => {
  it('while it moves only the preview changes', () => {
    addNote(A, 'Hi');
    open();
    slide('h', 50);
    slide('h', 60);
    expect(text()).toBe('Hi');
    expect(slider('v').value).toBe('60');
    expect(vi.mocked(setPreviewPatch).mock.lastCall).toEqual([
      A,
      {borderRadius: '4.29em'},
    ]);
  });

  it('on release the text is written once, as one ↶ step', () => {
    addNote(A, 'Hi');
    open();
    slide('h', 50);
    slide('h', 60);
    release('h');
    expect(radius()).toBe('4.29em');
    expect(vi.mocked(setPreviewPatch).mock.lastCall).toEqual([A, null]);
    popoverUndo(A);
    expect(text()).toBe('Hi');
  });

  it('unlinked writes an oval in %', () => {
    addNote(A, 'Hi');
    open();
    link().click();
    expect(link().classList.contains('is-on')).toBe(false);
    slide('h', 100);
    release('h');
    slide('v', 40);
    release('v');
    expect(radius()).toBe('50% / 20%');
    expect(link().classList.contains('is-on')).toBe(false);
  });

  it('only the picked corners change, the others keep their values', () => {
    addNote(A, `Hi${RADIUS('25px')}`);
    open();
    pick('t').click();
    slide('h', 60);
    release('h');
    expect(radius()).toBe('4.29em 4.29em 25px 25px');
  });

  it('every corner back to 0 takes the radius out', () => {
    addNote(A, `Hi${RADIUS('1em')}`);
    open();
    slide('h', 0);
    release('h');
    expect(radius()).toBeNull();
    expect(text()).toBe('Hi');
  });

  it('releasing where it started writes nothing', () => {
    addNote(A, `Hi${RADIUS('1.4em')}`);
    open();
    slide('h', 30);
    slide('h', 20);
    release('h');
    expect(text()).toBe(`Hi${RADIUS('1.4em')}`);
  });

  it('picked corners already at the position keep their values', () => {
    addNote(A, `Hi${RADIUS('1.4em 1em')}`);
    open();
    // 1.4em sits at 20; the 1em corners move there.
    slide('h', 20);
    release('h');
    expect(radius()).toBe('1.4em 1.43em');
  });

  it('a note change mid-move drops the preview override', () => {
    addNote(A, 'Hi');
    addNote(B, 'Ho');
    open();
    slide('h', 50);
    vi.mocked(setPreviewPatch).mockClear();
    open(B);
    expect(setPreviewPatch).toHaveBeenCalledWith(expect.anything(), null);
    expect(text()).toBe('Hi');
  });
});

describe('the drawing and the sliders, odd cases', () => {
  const shape = () => root().querySelector<HTMLElement>('.dmna-corner-shape')!;

  it('a wide box is drawn full width, a tall one full height', () => {
    addNote(A, 'Hi');
    open();
    expect([shape().style.width, shape().style.height]).toEqual([
      '76px',
      '52px',
    ]);
    vi.mocked(readRadiusMetrics).mockReturnValue({
      width: 100,
      height: 400,
      fontPx: 7,
    });
    addNote(B, 'Ho');
    open(B);
    expect([shape().style.width, shape().style.height]).toEqual([
      '52px',
      '96px',
    ]);
  });

  it('linked, the vertical slider takes the horizontal one along', () => {
    addNote(A, 'Hi');
    open();
    slide('v', 40);
    expect(slider('h').value).toBe('40');
  });

  it('a slide with no note open, or a box not laid out, previews nothing', () => {
    addNote(A, 'Hi');
    open();
    setActiveNote(null);
    slide('h', 50);
    expect(setPreviewPatch).not.toHaveBeenCalled();

    open();
    vi.mocked(readRadiusMetrics).mockReturnValue(null);
    slide('h', 50);
    expect(setPreviewPatch).not.toHaveBeenCalled();
    expect(text()).toBe('Hi');
  });
});
