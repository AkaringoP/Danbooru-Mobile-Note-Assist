/**
 * Unit tests for src/ui/embed-text-align.ts — the Embed popover's Text ›
 * Align row (v6.0 Task 6.20, a row of its own since v6.9 Task 7.62),
 * driven through the popover.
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
  setPreviewWholePatch: vi.fn(),
}));
vi.mock('../src/ui/toast', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/ui/toast')>()),
  showToast: vi.fn(),
}));

import {restorePointer, stubPointer} from './pointer-media';
import {
  NotesStoreHooks,
  initNotesStore,
  notes,
  popoverUndo,
  setActiveNote,
} from '../src/state/notes-store';
import {setView} from '../src/state/post-embed';
import {NoteId, NoteState, asServerNoteId} from '../src/types';
import {flushPreviewRequest} from '../src/ui/embed-preview';
import {
  applyTextUndoSnapshot,
  createPopover,
  hidePopover,
  showPopover,
} from '../src/ui/popover';
import {selectEmbedRow} from '../src/ui/popover-tabs';
import {readBoxPosition, readWholeNoteStyle} from '../src/utils/note-box-attrs';

const A = asServerNoteId('1');
const ATTRS =
  '<div class="note-box-attributes" style="background-color: #ffffff"></div>';

const root = () => document.getElementById('dmna-popover')!;
const q = <T extends HTMLElement>(s: string) => root().querySelector<T>(s)!;
const align = (a: string) =>
  q<HTMLButtonElement>(`.dmna-align-btn[data-align="${a}"]`);
const nowrap = () => q<HTMLButtonElement>('.dmna-nowrap-btn');
const cell = (h: number, v: number) =>
  q<HTMLButtonElement>(`.dmna-pos-cell[data-h="${h}"][data-v="${v}"]`);
const note = () => q<HTMLElement>('.dmna-align-note').textContent;
const pressed = (b: HTMLElement) => b.getAttribute('aria-pressed') === 'true';
const text = (id: NoteId = A) => notes.get(id)!.current.text;
const whole = (id: NoteId = A) => readWholeNoteStyle(text(id));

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

beforeAll(() => {
  createPopover();
});

beforeEach(() => {
  stubPointer('touch');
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
  selectEmbedRow('align');
  vi.mocked(flushPreviewRequest).mockClear();
});

afterEach(() => {
  restorePointer();
  hidePopover();
  setActiveNote(null);
  setView('note');
});

describe('showing the values', () => {
  it('a plain note: centered, wrapping, in the middle', () => {
    addNote(A, 'Hi');
    open();
    expect(pressed(align('center'))).toBe(true);
    expect(pressed(nowrap())).toBe(false);
    expect(nowrap().textContent).toBe('No wrap');
    expect(pressed(cell(1, 1))).toBe(true);
    expect(note()).toBe('');
  });

  it('reads alignment, wrapping and place', () => {
    addNote(
      A,
      '<div style="text-align: right; white-space: nowrap">Hi</div>' +
        '<div class="note-box-attributes" style="justify-content: flex-end; align-items: flex-start"></div>',
    );
    open();
    expect(pressed(align('right'))).toBe(true);
    expect(pressed(align('center'))).toBe(false);
    expect(pressed(nowrap())).toBe(true);
    expect(pressed(cell(2, 0))).toBe(true);
  });

  it('a note without text: only the place can be set', () => {
    addNote(A, ATTRS);
    open();
    expect(note()).toBe('no text');
    expect(align('left').disabled).toBe(true);
    expect(nowrap().disabled).toBe(true);
    expect(cell(0, 0).disabled).toBe(false);
  });

  it('values without a button light none and stay', () => {
    addNote(
      A,
      '<div style="text-align: justify; white-space: pre">Hi</div>' +
        '<div class="note-box-attributes" style="justify-content: space-between"></div>',
    );
    open();
    expect(['left', 'center', 'right'].some(a => pressed(align(a)))).toBe(
      false,
    );
    expect(pressed(nowrap())).toBe(false);
    expect([0, 1, 2].some(h => [0, 1, 2].some(v => pressed(cell(h, v))))).toBe(
      false,
    );
  });

  it('a deleted note: everything off', () => {
    addNote(A, 'Hi', true);
    open();
    expect(align('left').disabled).toBe(true);
    expect(nowrap().disabled).toBe(true);
    expect(cell(0, 0).disabled).toBe(true);
  });
});

describe('alignment, No wrap and position', () => {
  it('Left and Right write text-align, Center takes it out', () => {
    addNote(A, `Hi${ATTRS}`);
    open();
    align('left').click();
    expect(text()).toBe(`<div style="text-align: left">Hi</div>${ATTRS}`);
    expect(pressed(align('left'))).toBe(true);
    align('right').click();
    expect(whole().textAlign).toBe('right');
    align('center').click();
    expect(text()).toBe(`Hi${ATTRS}`);
  });

  it('each press is one ↶ step and asks nothing at once', () => {
    addNote(A, 'Hi');
    open();
    align('left').click();
    nowrap().click();
    expect(flushPreviewRequest).not.toHaveBeenCalled();
    popoverUndo(A);
    expect(whole()).toMatchObject({textAlign: 'left', whiteSpace: null});
    popoverUndo(A);
    expect(text()).toBe('Hi');
  });

  it('No wrap joins the font size on its div and comes off again', () => {
    addNote(A, '<div style="font-size: 140%">Hi</div>');
    open();
    nowrap().click();
    expect(text()).toBe(
      '<div style="font-size: 140%; white-space: nowrap">Hi</div>',
    );
    expect(pressed(nowrap())).toBe(true);
    nowrap().click();
    expect(text()).toBe('<div style="font-size: 140%">Hi</div>');
  });

  it('the grid writes the attribute element; the middle takes it out', () => {
    addNote(A, `Hi${ATTRS}`);
    open();
    cell(0, 2).click();
    expect(readBoxPosition(text())).toEqual({h: 0, v: 2});
    expect(text()).toContain('justify-content: flex-start');
    expect(text()).toContain('align-items: flex-end');
    expect(pressed(cell(0, 2))).toBe(true);
    cell(1, 1).click();
    expect(text()).toBe(
      '<div class="note-box-attributes" style="background-color: #ffffff"></div>'.replace(
        /^/,
        'Hi',
      ),
    );
  });

  it('pressing what is on writes nothing', () => {
    addNote(A, 'Hi');
    open();
    align('center').click();
    cell(1, 1).click();
    expect(text()).toBe('Hi');
    expect(notes.get(A)!.current.text).toBe('Hi');
  });

  it('a note deleted under the row: the buttons write nothing', () => {
    addNote(A, 'Hi');
    open();
    notes.get(A)!.isDeleted = true;
    align('left').click();
    nowrap().click();
    cell(0, 0).click();
    expect(text()).toBe('Hi');
  });
});
