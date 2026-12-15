/**
 * Unit tests for src/utils/selection-markup.ts and the helpers it adds
 * to note-markup (`quoteAttr`, `matchTagPairs`) — v6.1 Task 7.6.
 * vitest globals.
 */

import {
  matchTagPairs,
  quoteAttr,
  readTagAttributes,
  scanTags,
} from '../src/utils/note-markup';
import {
  clearInnerSpanStyle,
  peelWholeElements,
  readTagStyle,
  rebuildOpenTag,
  spanOpenTag,
  unwrapInnerTags,
} from '../src/utils/selection-markup';
import {StyleMap} from '../src/utils/style-attr';

const all = (text: string) => ({start: 0, end: text.length});

describe('matchTagPairs', () => {
  const pairsOf = (text: string): Array<[string, string]> => {
    const tags = scanTags(text);
    return [...matchTagPairs(tags)].map(([o, c]) => [
      text.slice(tags[o].start, tags[o].end),
      text.slice(tags[c].start, tags[c].end),
    ]);
  };

  it('pairs nested tags', () => {
    expect(pairsOf('<b><i>x</i></b>')).toEqual([
      ['<i>', '</i>'],
      ['<b>', '</b>'],
    ]);
  });

  it('a close tag ends its nearest open one, leaving those after unpaired', () => {
    expect(pairsOf('<b><i>x</b>')).toEqual([['<b>', '</b>']]);
  });

  it('a close tag with no open one pairs with nothing', () => {
    expect(pairsOf('x</b><i>y</i>')).toEqual([['<i>', '</i>']]);
  });

  it('is linear on hostile text', () => {
    const text = '<b>'.repeat(50_000) + '</i>'.repeat(50_000);
    const t0 = performance.now();
    expect(matchTagPairs(scanTags(text)).size).toBe(0);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe('quoteAttr', () => {
  it.each([
    ['plain', '"plain"'],
    ["font-family: 'slab sans'", '"font-family: \'slab sans\'"'],
    ['font-family: "slab sans"', '\'font-family: "slab sans"\''],
    ['"a" \'b\'', '"&quot;a&quot; \'b\'"'],
    ['a&b', '"a&amp;b"'],
  ])('%s → %s, read back the same', (value, quoted) => {
    expect(quoteAttr(value)).toBe(quoted);
    const text = `<span title=${quoted}>`;
    const [tag] = scanTags(text);
    expect(readTagAttributes(text, tag)[0].value).toBe(value);
  });
});

describe('peelWholeElements', () => {
  it('takes away the elements held whole at both ends', () => {
    const text = '<b><i>Hi</i></b>';
    expect(peelWholeElements(text, 0, text.length)).toEqual({
      start: 6,
      end: 8,
    });
  });

  it('leaves a selection that is not one element', () => {
    const text = '<b>Hi</b> there';
    expect(peelWholeElements(text, 0, text.length)).toEqual(all(text));
    const two = '<b>a</b><b>b</b>';
    expect(peelWholeElements(two, 0, two.length)).toEqual(all(two));
  });

  it('keeps an element that would leave nothing', () => {
    const text = '<b></b>';
    expect(peelWholeElements(text, 0, text.length)).toEqual(all(text));
  });

  it('is linear on deep nesting', () => {
    const text = '<b>'.repeat(30_000) + 'x' + '</b>'.repeat(30_000);
    const t0 = performance.now();
    const r = peelWholeElements(text, 0, text.length);
    expect(text.slice(r.start, r.end)).toBe('x');
    expect(performance.now() - t0).toBeLessThan(500);
  });
});

describe('readTagStyle / rebuildOpenTag / spanOpenTag', () => {
  it('reads a style with its character references decoded', () => {
    const text = '<span style="font-family: &quot;slab sans&quot;">';
    expect(readTagStyle(text, scanTags(text)[0])?.get('font-family')).toBe(
      '"slab sans"',
    );
  });

  it('rewrites only the style, the other attributes as written', () => {
    const text = '<SPAN class="x"  style="color: red" title=t>';
    const style = new StyleMap([['color', 'blue']]);
    expect(rebuildOpenTag(text, scanTags(text)[0], style)).toBe(
      '<span class="x" title=t style="color: blue">',
    );
    expect(rebuildOpenTag(text, scanTags(text)[0], new StyleMap())).toBe(
      '<span class="x" title=t>',
    );
  });

  it('rewrites an unquoted style in place, never adding a second', () => {
    const text = '<span style=color:red>';
    expect(
      rebuildOpenTag(text, scanTags(text)[0], new StyleMap([['color', 'x']])),
    ).toBe('<span style="color: x">');
  });

  it('keeps a value with double quotes inside its attribute', () => {
    const open = spanOpenTag('font-family', '"slab sans"');
    expect(open).toBe('<span style=\'font-family: "slab sans"\'>');
    expect(readTagStyle(open, scanTags(open)[0])?.get('font-family')).toBe(
      '"slab sans"',
    );
  });
});

describe('clearInnerSpanStyle', () => {
  it('takes the property out of spans inside, dropping emptied ones', () => {
    const text =
      'a <span style="font-family: comic">b</span> ' +
      '<span style="font-family: hand; color: red">c</span> d';
    const r = clearInnerSpanStyle(text, 0, text.length, 'font-family');
    expect(r.text).toBe('a b <span style="color: red">c</span> d');
    expect(r).toMatchObject({start: 0, end: r.text.length});
  });

  it('keeps a span with another attribute', () => {
    const text = '<span class="k" style="color: red">b</span>';
    const r = clearInnerSpanStyle(text, 0, text.length, 'color');
    expect(r.text).toBe('<span class="k">b</span>');
  });

  it('leaves spans outside or cut by the selection, and other tags', () => {
    const text =
      '<span style="color: red">a <b style="color: red">b</b></span>';
    const r = clearInnerSpanStyle(text, 25, text.length - 7, 'color');
    expect(r.text).toBe(text);
  });
});

describe('unwrapInnerTags', () => {
  it('takes every such element out, its content kept', () => {
    const text = 'x <b>a</b> <i><b>b</b></i> y';
    const r = unwrapInnerTags(text, 2, text.length - 2, 'b');
    expect(r.text).toBe('x a <i>b</i> y');
    expect(r).toEqual({text: r.text, start: 2, end: r.text.length - 2});
  });

  it('takes inner links out, attributes and all', () => {
    const text = 'see <a href="/posts?tags=a">this</a> now';
    expect(unwrapInnerTags(text, 0, text.length, 'a').text).toBe(
      'see this now',
    );
  });
});
