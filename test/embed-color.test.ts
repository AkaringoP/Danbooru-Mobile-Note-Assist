/**
 * Unit tests for src/ui/embed-color.ts — the Embed popover's Box ›
 * Color row (v6.0 Task 6.16), driven through the popover it lives in.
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
  imagePxPerNoteEm: vi.fn(() => 1),
  setPreviewFeather: vi.fn(),
}));
vi.mock('../src/api/image-pixels', () => ({
  loadCorsImage: vi.fn(),
  corsImageFailed: vi.fn(() => false),
  readCoverPixels: vi.fn(),
}));
vi.mock('../src/ui/toast', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/ui/toast')>()),
  showToast: vi.fn(),
}));

import {COLOR_SWATCH_MAX} from '../src/config';
import {
  corsImageFailed,
  loadCorsImage,
  readCoverPixels,
} from '../src/api/image-pixels';
import {setPostMeta} from '../src/state/image-state';
import {
  NotesStoreHooks,
  initNotesStore,
  notes,
  popoverUndo,
  setActiveNote,
} from '../src/state/notes-store';
import {setView} from '../src/state/post-embed';
import {NoteId, NoteState, asServerNoteId} from '../src/types';
import {isPickingColor} from '../src/ui/embed-color';
import {flushPreviewRequest} from '../src/ui/embed-preview';
import {
  applyTextUndoSnapshot,
  createPopover,
  hidePopover,
  showPopover,
  updatePopoverForActiveNote,
} from '../src/ui/popover';
import {selectEmbedRow} from '../src/ui/popover-tabs';
import {showToast} from '../src/ui/toast';

const A = asServerNoteId('1');
const COVER = (color: string) =>
  `<div class="note-box-attributes" style="background-color: ${color}"></div>`;

const root = () => document.getElementById('dmna-popover')!;
const textarea = () =>
  document.getElementById('dmna-popover-input') as HTMLTextAreaElement;
const hex = () =>
  root().querySelector<HTMLInputElement>('.dmna-box-color-hex')!;
const chip = () => root().querySelector<HTMLElement>('.dmna-box-color-chip')!;
const swatches = () => [
  ...root().querySelectorAll<HTMLButtonElement>('.dmna-box-swatch'),
];
const swatchColors = () => swatches().map(b => b.dataset.color ?? 'default');
const current = () =>
  swatches()
    .filter(b => b.classList.contains('is-current'))
    .map(b => b.dataset.color ?? 'default');
const swatch = (color: string | null) =>
  swatches().find(b =>
    color === null
      ? b.classList.contains('dmna-box-swatch-default')
      : b.dataset.color === color,
  )!;

function addNote(
  id: NoteId,
  text: string,
  rect: Partial<NoteState> = {},
  isDeleted = false,
): void {
  const s: NoteState = {x: 0, y: 0, w: 100, h: 100, text, ...rect};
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

function typeHex(value: string): void {
  hex().value = value;
  hex().dispatchEvent(new Event('input', {bubbles: true}));
}

function pressEnter(isComposing = false): void {
  hex().dispatchEvent(
    new KeyboardEvent('keydown', {key: 'Enter', isComposing, bubbles: true}),
  );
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
  selectEmbedRow('color');
  vi.mocked(flushPreviewRequest).mockClear();
});

afterEach(() => {
  hidePopover();
  setActiveNote(null);
  setView('note');
});

describe('showing the color', () => {
  it('a hex color is shown as it is, and its swatch is marked', () => {
    addNote(A, `Hi${COVER('#ffffff')}`);
    open();
    expect(hex().value).toBe('#ffffff');
    expect(chip().style.backgroundColor).toBe('#ffffff');
    expect(current()).toEqual(['#ffffff']);
  });

  it('a color name or rgb() is shown as hex', () => {
    addNote(A, `Hi${COVER('white')}`);
    open();
    expect(hex().value).toBe('#ffffff');
    expect(current()).toEqual(['#ffffff']);

    addNote(asServerNoteId('2'), `Hi${COVER('rgb(1, 2, 3)')}`);
    open(asServerNoteId('2'));
    expect(hex().value).toBe('#010203');
  });

  it('no color: an empty field, the default chip and swatch', () => {
    addNote(A, 'Hi');
    open();
    expect(hex().value).toBe('');
    expect(hex().placeholder).toBe('Default');
    expect(chip().classList.contains('is-default')).toBe(true);
    expect(current()).toEqual(['default']);
  });

  it('a translucent background counts as none, as Danbooru draws it', () => {
    addNote(A, `Hi${COVER('rgba(0, 0, 0, 0.5)')}`);
    open();
    expect(current()).toEqual(['default']);
  });
});

describe('the swatches', () => {
  it('white, black, then the other notes’ colors by use, then the default', () => {
    addNote(A, 'Hi', {x: 900, y: 900});
    addNote(asServerNoteId('2'), `x${COVER('#aaaaaa')}`);
    addNote(asServerNoteId('3'), `x${COVER('#bbbbbb')}`);
    addNote(asServerNoteId('4'), `x${COVER('#BBBBBB')}`);
    addNote(asServerNoteId('5'), `x${COVER('white')}`);
    addNote(asServerNoteId('6'), `x${COVER('#cccccc')}`, {}, true);
    open();
    expect(swatchColors()).toEqual([
      '#ffffff',
      '#000000',
      '#bbbbbb',
      '#aaaaaa',
      'default',
    ]);
  });

  it('the cover under the note comes first, the smallest that holds its center', () => {
    addNote(A, 'Hi', {x: 40, y: 40, w: 20, h: 20});
    addNote(asServerNoteId('2'), `x${COVER('#aaaaaa')}`, {w: 400, h: 400});
    addNote(asServerNoteId('3'), `x${COVER('#bbbbbb')}`, {w: 200, h: 200});
    addNote(asServerNoteId('4'), `x${COVER('#cccccc')}`, {x: 60, w: 10, h: 10});
    open();
    expect(swatchColors()[0]).toBe('#bbbbbb');
    expect(swatch('#bbbbbb').classList.contains('is-under')).toBe(true);
    expect(swatchColors().filter(c => c === '#bbbbbb')).toHaveLength(1);
  });

  it('a white cover underneath is not shown twice', () => {
    addNote(A, 'Hi', {x: 40, y: 40, w: 20, h: 20});
    addNote(asServerNoteId('2'), `x${COVER('white')}`, {w: 200, h: 200});
    open();
    expect(swatchColors()).toEqual(['#ffffff', '#000000', 'default']);
  });

  it(`shows at most ${COLOR_SWATCH_MAX} besides the default`, () => {
    addNote(A, 'Hi', {x: 900, y: 900});
    for (let i = 0; i < 20; i++) {
      const c = `#00${(i + 16).toString(16)}00`;
      addNote(asServerNoteId(String(10 + i)), `x${COVER(c)}`);
    }
    open();
    expect(swatches()).toHaveLength(COLOR_SWATCH_MAX + 1);
    // The seventh, the last one shown before the strip scrolls (v6.3).
    expect(swatchColors()[6]).toBe('default');
    expect(swatchColors().slice(0, 6)).toEqual([
      '#ffffff',
      '#000000',
      '#001000',
      '#001100',
      '#001200',
      '#001300',
    ]);
  });

  it('are made again for the next note', () => {
    addNote(A, `Hi${COVER('#aaaaaa')}`, {x: 900, y: 900});
    addNote(asServerNoteId('2'), `x${COVER('#bbbbbb')}`, {x: 900, y: 900});
    open();
    expect(swatchColors()).toContain('#bbbbbb');
    expect(swatchColors()).not.toContain('#aaaaaa');
    open(asServerNoteId('2'));
    expect(swatchColors()).toContain('#aaaaaa');
    expect(swatchColors()).not.toContain('#bbbbbb');
  });
});

describe('choosing a color', () => {
  beforeEach(() => {
    addNote(A, `Hi${COVER('#ffffff')}`);
    open();
  });

  it('a swatch rewrites the attribute element, as one ↶ step', () => {
    swatch('#000000').click();
    expect(textarea().value).toBe(`Hi${COVER('#000000')}`);
    expect(notes.get(A)!.current.text).toBe(`Hi${COVER('#000000')}`);
    expect(current()).toEqual(['#000000']);
    expect(hex().value).toBe('#000000');

    popoverUndo(A);
    expect(notes.get(A)!.current.text).toBe(`Hi${COVER('#ffffff')}`);
    expect(current()).toEqual(['#ffffff']);
  });

  it('does not ask for the preview at once: the image shows it without the server', () => {
    swatch('#000000').click();
    expect(flushPreviewRequest).not.toHaveBeenCalled();
  });

  it('the default takes the declaration out', () => {
    swatch(null).click();
    expect(textarea().value).toBe('Hi');
    expect(current()).toEqual(['default']);
  });

  it('the color the note has, however written, changes nothing', () => {
    addNote(asServerNoteId('2'), `Hi${COVER('White')}`);
    open(asServerNoteId('2'));
    swatch('#ffffff').click();
    expect(textarea().value).toBe(`Hi${COVER('White')}`);
    popoverUndo(asServerNoteId('2'));
    // Nothing was pushed: the undo has nothing to take back.
    expect(textarea().value).toBe(`Hi${COVER('White')}`);
  });

  it('keeps the textarea’s selection', () => {
    textarea().setSelectionRange(0, 2);
    swatch('#000000').click();
    expect([textarea().selectionStart, textarea().selectionEnd]).toEqual([
      0, 2,
    ]);
  });

  it('a note without the element gets one', () => {
    addNote(asServerNoteId('2'), 'Plain');
    open(asServerNoteId('2'));
    swatch('#000000').click();
    expect(textarea().value).toBe(`Plain${COVER('#000000')}`);
  });
});

describe('choosing a color, odd cases', () => {
  it('a swatch after the note was closed or deleted under the row writes nothing', () => {
    addNote(A, `Hi${COVER('#ffffff')}`);
    open();
    setActiveNote(null);
    swatch('#000000').click();
    expect(notes.get(A)!.current.text).toBe(`Hi${COVER('#ffffff')}`);

    open();
    notes.get(A)!.isDeleted = true;
    swatch('#000000').click();
    expect(notes.get(A)!.current.text).toBe(`Hi${COVER('#ffffff')}`);
  });

  it('the default swatch is off on a gradient: its first color stays', () => {
    addNote(A, `Hi${COVER('#ffffff')}`);
    open();
    root().querySelector<HTMLButtonElement>('.dmna-gradient-toggle')!.click();
    const withGradient = textarea().value;
    expect(withGradient).toContain('linear-gradient');
    expect(swatch(null).disabled).toBe(true);
    swatch(null).click();
    expect(textarea().value).toBe(withGradient);
  });

  it('a swatch tapped while the HEX field has the focus takes it away', () => {
    addNote(A, `Hi${COVER('#ffffff')}`);
    open();
    hex().focus();
    expect(document.activeElement).toBe(hex());
    swatch('#000000').click();
    expect(document.activeElement).not.toBe(hex());
    expect(textarea().value).toBe(`Hi${COVER('#000000')}`);
  });
});

describe('the HEX field', () => {
  beforeEach(() => {
    addNote(A, `Hi${COVER('#ffffff')}`);
    open();
  });

  it('applies six digits on Enter, # optional, written in lower case', () => {
    typeHex('FABDFE');
    pressEnter();
    expect(textarea().value).toBe(`Hi${COVER('#fabdfe')}`);
    expect(hex().value).toBe('#fabdfe');
  });

  it('applies when it loses the focus', () => {
    hex().focus();
    typeHex('#123456');
    hex().blur();
    expect(textarea().value).toBe(`Hi${COVER('#123456')}`);
  });

  it('only the chip follows the typing', () => {
    typeHex('#123456');
    expect(chip().style.backgroundColor).toBe('#123456');
    expect(textarea().value).toBe(`Hi${COVER('#ffffff')}`);
  });

  it('marks what is not a color and puts the note’s color back', () => {
    typeHex('#12');
    expect(hex().classList.contains('is-invalid')).toBe(true);
    pressEnter();
    expect(hex().value).toBe('#ffffff');
    expect(hex().classList.contains('is-invalid')).toBe(false);
    expect(textarea().value).toBe(`Hi${COVER('#ffffff')}`);
  });

  it('refuses the 3-digit and alpha forms (D14)', () => {
    for (const v of ['#fff', '#ffffff80']) {
      typeHex(v);
      pressEnter();
      expect(textarea().value).toBe(`Hi${COVER('#ffffff')}`);
    }
  });

  it('ignores Enter while an IME composes', () => {
    typeHex('#123456');
    pressEnter(true);
    expect(textarea().value).toBe(`Hi${COVER('#ffffff')}`);
  });

  it('applies what it holds when another row is opened', () => {
    hex().focus();
    typeHex('#123456');
    selectEmbedRow('corners');
    expect(textarea().value).toBe(`Hi${COVER('#123456')}`);
    expect(document.activeElement).not.toBe(hex());
  });
});

describe('a deleted note', () => {
  it('has the row turned off', () => {
    addNote(A, `Hi${COVER('#ffffff')}`);
    open();
    notes.get(A)!.isDeleted = true;
    updatePopoverForActiveNote();
    expect(hex().disabled).toBe(true);
    expect(swatches().every(b => b.disabled)).toBe(true);

    notes.get(A)!.isDeleted = false;
    updatePopoverForActiveNote();
    expect(hex().disabled).toBe(false);
  });
});

describe('the eyedropper: a tap on the image (v6.0.1, Task 7.1)', () => {
  const SRC = 'https://cdn.donmai.us/sample/ab/cd/sample-abcd.jpg';
  const eyedrop = () =>
    root().querySelector<HTMLButtonElement>('.dmna-box-eyedrop')!;
  const layer = () => document.getElementById('dmna-eyedrop-layer');
  const originalOn = () =>
    document.getElementById('dmna-popover-orig')!.getAttribute('aria-pressed');
  const image = {} as HTMLImageElement;
  /** 6 × 6 pixels of one color. */
  const pixels = (rgb: [number, number, number]) => {
    const data = new Uint8ClampedArray(6 * 6 * 4);
    for (let k = 0; k < 36; k++) {
      data.set([...rgb, 255], k * 4);
    }
    return {data, width: 6, height: 6};
  };
  /** Waits for the image load the tap awaits. */
  const settle = async () => {
    await Promise.resolve();
    await Promise.resolve();
  };
  /** The post (1000 × 750) is shown 500 × 375 at the page's top left. */
  const tap = async (x: number, y: number) => {
    layer()!.dispatchEvent(
      new MouseEvent('click', {clientX: x, clientY: y, bubbles: true}),
    );
    await settle();
  };

  beforeEach(() => {
    document.querySelector('.note-container')?.remove();
    const container = document.createElement('section');
    container.className = 'note-container';
    const img = document.createElement('img');
    img.id = 'image';
    img.src = SRC;
    img.getBoundingClientRect = () => new DOMRect(0, 0, 500, 375);
    container.appendChild(img);
    document.body.appendChild(container);
    setPostMeta(1000, 750);
    vi.mocked(loadCorsImage).mockReset().mockResolvedValue(image);
    vi.mocked(corsImageFailed).mockReset().mockReturnValue(false);
    vi.mocked(readCoverPixels)
      .mockReset()
      .mockReturnValue(pixels([0xfa, 0xf0, 0xe6]));
    vi.mocked(showToast).mockClear();
  });

  afterEach(() => {
    document.querySelector('.note-container')?.remove();
  });

  it('sits right of the HEX field', () => {
    addNote(A, 'Hi');
    open();
    const line = root().querySelector('.dmna-box-color-line')!;
    expect([...line.children].map(c => c.classList[0])).toEqual([
      'dmna-box-color-chip',
      'dmna-box-color-hex',
      'dmna-box-eyedrop',
    ]);
    expect(eyedrop().disabled).toBe(false);
  });

  it('a press waits for a tap: the layer, the original view, a toast', () => {
    addNote(A, 'Hi');
    open();
    eyedrop().click();
    expect(layer()?.parentElement?.className).toBe('note-container');
    expect(eyedrop().classList.contains('is-on')).toBe(true);
    expect(eyedrop().getAttribute('aria-pressed')).toBe('true');
    expect(originalOn()).toBe('true');
    expect(showToast).toHaveBeenCalledWith(
      'Tap a spot to pick its color — note hidden',
      'info',
    );
    expect(loadCorsImage).toHaveBeenCalledWith(SRC);
    expect(textarea().value).toBe('Hi');
  });

  it('the tap reads a small circle there and sets the color as one ↶ step', async () => {
    addNote(A, `Hi${COVER('#ffffff')}`);
    open();
    eyedrop().click();
    await tap(100, 50);
    // (100, 50) on screen is (200, 100) in the post; 3 screen px are 6.
    expect(readCoverPixels).toHaveBeenCalledWith(
      image,
      {x: 194, y: 94, w: 12, h: 12, angle: 0},
      1000,
      750,
    );
    expect(textarea().value).toBe(`Hi${COVER('#faf0e6')}`);
    expect(hex().value).toBe('#faf0e6');
    expect(flushPreviewRequest).not.toHaveBeenCalled();
    // One tap: the wait is over, the note is drawn again.
    expect(layer()).toBeNull();
    expect(eyedrop().classList.contains('is-on')).toBe(false);
    expect(originalOn()).toBe('false');

    popoverUndo(A);
    expect(textarea().value).toBe(`Hi${COVER('#ffffff')}`);
  });

  it('a tap beside the image keeps waiting', async () => {
    addNote(A, 'Hi');
    open();
    eyedrop().click();
    await tap(600, 50);
    expect(readCoverPixels).not.toHaveBeenCalled();
    expect(layer()).not.toBeNull();
  });

  it('a second press, another row or closing ends the wait without a write', () => {
    addNote(A, 'Hi');
    open();
    eyedrop().click();
    eyedrop().click();
    expect(layer()).toBeNull();
    expect(originalOn()).toBe('false');

    eyedrop().click();
    selectEmbedRow('corners');
    updatePopoverForActiveNote();
    expect(layer()).toBeNull();
    selectEmbedRow('color');

    open();
    eyedrop().click();
    hidePopover();
    expect(layer()).toBeNull();
    expect(textarea().value).toBe('Hi');
  });

  it('keeps the original view on when it was on before the press', async () => {
    addNote(A, 'Hi');
    open();
    document.getElementById('dmna-popover-orig')!.click();
    expect(originalOn()).toBe('true');
    eyedrop().click();
    await tap(100, 50);
    expect(originalOn()).toBe('true');
  });

  it('without the image the wait ends and only the eyedropper goes off', async () => {
    addNote(A, 'Hi');
    open();
    vi.mocked(loadCorsImage).mockResolvedValue(null);
    eyedrop().click();
    vi.mocked(corsImageFailed).mockImplementation(src => src === SRC);
    await settle();
    expect(layer()).toBeNull();
    expect(textarea().value).toBe('Hi');
    expect(showToast).toHaveBeenCalledWith(
      expect.stringMatching(/^⚠️ Couldn't read the image/),
      'warning',
    );
    expect(eyedrop().disabled).toBe(true);
    expect(hex().disabled).toBe(false);
    expect(swatches().every(b => !b.disabled)).toBe(true);
  });

  it('is off with no image to read (a video post)', () => {
    document.getElementById('image')!.remove();
    const video = document.createElement('video');
    video.id = 'image';
    document.body.appendChild(video);
    addNote(A, 'Hi');
    open();
    expect(eyedrop().disabled).toBe(true);
    video.remove();
  });

  it('drops the reading when another note is chosen while the image loads', async () => {
    const B = asServerNoteId('2');
    addNote(A, 'Hi');
    addNote(B, 'Yo');
    open();
    eyedrop().click();
    let finish: (img: HTMLImageElement) => void = () => {};
    vi.mocked(loadCorsImage).mockReturnValue(
      new Promise(resolve => (finish = resolve)),
    );
    await tap(100, 50);
    expect(eyedrop().classList.contains('is-busy')).toBe(true);
    setActiveNote(B);
    finish(image);
    await settle();
    expect(notes.get(A)!.current.text).toBe('Hi');
    expect(notes.get(B)!.current.text).toBe('Yo');
    expect(readCoverPixels).not.toHaveBeenCalled();
    expect(eyedrop().classList.contains('is-busy')).toBe(false);
  });

  it('half-typed hex gives way to the reading: one ↶ step', async () => {
    addNote(A, `Hi${COVER('#ffffff')}`);
    open();
    hex().focus();
    typeHex('#12');
    eyedrop().click();
    await tap(100, 50);
    expect(textarea().value).toBe(`Hi${COVER('#faf0e6')}`);
    popoverUndo(A);
    expect(textarea().value).toBe(`Hi${COVER('#ffffff')}`);
  });

  it('is off on a deleted note', () => {
    addNote(A, 'Hi', {}, true);
    open();
    expect(eyedrop().disabled).toBe(true);
  });
  it('keeps the circle on the image near its edge', async () => {
    addNote(A, 'Hi');
    open();
    eyedrop().click();
    await tap(1, 374);
    expect(readCoverPixels).toHaveBeenCalledWith(
      image,
      {x: 0, y: 738, w: 12, h: 12, angle: 0},
      1000,
      750,
    );
  });

  it('a press whose wait cannot start leaves the row as it was', () => {
    document.querySelector('.note-container')!.remove();
    const img = document.createElement('img');
    img.id = 'image';
    img.src = SRC;
    document.body.appendChild(img);
    addNote(A, 'Hi');
    open();
    eyedrop().click();
    expect(isPickingColor()).toBe(false);
    expect(eyedrop().classList.contains('is-on')).toBe(false);
    expect(layer()).toBeNull();
    img.remove();
  });

  it('a press after the note was closed under the row starts no wait', () => {
    addNote(A, 'Hi');
    open();
    setActiveNote(null);
    eyedrop().click();
    expect(layer()).toBeNull();
    expect(isPickingColor()).toBe(false);
  });

  it('a clear spot read for a note deleted meanwhile writes nothing', async () => {
    addNote(A, `Hi${COVER('#ffffff')}`);
    open();
    eyedrop().click();
    let finish: (img: HTMLImageElement) => void = () => {};
    vi.mocked(loadCorsImage).mockReturnValue(
      new Promise(resolve => (finish = resolve)),
    );
    const data = new Uint8ClampedArray(6 * 6 * 4);
    vi.mocked(readCoverPixels).mockReturnValue({data, width: 6, height: 6});
    await tap(100, 50);
    notes.get(A)!.isDeleted = true;
    finish(image);
    await settle();
    expect(notes.get(A)!.current.text).toBe(`Hi${COVER('#ffffff')}`);
  });

  describe('a clear spot: the page background (v6.5, Task 7.23)', () => {
    const PAGE = 'var(--body-background-color)';
    const THEMED = (inner: string) =>
      `<div style="color: var(--text-color)">${inner}</div>`;
    /** 6 × 6 pixels with `clear` of them (from the top) see-through. */
    const clearPixels = (clear = 36) => {
      const data = new Uint8ClampedArray(6 * 6 * 4);
      for (let k = 0; k < 36; k++) {
        data.set([10, 20, 30, k < clear ? 0 : 255], k * 4);
      }
      return {data, width: 6, height: 6};
    };
    const edgeSlider = () =>
      root().querySelector<HTMLInputElement>('.dmna-edge-slider')!;
    const edgeNote = () =>
      root().querySelector<HTMLElement>('.dmna-edge-note')!;
    const gradientToggle = () =>
      root().querySelector<HTMLButtonElement>('.dmna-gradient-toggle')!;

    it('gives the box the page background and the text its color, one ↶ step', async () => {
      addNote(A, `Hi${COVER('#ffffff')}`);
      open();
      vi.mocked(readCoverPixels).mockReturnValue(clearPixels());
      eyedrop().click();
      await tap(100, 50);
      expect(textarea().value).toBe(`${THEMED('Hi')}${COVER(PAGE)}`);
      expect(hex().value).toBe('page');
      expect(chip().classList.contains('is-page')).toBe(true);
      expect(chip().style.getPropertyValue('background-color')).toBe(PAGE);
      expect(current()).toEqual([]);
      expect(showToast).toHaveBeenLastCalledWith(
        'Clear spot — page background, Edge & Gradient off',
        'info',
      );
      expect(edgeSlider().disabled).toBe(true);
      expect(edgeNote().textContent).toBe('page background');
      expect(gradientToggle().disabled).toBe(true);

      popoverUndo(A);
      expect(textarea().value).toBe(`Hi${COVER('#ffffff')}`);
      expect(hex().value).toBe('#ffffff');
      expect(edgeSlider().disabled).toBe(false);
      expect(gradientToggle().disabled).toBe(false);
    });

    it('a box already on the page background: nothing written, the toast still says so', async () => {
      addNote(A, `${THEMED('Hi')}${COVER(PAGE)}`);
      open();
      vi.mocked(readCoverPixels).mockReturnValue(clearPixels());
      eyedrop().click();
      await tap(100, 50);
      expect(textarea().value).toBe(`${THEMED('Hi')}${COVER(PAGE)}`);
      expect(showToast).toHaveBeenLastCalledWith(
        'Clear spot — page background, Edge & Gradient off',
        'info',
      );
    });

    it('a spot half see-through or less keeps its color', async () => {
      addNote(A, `Hi${COVER('#ffffff')}`);
      open();
      // The circle's pixels: the top half of the area is see-through.
      vi.mocked(readCoverPixels).mockReturnValue(clearPixels(18));
      eyedrop().click();
      await tap(100, 50);
      expect(textarea().value).toBe(`Hi${COVER('#0a141e')}`);
    });

    it('a cover with no text gets an empty div for its text, where the caret goes', async () => {
      addNote(A, COVER('#ffffff'));
      open();
      vi.mocked(readCoverPixels).mockReturnValue(clearPixels());
      eyedrop().click();
      await tap(100, 50);
      const open_ = '<div style="color: var(--text-color)">';
      expect(textarea().value).toBe(`${open_}</div>${COVER(PAGE)}`);
      textarea().setSelectionRange(
        textarea().value.length,
        textarea().value.length,
      );
      textarea().dispatchEvent(new MouseEvent('click', {bubbles: true}));
      expect(textarea().selectionStart).toBe(open_.length);
    });

    it('takes the soft edge and the gradient out', async () => {
      const edged = `Hi${COVER('#ffffff')}<div style="position: absolute; inset: 0; z-index: -1; box-shadow: 0 0 0.2em 0.1em #ffffff"></div>`;
      addNote(A, edged);
      open();
      vi.mocked(readCoverPixels).mockReturnValue(clearPixels());
      eyedrop().click();
      await tap(100, 50);
      expect(textarea().value).toBe(`${THEMED('Hi')}${COVER(PAGE)}`);

      setActiveNote(null);
      addNote(A, `Hi${COVER('#ffffff')}`);
      open();
      gradientToggle().click();
      expect(textarea().value).toContain('linear-gradient');
      eyedrop().click();
      await tap(100, 50);
      expect(textarea().value).toBe(`${THEMED('Hi')}${COVER(PAGE)}`);
    });

    it('a swatch or a typed color leaves it, the text color going too', () => {
      addNote(A, `${THEMED('Hi')}${COVER(PAGE)}`);
      open();
      swatch('#000000').click();
      expect(textarea().value).toBe(`Hi${COVER('#000000')}`);
      popoverUndo(A);
      expect(textarea().value).toBe(`${THEMED('Hi')}${COVER(PAGE)}`);

      typeHex('#123456');
      pressEnter();
      expect(textarea().value).toBe(`Hi${COVER('#123456')}`);
      popoverUndo(A);
      swatch(null).click();
      expect(textarea().value).toBe('Hi');
    });

    it('a text color of the note’s own stays when it leaves', () => {
      const own = `<div style="color: red">Hi</div>${COVER(PAGE)}`;
      addNote(A, own);
      open();
      swatch('#000000').click();
      expect(textarea().value).toBe(
        `<div style="color: red">Hi</div>${COVER('#000000')}`,
      );
    });

    it('a note written so by someone else shows the same', () => {
      addNote(A, `Hi${COVER('VAR( --body-background-color )')}`);
      open();
      expect(hex().value).toBe('page');
      expect(edgeSlider().disabled).toBe(true);
      expect(gradientToggle().disabled).toBe(true);
    });

    it('a gradient written another way is left, with a warning', async () => {
      const custom = `Hi${COVER('#ffffff')}<div style="position: absolute; inset: -1px; z-index: -1; background-image: conic-gradient(red, blue)"></div>`;
      addNote(A, custom);
      open();
      vi.mocked(readCoverPixels).mockReturnValue(clearPixels());
      eyedrop().click();
      await tap(100, 50);
      expect(textarea().value).toBe(custom);
      expect(showToast).toHaveBeenLastCalledWith(
        expect.stringMatching(/^⚠️ Clear spot/),
        'warning',
      );
    });
  });
});
