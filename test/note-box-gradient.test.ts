/**
 * Unit tests for src/utils/note-box-attrs/gradient.ts — the box's
 * gradient (v6.4 Task 7.19), and how the box settings, the looks and
 * the Confirm summary keep it. vitest globals: describe/it/expect.
 */

import {
  BoxGradient,
  gradientBlock,
  gradientImage,
  isBoxAddedOnly,
  mirrorBoxPatch,
  patchBoxAttrs,
  patchFeather,
  patchGradient,
  patchWholeNoteStyle,
  readBoxSettings,
  readFeather,
  readGradient,
  readWholeNoteStyle,
} from '../src/utils/note-box-attrs';
import {
  applyBoxLook,
  boxPartOf,
  clearBoxLook,
  hasNoteText,
  parseBoxLook,
  readBoxLook,
  sameBoxLook,
} from '../src/utils/box-look';

const NBA = 'class="note-box-attributes"';
const box = (color: string, radius = '1em') =>
  `<div ${NBA} style="background-color: ${color}; border-radius: ${radius}"></div>`;
const COVER = box('#ffffff');
const layer = (radius: string | null, image: string) =>
  `<div style="position: absolute; inset: -1px; z-index: -1; ${radius ? `border-radius: ${radius}; ` : ''}background-image: ${image}"></div>`;
const DOWN: BoxGradient = {
  from: '#ffffff',
  to: '#336699',
  toward: {h: 0, v: 1},
};

describe('patchGradient / readGradient', () => {
  it('puts the gradient right after the box settings element, and takes it out', () => {
    const on = patchGradient(COVER, DOWN);
    expect(on).toBe(
      COVER + layer('1em', 'linear-gradient(to bottom, #ffffff, #336699)'),
    );
    expect(readGradient(on)).toEqual(DOWN);
    expect(patchGradient(on, null)).toBe(COVER);
    expect(readGradient(COVER)).toBeNull();
    expect(patchGradient(on, DOWN)).toBe(on);
  });

  it('writes the nine directions', () => {
    const image = (h: -1 | 0 | 1, v: -1 | 0 | 1) =>
      gradientImage({from: '#000000', to: '#ffffff', toward: {h, v}});
    expect(image(0, 0)).toBe('radial-gradient(#000000, #ffffff)');
    expect(image(1, 0)).toBe('linear-gradient(to right, #000000, #ffffff)');
    expect(image(-1, -1)).toBe(
      'linear-gradient(to top left, #000000, #ffffff)',
    );
    expect(image(1, 1)).toBe(
      'linear-gradient(to bottom right, #000000, #ffffff)',
    );
    for (const h of [-1, 0, 1] as const) {
      for (const v of [-1, 0, 1] as const) {
        const g: BoxGradient = {from: '#123456', to: '#abcdef', toward: {h, v}};
        expect(readGradient(patchGradient(COVER, g))).toEqual(g);
      }
    }
  });

  it('reads a gradient written in another order or case, and an inset of 0', () => {
    const text =
      COVER +
      '<div style="position:absolute;inset:0;z-index:-1;background-image:LINEAR-GRADIENT(to left top, #FFFFFF, #000000)"></div>';
    expect(readGradient(text)).toEqual({
      from: '#ffffff',
      to: '#000000',
      toward: {h: -1, v: -1},
    });
    expect(gradientBlock(text)).toBeNull();
  });

  it('leaves a gradient written another way alone', () => {
    for (const image of [
      'linear-gradient(45deg, #fff, #000)',
      'linear-gradient(to bottom, #ffffff, #000000, #ff0000)',
      'linear-gradient(to top bottom, #ffffff, #000000)',
      'linear-gradient(to bottom, rgba(0,0,0,0.5), #000000)',
      'conic-gradient(#ffffff, #000000)',
    ]) {
      const text = COVER + layer('1em', image);
      expect(readGradient(text), image).toBeUndefined();
      expect(gradientBlock(text), image).toBe('custom');
      expect(patchGradient(text, DOWN), image).toBe(text);
      expect(patchBoxAttrs(text, {backgroundColor: '#000000'})).toBe(
        text.replace('#ffffff;', '#000000;'),
      );
      expect(mirrorBoxPatch(text, 'h')).toBeNull();
    }
    const inset =
      COVER +
      layer(null, 'radial-gradient(#ffffff, #000000)').replace(
        'inset: -1px',
        'inset: 2px',
      );
    expect(readGradient(inset)).toBeUndefined();
    expect(gradientBlock(inset)).toBe('custom');
  });

  it('needs a box settings element; an element elsewhere is not the gradient', () => {
    expect(gradientBlock('Hello')).toBe('no-box');
    expect(patchGradient('Hello', DOWN)).toBe('Hello');
    const apart = `${COVER}Hi${layer(null, 'radial-gradient(#ffffff, #000000)')}`;
    expect(readGradient(apart)).toBeNull();
  });

  it('refuses colors and steps the controls never make', () => {
    expect(() => patchGradient(COVER, {...DOWN, to: 'red'})).toThrow(
      RangeError,
    );
    expect(() => patchGradient(COVER, {...DOWN, to: '#000000"><b>'})).toThrow(
      RangeError,
    );
    expect(() =>
      patchGradient(COVER, {...DOWN, toward: {h: 2 as 1, v: 0}}),
    ).toThrow(RangeError);
  });
});

