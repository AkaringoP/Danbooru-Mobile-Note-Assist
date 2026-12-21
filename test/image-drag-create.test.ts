/**
 * Mouse drag-to-create on the image (`interactions/image-pointer`): the
 * ghost, the note it leaves, the press that is a tap, the gestures it
 * stays out of, and a tap that comes before the image's size is known.
 * vitest globals: describe/it/expect/beforeEach/vi.
 */
// @vitest-environment happy-dom

const img = vi.hoisted(() => ({
  el: null as HTMLImageElement | null,
  width: 2000,
  height: 2800,
  meta: null as Promise<unknown> | null,
}));

vi.mock('../src/utils/dom', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/utils/dom')>()),
  getImageElement: () => img.el,
}));
vi.mock('../src/state/image-state', () => ({
  getOriginalWidth: () => img.width,
  getOriginalHeight: () => img.height,
  getPostMetaPromise: () => img.meta,
}));
vi.mock('../src/ui/note-box', () => ({updateAllNoteBoxPositions: vi.fn()}));
vi.mock('../src/ui/popover', () => ({
  dismissActivePopover: vi.fn(),
  focusActiveNoteInput: vi.fn(),
  keepActivePopover: vi.fn(),
}));
vi.mock('../src/ui/toast', () => ({showToast: vi.fn()}));
vi.mock('../src/api/posts', () => ({
  fetchPostMeta: vi.fn(() => Promise.resolve({width: 2000, height: 2800})),
}));
vi.mock('../src/api/notes', () => ({
  fetchServerNotes: vi.fn(() => Promise.resolve([])),
}));

import {
  DRAG_THRESHOLD_PX,
  MIN_DRAG_CREATE_SIZE_DISPLAY,
  MSG_IMAGE_INFO_FAILED,
} from '../src/config';
import {bindImageHandlers} from '../src/interactions/image-pointer';
import {
  NotesStoreHooks,
  actionLog,
  areNotesLoading,
  getActiveNoteId,
  initNotesStore,
  notes,
  setActiveNote,
  setMode,
  setSelectionLocked,
} from '../src/state/notes-store';
import {asServerNoteId} from '../src/types';
import {hideNoteChooser, showNoteChooser} from '../src/ui/note-chooser';
import {focusActiveNoteInput, keepActivePopover} from '../src/ui/popover';
import {showToast} from '../src/ui/toast';

function hooks(): NotesStoreHooks {
  return {
    onActiveChanged: vi.fn(),
    onNoteRenderRequested: vi.fn(),
    onNoteVisualsChanged: vi.fn(),
    onNoteRemoved: vi.fn(),
    onModeChanged: vi.fn(),
    onViewChanged: vi.fn(),
    onToast: vi.fn(),
    onReopenMenuRequested: vi.fn(),
    hasPendingChanges: vi.fn(() => false),
    onTextUndo: vi.fn(),
    onNotesAdded: vi.fn(),
  };
}

type PointerInit = {
  pointerType?: string;
  button?: number;
  /** Released off the image: the click goes to a common ancestor. */
  offImage?: boolean;
};

function pointer(
  type: string,
  x: number,
  y: number,
  init: PointerInit = {},
): PointerEvent {
  const e = new PointerEvent(type, {
    clientX: x,
    clientY: y,
    pointerType: init.pointerType ?? 'mouse',
    button: init.button ?? 0,
    bubbles: true,
    cancelable: true,
  });
  (type === 'pointerdown' ? img.el! : document).dispatchEvent(e);
  // A left-button press and release on the image ends in a click there.
  if (type === 'pointerup' && e.pointerType === 'mouse' && e.button === 0) {
    (init.offImage ? document.body : img.el!).dispatchEvent(
      new MouseEvent('click', {clientX: x, clientY: y, bubbles: true}),
    );
  }
  return e;
}

const ghost = () => document.getElementById('dmna-drag-ghost');
const newNotes = () => [...notes.values()].filter(n => !n.isServerNote);
const nextFrame = () => new Promise(r => requestAnimationFrame(r));
const settle = () => new Promise(r => setTimeout(r, 0));

/** Press, move in steps and release, as a mouse does. */
function drag(from: [number, number], to: [number, number]): void {
  pointer('pointerdown', ...from);
  pointer('pointermove', from[0] + 1, from[1] + 1);
  pointer('pointermove', (from[0] + to[0]) / 2, (from[1] + to[1]) / 2);
  pointer('pointermove', ...to);
  pointer('pointerup', ...to);
}

