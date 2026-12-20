/**
 * Unit tests for the page background of a box (v6.5, Task 7.23):
 * `PAGE_BACKGROUND` through `patchBoxAttrs`, the page's text color it
 * brings (`THEME_TEXT_COLOR`), the Edge and Gradient blocks, the caret
 * of a cover with no text, and the looks of the Presets row.
 * vitest globals: describe/it/expect — no explicit imports.
 */

import {
  applyBoxLook,
  parseBoxLook,
  readBoxLook,
  sameBoxLook,
} from '../src/utils/box-look';
import {
  PAGE_BACKGROUND,
  THEME_TEXT_COLOR,
  addThemeTextColor,
  blankNoteCaret,
  featherBlock,
  gradientBlock,
  isPageBackground,
  isThemeTextColor,
  patchBoxAttrs,
  patchFeather,
  patchWholeNoteStyle,
  readBoxSettings,
  readFeather,
  readGradient,
  readWholeNoteStyle,
  removeThemeTextColor,
} from '../src/utils/note-box-attrs';

const COVER = (color: string) =>
  `<div class="note-box-attributes" style="background-color: ${color}"></div>`;
const THEMED = (inner: string) =>
  `<div style="color: var(--text-color)">${inner}</div>`;
const PAGE = PAGE_BACKGROUND;

describe('isPageBackground / isThemeTextColor', () => {
  it('reads the value however it is spaced, `var` in any case', () => {
    expect(isPageBackground('var(--body-background-color)')).toBe(true);
    expect(isPageBackground(' VAR( --body-background-color ) ')).toBe(true);
    expect(isThemeTextColor('var( --text-color )')).toBe(true);
  });

  it('a property name is case-sensitive; other values are not it', () => {
    expect(isPageBackground('var(--Body-Background-Color)')).toBe(false);
    expect(isPageBackground('var(--body-background-color, red)')).toBe(false);
    expect(isPageBackground('#ffffff')).toBe(false);
    expect(isPageBackground(undefined)).toBe(false);
    expect(isThemeTextColor('var(--text-color-muted)')).toBe(false);
    expect(isThemeTextColor(null)).toBe(false);
  });

  it('a box in it keeps its color: Danbooru computes it opaque', () => {
    expect(readBoxSettings(`Hi${COVER(PAGE)}`).values).toEqual({
      'background-color': PAGE,
    });
  });
});

describe('patchBoxAttrs to the page background', () => {
  it('sets the color and wraps the text in the page’s text color', () => {
    expect(
      patchBoxAttrs(`Hi${COVER('#ffffff')}`, {backgroundColor: PAGE}),
    ).toBe(`${THEMED('Hi')}${COVER(PAGE)}`);
    expect(patchBoxAttrs('Hi', {backgroundColor: PAGE})).toBe(
      `${THEMED('Hi')}${COVER(PAGE)}`,
    );
  });

  it('a note with no text gets an empty div at its start', () => {
    expect(patchBoxAttrs(COVER('#ffffff'), {backgroundColor: PAGE})).toBe(
      `${THEMED('')}${COVER(PAGE)}`,
    );
  });

  it('adds the color to the div that holds the text, unless it has one', () => {
    const sized = `<div style="font-size: 140%">Hi</div>${COVER('#fff')}`;
    expect(patchBoxAttrs(sized, {backgroundColor: PAGE})).toBe(
      `<div style="font-size: 140%; color: var(--text-color)">Hi</div>${COVER(PAGE)}`,
    );
    const own = `<div style="color: red">Hi</div>${COVER('#fff')}`;
    expect(patchBoxAttrs(own, {backgroundColor: PAGE})).toBe(
      `<div style="color: red">Hi</div>${COVER(PAGE)}`,
    );
  });

  it('changes nothing on a box in it already, however written', () => {
    const t = `Hi${COVER('var( --body-background-color )')}`;
    expect(patchBoxAttrs(t, {backgroundColor: PAGE})).toBe(t);
  });

  it('a later change of corners leaves the text color alone', () => {
    const t = `Hi${COVER(PAGE)}`;
    expect(patchBoxAttrs(t, {borderRadius: '50%'})).toBe(
      'Hi<div class="note-box-attributes" style="background-color: var(--body-background-color); border-radius: 50%"></div>',
    );
  });

  it('takes the soft edge and the gradient out', () => {
    const edged = patchFeather(`Hi${COVER('#ffffff')}`, 0.2);
    expect(readFeather(edged)).toBeCloseTo(0.2);
    expect(patchBoxAttrs(edged, {backgroundColor: PAGE})).toBe(
      `${THEMED('Hi')}${COVER(PAGE)}`,
    );
    const graded = patchBoxAttrs(`Hi${COVER('#ffffff')}`, {
      gradient: {from: '#ffffff', to: '#000000', toward: {h: 0, v: 1}},
    });
    expect(readGradient(graded)).not.toBeNull();
    expect(patchBoxAttrs(graded, {backgroundColor: PAGE})).toBe(
      `${THEMED('Hi')}${COVER(PAGE)}`,
    );
  });

  it('refuses another var()', () => {
    expect(() =>
      patchBoxAttrs('Hi', {backgroundColor: 'var(--note-body-background)'}),
    ).toThrow(RangeError);
  });
});