describe('the gradient and the box (patchBoxAttrs)', () => {
  it('a gradient patch writes the element and makes its first color the box color', () => {
    const text = 'Hi' + box('#000000');
    const next = patchBoxAttrs(text, {gradient: DOWN});
    expect(next).toBe(
      'Hi' +
        box('#ffffff') +
        layer('1em', 'linear-gradient(to bottom, #ffffff, #336699)'),
    );
    expect(readBoxSettings(next).values['background-color']).toBe('#ffffff');
    expect(patchBoxAttrs(next, {gradient: DOWN})).toBe(next);
    expect(patchBoxAttrs(next, {gradient: null})).toBe('Hi' + box('#ffffff'));
  });

  it('adds the box settings element a note without one needs', () => {
    const next = patchBoxAttrs('Hi', {gradient: DOWN});
    expect(readGradient(next)).toEqual(DOWN);
    expect(next.startsWith('Hi<div class="note-box-attributes"')).toBe(true);
  });

  it('a new box color moves the first color; no color takes the gradient out', () => {
    const on = patchBoxAttrs(COVER, {gradient: DOWN});
    const moved = patchBoxAttrs(on, {backgroundColor: '#FF0000'});
    expect(readGradient(moved)).toEqual({...DOWN, from: '#ff0000'});
    expect(readBoxSettings(moved).values['background-color']).toBe('#ff0000');
    const plain = patchBoxAttrs(on, {backgroundColor: null});
    expect(readGradient(plain)).toBeNull();
    expect(plain).toBe(`<div ${NBA} style="border-radius: 1em"></div>`);
  });

  it('the corners follow the box; a turn and the level leave it as it is', () => {
    const on = patchBoxAttrs(COVER, {gradient: DOWN});
    const round = patchBoxAttrs(on, {borderRadius: '50%'});
    expect(round).toContain('border-radius: 50%; background-image');
    const square = patchBoxAttrs(on, {borderRadius: null});
    expect(square).toContain('z-index: -1; background-image');
    const turned = patchBoxAttrs(on, {rotate: 10, level: 2});
    expect(turned.slice(turned.indexOf('</div>'))).toBe(
      on.slice(on.indexOf('</div>')),
    );
  });

  it('a gradient takes the soft edge out', () => {
    const edged = patchFeather(COVER, 0.09);
    expect(readFeather(edged)).toBeCloseTo(0.09, 6);
    const on = patchBoxAttrs(edged, {gradient: DOWN});
    expect(readFeather(on)).toBeNull();
    expect(readGradient(on)).toEqual(DOWN);
  });

  it('the flips turn it the other way; from the middle it stays', () => {
    const corner = patchBoxAttrs(COVER, {
      gradient: {...DOWN, toward: {h: 1, v: 1}},
    });
    expect(mirrorBoxPatch(corner, 'h')?.gradient?.toward).toEqual({
      h: -1,
      v: 1,
    });
    expect(mirrorBoxPatch(corner, 'v')?.gradient?.toward).toEqual({
      h: 1,
      v: -1,
    });
    expect(mirrorBoxPatch(corner, 'both')?.gradient?.toward).toEqual({
      h: -1,
      v: -1,
    });
    const down = patchBoxAttrs(COVER, {gradient: DOWN});
    expect(mirrorBoxPatch(down, 'h')?.gradient).toBeUndefined();
    const flipped = patchBoxAttrs(down, mirrorBoxPatch(down, 'v')!);
    expect(readGradient(flipped)?.toward).toEqual({h: 0, v: -1});
    const radial = patchBoxAttrs(COVER, {
      gradient: {...DOWN, toward: {h: 0, v: 0}},
    });
    expect(mirrorBoxPatch(radial, 'both')?.gradient).toBeUndefined();
  });
});

