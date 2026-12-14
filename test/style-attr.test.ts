import {describe, expect, it} from 'vitest';

import {
  StyleMap,
  parseStyleAttr,
  serializeStyleAttr,
} from '../src/utils/style-attr';

describe('parseStyleAttr', () => {
  it('skips CSS comments, but not inside quotes', () => {
    const m = parseStyleAttr(
      '\r\n/* █ NOTE SETTINGS █ */\r\nbackground-color: white;/* a; b: c */color:/**/red; content: "/* kept */"; x: y /* open',
    );
    expect([...m]).toEqual([
      ['background-color', 'white'],
      ['color', 'red'],
      ['content', '"/* kept */"'],
      ['x', 'y'],
    ]);
  });

  it('stays linear on many unterminated comments', () => {
    const text = 'a: b; ' + '/*'.repeat(100_000);
    const t0 = performance.now();
    parseStyleAttr(text);
    expect(performance.now() - t0).toBeLessThan(200);
  });

  it('reads on past a stray closing parenthesis', () => {
    const m = parseStyleAttr(
      'transform: rotate0deg); background-color: white; color: red',
    );
    expect(m.get('transform')).toBe('rotate0deg)');
    expect(m.get('background-color')).toBe('white');
    expect(m.get('color')).toBe('red');
  });

  it('returns empty map for empty / whitespace input', () => {
    expect(parseStyleAttr('').size).toBe(0);
    expect(parseStyleAttr('   ').size).toBe(0);
  });

  it('parses a single property', () => {
    const m = parseStyleAttr('color: red');
    expect(m.size).toBe(1);
    expect(m.get('color')).toBe('red');
  });

  it('parses multiple properties', () => {
    const m = parseStyleAttr('color: red; font-size: 150%');
    expect(m.get('color')).toBe('red');
    expect(m.get('font-size')).toBe('150%');
  });

  it('tolerates trailing semicolon', () => {
    const m = parseStyleAttr('color: red;');
    expect(m.size).toBe(1);
    expect(m.get('color')).toBe('red');
  });

  it('tolerates loose spacing around colon and semicolon', () => {
    const m = parseStyleAttr('  color  :   red  ;  font-size : 100% ');
    expect(m.get('color')).toBe('red');
    expect(m.get('font-size')).toBe('100%');
  });

  it('lowercases property names', () => {
    const m = parseStyleAttr('COLOR: red; Font-Family: serif');
    expect(m.get('color')).toBe('red');
    expect(m.get('font-family')).toBe('serif');
  });

  it('preserves value case and units', () => {
    const m = parseStyleAttr(
      'color: #FF00CC; font-size: 150%; background-color: #FDD835',
    );
    expect(m.get('color')).toBe('#FF00CC');
    expect(m.get('font-size')).toBe('150%');
    expect(m.get('background-color')).toBe('#FDD835');
  });

  it('handles quoted font-family with internal spaces', () => {
    const m = parseStyleAttr('font-family: "slab sans"');
    expect(m.get('font-family')).toBe('"slab sans"');
  });

  it('handles quoted value with internal semicolon', () => {
    const m = parseStyleAttr('font-family: "weird;name"; color: red');
    expect(m.get('font-family')).toBe('"weird;name"');
    expect(m.get('color')).toBe('red');
  });

  it('handles parenthesized value with internal comma', () => {
    const m = parseStyleAttr('transform: scale(1, 2); color: red');
    expect(m.get('transform')).toBe('scale(1, 2)');
    expect(m.get('color')).toBe('red');
  });

  it('drops malformed declarations silently', () => {
    const m = parseStyleAttr('color; bogus; font-size: 100%');
    expect(m.size).toBe(1);
    expect(m.get('font-size')).toBe('100%');
  });

  it('drops empty name / empty value declarations', () => {
    expect(parseStyleAttr(': red').size).toBe(0);
    expect(parseStyleAttr('color:').size).toBe(0);
    expect(parseStyleAttr('color: ').size).toBe(0);
  });

  it('keeps last value when a property is repeated', () => {
    const m = parseStyleAttr('color: red; color: blue');
    expect(m.get('color')).toBe('blue');
  });
});

describe('serializeStyleAttr', () => {
  it('returns empty string for empty map', () => {
    expect(serializeStyleAttr(new Map())).toBe('');
  });

  it('serializes a single property', () => {
    expect(serializeStyleAttr(new Map([['color', 'red']]))).toBe('color: red');
  });

  it('serializes multiple properties in insertion order', () => {
    const m = new Map<string, string>();
    m.set('color', 'red');
    m.set('font-size', '150%');
    expect(serializeStyleAttr(m)).toBe('color: red; font-size: 150%');
  });

  it('no trailing semicolon', () => {
    const out = serializeStyleAttr(new Map([['color', 'red']]));
    expect(out.endsWith(';')).toBe(false);
  });

  it('skips entries with empty value', () => {
    const m = new Map([
      ['color', 'red'],
      ['font-size', ''],
    ]);
    expect(serializeStyleAttr(m)).toBe('color: red');
  });
});

