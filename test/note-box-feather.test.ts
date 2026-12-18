/**
 * Unit tests for src/utils/note-box-attrs/feather.ts — the soft edge
 * of a box (v6.3 Task 7.17). vitest globals: describe/it/expect.
 */

import {
  featherBlock,
  mirrorBoxPatch,
  patchBoxAttrs,
  patchFeather,
  patchWholeNoteStyle,
  readFeather,
  readWholeNoteStyle,
} from '../src/utils/note-box-attrs';
import {hasNoteText} from '../src/utils/box-look';

const NBA = 'class="note-box-attributes"';
const COVER = `<div ${NBA} style="background-color: #ffffff; border-radius: 1em"></div>`;
const edge = (
  radius: string | null,
  width: string,
  spread: string,
  color: string,
) =>
  `<div style="position: absolute; inset: 0; z-index: -1; ${radius ? `border-radius: ${radius}; ` : ''}box-shadow: 0 0 ${width}em ${spread}em ${color}"></div>`;

describe('patchFeather / readFeather', () => {
  it('puts the edge right after the box settings element, and takes it out', () => {
    const on = patchFeather(COVER, 0.09);
    expect(on).toBe(COVER + edge('1em', '0.06', '0.03', '#ffffff'));
    expect(readFeather(on)).toBeCloseTo(0.09, 6);
    expect(patchFeather(on, 0.03)).toBe(
      COVER + edge('1em', '0.02', '0.01', '#ffffff'),
    );
    expect(patchFeather(on, null)).toBe(COVER);
    expect(patchFeather(on, 0)).toBe(COVER);
    expect(readFeather(COVER)).toBeNull();
  });

  it('a box with text keeps it first, the edge after the element', () => {
    const text = `Hello${COVER}`;
    const on = patchFeather(text, 0.09);
    expect(on.startsWith(`Hello${COVER}<div style="position: absolute`)).toBe(
      true,
    );
    expect(hasNoteText(on)).toBe(true);
    expect(hasNoteText(patchFeather(COVER, 0.09))).toBe(false);
  });

  it('needs a box color; what can not be written is said', () => {
    expect(featherBlock('Hello')).toBe('no-box');
    expect(featherBlock(`<div ${NBA} style="border-radius: 1em"></div>`)).toBe(
      'no-color',
    );
    expect(featherBlock(COVER)).toBeNull();
    // A box settings element left open has no place after it.
    expect(featherBlock(`<div ${NBA} style="background-color: #fff">Hi`)).toBe(
      'no-box',
    );
    const odd = `${COVER}<div style="position: absolute; inset: 0; z-index: -1; box-shadow: 2px 2px 4px red"></div>`;
    expect(readFeather(odd)).toBeUndefined();
    expect(featherBlock(odd)).toBe('custom');
    expect(patchFeather(odd, 0.09)).toBe(odd);
    expect(patchFeather('Hello', 0.09)).toBe('Hello');
  });

  it('refuses a width that is no length', () => {
    expect(() => patchFeather(COVER, -1)).toThrow(RangeError);
    expect(() => patchFeather(COVER, NaN)).toThrow(RangeError);
  });

  it('an element of that shape elsewhere is not the edge', () => {
    const text = `${COVER}Hi${edge(null, '0.06', '0.03', 'red')}`;
    expect(readFeather(text)).toBeNull();
  });
});

describe('the edge follows the box (patchBoxAttrs)', () => {
  const on = patchFeather(COVER, 0.09);

  it('a new color and corners are written to the edge too', () => {
    const next = patchBoxAttrs(on, {
      backgroundColor: '#123456',
      borderRadius: '50%',
    });
    expect(next).toBe(
      `<div ${NBA} style="background-color: #123456; border-radius: 50%"></div>` +
        edge('50%', '0.06', '0.03', '#123456'),
    );
    expect(readFeather(next)).toBeCloseTo(0.09, 6);
  });

  it('a turn leaves it as it is', () => {
    const next = patchBoxAttrs(on, {rotate: 10});
    expect(next.endsWith(edge('1em', '0.06', '0.03', '#ffffff'))).toBe(true);
    expect(patchBoxAttrs(on, {})).toBe(on);
  });

  it('the flips swap its corners with the box’s', () => {
    const shaped = patchFeather(
      `<div ${NBA} style="background-color: #ffffff; border-radius: 1em 0 0 0"></div>`,
      0.09,
    );
    const patch = mirrorBoxPatch(shaped, 'h');
    expect(patch).not.toBeNull();
    const next = patchBoxAttrs(shaped, patch!);
    expect(next).toMatch(/border-radius: 0 1em 0 0; box-shadow/);
  });

  it('goes with the color', () => {
    const next = patchBoxAttrs(`Hi${on}`, {backgroundColor: null});
    expect(next).toBe(`Hi<div ${NBA} style="border-radius: 1em"></div>`);
    // A note with text loses the box settings element too when nothing is left.
    expect(
      patchBoxAttrs(
        `Hi${patchFeather(`<div ${NBA} style="background-color: #fff"></div>`, 0.09)}`,
        {
          backgroundColor: null,
        },
      ),
    ).toBe('Hi');
  });
});

describe('the edge is not part of the text', () => {
  it('the whole-note style wraps the text only', () => {
    const text = `Hi${patchFeather(COVER, 0.09)}`;
    const sized = patchWholeNoteStyle(text, {fontSize: '150%'});
    expect(sized.startsWith('<div style="font-size: 150%">Hi</div><div')).toBe(
      true,
    );
    expect(readWholeNoteStyle(sized).fontSize).toBe('150%');
    expect(readFeather(sized)).toBeCloseTo(0.09, 6);
  });

  it('a box settings element that holds the text keeps its wrapper', () => {
    const text = patchFeather(
      `<div ${NBA} style="background-color: #ffffff">Hello</div>`,
      0.09,
    );
    expect(readFeather(text)).toBeCloseTo(0.09, 6);
    const mirrored = patchWholeNoteStyle(text, {flip: 'h'});
    expect(mirrored).toMatch(
      /^<div class="note-box-attributes" style="background-color: #ffffff"><div style="transform: scaleX\(-1\)">Hello<\/div><\/div><div style="position/,
    );
  });
});
