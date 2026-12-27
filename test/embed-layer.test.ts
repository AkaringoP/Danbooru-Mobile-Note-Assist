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
  UNCONFIRMED_CLASS,
  addPreviewBox,
  applyFeatherPreview,
  applyGradientPreview,
  applyWholeNoteStyle,
  getPreviewBox,
  hideEmbedLayer,
  isEmbedLayerShown,
  nativeNoteRect,
  placePreviewBox,
  previewOrder,
  readArticleOrder,
  removePreviewBox,
  renderPreviewBox,
  renderUnconfirmedBox,
  showEmbedLayer,
} from '../src/ui/embed-layer';

const A = asServerNoteId('11');
const B = asTempNoteId('temp-b');

let container: HTMLElement;

beforeEach(() => {
  post.width = 2000;
  post.height = 1000;
  document.body.innerHTML =
    '<div id="post" style="font-size: 14px">' +
    '<section class="image-container note-container">' +
    '<div class="embedded-notes"></div><img id="image"></section></div>';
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

describe('renderPreviewBox, like Danbooru’s display_text', () => {
  const RECT = {x: 500, y: 250, w: 200, h: 100};
  const ATTRS = (cls: string, style: string) =>
    `<div class="note-box-attributes ${cls}" style="${style}"></div>`;
  let box: HTMLElement;
  const inner = () => box.querySelector<HTMLElement>('.note-box-inner-border')!;

  beforeEach(() => {
    showEmbedLayer();
    box = addPreviewBox(A)!;
  });

  it("places the box and inserts the body with the server's line breaks", () => {
    renderPreviewBox(box, RECT, 'one<br>two');

    expect(box.style.left).toBe('25%');
    expect(
      [...inner().childNodes].map(n => n.nodeName + ':' + n.textContent),
    ).toEqual(['#text:one', 'BR:', '#text:two']);
  });

  it('leaves a line feed inside an attribute alone (Danbooru #7007)', () => {
    renderPreviewBox(
      box,
      RECT,
      '<span title="a\nb" style="text-shadow: 0 0 1px red,\n1px 0 0 red">x</span>',
    );

    const span = inner().querySelector('span')!;
    expect(span.title).toBe('a\nb');
    expect(span.getAttribute('style')).not.toContain('br');
    expect(inner().querySelector('br')).toBeNull();
  });

  it('normalizes every element at the base font size', () => {
    renderPreviewBox(
      box,
      RECT,
      '<span style="font-size: 28px"><b>x</b></span>',
    );

    const span = inner().querySelector('span')!;
    expect(span.style.fontSize).toBe('200%');
    expect(span.style.marginLeft).toBe('0em');
    expect(span.getAttribute('size')).toBe('');
    // Nested sizes need a real layout engine; the Chromium check against
    // Danbooru's own notes covers them (TASK 6.10).
    expect(inner().querySelector('b')!.getAttribute('size')).toBe('');
    expect(inner().style.fontSize).toBe('');
  });

  it('copies the five box properties and the level from the first attribute element', () => {
    renderPreviewBox(
      box,
      RECT,
      'Hi' +
        ATTRS(
          'level-2',
          'background-color: #123456; border-radius: 1em; justify-content: flex-start; align-items: flex-end',
        ) +
        ATTRS('level-4', 'background-color: #654321'),
    );

    expect(box.style.backgroundColor).toBe('#123456');
    expect(box.style.borderRadius).toBe('1em');
    expect(box.style.justifyContent).toBe('flex-start');
    expect(box.style.alignItems).toBe('flex-end');
    expect(box.classList.contains('level-2')).toBe(true);
    expect(box.classList.contains('level-4')).toBe(false);
  });

  it('drops a translucent background and keeps only the first rotate()', () => {
    renderPreviewBox(
      box,
      RECT,
      ATTRS(
        '',
        'background-color: rgba(0, 0, 0, 0.5); transform: scale(2) rotate(5deg) rotate(9deg)',
      ),
    );

    expect(box.style.backgroundColor).toBe('');
    expect(box.style.transform).toBe('rotate(5deg)');
  });

  it('ignores a transform that is not a rotation', () => {
    renderPreviewBox(box, RECT, ATTRS('', 'transform: translate(1em)'));
    expect(box.style.transform).toBe('');
  });

  it('starts every render from a clean box', () => {
    renderPreviewBox(box, RECT, ATTRS('level-3', 'background-color: #123456'));
    box.classList.add('out-of-bounds');

    renderPreviewBox(box, {x: 0, y: 0, w: 200, h: 100}, 'plain');

    expect(box.style.backgroundColor).toBe('');
    expect(box.className).toBe('note-box embedded dmna-embed-box');
    expect(box.style.left).toBe('0%');
  });

  it('reports nothing out of bounds without a rotation', () => {
    expect(renderPreviewBox(box, RECT, 'plain')).toEqual({
      outOfBounds: false,
      tooLarge: false,
    });
  });

  it('does nothing for a box outside .note-container', () => {
    const loose = document.createElement('div');
    loose.innerHTML = '<div class="note-box-inner-border"></div>';
    renderPreviewBox(loose, RECT, 'x');
    expect(loose.firstElementChild!.innerHTML).toBe('');
  });
});

describe('unconfirmed boxes (Task 6.11)', () => {
  const RECT = {x: 500, y: 250, w: 200, h: 100};
  let box: HTMLElement;
  const inner = () => box.querySelector<HTMLElement>('.note-box-inner-border')!;
  const nodes = () =>
    [...inner().childNodes].map(n => n.nodeName + ':' + n.textContent);

  beforeEach(() => {
    showEmbedLayer();
    box = addPreviewBox(A)!;
  });

  it('show the body’s text without tags, as text nodes, line breaks kept', () => {
    renderUnconfirmedBox(
      box,
      RECT,
      '<b onclick="x()">bold</b> &amp; <img src=x onerror=alert(1)>\nnext',
    );

    expect(nodes()).toEqual(['#text:bold & ', 'BR:', '#text:next']);
    expect(inner().querySelector('img, b')).toBeNull();
    expect(box.classList.contains(UNCONFIRMED_CLASS)).toBe(true);
    expect(box.style.left).toBe('25%');
  });

  it('take nothing from an earlier render, and give way to the next', () => {
    renderPreviewBox(
      box,
      RECT,
      '<div class="note-box-attributes level-2" style="background-color: #123456"></div>',
    );
    renderUnconfirmedBox(box, RECT, 'plain');

    expect(box.style.backgroundColor).toBe('');
    expect(box.className).toBe(
      `note-box embedded dmna-embed-box ${UNCONFIRMED_CLASS}`,
    );

    renderPreviewBox(box, RECT, '<i>done</i>');
    expect(box.classList.contains(UNCONFIRMED_CLASS)).toBe(false);
    expect(nodes()).toEqual(['I:done']);
  });

  it('are what the sink draws when it is handed something that is not a string', () => {
    renderPreviewBox(box, RECT, '<b>old</b>');
    renderPreviewBox(box, RECT, {toString: () => '<img>'} as unknown as string);

    expect(inner().childNodes).toHaveLength(0);
    expect(box.classList.contains(UNCONFIRMED_CLASS)).toBe(true);
  });
});

describe('box settings from the text (Task 6.16)', () => {
  const RECT = {x: 500, y: 250, w: 200, h: 100};
  let box: HTMLElement;
  const inner = () => box.querySelector<HTMLElement>('.note-box-inner-border')!;

  beforeEach(() => {
    showEmbedLayer();
    box = addPreviewBox(A)!;
  });

  it('take the place of the earlier HTML’s attribute element; the content stays', () => {
    renderPreviewBox(
      box,
      RECT,
      '<i>old</i><div class="note-box-attributes level-2" style="background-color: #123456; border-radius: 1em"></div>',
      {
        values: {'background-color': '#fabdfe', 'align-items': 'flex-end'},
        level: 3,
      },
    );

    expect(inner().querySelector('i')!.textContent).toBe('old');
    expect(box.style.backgroundColor).toBe('#fabdfe');
    expect(box.style.borderRadius).toBe('');
    expect(box.style.alignItems).toBe('flex-end');
    expect(box.classList.contains('level-3')).toBe(true);
    expect(box.classList.contains('level-2')).toBe(false);
  });

  it('keep only the first rotate() and drop what the browser does not take', () => {
    renderPreviewBox(box, RECT, 'x', {
      values: {
        transform: 'scale(2) rotate(5deg) rotate(9deg)',
        'background-color': 'url(x)',
      },
      level: 0,
    });

    expect(box.style.transform).toBe('rotate(5deg)');
    expect(box.style.backgroundColor).toBe('');
    expect(box.className).toBe('note-box embedded dmna-embed-box');
  });

  it('give an unconfirmed box its cover while the text stays plain', () => {
    renderUnconfirmedBox(box, RECT, 'Hi<div class="x">', {
      values: {'background-color': '#ffffff', 'border-radius': '50%'},
      level: 1,
    });

    expect(box.classList.contains(UNCONFIRMED_CLASS)).toBe(true);
    expect(box.style.backgroundColor).toBe('#ffffff');
    expect(box.style.borderRadius).toBe('50%');
    expect(box.classList.contains('level-1')).toBe(true);
    expect([...inner().childNodes].map(n => n.nodeName)).toEqual(['#text']);
  });

  it('leave an unconfirmed box plain without them', () => {
    renderUnconfirmedBox(box, RECT, 'Hi');
    expect(box.style.backgroundColor).toBe('');
  });
});

describe('whole-note style of a newer text (Task 6.20)', () => {
  const RECT = {x: 500, y: 250, w: 200, h: 100};
  const NONE = {fontPercent: 100, textAlign: null, whiteSpace: null};
  let box: HTMLElement;
  const inner = () => box.querySelector<HTMLElement>('.note-box-inner-border')!;

  beforeEach(() => {
    showEmbedLayer();
    box = addPreviewBox(A)!;
  });

  it('plain text: the inner border takes the values', () => {
    renderUnconfirmedBox(box, RECT, 'Hi there');
    applyWholeNoteStyle(box, {
      fontPercent: 140,
      textAlign: 'left',
      whiteSpace: 'nowrap',
    });
    expect(inner().style.fontSize).toBe('140%');
    expect(inner().style.textAlign).toBe('left');
    expect(inner().style.whiteSpace).toBe('nowrap');
  });

  it('the mirror goes on the inner border, off the old wrapper', () => {
    renderUnconfirmedBox(box, RECT, 'Hi there');
    applyWholeNoteStyle(box, {...NONE, flip: 'h'});
    expect(inner().style.transform).toBe('scaleX(-1)');
    applyWholeNoteStyle(box, {...NONE, flip: 'both'});
    expect(inner().style.transform).toBe('scale(-1)');
    applyWholeNoteStyle(box, {...NONE, flip: null});
    expect(inner().style.transform).toBe('');

    renderPreviewBox(box, RECT, '<div style="transform: scaleX(-1)">Hi</div>');
    const wrapper = inner().querySelector('div')!;
    expect(wrapper.style.transform).toBe('scaleX(-1)');
    applyWholeNoteStyle(box, {...NONE, flip: 'v'});
    expect(wrapper.style.transform).toBe('');
    expect(inner().style.transform).toBe('scaleY(-1)');
  });

  it('the softening goes on the inner border in its own em (Task 7.16)', () => {
    renderPreviewBox(
      box,
      RECT,
      '<div style="font-size: 200%; filter: blur(0.5em)">Hi</div>',
    );
    const wrapper = inner().querySelector('div')!;
    // Whatever size the inner border is given, 0.1 base em it is.
    const baseEm = () =>
      (parseFloat(/blur\(([\d.]+)em\)/.exec(inner().style.filter)![1]) *
        parseFloat(inner().style.fontSize || '100%')) /
      100;
    applyWholeNoteStyle(box, {...NONE, fontPercent: 200, soften: 0.1});
    expect(wrapper.style.filter).toBe('');
    expect(baseEm()).toBeCloseTo(0.1, 4);
    applyWholeNoteStyle(box, {...NONE, soften: null});
    expect(inner().style.filter).toBe('');
    // Plain text shown at 200%: the inner border is twice the base.
    renderUnconfirmedBox(box, RECT, 'Hi there');
    applyWholeNoteStyle(box, {...NONE, fontPercent: 200, soften: 0.1});
    expect(inner().style.filter).toBe('blur(0.05em)');
    // Not one to touch: the HTML keeps its own.
    renderPreviewBox(box, RECT, '<div style="filter: blur(2px)">Hi</div>');
    applyWholeNoteStyle(box, {...NONE, soften: undefined});
    expect(inner().querySelector('div')!.style.filter).toBe('blur(2px)');
    expect(inner().style.filter).toBe('');
  });

  it('the page’s text color goes on the inner border (Task 7.23)', () => {
    renderUnconfirmedBox(box, RECT, 'Hi there');
    applyWholeNoteStyle(box, {...NONE, color: 'var(--text-color)'});
    expect(inner().style.getPropertyValue('color')).toBe('var(--text-color)');
    applyWholeNoteStyle(box, {...NONE, color: null});
    expect(inner().style.getPropertyValue('color')).toBe('');
    // An older text's HTML had it: it goes when the newer one hasn't.
    renderPreviewBox(
      box,
      RECT,
      '<div style="color: var(--text-color)">Hi</div>',
    );
    const wrapper = inner().querySelector('div')!;
    applyWholeNoteStyle(box, {...NONE, color: null});
    expect(wrapper.style.getPropertyValue('color')).toBe('');
    // A color of the note's own is left to the HTML; others are not set.
    renderPreviewBox(box, RECT, '<div style="color: red">Hi</div>');
    applyWholeNoteStyle(box, {...NONE, color: 'red'});
    expect(inner().querySelector('div')!.style.color).toBe('red');
    expect(inner().style.getPropertyValue('color')).toBe('');
  });

  it('a newer soft edge is drawn on the box, the HTML one hidden (Task 7.17)', () => {
    renderPreviewBox(
      box,
      RECT,
      '<div class="note-box-attributes" style="background-color: #ffffff"></div><div style="position: absolute; inset: 0; z-index: -1; box-shadow: 0 0 0.2em 0.1em #ffffff"></div>',
    );
    const old = inner().querySelector<HTMLElement>('div[style*="z-index"]')!;
    applyFeatherPreview(box, 0.09, '#123456');
    expect(old.style.display).toBe('none');
    expect(box.style.boxShadow).toBe('0 0 0.06em 0.03em #123456');
    applyFeatherPreview(box, null, '#123456');
    expect(box.style.boxShadow).toBe('');
    // One of another shape is left to the HTML.
    renderPreviewBox(
      box,
      RECT,
      '<div style="position: absolute; inset: 0; z-index: -1; box-shadow: 2px 2px red"></div>',
    );
    applyFeatherPreview(box, undefined, '#123456');
    expect(
      inner().querySelector<HTMLElement>('div[style*="z-index"]')!.style
        .display,
    ).toBe('');
    // A fresh draw takes the box's shadow off.
    applyFeatherPreview(box, 0.09, '#123456');
    renderPreviewBox(box, RECT, 'Hi');
    expect(box.style.boxShadow).toBe('');
  });

  it('a newer gradient is drawn on the box from its outer edge, the HTML one hidden (Task 7.19)', () => {
    renderPreviewBox(
      box,
      RECT,
      '<div class="note-box-attributes" style="background-color: #ffffff"></div><div style="position: absolute; inset: -1px; z-index: -1; background-image: linear-gradient(to bottom, #ffffff, #000000)"></div>',
    );
    const old = inner().querySelector<HTMLElement>('div[style*="z-index"]')!;
    applyGradientPreview(box, {
      from: '#ff0000',
      to: '#0000ff',
      toward: {h: 1, v: -1},
    });
    expect(old.style.display).toBe('none');
    expect(box.style.backgroundImage).toBe(
      'linear-gradient(to top right, #ff0000, #0000ff)',
    );
    expect(box.style.backgroundOrigin).toBe('border-box');
    applyGradientPreview(box, null);
    expect(box.style.backgroundImage).toBe('');
    expect(box.style.backgroundOrigin).toBe('');
    // One written another way is left to the HTML.
    renderPreviewBox(
      box,
      RECT,
      '<div style="position: absolute; inset: 0; z-index: -1; background-image: linear-gradient(45deg, red, blue)"></div>',
    );
    applyGradientPreview(box, undefined);
    expect(
      inner().querySelector<HTMLElement>('div[style*="z-index"]')!.style
        .display,
    ).toBe('');
    // A fresh draw takes the box's gradient off.
    applyGradientPreview(box, {
      from: '#ff0000',
      to: '#0000ff',
      toward: {h: 0, v: 0},
    });
    expect(box.style.backgroundImage).toBe('radial-gradient(#ff0000, #0000ff)');
    renderPreviewBox(box, RECT, 'Hi');
    expect(box.style.backgroundImage).toBe('');
  });

  it('a transform that is no mirror is left to the HTML', () => {
    renderPreviewBox(
      box,
      RECT,
      '<div style="transform: rotate(6deg)">Hi</div>',
    );
    const wrapper = inner().querySelector('div')!;
    applyWholeNoteStyle(box, {...NONE, flip: undefined});
    expect(wrapper.style.transform).toBe('rotate(6deg)');
    expect(inner().style.transform).toBe('');
    applyWholeNoteStyle(box, NONE);
    expect(wrapper.style.transform).toBe('rotate(6deg)');
  });

  it('scales against the size the old wrapper gives the text', () => {
    renderPreviewBox(
      box,
      RECT,
      '<div style="font-size: 28px; text-align: right; white-space: nowrap">Hi</div>',
    );
    const wrapper = inner().querySelector('div')!;
    expect(wrapper.style.fontSize).toBe('200%');
    applyWholeNoteStyle(box, NONE);
    expect(inner().style.fontSize).toBe('50%');
    expect(wrapper.style.textAlign).toBe('');
    expect(wrapper.style.whiteSpace).toBe('');
    expect(inner().style.textAlign).toBe('');
    expect(inner().style.whiteSpace).toBe('');
  });

  it('keeps what elements around part of the text give it', () => {
    renderPreviewBox(
      box,
      RECT,
      'A <span style="font-size: 28px; white-space: pre">b</span>',
    );
    applyWholeNoteStyle(box, {...NONE, fontPercent: 150});
    const span = inner().querySelector('span')!;
    expect(inner().style.fontSize).toBe('150%');
    expect(span.style.fontSize).toBe('200%');
    expect(span.style.whiteSpace).toBe('pre');
  });

  it('only the outermost div loses its wrapping', () => {
    renderPreviewBox(
      box,
      RECT,
      '<span><div style="white-space: pre">Hi</div></span>',
    );
    applyWholeNoteStyle(box, NONE);
    expect(inner().querySelector('div')!.style.whiteSpace).toBe('pre');
  });

  it('sets no value outside the keyword lists', () => {
    renderUnconfirmedBox(box, RECT, 'Hi');
    applyWholeNoteStyle(box, {
      fontPercent: null,
      textAlign: 'x; color: red',
      whiteSpace: 'url(x)',
    });
    expect(inner().getAttribute('style') ?? '').toBe('');
  });

  it('a new render starts from a clean inner border', () => {
    renderUnconfirmedBox(box, RECT, 'Hi');
    applyWholeNoteStyle(box, {
      fontPercent: 140,
      textAlign: 'left',
      whiteSpace: 'nowrap',
    });
    renderUnconfirmedBox(box, RECT, 'Hi');
    expect(inner().getAttribute('style')).toBeNull();
  });
});

describe('preview order', () => {
  it('reads the page’s note order from #notes article', () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<section id="notes"><article data-id="7"></article>' +
        '<article data-id="3"></article><article data-id="9"></article></section>',
    );
    expect(readArticleOrder()).toEqual(['7', '3', '9']);
  });

  it('puts the page’s notes in its order and new ones after, as given', () => {
    expect(
      previewOrder(['9', 'temp-b', '3', '7', 'temp-a'], ['7', '3', '9']),
    ).toEqual(['7', '3', '9', 'temp-b', 'temp-a']);
  });

  it('keeps notes the page no longer lists, after the listed ones', () => {
    expect(previewOrder(['5', '3'], ['3'])).toEqual(['3', '5']);
  });
});