describe('the gradient is not part of the text', () => {
  it('the whole-note style wraps the text only', () => {
    const on = patchBoxAttrs('Hello' + COVER, {gradient: DOWN});
    const sized = patchWholeNoteStyle(on, {fontSize: '150%'});
    expect(readWholeNoteStyle(sized).fontPercent).toBe(150);
    expect(readGradient(sized)).toEqual(DOWN);
    expect(sized.startsWith('<div style="font-size: 150%">Hello</div>')).toBe(
      true,
    );
    expect(hasNoteText(patchBoxAttrs(COVER, {gradient: DOWN}))).toBe(false);
  });

  it('a box and its gradient put in alone count as a box added', () => {
    const text = 'Hello';
    expect(isBoxAddedOnly(text, patchBoxAttrs(text, {gradient: DOWN}))).toBe(
      true,
    );
    expect(isBoxAddedOnly(text, patchFeather(text + COVER, 0.09))).toBe(true);
    expect(
      isBoxAddedOnly(text, `${text}${COVER}<div style="color: red"></div>`),
    ).toBe(false);
  });
});

describe('looks keep the gradient', () => {
  const on = patchBoxAttrs('Hi' + box('#000000'), {
    gradient: {...DOWN, toward: {h: -1, v: 0}},
  });

  it('reads it, with the first color as the look color', () => {
    const look = readBoxLook(on);
    expect(look.backgroundColor).toBe('#ffffff');
    expect(look.gradient).toEqual({to: '#336699', toward: {h: -1, v: 0}});
    expect(readBoxLook('Hi' + COVER).gradient).toBeNull();
    expect(readBoxLook('Hi').gradient).toBeNull();
    expect(boxPartOf(look).gradient).toEqual(look.gradient);
  });

  it('applies it, and a plain look takes it out', () => {
    const look = readBoxLook(on);
    const other = applyBoxLook('Yo' + box('#ff0000'), look);
    expect(readGradient(other)).toEqual(readGradient(on));
    expect(applyBoxLook(other, look)).toBe(other);
    const plain = applyBoxLook(other, readBoxLook('Hi' + COVER));
    expect(readGradient(plain)).toBeNull();
    expect(readBoxSettings(plain).values['background-color']).toBe('#ffffff');
    expect(readGradient(clearBoxLook(on))).toBeNull();
  });

  it('a look from before v6.4 leaves the gradient, its color moving with the box', () => {
    const next = applyBoxLook(on, {backgroundColor: '#00ff00'});
    expect(readGradient(next)).toEqual({
      from: '#00ff00',
      to: '#336699',
      toward: {h: -1, v: 0},
    });
  });

  it('stores and compares it', () => {
    const look = readBoxLook(on);
    const back = parseBoxLook(JSON.parse(JSON.stringify(look)));
    expect(back).not.toBeNull();
    expect(sameBoxLook(back!, look)).toBe(true);
    expect(sameBoxLook(look, {...look, gradient: null})).toBe(false);
    expect(
      parseBoxLook({backgroundColor: null, gradient: look.gradient}),
    ).toBeNull();
    expect(
      parseBoxLook({
        backgroundColor: '#ffffff',
        gradient: {to: 'red', toward: {h: 0, v: 0}},
      }),
    ).toBeNull();
    expect(
      parseBoxLook({
        backgroundColor: '#ffffff',
        gradient: {to: '#000000', toward: {h: 3, v: 0}},
      }),
    ).toBeNull();
    expect(parseBoxLook({backgroundColor: '#ffffff', gradient: null})).toEqual({
      backgroundColor: '#ffffff',
      gradient: null,
    });
  });
});
