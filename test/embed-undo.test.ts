/**
 * Unit tests for undo and cancel across the Embed popover's rows
 * (v6.0 Task 6.22): one ↶ step per slider gesture, a release after the
 * popover closed, the rows after ↶ and Cancel, the length limit, and
 * when ↶ asks for a preview.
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
vi.mock('../src/ui/embed-layer', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/ui/embed-layer')>()),
  readPaintOrder: vi.fn(() => new Map()),
  readRadiusMetrics: vi.fn(() => ({width: 100, height: 100, fontPx: 14})),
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
  popoverDelete,
  popoverUndo,
  setActiveNote,
} from '../src/state/notes-store';
import {setView} from '../src/state/post-embed';
import {NoteId, NoteState, asServerNoteId} from '../src/types';
import {
  flushPreviewRequest,
  setPreviewPatch,
  setPreviewWholePatch,
} from '../src/ui/embed-preview';
import {
  applyTextUndoSnapshot,
  createPopover,
  hidePopover,
  refreshActivePopover,
  showPopover,
} from '../src/ui/popover';
import {EmbedRow, selectEmbedRow} from '../src/ui/popover-tabs';
import {showToast} from '../src/ui/toast';
import {
  readBoxSettings,
  readRotation,
  readWholeNoteStyle,
} from '../src/utils/note-box-attrs';

const A = asServerNoteId('1');
const B = asServerNoteId('2');
const ATTRS = (style: string) =>
  `<div class="note-box-attributes" style="${style}"></div>`;
const START = `Hello${ATTRS('background-color: #ffffff; border-radius: 1em; transform: rotate(10deg)')}`;

const root = () => document.getElementById('dmna-popover')!;
const q = <T extends HTMLElement>(s: string) => root().querySelector<T>(s)!;
const text = (id: NoteId = A) => notes.get(id)!.current.text;
const onToast = vi.fn();

function addNote(id: NoteId, body: string): void {
  const s: NoteState = {x: 0, y: 0, w: 100, h: 100, text: body};
  notes.set(id, {
    current: {...s},
    initialState: {...s},
    confirmedState: {...s},
    isDeleted: false,
    isServerNote: true,
    everConfirmed: true,
    domElement: null,
  });
}

function open(id: NoteId = A, row: EmbedRow = 'rotate'): void {
  selectEmbedRow(row);
  setActiveNote(id);
  showPopover(id);
}

function slide(selector: string, values: number[]): HTMLInputElement {
  const el = q<HTMLInputElement>(selector);
  for (const v of values) {
    el.value = String(v);
    el.dispatchEvent(new Event('input', {bubbles: true}));
  }
  return el;
}

function release(el: HTMLInputElement): void {
  el.dispatchEvent(new Event('change', {bubbles: true}));
}

function click(selector: string): void {
  q(selector).dispatchEvent(new MouseEvent('click', {bubbles: true}));
}

function undoIsEmpty(id: NoteId = A): boolean {
  onToast.mockClear();
  popoverUndo(id);
  return onToast.mock.calls.some(c => c[0] === 'Nothing to undo for this note');
}

beforeAll(() => {
  createPopover();
});

beforeEach(() => {
  notes.clear();
  initNotesStore({
    onActiveChanged: vi.fn(),
    // As main.ts wires it.
    onNoteRenderRequested: () => refreshActivePopover(),
    onNoteVisualsChanged: vi.fn(),
    onNoteRemoved: vi.fn(),
    onModeChanged: vi.fn(),
    onViewChanged: vi.fn(),
    onToast,
    onReopenMenuRequested: vi.fn(),
    hasPendingChanges: vi.fn(() => false),
    onTextUndo: applyTextUndoSnapshot,
    onNotesAdded: vi.fn(),
  } as NotesStoreHooks);
  setActiveNote(null);
  setView('embed');
  vi.mocked(setPreviewPatch).mockClear();
  vi.mocked(setPreviewWholePatch).mockClear();
  vi.mocked(flushPreviewRequest).mockClear();
  vi.mocked(showToast).mockClear();
});

afterEach(() => {
  hidePopover();
  setActiveNote(null);
  setView('note');
});

describe('one slider gesture is one ↶ step', () => {
  it('Rotate: many moves, one write, one ↶', () => {
    addNote(A, START);
    open(A, 'rotate');
    release(slide('.dmna-rotate-slider', [12, 15, 20, 25]));
    expect(readRotation(text()).degrees).toBe(25);
    popoverUndo(A);
    expect(text()).toBe(START);
    expect(undoIsEmpty()).toBe(true);
  });

  it('Corners: many moves, one write, one ↶', () => {
    addNote(A, START);
    open(A, 'corners');
    release(slide('.dmna-corner-slider[data-axis="h"]', [30, 40, 60]));
    expect(readBoxSettings(text()).values['border-radius']).not.toBe('1em');
    popoverUndo(A);
    expect(text()).toBe(START);
    expect(undoIsEmpty()).toBe(true);
  });

  it('Size: many moves, one write, one ↶', () => {
    addNote(A, START);
    open(A, 'size');
    release(
      slide(
        '.dmna-measure-line[data-measure="size"] .dmna-measure-slider',
        [120, 150, 200],
      ),
    );
    expect(readWholeNoteStyle(text()).fontPercent).toBe(200);
    popoverUndo(A);
    expect(text()).toBe(START);
    expect(undoIsEmpty()).toBe(true);
  });
});

describe('a slider let go without a change event (v6.0 audit)', () => {
  const ROWS = [
    ['rotate', '.dmna-rotate-slider', 10],
    ['corners', '.dmna-corner-slider[data-axis="h"]', null],
    [
      'size',
      '.dmna-measure-line[data-measure="size"] .dmna-measure-slider',
      100,
    ],
  ] as const;

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('back where it started: the override goes, nothing is written', () => {
    for (const [row, selector, start] of ROWS) {
      addNote(A, START);
      open(A, row);
      const el = q<HTMLInputElement>(selector);
      const from = start ?? Number(el.value);
      el.dispatchEvent(new Event('pointerdown', {bubbles: true}));
      slide(selector, [from + 20, from]);
      vi.mocked(setPreviewPatch).mockClear();
      vi.mocked(setPreviewWholePatch).mockClear();
      window.dispatchEvent(new Event('pointerup'));
      vi.runAllTimers();
      const cleared = row === 'size' ? setPreviewWholePatch : setPreviewPatch;
      expect(cleared, row).toHaveBeenCalledWith(A, null);
      expect(text(), row).toBe(START);
      expect(undoIsEmpty(), row).toBe(true);
      hidePopover();
      setActiveNote(null);
    }
  });

  it('a drag the browser took over writes nothing, even if a change follows', () => {
    for (const [row, selector] of ROWS) {
      addNote(A, START);
      open(A, row);
      const el = q<HTMLInputElement>(selector);
      el.dispatchEvent(new Event('pointerdown', {bubbles: true}));
      slide(selector, [80]);
      window.dispatchEvent(new Event('pointercancel'));
      release(el);
      vi.runAllTimers();
      expect(text(), row).toBe(START);
      hidePopover();
      setActiveNote(null);
    }
  });
});

describe('a drag the popover closed under', () => {
  it('the preview override goes when the popover closes', () => {
    addNote(A, START);
    open(A, 'rotate');
    slide('.dmna-rotate-slider', [30]);
    vi.mocked(setPreviewPatch).mockClear();
    hidePopover();
    expect(setPreviewPatch).toHaveBeenCalledWith(A, null);
  });

  it('a release after the close writes nothing', () => {
    for (const [row, selector] of [
      ['rotate', '.dmna-rotate-slider'],
      ['corners', '.dmna-corner-slider[data-axis="h"]'],
      ['size', '.dmna-measure-line[data-measure="size"] .dmna-measure-slider'],
    ] as const) {
      addNote(A, START);
      open(A, row);
      const el = slide(selector, [80]);
      hidePopover();
      setActiveNote(null);
      release(el);
      expect(text(), row).toBe(START);
    }
  });

  it('a release after another note opened writes nothing to it', () => {
    for (const [row, selector] of [
      ['rotate', '.dmna-rotate-slider'],
      ['corners', '.dmna-corner-slider[data-axis="h"]'],
      ['size', '.dmna-measure-line[data-measure="size"] .dmna-measure-slider'],
    ] as const) {
      addNote(A, START);
      addNote(B, START);
      open(A, row);
      const el = slide(selector, [80]);
      hidePopover();
      open(B, row);
      el.value = '80';
      release(el);
      expect(text(B), row).toBe(START);
      expect(text(A), row).toBe(START);
      hidePopover();
      setActiveNote(null);
    }
  });

  it('the Size override goes by the note it was set for', () => {
    addNote(A, START);
    open(A, 'size');
    slide(
      '.dmna-measure-line[data-measure="size"] .dmna-measure-slider',
      [150],
    );
    vi.mocked(setPreviewWholePatch).mockClear();
    hidePopover();
    expect(setPreviewWholePatch).toHaveBeenCalledWith(A, null);
  });
});

describe('the rows after ↶', () => {
  it('each row shows the text ↶ put back', () => {
    addNote(A, START);
    open(A, 'rotate');
    click('.dmna-rotate-step[data-step="1"]');
    expect(q<HTMLInputElement>('.dmna-rotate-field').value).toBe('11');
    popoverUndo(A);
    expect(q<HTMLInputElement>('.dmna-rotate-field').value).toBe('10');

    selectEmbedRow('color');
    click('.dmna-box-swatch-default');
    expect(q<HTMLInputElement>('.dmna-box-color-hex').value).toBe('');
    popoverUndo(A);
    expect(q<HTMLInputElement>('.dmna-box-color-hex').value).toBe('#ffffff');

    selectEmbedRow('align');
    click('.dmna-align-btn[data-align="left"]');
    expect(q('.dmna-align-btn[data-align="left"]').classList).toContain(
      'is-on',
    );
    popoverUndo(A);
    expect(q('.dmna-align-btn[data-align="center"]').classList).toContain(
      'is-on',
    );

    selectEmbedRow('presets');
    click('.dmna-preset-slot[data-slot="2"]');
    expect(q('.dmna-preset-slot[data-slot="2"]').classList).toContain(
      'is-current',
    );
    popoverUndo(A);
    expect(q('.dmna-preset-slot[data-slot="2"]').classList).not.toContain(
      'is-current',
    );
    expect(text()).toBe(START);
  });

  it('↶ of a Delete turns the rows back on', () => {
    addNote(A, START);
    open(A, 'rotate');
    popoverDelete(A);
    open(A, 'rotate');
    expect(q<HTMLInputElement>('.dmna-rotate-slider').disabled).toBe(true);
    popoverUndo(A);
    expect(q<HTMLInputElement>('.dmna-rotate-slider').disabled).toBe(false);
  });

  it('on the Box tab ↶ waits for the pause; on the Text tab it asks', () => {
    addNote(A, START);
    open(A, 'rotate');
    click('.dmna-rotate-step[data-step="1"]');
    popoverUndo(A);
    expect(flushPreviewRequest).not.toHaveBeenCalled();
    click('.dmna-rotate-step[data-step="1"]');
    selectEmbedRow('size');
    selectEmbedRow('text');
    popoverUndo(A);
    expect(flushPreviewRequest).toHaveBeenCalledWith(A);
  });
});

describe('Cancel', () => {
  it('takes every row’s edit back, and ↶ has nothing left', () => {
    addNote(A, START);
    open(A, 'rotate');
    click('.dmna-rotate-step[data-step="1"]');
    selectEmbedRow('presets');
    click('.dmna-preset-slot[data-slot="1"]');
    selectEmbedRow('align');
    click('.dmna-pos-cell[data-h="0"][data-v="0"]');
    popoverCancel(A);
    expect(text()).toBe(START);
    open(A, 'rotate');
    expect(q<HTMLInputElement>('.dmna-rotate-field').value).toBe('10');
    expect(undoIsEmpty()).toBe(true);
    expect(text()).toBe(START);
  });
});

describe('the length limit', () => {
  const near = (n: number) => 'x'.repeat(n);

  it('a box edit that would pass it is refused with a toast', () => {
    addNote(A, near(4990));
    open(A, 'presets');
    click('.dmna-preset-slot[data-slot="0"]');
    expect(text()).toBe(near(4990));
    expect(showToast).toHaveBeenCalledWith(
      '⚠️ The note would pass 5000 characters — not changed',
      'warning',
    );
    expect(undoIsEmpty()).toBe(true);
  });

  it('one that shortens a note over it still goes in', () => {
    const body = `${near(4995)}${ATTRS('background-color: #ffffff; border-radius: 25px')}`;
    addNote(A, body);
    open(A, 'presets');
    click('.dmna-preset-btn[data-action="clear"]');
    expect(text()).toBe(near(4995));
    expect(showToast).not.toHaveBeenCalled();
  });
});
