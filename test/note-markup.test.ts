/**
 * Unit tests for src/utils/note-markup.ts.
 * vitest globals: describe/it/expect — no explicit imports.
 */

import {hasNoteText} from '../src/utils/box-look';
import {readTextTransform} from '../src/utils/note-box-attrs';
import {
  decodeCharRefs,
  firstTextOffset,
  hasTextOutsideTags,
  isStylableSelection,
  noteSnippet,
  plainNoteText,
  readTagAttributes,
  renderedTextRanges,
  scanTags,
  stylableRange,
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
    expect(runs('a < b and <3 and </ 3')).toEqual(['a < b and <3 and </ 3']);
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

  it('a quoted attribute value may contain > and <', () => {
    expect(runs('<a href="/posts?tags=score:>10">link</a>')).toEqual(['link']);
    expect(runs("<a href='/posts?tags=score:<10'>link</a>")).toEqual(['link']);
    expect(runs('<span title = "a > b">x</span>')).toEqual(['x']);
  });

  it('a quote is only a quote after =', () => {
    expect(runs('<b "x>bold</b>')).toEqual(['bold']);
    expect(runs("<a href=it's>link</a>")).toEqual(['link']);
    expect(runs('say "<b>hi</b>" twice')).toEqual(['say "', 'hi', '" twice']);
  });

  it('a tag the text ends in swallows the rest, as in the HTML parser', () => {
    expect(runs('before <a href="x>text')).toEqual(['before ']);
    expect(runs('before <b and <i>more</i>')).toEqual(['before ', 'more']);
    expect(runs('before <b')).toEqual(['before ']);
  });

  it('stays fast on many unterminated quoted values', () => {
    const text =
      '<a x="' +
      "<a y='".repeat(30_000) +
      '<a z="'.repeat(30_000) +
      'x'.repeat(100_000);
    const t0 = performance.now();
    renderedTextRanges(text);
    expect(performance.now() - t0).toBeLessThan(500);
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

  it('a selection inside a quoted value is not text', () => {
    expect(stylable('<a href="/posts?tags=score:>|10|">link</a>')).toBe(false);
    expect(stylable('<a href="/posts?tags=score:>10">|link|</a>')).toBe(true);
  });

  it('accepts elements whose end tag HTML lets you leave out', () => {
    expect(stylable('|<ruby>漢<rt>かん</ruby> text|')).toBe(true);
    expect(stylable('|one<p>two|')).toBe(true);
    expect(stylable('|<ul><li>one<li>two</ul>|')).toBe(true);
    expect(stylable('|<div><p>one</div> two|')).toBe(true);
  });

  it('still refuses a pair cut in half around such an element', () => {
    expect(stylable('<p>one|</p>two|')).toBe(false);
    expect(stylable('<b>a|<p>b</b>|')).toBe(false);
    expect(stylable('|<b>a<p>b|</b>')).toBe(false);
  });
});

describe('stylableRange (v6.0.1)', () => {
  const T =
    '<div style="font-size: 125%"><big><b>This <i>is</i> tennis wear, you know!?</b></big></div>\n' +
    '<div class="note-box-attributes" style="background-color: #fff"></div>';
  const CORE = 'This <i>is</i> tennis wear, you know!?';
  const at = (s: string): number => T.indexOf(s);
  const range = (start: number, end: number): string | null => {
    const r = stylableRange(T, start, end);
    return r && T.slice(r.start, r.end);
  };

  it('keeps a stylable selection as it is', () => {
    expect(range(at('This'), at('!?') + 2)).toBe(CORE);
    expect(range(at('<i>'), at('</i>') + 4)).toBe('<i>is</i>');
  });

  it('takes away closing tags whose opening one is before it', () => {
    expect(range(at('This'), at('</div>') + 6)).toBe(CORE);
  });

  it('takes away opening tags whose closing one is after it', () => {
    expect(range(at('<big>'), at('!?') + 2)).toBe(CORE);
  });

  it('takes away a tag cut in half and the white space between tags', () => {
    // The <b> pair is whole inside, so it stays.
    expect(range(at('ig><b>'), T.length)).toBe(`<b>${CORE}</b>`);
    expect(range(0 + 3, at('!?') + 2)).toBe(CORE);
  });

  it('keeps whole pairs at the ends', () => {
    expect(range(0, T.length)).toBe(T);
  });

  it('refuses a tag between two pieces of text', () => {
    expect(range(at('This'), at('</i>'))).toBeNull();
    expect(range(at('is</i>'), at('!?') + 2)).toBeNull();
  });

  it('refuses a selection without text', () => {
    expect(range(at('</b>'), at('<div class'))).toBeNull();
    expect(range(5, 5)).toBeNull();
  });

  it('is linear on hostile text', () => {
    const text = '</b>'.repeat(50_000) + 'x' + '<b>'.repeat(50_000);
    const t0 = performance.now();
    expect(stylableRange(text, 0, text.length)).toEqual({
      start: 200_000,
      end: 200_001,
    });
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe('readTagAttributes', () => {
  /** Name and decoded value of each attribute of the first tag. */
  const attrs = (text: string) =>
    readTagAttributes(text, scanTags(text)[0]).map(a => [a.name, a.value]);

  it('reads quoted, unquoted and empty values', () => {
    expect(attrs('<div a="1" b=\'2\' c=3 d e = "5">')).toEqual([
      ['a', '1'],
      ['b', '2'],
      ['c', '3'],
      ['d', ''],
      ['e', '5'],
    ]);
  });

  it('lowercases names and keeps the first of a repeated name', () => {
    expect(attrs('<DIV Class="a" class="b" STYLE="x">')).toEqual([
      ['class', 'a'],
      ['style', 'x'],
    ]);
  });

  it('lets a quoted value hold > and the other quote', () => {
    expect(
      attrs('<a href="/posts?tags=score:>10" title=\'say "hi"\'>'),
    ).toEqual([
      ['href', '/posts?tags=score:>10'],
      ['title', 'say "hi"'],
    ]);
  });

  it('splits attributes written without spaces or with slashes', () => {
    expect(attrs('<div a="1"b="2"/c/>')).toEqual([
      ['a', '1'],
      ['b', '2'],
      ['c', ''],
    ]);
  });

  it('gives each attribute its place in the text', () => {
    const text = '<div  class="x"  style=y>';
    const [cls, style] = readTagAttributes(text, scanTags(text)[0]);
    expect(text.slice(cls.start, cls.end)).toBe('class="x"');
    expect(text.slice(style.start, style.end)).toBe('style=y');
  });

  it('decodes character references in values', () => {
    expect(
      attrs('<div style="font-family: &quot;A&#39;s&#x22;; a: &amp;lt;">'),
    ).toEqual([['style', 'font-family: "A\'s"; a: &lt;']]);
  });
});

describe('decodeCharRefs', () => {
  it('leaves what is not a reference alone', () => {
    expect(decodeCharRefs('a & b &foo; &#0; &#xD800; &nbsp;')).toBe(
      'a & b &foo; &#0; &#xD800; \u00a0',
    );
  });
});

describe('plainNoteText', () => {
  it('drops tags, decodes references and keeps line breaks', () => {
    expect(plainNoteText('<b>a</b> &amp; <i>b</i>\nc &lt;d&gt;')).toBe(
      'a & b\nc <d>',
    );
  });

  it('reads a quoted > inside a tag as part of the tag', () => {
    expect(plainNoteText('<span title="1 > 0">x</span>y')).toBe('xy');
  });

  it('drops an unclosed tag at the end, like the tokenizer', () => {
    expect(plainNoteText('text <b class="x')).toBe('text ');
  });
});

describe('comments (v6.0 audit)', () => {
  it('a comment shows nothing and holds no tags', () => {
    expect(runs('a<!-- <b>x</b> -->b')).toEqual(['a', 'b']);
    expect(scanTags('a<!-- <b>x</b> -->b')).toEqual([
      {start: 1, end: 18, name: '', nameEnd: 5, kind: 'void'},
    ]);
    expect(plainNoteText('Hi<!-- note to self -->!')).toBe('Hi!');
  });

  it('the short forms and one never closed', () => {
    expect(runs('a<!-->b')).toEqual(['a', 'b']);
    expect(runs('a<!--->b')).toEqual(['a', 'b']);
    expect(runs('a<!-- b')).toEqual(['a']);
    expect(runs('a<!-- > -- > b-->c')).toEqual(['a', 'c']);
  });

  it('a selection may hold a comment but not cut into one', () => {
    expect(stylable('|a<!-- x -->b|')).toBe(true);
    expect(stylable('|a<!-- x| -->b')).toBe(false);
  });

  it('a commented-out box settings element is not one', () => {
    const text =
      'Hi<!-- <div class="note-box-attributes" style="background-color: red"></div> -->';
    expect(hasNoteText(text)).toBe(true);
    expect(noteSnippet(text)).toBe('Hi');
  });
});

describe('linear on hostile note text (v6.0 audit)', () => {
  // Each of these took seconds on a post of such notes when written
  // as a regex that may start anywhere.
  const within = (run: () => void, ms: number): void => {
    const t0 = performance.now();
    run();
    expect(performance.now() - t0).toBeLessThan(ms);
  };

  it('noteSnippet and hasTextOutsideTags', () => {
    const open = '<'.repeat(200000);
    within(() => noteSnippet(open), 400);
    within(() => hasTextOutsideTags(open), 400);
    expect(hasTextOutsideTags('<b> </b>\n<br>')).toBe(false);
    expect(hasTextOutsideTags('<b>x</b>')).toBe(true);
    expect(noteSnippet('<b>Hi</b>\n\n<i>there</i>')).toBe('Hi there');
    expect(noteSnippet('<br>', 'Cover')).toBe('Cover');
  });

  it('readTextTransform', () => {
    within(() => {
      expect(readTextTransform('a'.repeat(200000))).toBeUndefined();
    }, 400);
    expect(readTextTransform('scaleX(-1) scaleY(-1)')?.flip).toBe('both');
    expect(readTextTransform('scaleX(-1)x')).toBeUndefined();
  });

  it('hasNoteText', () => {
    within(() => hasNoteText('<'.repeat(200000)), 400);
    expect(hasNoteText('<div class="note-box-attributes"></div>')).toBe(false);
    expect(hasNoteText('Hi<div class="note-box-attributes"></div>')).toBe(true);
  });
});

describe('firstTextOffset (v6.0.1)', () => {
  it('is the first shown character that is not white space', () => {
    expect(firstTextOffset('<div a="b"></div>\n  <b>hi</b>')).toBe(23);
    expect(firstTextOffset('hi')).toBe(0);
  });

  it('is null without shown text', () => {
    expect(firstTextOffset('<div></div>\n <!-- x -->')).toBeNull();
    expect(firstTextOffset('')).toBeNull();
  });
});
