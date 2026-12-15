/**
 * Unit tests for src/utils/note-fonts.ts and the whole-note
 * `font-family` of note-box-attrs (v6.1 Task 7.3). vitest globals.
 */

import {
  patchWholeNoteStyle,
  readWholeNoteStyle,
} from '../src/utils/note-box-attrs';
import {NOTE_FONTS, noteFontOf} from '../src/utils/note-fonts';

describe('noteFontOf', () => {
  it.each([
    ['', ''],
    [null, ''],
    ['comic', 'comic'],
    ['"Slab  Sans"', "'slab sans'"],
    ["'formal cursive', serif", "'formal cursive'"],
    ['Comic Sans MS', 'comic'],
    ['Arial Narrow', 'narrow'],
    ['Rockwell', "'slab serif'"],
    ['Impact', "'slab sans'"],
  ])('%s → %s', (value, font) => {
    expect(noteFontOf(value)?.value).toBe(font);
  });

  it('is null for a font Danbooru does not serve', () => {
    expect(noteFontOf('Arial')).toBeNull();
    expect(noteFontOf('serif, comic')).toBeNull();
  });

  it('Default first, then twelve fonts, two-word ones single-quoted', () => {
    expect(NOTE_FONTS).toHaveLength(13);
    expect(NOTE_FONTS[0]).toEqual({label: 'Default', value: ''});
    for (const f of NOTE_FONTS.slice(1)) {
      expect(f.value).toBe(f.label.includes(' ') ? `'${f.label}'` : f.label);
    }
  });
});

describe('whole-note font-family', () => {
  it('reads the innermost element that holds all of the text', () => {
    expect(
      readWholeNoteStyle(
        '<div style="font-family: comic"><span style="font-family: hand">Hi</span></div>',
      ).fontFamily,
    ).toBe('hand');
    expect(readWholeNoteStyle('<font face="mono">Hi</font>').fontFamily).toBe(
      'mono',
    );
    expect(
      readWholeNoteStyle('Hi <span style="font-family: hand">there</span>')
        .fontFamily,
    ).toBeNull();
  });

  it('writes it on the wrapper and takes the inner ones off', () => {
    expect(
      patchWholeNoteStyle('<font face="mono" color="red">Hi</font>', {
        fontFamily: 'print',
      }),
    ).toBe('<div style="font-family: print"><font color="red">Hi</font></div>');
    expect(
      patchWholeNoteStyle('<div style="font-family: comic">Hi</div>', {
        fontFamily: null,
      }),
    ).toBe('Hi');
  });

  it('refuses a value that could end the declaration', () => {
    expect(() =>
      patchWholeNoteStyle('Hi', {fontFamily: 'comic; color: red'}),
    ).toThrow(RangeError);
  });
});
