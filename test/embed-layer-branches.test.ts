/**
 * Branch tests for src/ui/embed-layer.ts (Task 7.48): the radius
 * metrics, Danbooru's rotated-position correction (out of bounds, too
 * large), the paint order, and the guards for a box without its inner
 * border or a container outside the page.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

const post = vi.hoisted(() => ({width: 2000, height: 1000}));
vi.mock('../src/state/image-state', () => ({
  getOriginalWidth: () => post.width,
  getOriginalHeight: () => post.height,
}));

import {asServerNoteId, asTempNoteId} from '../src/types';
import {
  addPreviewBox,
  applyFeatherPreview,
  applyGradientPreview,
  applyWholeNoteStyle,
  getPreviewBox,
  hideEmbedLayer,
  readPaintOrder,
  readRadiusMetrics,
  renderPreviewBox,
  renderUnconfirmedBox,
  showEmbedLayer,
} from '../src/ui/embed-layer';

const A = asServerNoteId('11');
const B = asTempNoteId('temp-b');
const RECT = {x: 500, y: 250, w: 200, h: 100};
const OUT_OF_BOUNDS_CLASS = 'out-of-bounds';
const NONE = {fontPercent: 100, textAlign: null, whiteSpace: null};

let container: HTMLElement;

beforeEach(() => {
  post.width = 2000;
  post.height = 1000;
  document.body.innerHTML =
    '<div id="post" style="font-size: 14px">' +
    '<section class="image-container note-container">' +
    '<img id="image"></section></div>';
  container = document.querySelector('.note-container')!;
});

afterEach(() => {
  hideEmbedLayer();
  vi.restoreAllMocks();
});

const innerOf = (box: HTMLElement) =>
  box.querySelector<HTMLElement>('.note-box-inner-border')!;

/** A box with no inner border, inside the container. */
function bareBox(): HTMLElement {
  const box = document.createElement('div');
  box.className = 'note-box embedded';
  container.appendChild(box);
  return box;
}

describe('readRadiusMetrics', () => {
  it('is null for a note without a preview box', () => {
    showEmbedLayer();
    expect(readRadiusMetrics(A)).toBeNull();
  });

  it('is null for a box that is not laid out', () => {
    showEmbedLayer();
    addPreviewBox(A);
    expect(readRadiusMetrics(A)).toBeNull();
  });

  it('reads the border box and the font size in shown px', () => {
    showEmbedLayer();
    const box = addPreviewBox(A)!;
    Object.defineProperty(box, 'offsetWidth', {value: 120});
    Object.defineProperty(box, 'offsetHeight', {value: 60});
    box.style.fontSize = '18px';

    expect(readRadiusMetrics(A)).toEqual({
      width: 120,
      height: 60,
      fontPx: 18,
    });
  });

  it('is null while either side is zero', () => {
    showEmbedLayer();
    const box = addPreviewBox(A)!;
    Object.defineProperty(box, 'offsetWidth', {value: 120});
    Object.defineProperty(box, 'offsetHeight', {value: 0});
    box.style.fontSize = '18px';

    expect(readRadiusMetrics(A)).toBeNull();
  });
});

describe('rotated notes, like copy_style_attributes', () => {
  let box: HTMLElement;

  /** Lays the box and the container out as given; the rest as is. */
  function layOut(
    b: {top: number; left: number; width: number; height: number},
    image: {width: number; height: number},
  ): void {
    const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
      if (el === box) {
        return {
          top: `${b.top}px`,
          left: `${b.left}px`,
          width: `${b.width}px`,
          height: `${b.height}px`,
          transform: 'matrix(1, 0, 0, 1, 0, 0)',
        } as CSSStyleDeclaration;
      }
      if (el === container) {
        return {
          width: `${image.width}px`,
          height: `${image.height}px`,
        } as CSSStyleDeclaration;
      }
      return real(el, pseudo);
    });
  }

  const turned = {values: {transform: 'rotate(0deg)'}, level: 0};

  beforeEach(() => {
    showEmbedLayer();
    box = addPreviewBox(A)!;
  });

  it('leaves a note that fits where it is', () => {
    layOut(
      {top: 100, left: 100, width: 100, height: 50},
      {width: 1000, height: 500},
    );

    const r = renderPreviewBox(box, RECT, 'x', turned);

    expect(r).toEqual({outOfBounds: false, tooLarge: false});
    expect(box.classList.contains(OUT_OF_BOUNDS_CLASS)).toBe(false);
    expect(box.style.top).toBe('25%');
    expect(box.style.transform).toBe('rotate(0deg)');
  });

  it('moves a note past the edge back in and marks it out of bounds', () => {
    layOut(
      {top: 490, left: 10, width: 100, height: 50},
      {width: 1000, height: 500},
    );

    const r = renderPreviewBox(box, RECT, 'x', turned);

    expect(r).toEqual({outOfBounds: true, tooLarge: false});
    expect(box.classList.contains(OUT_OF_BOUNDS_CLASS)).toBe(true);
    // 500 − 50 − 2 = 448 px of 500.
    expect(box.style.top).toBe('89.6%');
    expect(box.style.left).toBe('1%');
  });

  it('draws a note bigger than the image unturned, where it is', () => {
    layOut(
      {top: 10, left: 10, width: 1200, height: 50},
      {width: 1000, height: 500},
    );

    const r = renderPreviewBox(box, RECT, 'x', turned);

    expect(r).toEqual({outOfBounds: false, tooLarge: true});
    expect(box.style.transform).toBe('none');
    expect(box.classList.contains(OUT_OF_BOUNDS_CLASS)).toBe(false);
  });

  it('corrects an unconfirmed box with box settings the same way', () => {
    layOut(
      {top: 490, left: 10, width: 100, height: 50},
      {width: 1000, height: 500},
    );

    const r = renderUnconfirmedBox(box, RECT, 'x', turned);

    expect(r.outOfBounds).toBe(true);
    expect(box.classList.contains(OUT_OF_BOUNDS_CLASS)).toBe(true);
  });

  it('a render after the move starts from the note’s own place again', () => {
    layOut(
      {top: 490, left: 10, width: 100, height: 50},
      {width: 1000, height: 500},
    );
    renderPreviewBox(box, RECT, 'x', turned);

    renderPreviewBox(box, RECT, 'x');

    expect(box.classList.contains(OUT_OF_BOUNDS_CLASS)).toBe(false);
    expect(box.style.top).toBe('25%');
  });
});

