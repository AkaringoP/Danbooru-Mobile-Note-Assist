/**
 * Unit tests for src/ui/embed-rotate.ts — the Embed popover's Box ›
 * Rotate row (v6.0 Task 6.19), driven through the popover it lives in.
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
vi.mock('../src/ui/toast', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/ui/toast')>()),
  showToast: vi.fn(),
}));

import {
  NotesStoreHooks,
  initNotesStore,
  notes,
  popoverUndo,
  setActiveNote,
} from '../src/state/notes-store';
import {setView} from '../src/state/post-embed';
import {setPostMeta} from '../src/state/image-state';
import {NoteBoxHooks, initNoteBox} from '../src/ui/note-box';
import {
  boundsPxPerDisplayPx,
  rotatedPositionRange,
  rotationOf,
} from '../src/utils/embed-geometry';
import {NoteId, NoteState, asServerNoteId} from '../src/types';
import {setPreviewPatch} from '../src/ui/embed-preview';
import {resetRotateHomesForTest} from '../src/ui/embed-rotate';
import {
  applyTextUndoSnapshot,
  createPopover,
  hidePopover,
  showPopover,
} from '../src/ui/popover';
import {selectEmbedRow} from '../src/ui/popover-tabs';
import {showToast} from '../src/ui/toast';
import {readBoxSettings} from '../src/utils/note-box-attrs';

const A = asServerNoteId('1');
const B = asServerNoteId('2');
const TURN = (t: string) =>
  `<div class="note-box-attributes" style="transform: ${t}"></div>`;

const root = () => document.getElementById('dmna-popover')!;
const q = <T extends HTMLElement>(s: string) => root().querySelector<T>(s)!;
const slider = () => q<HTMLInputElement>('.dmna-rotate-slider');
const field = () => q<HTMLInputElement>('.dmna-rotate-field');
const step = (s: 1 | -1) =>
  q<HTMLButtonElement>(`.dmna-rotate-step[data-step="${s}"]`);
const custom = () => q<HTMLElement>('.dmna-rotate-custom');
const flip = (axis: 'h' | 'v' | 'both') =>
  q<HTMLButtonElement>(`.dmna-rotate-flip[data-axis="${axis}"]`);
const text = (id: NoteId = A) => notes.get(id)!.current.text;
const transform = (id: NoteId = A) =>
  readBoxSettings(text(id)).values.transform ?? null;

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

function slide(value: number): void {
  slider().value = String(value);
  slider().dispatchEvent(new Event('input', {bubbles: true}));
}

function release(): void {
  slider().dispatchEvent(new Event('change', {bubbles: true}));
}

function type(value: string): void {
  field().focus();
  field().value = value;
  field().blur();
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
  selectEmbedRow('rotate');
  vi.mocked(setPreviewPatch).mockClear();
  vi.mocked(showToast).mockClear();
  resetRotateHomesForTest();
  // A snap lasts until the next key press on the slider.
  slider().dispatchEvent(new Event('keydown'));
});

afterEach(() => {
  hidePopover();
  setActiveNote(null);
  setView('note');
});

describe('the slider reaches a half turn', () => {
  it('runs from −180° to 180°', () => {
    addNote(A, `Hi${TURN('rotate(170deg)')}`);
    open();
    expect([slider().min, slider().max]).toEqual(['-180', '180']);
    expect(slider().value).toBe('170');
    expect(slider().classList.contains('is-beyond')).toBe(false);
    slide(-180);
    release();
    expect(transform()).toBe('rotate(-180deg)');
  });
});

describe('flips', () => {
  const ATTRS = (style: string) =>
    `Hi<div class="note-box-attributes" style="${style}"></div>`;
  const settings = () => readBoxSettings(text()).values;

  it('left to right: corners swap sides, the angle turns back, the text swaps ends', () => {
    addNote(
      A,
      ATTRS(
        'background-color: #ffffff; border-radius: 10px 0 0 20px; transform: rotate(12deg); justify-content: flex-start; align-items: flex-end',
      ),
    );
    open();
    flip('h').click();
    expect(settings()).toEqual({
      'background-color': '#ffffff',
      'border-radius': '0 10px 20px 0',
      transform: 'rotate(-12deg)',
      'justify-content': 'flex-end',
      'align-items': 'flex-end',
    });
    popoverUndo(A);
    expect(settings()['border-radius']).toBe('10px 0 0 20px');
    expect(transform()).toBe('rotate(12deg)');
  });

  it('top to bottom swaps the other way', () => {
    addNote(
      A,
      ATTRS(
        'border-radius: 10px 0 0 20px; transform: rotate(12deg); justify-content: flex-start; align-items: flex-end',
      ),
    );
    open();
    flip('v').click();
    expect(settings()).toEqual({
      'border-radius': '20px 0 0 10px',
      transform: 'rotate(-12deg)',
      'justify-content': 'flex-start',
      'align-items': 'flex-start',
    });
  });

  it('both ways keeps the angle and swaps every corner across', () => {
    addNote(
      A,
      ATTRS(
        'border-radius: 10px 0 0 20px; transform: rotate(12deg); justify-content: flex-start; align-items: flex-end',
      ),
    );
    open();
    flip('both').click();
    expect(settings()).toEqual({
      'border-radius': '0 20px 10px 0',
      transform: 'rotate(12deg)',
      'justify-content': 'flex-end',
      'align-items': 'flex-start',
    });
  });

  it('a box that looks the same flipped: nothing written, a toast', () => {
    addNote(A, ATTRS('background-color: #ffffff; border-radius: 1em'));
    open();
    const before = text();
    flip('h').click();
    expect(text()).toBe(before);
    expect(vi.mocked(showToast).mock.lastCall?.[0]).toBe(
      'Nothing to flip — it looks the same flipped',
    );
  });

  it('a flip that changes nothing is dimmed, and still says why', () => {
    // 0° and one radius: the same every way.
    addNote(A, ATTRS('background-color: #ffffff; border-radius: 1em'));
    open();
    for (const axis of ['h', 'v', 'both'] as const) {
      expect(flip(axis).classList.contains('is-same')).toBe(true);
      expect(flip(axis).getAttribute('aria-disabled')).toBe('true');
      expect(flip(axis).disabled).toBe(false);
    }
    // Turned: left–right and top–bottom change the angle, both ways not.
    type('15');
    expect(flip('h').classList.contains('is-same')).toBe(false);
    expect(flip('v').classList.contains('is-same')).toBe(false);
    expect(flip('both').classList.contains('is-same')).toBe(true);
    expect(flip('h').getAttribute('aria-disabled')).toBe('false');
  });

  it('corners that differ left and right: only that flip is live', () => {
    addNote(A, ATTRS('border-radius: 10px 0 0 10px'));
    open();
    expect(flip('h').classList.contains('is-same')).toBe(false);
    expect(flip('v').classList.contains('is-same')).toBe(true);
    expect(flip('both').classList.contains('is-same')).toBe(false);
  });

  it('an angle the row can’t read: nothing written, a toast', () => {
    addNote(A, `Hi${TURN('rotate(calc(10deg + 5deg))')}`);
    open();
    const before = text();
    flip('h').click();
    expect(text()).toBe(before);
    expect(vi.mocked(showToast).mock.lastCall?.[1]).toBe('warning');
  });

  it('a deleted note: the flips are off', () => {
    addNote(A, `Hi${TURN('rotate(5deg)')}`, true);
    open();
    expect(flip('h').disabled).toBe(true);
  });
});

describe('under the slider', () => {
  it('nothing but the custom note: no Reset, no switch', () => {
    addNote(A, `Hi${TURN('rotate(5deg)')}`);
    open();
    const pane = custom().parentElement!;
    expect(pane.querySelector('input[type="checkbox"]')).toBeNull();
    expect(pane.querySelector('.dmna-rotate-reset')).toBeNull();
    expect(custom().hidden).toBe(true);
  });

  it('shows the custom note when the angle can’t be read', () => {
    addNote(A, `Hi${TURN('rotate(calc(10deg + 5deg))')}`);
    open();
    expect(custom().hidden).toBe(false);
  });
});

describe('showing the angle', () => {
  it('no rotation: 0', () => {
    addNote(A, 'Hi');
    open();
    expect(slider().value).toBe('0');
    expect(field().value).toBe('0');
  });

  it('a rotation in another unit shows in degrees', () => {
    addNote(A, `Hi${TURN('rotate(-0.05turn)')}`);
    open();
    expect(slider().value).toBe('-18');
    expect(field().value).toBe('-18');
  });

  it('beyond the slider: the field shows it, the slider sits at its end', () => {
    addNote(A, `Hi${TURN('rotate(250deg)')}`);
    open();
    expect(field().value).toBe('250');
    expect(slider().value).toBe('180');
    expect(slider().classList.contains('is-beyond')).toBe(true);
  });

  it('rotate(0deg) shows 0, and 0 typed takes it out', () => {
    addNote(A, `Hi${TURN('rotate(0deg)')}`);
    open();
    expect(field().value).toBe('0');
    type('0');
    expect(transform()).toBeNull();
  });

  it('a rotation the row can’t read turns it off and is kept', () => {
    addNote(A, `Hi${TURN('rotate(calc(5deg * 2))')}`);
    open();
    expect(custom().hidden).toBe(false);
    expect(slider().disabled).toBe(true);
    expect(step(1).disabled).toBe(true);
    expect(field().disabled).toBe(true);
  });

  it('a deleted note: everything off', () => {
    addNote(A, `Hi${TURN('rotate(5deg)')}`, true);
    open();
    expect(slider().disabled).toBe(true);
    expect(field().disabled).toBe(true);
    expect(custom().hidden).toBe(true);
  });
});

describe('the slider', () => {
  it('while it moves only the preview turns', () => {
    addNote(A, 'Hi');
    open();
    slide(10);
    slide(20);
    expect(text()).toBe('Hi');
    expect(field().value).toBe('20');
    expect(vi.mocked(setPreviewPatch).mock.lastCall).toEqual([
      A,
      {rotate: 20},
      null,
    ]);
  });

  it('a dragged thumb catches every 45°, from 5° to either side', () => {
    addNote(A, 'Hi');
    open();
    slider().dispatchEvent(new Event('pointerdown'));
    for (const [at, shown] of [
      [39, 39],
      [40, 45],
      [45, 45],
      [50, 45],
      [51, 51],
      [-88, -90],
      [3, 0],
      [176, 180],
    ]) {
      slide(at);
      expect(slider().value).toBe(String(shown));
      expect(field().value).toBe(String(shown));
    }
    slide(-133);
    release();
    expect(transform()).toBe('rotate(-135deg)');
  });

  it('a release the browser sends no change for is still written', () => {
    vi.useFakeTimers();
    try {
      addNote(A, 'Hi');
      open();
      slider().dispatchEvent(new Event('pointerdown'));
      slide(92);
      window.dispatchEvent(new Event('pointerup'));
      expect(transform()).toBeNull();
      vi.runAllTimers();
      expect(transform()).toBe('rotate(90deg)');
      expect(vi.mocked(setPreviewPatch).mock.lastCall).toEqual([A, null]);
      // With the browser's own change first, the second call is a no-op.
      slider().dispatchEvent(new Event('pointerdown'));
      slide(20);
      release();
      window.dispatchEvent(new Event('pointerup'));
      vi.runAllTimers();
      expect(transform()).toBe('rotate(20deg)');
      popoverUndo(A);
      expect(transform()).toBe('rotate(90deg)');
    } finally {
      vi.useRealTimers();
    }
  });

  it('arrow keys are not pulled back to a snap point', () => {
    addNote(A, 'Hi');
    open();
    slider().dispatchEvent(new Event('pointerdown'));
    slider().dispatchEvent(new Event('keydown'));
    slide(46);
    expect(slider().value).toBe('46');
  });

  it('on release the angle is written once, one ↶ step', () => {
    addNote(A, 'Hi');
    open();
    slide(10);
    slide(-20);
    release();
    expect(transform()).toBe('rotate(-20deg)');
    expect(vi.mocked(setPreviewPatch).mock.lastCall).toEqual([A, null]);
    popoverUndo(A);
    expect(text()).toBe('Hi');
  });

  it('back to 0 takes the rotation out, other transforms kept', () => {
    addNote(A, `Hi${TURN('scale(2) rotate(15deg)')}`);
    open();
    slide(0);
    release();
    expect(transform()).toBe('scale(2)');
  });

  it('released where it started: the angle keeps its decimals', () => {
    addNote(A, `Hi${TURN('rotate(10.4deg)')}`);
    open();
    slide(14);
    slide(10);
    release();
    expect(transform()).toBe('rotate(10.4deg)');
  });

  it('a note change mid-move drops the preview override', () => {
    addNote(A, 'Hi');
    addNote(B, 'Ho');
    open();
    slide(30);
    vi.mocked(setPreviewPatch).mockClear();
    open(B);
    expect(setPreviewPatch).toHaveBeenCalledWith(expect.anything(), null);
    expect(text()).toBe('Hi');
  });
});

describe('±1°, the field and Reset', () => {
  it('±1° from the exact angle, each one ↶ step', () => {
    addNote(A, `Hi${TURN('rotate(10.5deg)')}`);
    open();
    step(1).click();
    expect(transform()).toBe('rotate(11.5deg)');
    step(-1).click();
    step(-1).click();
    expect(transform()).toBe('rotate(9.5deg)');
    popoverUndo(A);
    expect(transform()).toBe('rotate(10.5deg)');
  });

  it('±1° beyond the slider works on the angle', () => {
    addNote(A, `Hi${TURN('rotate(63deg)')}`);
    open();
    step(1).click();
    expect(transform()).toBe('rotate(64deg)');
  });

  it('1° to 0 takes the rotation out', () => {
    addNote(A, `Hi${TURN('rotate(1deg)')}`);
    open();
    step(-1).click();
    expect(transform()).toBeNull();
  });

  it('a typed angle goes in when the field lets go', () => {
    addNote(A, 'Hi');
    open();
    type('-7.25');
    expect(transform()).toBe('rotate(-7.25deg)');
    expect(field().value).toBe('-7.25');
  });

  it('Enter applies the angle', () => {
    addNote(A, 'Hi');
    open();
    field().focus();
    field().value = '30';
    field().dispatchEvent(
      new KeyboardEvent('keydown', {key: 'Enter', bubbles: true}),
    );
    expect(transform()).toBe('rotate(30deg)');
  });

  it('out of range or not a number: nothing written, the angle back', () => {
    addNote(A, `Hi${TURN('rotate(5deg)')}`);
    open();
    type('400');
    expect(transform()).toBe('rotate(5deg)');
    expect(field().value).toBe('5');
    expect(vi.mocked(showToast).mock.lastCall?.[0]).toMatch(/^⚠️ Angle/);
    type('');
    expect(field().value).toBe('5');
    expect(transform()).toBe('rotate(5deg)');
  });

  it('the same angle typed again changes nothing', () => {
    addNote(A, `Hi${TURN('rotate(5deg)')}`);
    open();
    type('5.0');
    expect(text()).toBe(`Hi${TURN('rotate(5deg)')}`);
  });

  it('0 takes the rotation out', () => {
    addNote(A, `Hi${TURN('rotate(20deg)')}`);
    open();
    type('0');
    expect(transform()).toBeNull();
  });
});

// Task 6.25. Image 1000 × 750, drawn 500 px wide: kept as if 320 wide.
describe('keeping the turned note where Danbooru leaves it', () => {
  const K = boundsPxPerDisplayPx(1000, 500);
  let image: HTMLImageElement;

  beforeEach(() => {
    setPostMeta(1000, 750);
    image = document.createElement('img');
    image.id = 'image';
    image.getBoundingClientRect = () =>
      ({left: 0, top: 0, width: 500, height: 375}) as DOMRect;
    document.body.appendChild(image);
    initNoteBox({
      attachBodyDrag: vi.fn(),
      attachHandle: vi.fn(),
      consumeBoxClickSuppression: () => false,
      onVisualsUpdated: vi.fn(),
    } as NoteBoxHooks);
  });

  afterEach(() => {
    image.remove();
    setPostMeta(0, 0);
  });

  function place(id: NoteId, x: number, y: number, w: number, h: number) {
    const note = notes.get(id)!;
    for (const s of [note.current, note.initialState, note.confirmedState]) {
      Object.assign(s, {x, y, w, h});
    }
  }

  it('a turn near the edge moves the note in, in the same ↶ step', () => {
    addNote(A, `Hi${TURN('rotate(5deg)')}`);
    place(A, 795, 300, 200, 60);
    open();
    step(1).click();
    expect(transform()).toBe('rotate(6deg)');
    const r = rotatedPositionRange(200, 60, rotationOf(6), 1000, 750, K)!;
    expect(notes.get(A)!.current.x).toBe(r.maxX);
    expect(notes.get(A)!.current.y).toBe(300);
    popoverUndo(A);
    expect(transform()).toBe('rotate(5deg)');
    expect(notes.get(A)!.current.x).toBe(795);
  });

  it('a turn that keeps it inside leaves it where it is', () => {
    addNote(A, `Hi${TURN('rotate(5deg)')}`);
    place(A, 400, 300, 200, 60);
    open();
    type('-20');
    expect(transform()).toBe('rotate(-20deg)');
    expect(notes.get(A)!.current.x).toBe(400);
    popoverUndo(A);
    expect(transform()).toBe('rotate(5deg)');
    expect(notes.get(A)!.current.x).toBe(400);
  });

  it('a turn the image cannot hold is refused with a toast', () => {
    addNote(A, 'Hi');
    place(A, 5, 300, 990, 100);
    open();
    type('10');
    expect(transform()).toBeNull();
    expect(text()).toBe('Hi');
    expect(vi.mocked(showToast).mock.lastCall?.[0]).toBe(
      '⚠️ Box too large to turn that far — make it smaller first',
    );
    expect(field().value).toBe('0');
  });

  it('the slider writes on release, moved in the same way', () => {
    addNote(A, 'Hi');
    place(A, 0, 300, 300, 60);
    open();
    slide(-30);
    expect(notes.get(A)!.current.x).toBe(0);
    release();
    expect(transform()).toBe('rotate(-30deg)');
    const r = rotatedPositionRange(300, 60, rotationOf(-30), 1000, 750, K)!;
    expect(notes.get(A)!.current.x).toBe(r.minX);
  });

  it('0 leaves a note the row never moved where it is', () => {
    addNote(A, `Hi${TURN('rotate(20deg)')}`);
    place(A, 0, 0, 300, 60);
    open();
    type('0');
    expect(transform()).toBeNull();
    expect([notes.get(A)!.current.x, notes.get(A)!.current.y]).toEqual([0, 0]);
  });

  // A wide note at the bottom edge: each angle needs it further up.
  const y = () => notes.get(A)!.current.y;
  const maxY = (degrees: number) =>
    rotatedPositionRange(300, 60, rotationOf(degrees), 1000, 750, K)!.maxY;

  it('turning back brings the note back: it moves from its home', () => {
    addNote(A, 'Hi');
    place(A, 350, 680, 300, 60);
    open();
    type('90');
    expect(y()).toBe(maxY(90));
    type('45');
    expect(maxY(45)).toBeGreaterThan(maxY(90));
    expect(y()).toBe(maxY(45));
    type('10');
    expect(y()).toBe(maxY(10));
    type('0');
    expect(transform()).toBeNull();
    expect(y()).toBe(680);
  });

  it('0 brings a note the row moved back home, in one ↶ step', () => {
    addNote(A, 'Hi');
    place(A, 350, 680, 300, 60);
    open();
    type('90');
    type('0');
    expect(y()).toBe(680);
    popoverUndo(A);
    expect(transform()).toBe('rotate(90deg)');
    expect(y()).toBe(maxY(90));
  });

  it('↶ keeps the home; a note moved by hand starts over from there', () => {
    addNote(A, 'Hi');
    place(A, 350, 680, 300, 60);
    open();
    type('90');
    type('45');
    popoverUndo(A);
    expect(y()).toBe(maxY(90));
    type('45');
    expect(y()).toBe(maxY(45));
    // Dragged elsewhere: that is where it turns from now.
    notes.get(A)!.current.y = 200;
    type('90');
    expect(y()).toBe(200);
    type('0');
    expect(y()).toBe(200);
  });

  it('the slider shows the note where a release would put it', () => {
    addNote(A, 'Hi');
    place(A, 350, 680, 300, 60);
    open();
    slide(90);
    expect(vi.mocked(setPreviewPatch).mock.lastCall).toEqual([
      A,
      {rotate: 90},
      {x: 350, y: maxY(90)},
    ]);
    expect(y()).toBe(680);
    release();
    expect(y()).toBe(maxY(90));
    slide(20);
    expect(vi.mocked(setPreviewPatch).mock.lastCall).toEqual([
      A,
      {rotate: 20},
      {x: 350, y: maxY(20)},
    ]);
    slide(0);
    expect(vi.mocked(setPreviewPatch).mock.lastCall?.[2]).toEqual({
      x: 350,
      y: 680,
    });
  });

  it('a flip keeps an inside note where it is', () => {
    addNote(A, `Hi${TURN('rotate(20deg)')}`);
    place(A, 400, 300, 200, 60);
    open();
    flip('h').click();
    expect(transform()).toBe('rotate(-20deg)');
    expect([notes.get(A)!.current.x, notes.get(A)!.current.y]).toEqual([
      400, 300,
    ]);
  });

  it('Cancel puts back both', () => {
    addNote(A, `Hi${TURN('rotate(5deg)')}`);
    place(A, 795, 300, 200, 60);
    open();
    step(1).click();
    expect(notes.get(A)!.current.x).not.toBe(795);
    root()
      .querySelector<HTMLButtonElement>(
        '.dmna-popover-btn[data-action="cancel"]',
      )!
      .click();
    expect(notes.get(A)!.current.x).toBe(795);
    expect(transform()).toBe('rotate(5deg)');
  });
});

describe('turns that are refused, or turn from a stale place', () => {
  const K = boundsPxPerDisplayPx(1000, 500);
  let image: HTMLImageElement;

  beforeEach(() => {
    setPostMeta(1000, 750);
    image = document.createElement('img');
    image.id = 'image';
    image.getBoundingClientRect = () =>
      ({left: 0, top: 0, width: 500, height: 375}) as DOMRect;
    document.body.appendChild(image);
    initNoteBox({
      attachBodyDrag: vi.fn(),
      attachHandle: vi.fn(),
      consumeBoxClickSuppression: () => false,
      onVisualsUpdated: vi.fn(),
    } as NoteBoxHooks);
  });

  afterEach(() => {
    image.remove();
    setPostMeta(0, 0);
  });

  function place(id: NoteId, x: number, y: number, w: number, h: number) {
    const note = notes.get(id)!;
    for (const s of [note.current, note.initialState, note.confirmedState]) {
      Object.assign(s, {x, y, w, h});
    }
  }
  const maxY = (degrees: number) =>
    rotatedPositionRange(300, 60, rotationOf(degrees), 1000, 750, K)!.maxY;
  const TOO_LONG = '⚠️ The note would pass 5000 characters — not changed';

  it('the slider over a box too large to turn previews the turn in place', () => {
    addNote(A, 'Hi');
    place(A, 5, 300, 990, 100);
    open();
    slide(10);
    expect(vi.mocked(setPreviewPatch).mock.lastCall).toEqual([
      A,
      {rotate: 10},
      null,
    ]);
  });

  it('±1° on a note at the length limit: refused, the angle shown back', () => {
    // 9° → 10° makes the text a character longer.
    addNote(A, `${'a'.repeat(4990)}${TURN('rotate(9deg)')}`);
    open();
    const before = text();
    step(1).click();
    expect(text()).toBe(before);
    expect(vi.mocked(showToast).mock.lastCall?.[0]).toBe(TOO_LONG);
    expect(field().value).toBe('9');
  });

  it('the slider let go on a note at the length limit: back to its angle', () => {
    addNote(A, `${'a'.repeat(4990)}${TURN('rotate(9deg)')}`);
    open();
    const before = text();
    slide(10);
    release();
    expect(text()).toBe(before);
    expect(vi.mocked(showToast).mock.lastCall?.[0]).toBe(TOO_LONG);
    expect(slider().value).toBe('9');
    expect(field().value).toBe('9');
  });

  it('a flip on a note at the length limit: refused, nothing moved', () => {
    addNote(A, `${'a'.repeat(4930)}${TURN('rotate(20deg)')}`);
    place(A, 400, 300, 200, 60);
    open();
    const before = text();
    flip('h').click();
    expect(text()).toBe(before);
    expect(vi.mocked(showToast).mock.lastCall?.[0]).toBe(TOO_LONG);
    expect(notes.get(A)!.current.x).toBe(400);
  });

  it('a note gone from the post loses its home: back, it turns from where it is', () => {
    addNote(A, 'Hi');
    place(A, 350, 680, 300, 60);
    open();
    type('90');
    expect(notes.get(A)!.current.y).toBe(maxY(90));
    hidePopover();
    // A is removed (a new note dropped, say), then another note turns.
    notes.delete(A);
    addNote(B, 'Hi');
    place(B, 350, 680, 300, 60);
    open(B);
    type('90');
    expect(notes.get(B)!.current.y).toBe(maxY(90));
    hidePopover();
    // The same id back where the turn left it (a draft restored).
    addNote(A, `Hi${TURN('rotate(90deg)')}`);
    place(A, 350, maxY(90), 300, 60);
    open(A);
    type('0');
    expect(transform()).toBeNull();
    expect(notes.get(A)!.current.y).toBe(maxY(90));
  });
});
