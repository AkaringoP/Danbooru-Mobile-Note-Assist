/**
 * Branch tests for `ui/embed-order` (Task 7.42), a fresh module per
 * test with the store, the preview layer, the row drag and the tabs
 * mocked. `test/embed-order.test.ts` drives the row through the real
 * popover and store; these cover what that doesn't reach: a refresh
 * while a row is lifted, a picked note leaving the list, a note the
 * preview hasn't drawn yet, the pictures' sizes and corners, moves with
 * no live active note, and keeping the moved row in view.
 */

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import type {NoteId} from '../src/types';
import {readBoxSettings} from '../src/utils/note-box-attrs';

type FakeNote = {
  current: {x: number; y: number; w: number; h: number; text: string};
  initialState: FakeNote['current'];
  isDeleted?: boolean;
  domElement?: HTMLElement;
};
type DragHooks = {
  rows: () => HTMLElement[];
  canDrag: () => boolean;
  drop: (row: HTMLElement, from: number, to: number) => void;
  settled: () => void;
};

const m = vi.hoisted(() => ({
  notes: new Map<string, unknown>(),
  active: null as string | null,
  paint: new Map<string, number>(),
  metrics: null as {width: number; height: number; fontPx: number} | null,
  drag: null as unknown,
  dragging: false,
  cancelRowDrag: vi.fn(),
  row: 'order' as string | null,
  setEmbedRowEnabled: vi.fn(),
  showToast: vi.fn(),
}));

vi.mock('../src/state/notes-store', () => ({
  notes: m.notes,
  getActiveNoteId: () => m.active,
}));
vi.mock('../src/ui/embed-layer', () => ({
  readPaintOrder: () => m.paint,
  readRadiusMetrics: () => m.metrics,
}));
vi.mock('../src/ui/order-drag', () => ({
  listenForRowDrag: (_list: HTMLElement, hooks: unknown) => {
    m.drag = hooks;
  },
  isRowDragging: () => m.dragging,
  cancelRowDrag: m.cancelRowDrag,
}));
vi.mock('../src/ui/popover-tabs', () => ({
  getEmbedRow: () => m.row,
  setEmbedRowEnabled: m.setEmbedRowEnabled,
}));
vi.mock('../src/ui/toast', () => ({showToast: m.showToast}));

type Order = typeof import('../src/ui/embed-order');

const A = '1' as NoteId;
const B = '2' as NoteId;
const C = '3' as NoteId;

let order: Order;
let pane: HTMLElement;
let write: ReturnType<
  typeof vi.fn<
    (
      next: string,
      others: ReadonlyMap<NoteId, (t: string) => string>,
    ) => boolean
  >
>;

const note = (id: NoteId): FakeNote => m.notes.get(id) as FakeNote;
const drag = (): DragHooks => m.drag as DragHooks;
const rows = (): HTMLElement[] => [
  ...pane.querySelectorAll<HTMLElement>('.dmna-order-row'),
];
const rowIds = (): (string | undefined)[] => rows().map(r => r.dataset.noteId);
/** The same elements, not a redraw that looks alike. */
const sameRows = (a: HTMLElement[], b: HTMLElement[]): boolean =>
  a.length === b.length && a.every((el, i) => el === b[i]);
const rowOf = (id: NoteId): HTMLElement =>
  rows().find(r => r.dataset.noteId === id)!;
const list = (): HTMLElement =>
  pane.querySelector<HTMLElement>('.dmna-order-list')!;
const thumb = (id: NoteId): HTMLElement =>
  rowOf(id).querySelector<HTMLElement>('.dmna-order-thumb')!;
const moveBtn = (id: NoteId, step: 1 | -1): HTMLButtonElement =>
  rowOf(id).querySelector<HTMLButtonElement>(
    `.dmna-order-move[data-step="${step}"]`,
  )!;

function addNote(
  id: NoteId,
  text: string,
  rect: Partial<FakeNote['current']> = {},
): FakeNote {
  const note: FakeNote = {
    current: {x: 0, y: 0, w: 100, h: 100, text, ...rect},
    initialState: {x: 0, y: 0, w: 100, h: 100, text, ...rect},
    domElement: document.createElement('div'),
  };
  m.notes.set(id, note);
  return note;
}

beforeEach(async () => {
  document.body.innerHTML = '';
  m.notes.clear();
  m.active = A;
  m.paint = new Map();
  m.metrics = null;
  m.drag = null;
  m.dragging = false;
  m.cancelRowDrag.mockReset();
  m.row = 'order';
  m.setEmbedRowEnabled.mockReset();
  m.showToast.mockReset();
  vi.resetModules();
  order = await import('../src/ui/embed-order');
  pane = document.createElement('div');
  document.body.appendChild(pane);
  write = vi.fn(() => true);
  order.createOrderRow(pane, write);
});