describe('readPaintOrder', () => {
  it('is empty while the layer is not shown', () => {
    expect(readPaintOrder().size).toBe(0);
  });

  it('gives each box its place in the layer', () => {
    showEmbedLayer();
    addPreviewBox(A);
    addPreviewBox(B);

    expect([...readPaintOrder()]).toEqual([
      [A, 0],
      [B, 1],
    ]);
  });

  it('a box added before another goes in its place; before a stray one, last', () => {
    showEmbedLayer();
    const a = addPreviewBox(A)!;
    const b = addPreviewBox(B, a)!;
    const stray = document.createElement('div');
    const c = addPreviewBox(asTempNoteId('temp-c'), stray)!;

    expect([...a.parentElement!.children]).toEqual([b, a, c]);
    expect([...readPaintOrder().values()]).toEqual([1, 0, 2]);
  });

  it('leaves out a box that is no longer in the layer', () => {
    showEmbedLayer();
    addPreviewBox(A);
    addPreviewBox(B);
    getPreviewBox(A)!.remove();

    expect([...readPaintOrder()]).toEqual([[B, 0]]);
  });
});

describe('boxes and containers out of the ordinary', () => {
  it('a box without its inner border is left as it is', () => {
    const box = bareBox();

    expect(renderPreviewBox(box, RECT, '<b>x</b>')).toEqual({
      outOfBounds: false,
      tooLarge: false,
    });
    expect(renderUnconfirmedBox(box, RECT, 'x')).toEqual({
      outOfBounds: false,
      tooLarge: false,
    });
    expect(box.innerHTML).toBe('');
    expect(box.style.left).toBe('');
    expect(box.classList.contains('dmna-embed-unconfirmed')).toBe(false);
  });

  it('a box without its inner border takes no whole-note style', () => {
    const box = bareBox();
    applyWholeNoteStyle(box, {...NONE, textAlign: 'center'});
    expect(box.style.textAlign).toBe('');
  });

  it('a box without its inner border still gets the soft edge and the gradient', () => {
    const box = bareBox();

    applyFeatherPreview(box, 0.3, '#ffffff');
    applyGradientPreview(box, {
      from: '#ffffff',
      to: '#000000',
      toward: {h: 0, v: 1},
    });

    expect(box.style.boxShadow).toBe('0 0 0.2em 0.1em #ffffff');
    expect(box.style.backgroundImage).not.toBe('');
  });

  it('a container outside a page still draws the HTML', () => {
    const section = document.createElement('section');
    section.className = 'note-container';
    section.innerHTML =
      '<div class="note-box"><div class="note-box-inner-border"></div></div>';
    const box = section.firstElementChild as HTMLElement;

    renderPreviewBox(box, RECT, '<span>Hi</span>');

    expect(innerOf(box).textContent).toBe('Hi');
    expect(innerOf(box).style.fontSize).toBe('');
  });

  it('elements that are not HTML elements are not normalized', () => {
    showEmbedLayer();
    const box = addPreviewBox(A)!;

    renderPreviewBox(box, RECT, '<svg><circle></circle></svg>Hi');

    const svg = innerOf(box).querySelector('svg')!;
    expect(svg.hasAttribute('size')).toBe(false);
    expect(innerOf(box).textContent).toBe('Hi');
  });
});

