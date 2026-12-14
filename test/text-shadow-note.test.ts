import {describe, expect, it} from 'vitest';
import {
  patchTextShadow,
  readTextShadow,
  textShadowAt,
} from '../src/utils/note-box-attrs';
import {effectEntry, formatShadowEntry} from '../src/utils/text-shadow';

const SHADOW = effectEntry({x: 0.1, y: 0.1, blur: 0, color: '#000000'});
const GLOW = effectEntry({x: 0, y: 0, blur: 0.15, color: '#ffffff'});
const STROKE = '0 -1px 0 #f00, 1px 0 0 #f00, 0 1px 0 #f00, -1px 0 0 #f00';
const BOX =
  '<div class="note-box-attributes" style="background-color: #ffffff;"></div>';
const shown = (text: string) => {
  const {shadow, custom} = readTextShadow(text);
  return {shadow: shadow && formatShadowEntry(shadow), custom};
};

describe('patchTextShadow', () => {
  it('plain text gets a div with the shadow, after the box settings', () => {
    const next = patchTextShadow(`Hello${BOX}`, SHADOW);
    expect(next).toBe(
      `<div style="text-shadow: 0.1em 0.1em #000000">Hello</div>${BOX}`,
    );
    expect(shown(next)).toEqual({shadow: '0.1em 0.1em #000000', custom: false});
  });

  it('a stroke on the div is kept in front of the shadow', () => {
    const text = `<div style="font-size: 120%; text-shadow: ${STROKE}">Hi</div>`;
    const next = patchTextShadow(text, SHADOW);
    expect(next).toBe(
      `<div style="font-size: 120%; text-shadow: ${STROKE}, 0.1em 0.1em #000000">Hi</div>`,
    );
    expect(shown(next).shadow).toBe('0.1em 0.1em #000000');
  });

  it('a stroke on part of the text gets the shadow too, or it would hide it', () => {
    const text = `Hi <span style="text-shadow: ${STROKE}">there</span>`;
    const next = patchTextShadow(text, SHADOW);
    expect(next).toBe(
      `<div style="text-shadow: 0.1em 0.1em #000000">Hi <span style="text-shadow: ${STROKE}, 0.1em 0.1em #000000">there</span></div>`,
    );
  });

  it('a new shadow replaces the old one; none takes it out, strokes kept', () => {
    const text = `<div style="text-shadow: ${STROKE}, 0.1em 0.1em #000000">Hi <span style="text-shadow: 0.1em 0.1em #000000">x</span></div>`;
    const glow = patchTextShadow(text, GLOW);
    expect(glow).toBe(
      `<div style="text-shadow: ${STROKE}, 0 0 0.15em #ffffff">Hi <span style="text-shadow: 0 0 0.15em #ffffff">x</span></div>`,
    );
    expect(patchTextShadow(glow, null)).toBe(
      `<div style="text-shadow: ${STROKE}">Hi <span>x</span></div>`,
    );
  });

  it('a div with nothing but the shadow goes away with it', () => {
    const next = patchTextShadow(patchTextShadow(`Hello${BOX}`, SHADOW), null);
    expect(next).toBe(`Hello${BOX}`);
  });

  it('none stays none when the shadow goes, and shows it while there', () => {
    const text = '<div style="text-shadow: none">Hi</div>';
    const on = patchTextShadow(text, SHADOW);
    expect(on).toBe('<div style="text-shadow: 0.1em 0.1em #000000">Hi</div>');
    expect(patchTextShadow(text, null)).toBe(text);
  });

  it('a value it can’t split leaves the text as it is', () => {
    const text =
      '<div style="text-shadow: 0 0 10px white, 0 0 20px white, 0 0 30px white">Hi</div>';
    expect(readTextShadow(text)).toEqual({shadow: null, custom: true});
    expect(patchTextShadow(text, SHADOW)).toBe(text);
  });

  it('reads the shadow a single-shadow span carries', () => {
    expect(
      shown('<span style="text-shadow: 3px 3px #c24d00">Hi</span>').shadow,
    ).toBe('3px 3px #c24d00');
  });
});

describe('textShadowAt', () => {
  const text = `<div style="text-shadow: ${STROKE}">ab <span style="text-shadow: 1px 1px #000">cd</span> ef</div>`;
  const at = (word: string) => {
    const i = text.indexOf(word);
    return textShadowAt(text, i, i + word.length);
  };

  it('the innermost element around the selection that declares one', () => {
    expect(at('cd')).toBe('1px 1px #000');
    expect(at('ab')).toBe(STROKE);
    expect(at('ef')).toBe(STROKE);
  });

  it('a selection across elements gets the one around all of it', () => {
    const from = text.indexOf('ab');
    const to = text.indexOf('ef') + 2;
    expect(textShadowAt(text, from, to)).toBe(STROKE);
  });

  it('none around: null', () => {
    expect(textShadowAt('plain <b>x</b>', 7, 8)).toBeNull();
  });
});