beforeAll(() => {
  const el = document.createElement('img');
  // Shown at half size: 1 display px = 2 image px.
  el.getBoundingClientRect = () =>
    ({left: 0, top: 0, width: 1000, height: 1400}) as DOMRect;
  document.body.appendChild(el);
  img.el = el;
  bindImageHandlers();
});

beforeEach(async () => {
  vi.clearAllMocks();
  img.width = 2000;
  img.height = 2800;
  img.meta = null;
  setMode('idle');
  notes.clear();
  actionLog.clear();
  initNotesStore(hooks());
  setActiveNote(null);
  hideNoteChooser();
  setMode('active');
  await vi.waitFor(() => expect(areNotesLoading()).toBe(false));
});

describe('mouse drag-to-create', () => {
  it('draws a ghost that follows the mouse, then leaves a note there', async () => {
    pointer('pointerdown', 100, 200);
    expect(ghost()).toBeNull();
    pointer('pointermove', 300, 260);
    expect(ghost()!.style.cssText).toContain('left: 100px');
    expect(ghost()!.style.top).toBe('200px');
    expect(ghost()!.style.width).toBe('200px');
    expect(ghost()!.style.height).toBe('60px');
    pointer('pointerup', 300, 260);

    expect(ghost()).toBeNull();
    expect(newNotes().map(n => n.current)).toEqual([
      {x: 200, y: 400, w: 400, h: 120, text: ''},
    ]);
    const id = getActiveNoteId()!;
    expect(notes.get(id)!.isServerNote).toBe(false);
    await nextFrame();
    expect(focusActiveNoteInput).toHaveBeenCalledWith(id);
  });

  it('takes the press default, so Danbooru gets no mousedown', () => {
    const down = pointer('pointerdown', 100, 200);
    expect(down.defaultPrevented).toBe(true);
    pointer('pointerup', 100, 200);
  });

  it('draws toward the start from either side', () => {
    drag([300, 260], [100, 200]);
    expect(newNotes()[0].current).toMatchObject({
      x: 200,
      y: 400,
      w: 400,
      h: 120,
    });
  });

  it('stops at the image edge', () => {
    drag([900, 1300], [1500, 2000]);
    expect(newNotes()[0].current).toMatchObject({
      x: 1800,
      y: 2600,
      w: 200,
      h: 200,
    });
  });

  it('does not start a ghost for a wobble under the threshold', () => {
    pointer('pointerdown', 100, 200);
    pointer('pointermove', 100 + DRAG_THRESHOLD_PX - 1, 200);
    expect(ghost()).toBeNull();
    pointer('pointerup', 100 + DRAG_THRESHOLD_PX - 1, 200);
  });

  it('makes a press without a drag a tap: a default box at the release', async () => {
    pointer('pointerdown', 500, 700);
    pointer('pointerup', 500, 700);
    await settle();
    expect(newNotes()).toHaveLength(1);
    const box = newNotes()[0].current;
    // Centred on the release point, in image px.
    expect(box.x + box.w / 2).toBeCloseTo(1000);
    expect(box.y + box.h / 2).toBeCloseTo(1400);
    expect(box.w).toBe(box.h);
  });

  it('makes a drag too small to keep a default box too', async () => {
    const small = MIN_DRAG_CREATE_SIZE_DISPLAY - 4;
    drag([500, 700], [500 + small, 700 + 40]);
    await settle();
    expect(newNotes()).toHaveLength(1);
    expect(newNotes()[0].current.w).not.toBe(small * 2);
    expect(newNotes()[0].current.w).toBe(newNotes()[0].current.h);
  });

  it('swallows the click a drag ends in, once', async () => {
    drag([100, 200], [300, 260]);
    // Not read as a tap beside the new note, which would close it.
    expect(keepActivePopover).not.toHaveBeenCalled();
    img.el!.dispatchEvent(
      new MouseEvent('click', {clientX: 600, clientY: 900, bubbles: true}),
    );
    expect(keepActivePopover).toHaveBeenCalledTimes(1);
    await settle();
    expect(newNotes()).toHaveLength(1);
  });

  it('a drag released off the image leaves the next touch tap alone', async () => {
    pointer('pointerdown', 900, 1300);
    pointer('pointermove', 1100, 1500);
    pointer('pointerup', 1100, 1500, {offImage: true});
    expect(newNotes()).toHaveLength(1);
    setActiveNote(null);
    // A finger on a touch laptop: its tap must not be the click the
    // drag never got.
    pointer('pointerdown', 200, 300, {pointerType: 'touch'});
    pointer('pointerup', 200, 300, {pointerType: 'touch'});
    img.el!.dispatchEvent(
      new MouseEvent('click', {clientX: 200, clientY: 300, bubbles: true}),
    );
    await settle();
    expect(newNotes()).toHaveLength(2);
  });

  it('drops the drag on pointercancel: no ghost, no note', async () => {
    pointer('pointerdown', 100, 200);
    pointer('pointermove', 300, 260);
    expect(ghost()).not.toBeNull();
    pointer('pointercancel', 300, 260);
    expect(ghost()).toBeNull();
    // The drag is over: a later move draws nothing.
    pointer('pointermove', 400, 300);
    expect(ghost()).toBeNull();
    await settle();
    expect(newNotes()).toHaveLength(0);
  });

  it.each([
    ['touch', {pointerType: 'touch'}],
    ['a pen', {pointerType: 'pen'}],
    ['the right button', {button: 2}],
  ])('leaves %s alone', async (_, init) => {
    const down = pointer('pointerdown', 100, 200, init);
    pointer('pointermove', 300, 260, init);
    pointer('pointerup', 300, 260, init);
    await settle();
    expect(down.defaultPrevented).toBe(false);
    expect(ghost()).toBeNull();
    expect(newNotes()).toHaveLength(0);
  });

  it('does not start with a note open (the click closes it)', () => {
    drag([100, 200], [300, 260]);
    const first = getActiveNoteId();
    const down = pointer('pointerdown', 500, 700);
    expect(down.defaultPrevented).toBe(false);
    pointer('pointermove', 700, 800);
    expect(ghost()).toBeNull();
    pointer('pointerup', 700, 800);
    expect(keepActivePopover).toHaveBeenCalledTimes(1);
    expect(newNotes()).toHaveLength(1);
    expect(getActiveNoteId()).toBe(first);
  });

  it('does not start out of active mode', () => {
    setMode('idle');
    const down = pointer('pointerdown', 100, 200);
    pointer('pointermove', 300, 260);
    expect(down.defaultPrevented).toBe(false);
    expect(ghost()).toBeNull();
    pointer('pointerup', 300, 260);
  });

  it('does not start while a send holds the selection', () => {
    setSelectionLocked(true);
    try {
      const down = pointer('pointerdown', 100, 200);
      expect(down.defaultPrevented).toBe(false);
      pointer('pointerup', 100, 200);
    } finally {
      setSelectionLocked(false);
    }
    expect(newNotes()).toHaveLength(0);
  });

  it('does not start while the notes load', () => {
    setMode('idle');
    setMode('active');
    expect(areNotesLoading()).toBe(true);
    const down = pointer('pointerdown', 100, 200);
    expect(down.defaultPrevented).toBe(false);
    pointer('pointerup', 100, 200);
  });

  it('leaves the press to the click that closes the note chooser', () => {
    showNoteChooser([], {x: 0, y: 0, w: 10, h: 10}, 0);
    const down = pointer('pointerdown', 100, 200);
    expect(down.defaultPrevented).toBe(false);
    pointer('pointerup', 100, 200);
    expect(newNotes()).toHaveLength(0);
  });

  it('does not start before the image size is known', () => {
    img.width = 0;
    const down = pointer('pointerdown', 100, 200);
    expect(down.defaultPrevented).toBe(false);
    pointer('pointerup', 100, 200);
  });
});

