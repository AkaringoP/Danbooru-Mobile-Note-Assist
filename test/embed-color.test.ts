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
}));
vi.mock('../src/api/image-pixels', () => ({
  loadCorsImage: vi.fn(),
  corsImageFailed: vi.fn(() => false),
  readCoverPixels: vi.fn(),
}));
vi.mock('../src/ui/embed-layer', async importOriginal => ({
  ...(await importOriginal<typeof import('../src/ui/embed-layer')>()),
  readCoverGeometry: vi.fn(),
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
import {flushPreviewRequest} from '../src/ui/embed-preview';
import {
  applyTextUndoSnapshot,
  createPopover,
  hidePopover,
  showPopover,
  updatePopoverForActiveNote,
} from '../src/ui/popover';
import {selectEmbedRow} from '../src/ui/popover-tabs';
import {readCoverGeometry} from '../src/ui/embed-layer';
import {showToast} from '../src/ui/toast';
import {coverShape} from '../src/utils/cover-color';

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
    expect(swatchColors().at(-1)).toBe('default');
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

describe('the eyedropper (Task 6.17)', () => {
  const SRC = 'https://cdn.donmai.us/sample/ab/cd/sample-abcd.jpg';
  const eyedrop = () =>
    root().querySelector<HTMLButtonElement>('.dmna-box-eyedrop')!;
  const image = {} as HTMLImageElement;
  /** 20 × 20 pixels of one color; with `rim`, black near the outline. */
  const pixels = (rgb: [number, number, number], rim = false) => {
    const data = new Uint8ClampedArray(20 * 20 * 4);
    for (let y = 0; y < 20; y++) {
      for (let x = 0; x < 20; x++) {
        const r = Math.hypot((x + 0.5) / 10 - 1, (y + 0.5) / 10 - 1);
        data.set(
          rim && r > 0.85 ? [0, 0, 0, 255] : [...rgb, 255],
          (y * 20 + x) * 4,
        );
      }
    }
    return {data, width: 20, height: 20};
  };
  const GEOMETRY = {
    x: 10,
    y: 20,
    w: 100,
    h: 100,
    angle: 0.3,
    shape: coverShape(50, 50, [
      [25, 25],
      [25, 25],
      [25, 25],
      [25, 25],
    ]),
  };
  const press = async () => {
    eyedrop().click();
    // The load is awaited; let it settle.
    await Promise.resolve();
    await Promise.resolve();
  };

  beforeEach(() => {
    document.getElementById('image')?.remove();
    const img = document.createElement('img');
    img.id = 'image';
    img.src = SRC;
    document.body.appendChild(img);
    setPostMeta(1000, 750);
    vi.mocked(loadCorsImage).mockReset().mockResolvedValue(image);
    vi.mocked(corsImageFailed).mockReset().mockReturnValue(false);
    vi.mocked(readCoverPixels)
      .mockReset()
      .mockReturnValue(pixels([0xfa, 0xf0, 0xe6]));
    vi.mocked(readCoverGeometry).mockReset().mockReturnValue(GEOMETRY);
    vi.mocked(showToast).mockClear();
  });

  afterEach(() => {
    document.getElementById('image')?.remove();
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

  it("reads #image's file under the cover, in the cover's frame, and sets the color as one ↶ step", async () => {
    addNote(A, `Hi${COVER('#ffffff')}`);
    open();
    await press();
    expect(loadCorsImage).toHaveBeenCalledWith(SRC);
    expect(readCoverGeometry).toHaveBeenCalledWith(A);
    expect(readCoverPixels).toHaveBeenCalledWith(image, GEOMETRY, 1000, 750);
    expect(textarea().value).toBe(`Hi${COVER('#faf0e6')}`);
    expect(hex().value).toBe('#faf0e6');
    expect(showToast).not.toHaveBeenCalled();
    expect(flushPreviewRequest).not.toHaveBeenCalled();

    popoverUndo(A);
    expect(textarea().value).toBe(`Hi${COVER('#ffffff')}`);
  });

  it('a mixed reading still goes in, with a warning', async () => {
    addNote(A, 'Hi');
    open();
    vi.mocked(readCoverPixels).mockReturnValue(pixels([200, 30, 30], true));
    await press();
    expect(hex().value).toBe('#c81e1e');
    expect(showToast).toHaveBeenCalledWith(
      '⚠️ Mixed colors here — check the color',
      'warning',
    );
  });

  it('without the image only the eyedropper goes off', async () => {
    addNote(A, 'Hi');
    open();
    vi.mocked(loadCorsImage).mockResolvedValue(null);
    vi.mocked(corsImageFailed).mockImplementation(src => src === SRC);
    await press();
    expect(textarea().value).toBe('Hi');
    expect(showToast).toHaveBeenCalledWith(
      expect.stringMatching(/^⚠️ Couldn't read the image/),
      'warning',
    );
    expect(eyedrop().disabled).toBe(true);
    expect(hex().disabled).toBe(false);
    expect(swatches().every(b => !b.disabled)).toBe(true);
  });

  it('a load that fails after a note change turns the next note’s eyedropper off', async () => {
    const B = asServerNoteId('2');
    addNote(A, 'Hi');
    addNote(B, 'Yo');
    open();
    let finish: (img: HTMLImageElement | null) => void = () => {};
    vi.mocked(loadCorsImage).mockReturnValue(
      new Promise(resolve => (finish = resolve)),
    );
    eyedrop().click();
    open(B);
    expect(eyedrop().disabled).toBe(false);
    vi.mocked(corsImageFailed).mockImplementation(src => src === SRC);
    finish(null);
    await Promise.resolve();
    await Promise.resolve();
    expect(eyedrop().disabled).toBe(true);
    expect(notes.get(B)!.current.text).toBe('Yo');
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
    let finish: (img: HTMLImageElement) => void = () => {};
    vi.mocked(loadCorsImage).mockReturnValue(
      new Promise(resolve => (finish = resolve)),
    );
    eyedrop().click();
    expect(eyedrop().classList.contains('is-busy')).toBe(true);
    // A second press while it loads is ignored.
    eyedrop().click();
    expect(loadCorsImage).toHaveBeenCalledTimes(1);
    setActiveNote(B);
    finish(image);
    await Promise.resolve();
    await Promise.resolve();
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
    await press();
    expect(textarea().value).toBe(`Hi${COVER('#faf0e6')}`);
    popoverUndo(A);
    expect(textarea().value).toBe(`Hi${COVER('#ffffff')}`);
  });

  it('is off on a deleted note', () => {
    addNote(A, 'Hi', {}, true);
    open();
    expect(eyedrop().disabled).toBe(true);
  });
});
