/**
 * Unit tests for src/ui/embed-layer.ts (v6.0 Task 6.9).
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

const post = vi.hoisted(() => ({width: 2000, height: 1000}));
vi.mock('../src/state/image-state', () => ({
  getOriginalWidth: () => post.width,
  getOriginalHeight: () => post.height,
}));

import {asServerNoteId, asTempNoteId} from '../src/types';
import {
  EMBED_BOX_CLASS,
  EMBED_LAYER_ID,
  addPreviewBox,
  getPreviewBox,
  hideEmbedLayer,
  isEmbedLayerShown,
  nativeNoteRect,
  placePreviewBox,
  removePreviewBox,
  showEmbedLayer,
} from '../src/ui/embed-layer';

const A = asServerNoteId('11');
const B = asTempNoteId('temp-b');

let container: HTMLElement;

beforeEach(() => {
  post.width = 2000;
  post.height = 1000;
  document.body.innerHTML =
    '<section class="image-container note-container">' +
    '<div class="embedded-notes"></div><img id="image"></section>';
  container = document.querySelector('.note-container')!;
});

afterEach(() => {
  hideEmbedLayer();
});

describe('the layer', () => {
  it('goes at the end of .note-container, apart from Danbooru’s embedded-notes', () => {
    const layer = showEmbedLayer()!;

    expect(layer.id).toBe(EMBED_LAYER_ID);
    expect(layer.parentElement).toBe(container);
    expect(container.lastElementChild).toBe(layer);
    expect(layer.classList.contains('embedded-notes')).toBe(false);
    expect(isEmbedLayerShown()).toBe(true);
  });

  it('is made once', () => {
    expect(showEmbedLayer()).toBe(showEmbedLayer());
    expect(document.querySelectorAll(`#${EMBED_LAYER_ID}`)).toHaveLength(1);
  });

  it('is not made on a page without .note-container', () => {
    document.body.innerHTML = '<img id="image">';
    expect(showEmbedLayer()).toBeNull();
    expect(isEmbedLayerShown()).toBe(false);
  });

  it('leaves the document with its boxes when hidden', () => {
    showEmbedLayer();
    addPreviewBox(A);

    hideEmbedLayer();

    expect(document.getElementById(EMBED_LAYER_ID)).toBeNull();
    expect(document.querySelector('.note-box')).toBeNull();
    expect(isEmbedLayerShown()).toBe(false);
    expect(getPreviewBox(A)).toBeNull();
  });

  it('is made again after the page dropped it', () => {
    showEmbedLayer()!.remove();

    const layer = showEmbedLayer();

    expect(layer?.isConnected).toBe(true);
  });
});

describe('preview boxes', () => {
  beforeEach(() => {
    showEmbedLayer();
  });

  it('carry Danbooru’s embedded note classes, with an inner border', () => {
    const box = addPreviewBox(A)!;

    expect([...box.classList]).toEqual([
      'note-box',
      'embedded',
      EMBED_BOX_CLASS,
    ]);
    expect(box.dataset.noteId).toBe('11');
    expect(box.children).toHaveLength(1);
    expect(box.firstElementChild!.className).toBe('note-box-inner-border');
    expect(getPreviewBox(A)).toBe(box);
  });

  it('are appended in the order they are added, once each', () => {
    const a = addPreviewBox(A)!;
    const b = addPreviewBox(B)!;

    expect(addPreviewBox(A)).toBe(a);
    expect([...document.getElementById(EMBED_LAYER_ID)!.children]).toEqual([
      a,
      b,
    ]);
  });

  it('are not made while the layer is hidden', () => {
    hideEmbedLayer();
    expect(addPreviewBox(A)).toBeNull();
  });

  it('can be removed', () => {
    addPreviewBox(A);
    removePreviewBox(A);

    expect(getPreviewBox(A)).toBeNull();
    expect(document.querySelector('.note-box')).toBeNull();
  });
});

describe('placement, like Danbooru’s place_note', () => {
  it('rounds to whole image px and keeps the box inside the image', () => {
    expect(
      nativeNoteRect({x: 10.4, y: 20.6, w: 100.5, h: 50.2}, 2000, 1000),
    ).toEqual({x: 10, y: 21, w: 101, h: 50});
    expect(
      nativeNoteRect({x: 1990, y: -5, w: 100, h: 100}, 2000, 1000),
    ).toEqual({x: 1900, y: 0, w: 100, h: 100});
  });

  it('keeps a box at least 10 px and at most the image', () => {
    expect(nativeNoteRect({x: 0, y: 0, w: 4, h: 3000}, 2000, 1000)).toEqual({
      x: 0,
      y: 0,
      w: 10,
      h: 1000,
    });
  });

  it('places the box in percentages of the image', () => {
    showEmbedLayer();
    const box = addPreviewBox(A)!;

    placePreviewBox(box, {x: 500, y: 250, w: 200, h: 100});

    expect(box.style.left).toBe('25%');
    expect(box.style.top).toBe('25%');
    expect(box.style.width).toBe('10%');
    expect(box.style.height).toBe('10%');
  });

  it('waits for the image size', () => {
    post.width = 0;
    showEmbedLayer();
    const box = addPreviewBox(A)!;

    placePreviewBox(box, {x: 500, y: 250, w: 200, h: 100});

    expect(box.style.left).toBe('');
  });
});