afterEach(() => {
  order.clearOrderPick();
});

describe('a refresh while a row is lifted', () => {
  it('waits for the drop on the same note and row, then redraws', () => {
    addNote(A, 'a');
    addNote(B, 'b');
    order.refreshOrderRow(false);
    const before = rows();
    m.dragging = true;
    note(B).current.text = 'changed';
    order.refreshOrderRow(false);
    expect(sameRows(rows(), before)).toBe(true);
    expect(m.cancelRowDrag).not.toHaveBeenCalled();
    m.dragging = false;
    drag().settled();
    expect(sameRows(rows(), before)).toBe(false);
    expect(rowOf(B).textContent).toContain('changed');
  });

  it('a drop with no refresh waiting leaves the list as it is', () => {
    addNote(A, 'a');
    addNote(B, 'b');
    order.refreshOrderRow(false);
    const before = rows();
    drag().settled();
    expect(sameRows(rows(), before)).toBe(true);
  });

  it('drops the lifted row when another note is bound or the row closes', () => {
    addNote(A, 'a');
    addNote(B, 'b');
    m.dragging = true;
    order.refreshOrderRow(true);
    expect(m.cancelRowDrag).toHaveBeenCalledTimes(1);
    expect(rowIds()).toHaveLength(2);

    m.row = 'color';
    order.refreshOrderRow(false);
    expect(m.cancelRowDrag).toHaveBeenCalledTimes(2);
    expect(m.setEmbedRowEnabled).toHaveBeenLastCalledWith('order', true);
    // A refresh the closed row swallowed is not owed after the drop.
    m.dragging = false;
    m.row = 'order';
    const before = rows();
    drag().settled();
    expect(sameRows(rows(), before)).toBe(true);
  });

  it('a refresh after the deferred one pays it off', () => {
    addNote(A, 'a');
    addNote(B, 'b');
    order.refreshOrderRow(false);
    m.dragging = true;
    order.refreshOrderRow(false);
    m.dragging = false;
    order.refreshOrderRow(false);
    const drawn = rows();
    drag().settled();
    expect(sameRows(rows(), drawn)).toBe(true);
  });

  it('lets a row be dragged only for a live active note', () => {
    addNote(A, 'a');
    expect(drag().canDrag()).toBe(true);
    note(A).isDeleted = true;
    expect(drag().canDrag()).toBe(false);
    m.active = null;
    expect(drag().canDrag()).toBe(false);
  });
});

describe('the picked row', () => {
  it('loses its mark when its note no longer overlaps', () => {
    addNote(A, 'a');
    addNote(B, 'b');
    const c = addNote(C, 'c');
    order.refreshOrderRow(false);
    rowOf(C).click();
    expect(c.domElement!.classList.contains('is-order-pick')).toBe(true);
    c.current.x = 5000;
    order.refreshOrderRow(false);
    expect(rowIds()).toEqual(expect.not.arrayContaining([C]));
    expect(c.domElement!.classList.contains('is-order-pick')).toBe(false);
  });

  it('keeps its mark across a redraw while still listed', () => {
    addNote(A, 'a');
    const b = addNote(B, 'b');
    order.refreshOrderRow(false);
    rowOf(B).click();
    order.refreshOrderRow(false);
    expect(rowOf(B).classList.contains('is-picked')).toBe(true);
    expect(b.domElement!.classList.contains('is-order-pick')).toBe(true);
  });
});

describe('the layers', () => {
  it('puts a note the preview has not drawn yet on top of its level', () => {
    addNote(A, 'a');
    addNote(B, 'b');
    m.paint = new Map([[A, 0]]);
    order.refreshOrderRow(false);
    expect(rowIds()).toEqual([B, A]);
    m.paint = new Map([
      [A, 1],
      [B, 0],
    ]);
    order.refreshOrderRow(false);
    expect(rowIds()).toEqual([A, B]);
  });
});