describe('parseStyleAttr → serializeStyleAttr round-trip', () => {
  it('round-trips a canonical multi-property style', () => {
    const input = 'color: #FF00CC; font-size: 150%; font-family: "slab sans"';
    expect(serializeStyleAttr(parseStyleAttr(input))).toBe(input);
  });

  it('normalizes loose input to canonical form', () => {
    const input = '  COLOR : red ;  font-size:150%; ';
    expect(serializeStyleAttr(parseStyleAttr(input))).toBe(
      'color: red; font-size: 150%',
    );
  });
});

describe('mutate / remove patterns (caller usage)', () => {
  it('adds a new property to an existing map', () => {
    const m = parseStyleAttr('color: red');
    m.set('font-size', '150%');
    expect(serializeStyleAttr(m)).toBe('color: red; font-size: 150%');
  });

  it('replaces an existing property value', () => {
    const m = parseStyleAttr('color: red; font-size: 150%');
    m.set('color', 'blue');
    expect(serializeStyleAttr(m)).toBe('color: blue; font-size: 150%');
  });

  it('removes a property leaving others intact', () => {
    const m = parseStyleAttr('color: red; font-size: 150%; font-family: serif');
    m.delete('font-size');
    expect(serializeStyleAttr(m)).toBe('color: red; font-family: serif');
  });

  it('removing the last property yields an empty serialized string', () => {
    const m = parseStyleAttr('color: red');
    m.delete('color');
    expect(m.size).toBe(0);
    expect(serializeStyleAttr(m)).toBe('');
  });
});

describe('a property declared more than once (v6.0 audit)', () => {
  const TWICE =
    'background: red; color: blue; background: linear-gradient(#fff 50%, #000) 75%)';

  it('get and set work on the last one; a rewrite keeps the earlier', () => {
    const m = parseStyleAttr(TWICE);
    expect(m.get('background')).toBe('linear-gradient(#fff 50%, #000) 75%)');
    m.set('white-space', 'nowrap');
    expect(serializeStyleAttr(m)).toBe(`${TWICE}; white-space: nowrap`);
  });

  it('a new value replaces every declaration of the property', () => {
    const m = parseStyleAttr(TWICE);
    m.set('background', '#123456');
    expect(serializeStyleAttr(m)).toBe('color: blue; background: #123456');
    const same = parseStyleAttr(TWICE);
    same.set('background', same.get('background')!);
    expect(serializeStyleAttr(same)).toBe(TWICE);
  });

  it('delete takes every declaration of the property', () => {
    const m = parseStyleAttr(TWICE);
    expect(m.delete('background')).toBe(true);
    expect(m.size).toBe(1);
    expect(serializeStyleAttr(m)).toBe('color: blue');
  });

  it('a copy made with StyleMap deletes alike', () => {
    const copy = new StyleMap(parseStyleAttr(TWICE));
    copy.delete('background');
    expect(serializeStyleAttr(copy)).toBe('color: blue');
  });

  it('a plain Map copy never writes a leftover earlier declaration', () => {
    const copy = new Map(parseStyleAttr(TWICE));
    copy.delete('background');
    expect(serializeStyleAttr(copy)).toBe('color: blue');
  });

  it('three of one property keep their order', () => {
    const src = 'color: red; color: green; font-size: 2em; color: blue';
    expect(serializeStyleAttr(parseStyleAttr(src))).toBe(src);
  });
});

describe('a value that leaves a ( or a quote open (v6.0 audit)', () => {
  it.each([
    'color: red; background: linear-gradient(#fff, #000',
    'color: red; font-family: "Comic Sans',
  ])('new declarations go before it, once: %s', src => {
    const m = parseStyleAttr(src);
    m.set('white-space', 'nowrap');
    const out = serializeStyleAttr(m);
    expect(out).toBe(
      `color: red; white-space: nowrap; ${src.slice('color: red; '.length)}`,
    );
    // Reading it back finds the new declaration, so a second press of
    // the same control changes nothing.
    const again = parseStyleAttr(out);
    expect(again.get('white-space')).toBe('nowrap');
    again.set('white-space', 'nowrap');
    expect(serializeStyleAttr(again)).toBe(out);
  });

  it('setting that property closes it in place', () => {
    const m = parseStyleAttr('background: url(x; color: red');
    m.set('background', '#fff');
    m.set('color', 'red');
    expect(serializeStyleAttr(m)).toBe('background: #fff; color: red');
  });
});
