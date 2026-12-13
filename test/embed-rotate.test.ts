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
import {NoteId, NoteState, asServerNoteId} from '../src/types';
import {setPreviewPatch} from '../src/ui/embed-preview';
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
const reset = () => q<HTMLButtonElement>('.dmna-rotate-reset');
const step = (s: 1 | -1) =>
  q<HTMLButtonElement>(`.dmna-rotate-step[data-step="${s}"]`);
const custom = () => q<HTMLElement>('.dmna-rotate-custom');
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
});

afterEach(() => {
  hidePopover();
  setActiveNote(null);
  setView('note');
});

describe('showing the angle', () => {
  it('no rotation: 0, Reset off', () => {
    addNote(A, 'Hi');
    open();
    expect(slider().value).toBe('0');
    expect(field().value).toBe('0');
    expect(reset().disabled).toBe(true);
  });

  it('a rotation in another unit shows in degrees', () => {
    addNote(A, `Hi${TURN('rotate(-0.05turn)')}`);
    open();
    expect(slider().value).toBe('-18');
    expect(field().value).toBe('-18');
    expect(reset().disabled).toBe(false);
  });

  it('beyond the slider: the field shows it, the slider sits at its end', () => {
    addNote(A, `Hi${TURN('rotate(63deg)')}`);
    open();
    expect(field().value).toBe('63');
    expect(slider().value).toBe('45');
    expect(slider().classList.contains('is-beyond')).toBe(true);
  });

  it('rotate(0deg) shows 0 and Reset can take it out', () => {
    addNote(A, `Hi${TURN('rotate(0deg)')}`);
    open();
    expect(field().value).toBe('0');
    expect(reset().disabled).toBe(false);
    reset().click();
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
    expect(reset().disabled).toBe(true);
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
    expect(vi.mocked(setPreviewPatch).mock.lastCall).toEqual([A, {rotate: 20}]);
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

  it('Reset takes the rotation out', () => {
    addNote(A, `Hi${TURN('rotate(20deg)')}`);
    open();
    reset().click();
    expect(transform()).toBeNull();
    expect(reset().disabled).toBe(true);
  });
});