describe('the picture', () => {
  const size = (id: NoteId) => [thumb(id).style.width, thumb(id).style.height];

  it('keeps the box proportions inside 34 × 26, no side under 10', () => {
    addNote(A, 'a', {w: 200, h: 100});
    addNote(B, '', {w: 100, h: 100});
    addNote(C, '', {w: 100, h: 2000});
    order.refreshOrderRow(false);
    expect(size(A)).toEqual(['34px', '17px']);
    expect(size(B)).toEqual(['26px', '26px']);
    expect(size(C)).toEqual(['10px', '26px']);
  });

  it('keeps a long thin box at least 10 px tall', () => {
    addNote(A, 'a', {w: 2000, h: 50});
    addNote(B, 'b', {w: 100, h: 50});
    order.refreshOrderRow(false);
    expect(size(A)).toEqual(['34px', '10px']);
  });

  it('draws the corners only when the box size can be read', () => {
    addNote(
      A,
      '<div class="note-box-attributes" style="border-radius: 50%; background-color: #ff0000"></div>x',
    );
    addNote(B, 'b');
    order.refreshOrderRow(false);
    expect(thumb(A).style.getPropertyValue('border-radius')).toBe('');
    expect(thumb(A).style.getPropertyValue('background-color')).not.toBe('');
    m.metrics = {width: 100, height: 100, fontPx: 16};
    order.refreshOrderRow(false);
    expect(thumb(A).style.getPropertyValue('border-radius')).not.toBe('');
    expect(thumb(B).style.getPropertyValue('border-radius')).toBe('');
  });

  it('shows "Aa" for a note with text, "Cover" for one without', () => {
    addNote(A, 'hello');
    addNote(B, '<div class="note-box-attributes"></div>');
    order.refreshOrderRow(false);
    expect(thumb(A).querySelector('.dmna-order-aa')).not.toBeNull();
    expect(thumb(B).querySelector('.dmna-order-aa')).toBeNull();
    expect(rowOf(B).textContent).toContain('Cover');
  });

  it('turns ▲ off on the top row and ▼ on the bottom one', () => {
    addNote(A, 'a');
    addNote(B, 'b');
    order.refreshOrderRow(false);
    const [top, bottom] = rowIds() as NoteId[];
    expect(moveBtn(top, -1).disabled).toBe(true);
    expect(moveBtn(top, 1).disabled).toBe(false);
    expect(moveBtn(bottom, -1).disabled).toBe(false);
    expect(moveBtn(bottom, 1).disabled).toBe(true);
  });
});

describe('moving', () => {
  function twoRows(): [NoteId, NoteId] {
    addNote(A, 'a');
    addNote(B, 'b');
    order.refreshOrderRow(false);
    return rowIds() as [NoteId, NoteId];
  }

  it('does nothing without a live active note', () => {
    const [, bottom] = twoRows();
    m.active = null;
    moveBtn(bottom, -1).click();
    m.active = A;
    note(A).isDeleted = true;
    moveBtn(bottom, -1).click();
    m.active = '9';
    moveBtn(bottom, -1).click();
    expect(write).not.toHaveBeenCalled();
    expect(m.showToast).not.toHaveBeenCalled();
  });

  it('a dropped row goes to its place', () => {
    // No note drawn yet: B, added last, is on top of the shared level.
    expect(twoRows()).toEqual([B, A]);
    drag().drop(rowOf(A), 1, 0);
    expect(write).toHaveBeenCalledTimes(1);
    const [next, others] = write.mock.calls[0];
    expect(readBoxSettings(next).level).toBe(1);
    expect(next.startsWith('a')).toBe(true);
    expect(others.size).toBe(0);
  });

  it('copes with the row gone once the write redrew the list', () => {
    const [, bottom] = twoRows();
    write.mockImplementation(() => {
      list().replaceChildren();
      return true;
    });
    expect(() => moveBtn(bottom, -1).click()).not.toThrow();
    expect(write).toHaveBeenCalledTimes(1);
  });

  describe('keeps the moved row in view', () => {
    function layout(
      id: NoteId,
      top: number,
      scrollTop: number,
      clientHeight = 100,
    ): void {
      const el = list();
      Object.defineProperty(el, 'scrollTop', {
        value: scrollTop,
        writable: true,
        configurable: true,
      });
      Object.defineProperty(el, 'clientHeight', {
        value: clientHeight,
        configurable: true,
      });
      const r = rowOf(id);
      Object.defineProperty(r, 'offsetTop', {value: top, configurable: true});
      Object.defineProperty(r, 'offsetHeight', {
        value: 52,
        configurable: true,
      });
    }

    it('scrolls up to a row above the view', () => {
      const [, bottom] = twoRows();
      layout(bottom, 10, 50);
      moveBtn(bottom, -1).click();
      expect(list().scrollTop).toBe(10);
    });

    it('scrolls down to a row below the view', () => {
      const [top] = twoRows();
      layout(top, 200, 0);
      moveBtn(top, 1).click();
      expect(list().scrollTop).toBe(152);
    });

    it('leaves the scroll alone for a row in view', () => {
      const [top] = twoRows();
      layout(top, 20, 0);
      moveBtn(top, 1).click();
      expect(list().scrollTop).toBe(0);
    });

    it('leaves it alone for a row that ends right at the bottom', () => {
      const [top] = twoRows();
      layout(top, 48, 0);
      moveBtn(top, 1).click();
      expect(list().scrollTop).toBe(0);
    });
  });
});