describe('a tap before the image size is known', () => {
  const tap = (x: number, y: number) =>
    img.el!.dispatchEvent(
      new MouseEvent('click', {clientX: x, clientY: y, bubbles: true}),
    );

  it('waits for the size and then makes the box', async () => {
    img.width = 0;
    let resolve!: () => void;
    img.meta = new Promise<void>(r => (resolve = r));
    tap(500, 700);
    await settle();
    expect(newNotes()).toHaveLength(0);
    img.width = 2000;
    resolve();
    await settle();
    expect(newNotes()).toHaveLength(1);
  });

  it('says so when the size could not be loaded', async () => {
    img.width = 0;
    const err = new Error('down');
    img.meta = Promise.reject(err);
    img.meta.catch(() => {});
    tap(500, 700);
    await settle();
    expect(showToast).toHaveBeenCalledWith(MSG_IMAGE_INFO_FAILED, 'error', err);
    expect(newNotes()).toHaveLength(0);
  });

  it('makes nothing if the user left active mode while it waited', async () => {
    img.width = 0;
    let resolve!: () => void;
    img.meta = new Promise<void>(r => (resolve = r));
    tap(500, 700);
    setMode('idle');
    img.width = 2000;
    resolve();
    await settle();
    expect(newNotes()).toHaveLength(0);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('makes nothing if a note was opened while it waited', async () => {
    const id = asServerNoteId('5');
    notes.set(id, {
      current: {x: 0, y: 0, w: 40, h: 40, text: 'a'},
      initialState: {x: 0, y: 0, w: 40, h: 40, text: 'a'},
      confirmedState: {x: 0, y: 0, w: 40, h: 40, text: 'a'},
      isDeleted: false,
      isServerNote: true,
      everConfirmed: false,
      domElement: document.createElement('div'),
    });
    img.width = 0;
    let resolve!: () => void;
    img.meta = new Promise<void>(r => (resolve = r));
    tap(500, 700);
    setActiveNote(id);
    img.width = 2000;
    resolve();
    await settle();
    expect(newNotes()).toHaveLength(0);
  });

  it('says to refresh when no size is on its way', async () => {
    img.width = 0;
    tap(500, 700);
    await settle();
    expect(showToast).toHaveBeenCalledWith(
      expect.stringContaining('refresh the page'),
      'error',
    );
    expect(newNotes()).toHaveLength(0);
  });
});

describe('the capture blocker', () => {
  it("keeps Danbooru's mousedown off the image only in active mode", () => {
    const seen = vi.fn();
    document.body.addEventListener('mousedown', seen);
    try {
      img.el!.dispatchEvent(new MouseEvent('mousedown', {bubbles: true}));
      expect(seen).not.toHaveBeenCalled();
      setMode('idle');
      img.el!.dispatchEvent(new MouseEvent('mousedown', {bubbles: true}));
      expect(seen).toHaveBeenCalledTimes(1);
    } finally {
      document.body.removeEventListener('mousedown', seen);
    }
  });
});

describe('the image hidden, or a send starting, in the middle', () => {
  const tap = (x: number, y: number) =>
    img.el!.dispatchEvent(
      new MouseEvent('click', {clientX: x, clientY: y, bubbles: true}),
    );
  /** The image laid out at no size (hidden, or the sample being swapped). */
  function hideImage(): () => void {
    const shown = img.el!.getBoundingClientRect;
    img.el!.getBoundingClientRect = () =>
      ({left: 0, top: 0, width: 0, height: 0}) as DOMRect;
    return () => {
      img.el!.getBoundingClientRect = shown;
    };
  }

  it('a tap on a hidden image says so and makes nothing', async () => {
    const show = hideImage();
    try {
      tap(500, 700);
      await settle();
    } finally {
      show();
    }
    expect(showToast).toHaveBeenCalledWith('⚠️ Image not on screen', 'warning');
    expect(newNotes()).toHaveLength(0);
  });

  it('a mouse press on a hidden image starts no drag', () => {
    const show = hideImage();
    try {
      const down = pointer('pointerdown', 100, 200);
      expect(down.defaultPrevented).toBe(false);
      pointer('pointermove', 300, 260);
      expect(ghost()).toBeNull();
    } finally {
      show();
    }
  });

  it('a send that starts while a tap waits for the size makes nothing', async () => {
    img.width = 0;
    let resolve!: () => void;
    img.meta = new Promise<void>(r => (resolve = r));
    tap(500, 700);
    setSelectionLocked(true);
    try {
      img.width = 2000;
      resolve();
      await settle();
      await nextFrame();
    } finally {
      setSelectionLocked(false);
    }
    expect(newNotes()).toHaveLength(0);
    expect(focusActiveNoteInput).not.toHaveBeenCalled();
  });

  it('a send that starts mid-drag: the release makes nothing', async () => {
    pointer('pointerdown', 100, 200);
    pointer('pointermove', 300, 260);
    setSelectionLocked(true);
    try {
      pointer('pointerup', 300, 260);
      await nextFrame();
    } finally {
      setSelectionLocked(false);
    }
    expect(ghost()).toBeNull();
    expect(newNotes()).toHaveLength(0);
    expect(focusActiveNoteInput).not.toHaveBeenCalled();
  });
});
