/**
 * Unit tests for src/utils/note-markup.ts.
 * vitest globals: describe/it/expect — no explicit imports.
 */

import {
  isStylableSelection,
  renderedTextRanges,
} from '../src/utils/note-markup';

/** The rendered runs as strings. */
function runs(text: string): string[] {
  return renderedTextRanges(text).map(r => text.slice(r.start, r.end));
}

/** `|` marks the selection's two ends: `<b>|bold|</b>`. */
function stylable(marked: string): boolean {
  const start = marked.indexOf('|');
  const end = marked.indexOf('|', start + 1) - 1;
  return isStylableSelection(marked.replace(/\|/g, ''), start, end);
}

describe('renderedTextRanges', () => {
  it('plain text is one run', () => {
    expect(runs('hello world')).toEqual(['hello world']);
  });

  it('leaves the tags out', () => {
    expect(runs('a <b>bold</b> c')).toEqual(['a ', 'bold', ' c']);
  });

  it('leaves attributes out with the tag', () => {
    expect(
      runs('<span style="color: #E0A0A0; font-size: 150%"><b>Hi!!</b></span>'),
    ).toEqual(['Hi!!']);
  });

  it('handles void and self-closing tags', () => {
    expect(runs('one<br>two<br/>three<br />four')).toEqual([
      'one',
      'two',
      'three',
      'four',
    ]);
  });

  it('a "<" that opens no tag is text', () => {
    expect(runs('a < b and <3 and <b')).toEqual(['a < b and <3 and <b']);
  });

  it('gives positions in the original string', () => {
    expect(renderedTextRanges('<b>xy</b>z')).toEqual([
      {start: 3, end: 5},
      {start: 9, end: 10},
    ]);
  });

  it('empty text has no runs', () => {
    expect(renderedTextRanges('')).toEqual([]);
    expect(renderedTextRanges('<b></b>')).toEqual([]);
  });

  it('stays fast on a long unterminated tag', () => {
    const text = '<a ' + 'x'.repeat(200_000) + '<a '.repeat(20_000);
    const t0 = performance.now();
    renderedTextRanges(text);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe('isStylableSelection', () => {
  it('text inside one run', () => {
    expect(stylable('he|llo wor|ld')).toBe(true);
    expect(stylable('<b>|bold|</b>')).toBe(true);
    expect(stylable('<span style="color: red"><b>It|s the|!!</b></span>')).toBe(
      true,
    );
  });

  it('a collapsed selection is not stylable', () => {
    expect(isStylableSelection('hello', 2, 2)).toBe(false);
  });

  it('an end inside a tag is not stylable', () => {
    // The case from the report: starts inside the span's attributes.
    expect(
      stylable(
        '<span style="color: red; font-size:| 150%; font-family: comic"><b>It is|!!</b></span>',
      ),
    ).toBe(false);
    expect(stylable('|text<|/b>')).toBe(false);
    expect(stylable('<|b>text|</b>')).toBe(false);
  });

  it('whole tag pairs inside the selection are fine', () => {
    expect(stylable('|a <b>bold</b> c|')).toBe(true);
    expect(stylable('<span>|<b>bold</b>|</span>')).toBe(true);
    // What the ruby button leaves selected.
    expect(stylable('<ruby>|base<rt>reading</rt>|</ruby>')).toBe(true);
    expect(stylable('|one<br>two|')).toBe(true);
  });

  it('half of a tag pair is not stylable', () => {
    expect(stylable('a <b>bo|ld</b> c|')).toBe(false);
    expect(stylable('|a <b>bo|ld</b> c')).toBe(false);
    expect(stylable('<b>|bold</b>|')).toBe(false);
    expect(stylable('|<b>one</b><i>two|</i>')).toBe(false);
  });

  it('crossed pairs are not stylable', () => {
    expect(stylable('|<b>one<i>two</b>three</i>|')).toBe(false);
  });

  it('tags with nothing rendered between them are not stylable', () => {
    expect(stylable('a|<br>|b')).toBe(false);
    expect(stylable('a|<b></b>|b')).toBe(false);
  });

  it('tag names match regardless of case', () => {
    expect(stylable('|<B>bold</b>|')).toBe(true);
  });
});