describe('patchBoxAttrs out of the page background', () => {
  const page = `${THEMED('Hi')}${COVER(PAGE)}`;

  it('a color takes the page’s text color off again', () => {
    expect(patchBoxAttrs(page, {backgroundColor: '#123456'})).toBe(
      `Hi${COVER('#123456')}`,
    );
  });

  it('so does taking the color out, and a gradient', () => {
    expect(patchBoxAttrs(page, {backgroundColor: null})).toBe('Hi');
    const graded = patchBoxAttrs(page, {
      gradient: {from: '#ffffff', to: '#000000', toward: {h: 0, v: 1}},
    });
    expect(graded.startsWith('Hi<div class="note-box-attributes"')).toBe(true);
    expect(readGradient(graded)?.from).toBe('#ffffff');
  });

  it('the empty div of a note with no text goes with it', () => {
    expect(
      patchBoxAttrs(`${THEMED('')}${COVER(PAGE)}`, {
        backgroundColor: '#ffffff',
      }),
    ).toBe(COVER('#ffffff'));
  });

  it('keeps the div’s other style, and a text color of its own', () => {
    const sized = `<div style="font-size: 140%; color: var(--text-color)">Hi</div>${COVER(PAGE)}`;
    expect(patchBoxAttrs(sized, {backgroundColor: '#ffffff'})).toBe(
      `<div style="font-size: 140%">Hi</div>${COVER('#ffffff')}`,
    );
    const own = `<div style="color: red">Hi</div>${COVER(PAGE)}`;
    expect(patchBoxAttrs(own, {backgroundColor: '#ffffff'})).toBe(
      `<div style="color: red">Hi</div>${COVER('#ffffff')}`,
    );
  });
});

describe('the Edge and Gradient blocks', () => {
  it('a box in the page background takes neither', () => {
    expect(featherBlock(`Hi${COVER(PAGE)}`)).toBe('page');
    expect(gradientBlock(`Hi${COVER(PAGE)}`)).toBe('page');
    expect(featherBlock(`Hi${COVER('#ffffff')}`)).toBeNull();
    expect(gradientBlock(`Hi${COVER('#ffffff')}`)).toBeNull();
  });

  it('a soft edge asked for there is not written', () => {
    const t = `Hi${COVER(PAGE)}`;
    expect(patchFeather(t, 0.2)).toBe(t);
  });
});

describe('the page’s text color on the whole note', () => {
  it('reads the div’s color as written', () => {
    expect(readWholeNoteStyle(THEMED('Hi')).color).toBe(THEME_TEXT_COLOR);
    expect(readWholeNoteStyle('Hi').color).toBeNull();
  });

  it('writes only that color, or none', () => {
    expect(patchWholeNoteStyle('Hi', {color: THEME_TEXT_COLOR})).toBe(
      THEMED('Hi'),
    );
    expect(patchWholeNoteStyle(THEMED('Hi'), {color: null})).toBe('Hi');
    expect(() =>
      patchWholeNoteStyle('Hi', {color: 'red' as typeof THEME_TEXT_COLOR}),
    ).toThrow(RangeError);
  });

  it('add and remove leave a color of the note’s own', () => {
    const own = '<div style="color: red">Hi</div>';
    expect(addThemeTextColor(own)).toBe(own);
    expect(removeThemeTextColor(own)).toBe(own);
    expect(removeThemeTextColor(THEMED('Hi'))).toBe('Hi');
  });
});

describe('blankNoteCaret', () => {
  it('inside the empty div at the start of a note with no text', () => {
    const t = `${THEMED('')}${COVER(PAGE)}`;
    expect(blankNoteCaret(t)).toBe(THEMED('').length - '</div>'.length);
  });

  it('the start without one, null for a note with text', () => {
    expect(blankNoteCaret(COVER('#ffffff'))).toBe(0);
    expect(blankNoteCaret('')).toBe(0);
    expect(blankNoteCaret(`Hi${COVER(PAGE)}`)).toBeNull();
  });

  it('typed there, the text has the color', () => {
    const t = `${THEMED('')}${COVER(PAGE)}`;
    const at = blankNoteCaret(t)!;
    const typed = t.slice(0, at) + 'Hi' + t.slice(at);
    expect(typed).toBe(`${THEMED('Hi')}${COVER(PAGE)}`);
    expect(readWholeNoteStyle(typed).color).toBe(THEME_TEXT_COLOR);
  });
});

describe('looks in the page background', () => {
  it('reads as the page background with no gradient', () => {
    const look = readBoxLook(`${THEMED('Hi')}${COVER(PAGE)}`);
    expect(look.backgroundColor).toBe(PAGE);
    expect(look.gradient).toBeNull();
  });

  it('is stored and read back; never with a gradient', () => {
    const look = {backgroundColor: PAGE, gradient: null};
    const back = parseBoxLook(JSON.parse(JSON.stringify(look)));
    expect(back && sameBoxLook(back, look)).toBe(true);
    expect(
      parseBoxLook({
        backgroundColor: PAGE,
        gradient: {to: '#000000', toward: {h: 0, v: 1}},
      }),
    ).toBeNull();
    expect(parseBoxLook({backgroundColor: 'var(--anything)'})).toBeNull();
  });

  it('applied to a note, brings the text color; left, takes it away', () => {
    const page = applyBoxLook(`Hi${COVER('#ffffff')}`, {backgroundColor: PAGE});
    expect(page).toBe(`${THEMED('Hi')}${COVER(PAGE)}`);
    expect(applyBoxLook(page, {backgroundColor: PAGE})).toBe(page);
    expect(applyBoxLook(page, {backgroundColor: '#ffffff'})).toBe(
      `Hi${COVER('#ffffff')}`,
    );
  });
});