describe('whole-note style, the remaining branches', () => {
  let box: HTMLElement;

  beforeEach(() => {
    showEmbedLayer();
    box = addPreviewBox(A)!;
  });

  it('leaves the size alone when the text sets none', () => {
    renderUnconfirmedBox(box, RECT, 'Hi');
    innerOf(box).style.fontSize = '150%';

    applyWholeNoteStyle(box, {...NONE, fontPercent: null});

    expect(innerOf(box).style.fontSize).toBe('150%');
  });

  it('a stretch and a mirror go on the inner border as one transform', () => {
    renderPreviewBox(box, RECT, '<div style="transform: scaleY(1.2)">Hi</div>');
    applyWholeNoteStyle(box, {...NONE, flip: 'h', stretch: {x: 1, y: 1.5}});
    const inner = innerOf(box);
    expect(inner.style.transform).toBe('scale(-1, 1.5)');
    expect((inner.firstElementChild as HTMLElement).style.transform).toBe('');
    applyWholeNoteStyle(box, {
      ...NONE,
      flip: null,
      stretch: {x: 1, y: 1.5},
      slant: 16,
    });
    expect(inner.style.transform).toBe('skewY(16deg) scaleY(1.5)');
    applyWholeNoteStyle(box, {...NONE, flip: null, stretch: {x: 1, y: 1}});
    expect(inner.style.transform).toBe('');
  });

  it('spacing and line height reach what only inherits, again and again', () => {
    renderPreviewBox(box, RECT, '<div>One <b>two</b> <i>own</i></div>');
    const inner = innerOf(box);
    const [div, b, i] = ['div', 'b', 'i'].map(
      tag => inner.querySelector<HTMLElement>(tag)!,
    );
    // As Danbooru's normalizing leaves them.
    div.style.cssText = 'letter-spacing: 0em; line-height: 1.25em';
    b.style.cssText =
      'letter-spacing: 0em; line-height: 1.25em; font-size: 200%';
    i.style.cssText = 'letter-spacing: 0.3em; line-height: 2em';

    for (const [letterSpacing, lineHeight] of [
      [0.1, 0.9],
      [0.2, 1.1],
      [-0.05, 1],
    ]) {
      applyWholeNoteStyle(box, {...NONE, letterSpacing, lineHeight});
      expect(inner.style.letterSpacing).toBe(`${letterSpacing}em`);
      expect(inner.style.lineHeight).toBe(String(lineHeight));
      expect(div.style.letterSpacing).toBe('');
      expect(b.style.letterSpacing).toBe('');
      expect(div.style.lineHeight).toBe(`${lineHeight}em`);
      expect(b.style.lineHeight).toBe(`${lineHeight}em`);
      expect(i.style.letterSpacing).toBe('0.3em');
      expect(i.style.lineHeight).toBe('2em');
    }
    applyWholeNoteStyle(box, {...NONE, letterSpacing: 0, lineHeight: null});
    expect(inner.style.letterSpacing).toBe('');
    expect(inner.style.lineHeight).toBe('');
    expect(b.style.lineHeight).toBe('1.25em');
  });

  it('values that can’t be told leave the HTML as it is', () => {
    renderPreviewBox(box, RECT, '<div>Hi</div>');
    const div = innerOf(box).querySelector<HTMLElement>('div')!;
    div.style.cssText = 'letter-spacing: 0.3em; line-height: 2em';
    applyWholeNoteStyle(box, {
      ...NONE,
      letterSpacing: undefined,
      lineHeight: undefined,
    });
    expect(div.style.letterSpacing).toBe('0.3em');
    expect(div.style.lineHeight).toBe('2em');
  });

  it('the page’s text color leaves a wrapper that is no div alone', () => {
    renderPreviewBox(
      box,
      RECT,
      '<span style="color: var(--text-color)">Hi</span>',
    );
    const span = innerOf(box).querySelector('span')!;

    applyWholeNoteStyle(box, {...NONE, color: 'var(--text-color)'});

    expect(span.style.getPropertyValue('color')).toBe('var(--text-color)');
    expect(innerOf(box).style.getPropertyValue('color')).toBe(
      'var(--text-color)',
    );
  });

  it('the page’s text color takes the old one off a div wrapper', () => {
    renderPreviewBox(
      box,
      RECT,
      '<div style="color: var(--text-color)">Hi</div>',
    );
    const div = innerOf(box).querySelector('div')!;

    applyWholeNoteStyle(box, {...NONE, color: 'var(--text-color)'});

    expect(div.style.getPropertyValue('color')).toBe('');
    expect(innerOf(box).style.getPropertyValue('color')).toBe(
      'var(--text-color)',
    );
  });

  it('a soften of zero takes the blur off', () => {
    renderUnconfirmedBox(box, RECT, 'Hi');
    applyWholeNoteStyle(box, {...NONE, soften: 0.5});
    expect(innerOf(box).style.filter).not.toBe('');

    applyWholeNoteStyle(box, {...NONE, soften: 0});

    expect(innerOf(box).style.filter).toBe('');
  });
});
