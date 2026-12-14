/**
 * Unit tests for src/utils/color.ts.
 */

import {cssColorToHex, normalizeHex} from '../src/utils/color';
import {CSS_NAMED_COLORS} from '../src/utils/css-named-colors';

describe('normalizeHex', () => {
  it.each([
    ['#fabdfe', '#fabdfe'],
    ['fabdfe', '#fabdfe'],
    ['  #FABDFE ', '#FABDFE'],
  ])('%j → %j', (input, out) => {
    expect(normalizeHex(input)).toBe(out);
  });

  it.each([
    '',
    '#fff',
    'fff',
    '#fabdfe80',
    '#fabdf',
    '#ggbbcc',
    'rgba(0,0,0,1)',
  ])('refuses %j', input => {
    expect(normalizeHex(input)).toBeNull();
  });
});

describe('cssColorToHex', () => {
  it.each([
    ['white', '#ffffff'],
    [' White ', '#ffffff'],
    ['lightgrey', '#d3d3d3'],
    ['grey', '#808080'],
    ['rebeccapurple', '#663399'],
    ['#FFF', '#ffffff'],
    ['#f5f4f0', '#f5f4f0'],
    ['#abcf', '#aabbcc'],
    ['#aabbccff', '#aabbcc'],
    ['rgb(255, 255, 255)', '#ffffff'],
    ['rgb(255 128 0)', '#ff8000'],
    ['rgb(100%, 50%, 0%)', '#ff8000'],
    ['rgba(1, 2, 3, 1)', '#010203'],
    ['rgb(1 2 3 / 100%)', '#010203'],
    ['rgb(300, -0, 0)', null],
    ['rgb(300, 0, 0)', '#ff0000'],
    ['rgb(0.5, 10., .5)', '#010a01'],
  ])('%j → %j', (value, out) => {
    expect(cssColorToHex(value)).toBe(out);
  });

  it.each([
    'transparent',
    '#ffffff80',
    '#fff8',
    'rgba(0, 0, 0, 0.5)',
    'rgb(0 0 0 / 50%)',
    'hsl(0, 0%, 100%)',
    'currentcolor',
    'inherit',
    'constructor',
    'toString',
    '',
    'url(x)',
    'rgb(1, 2)',
  ])('null for %j', value => {
    expect(cssColorToHex(value)).toBeNull();
  });

  it('knows the 148 CSS color names, each as #rrggbb', () => {
    const entries = Object.entries(CSS_NAMED_COLORS);
    expect(entries).toHaveLength(148);
    for (const [name, hex] of entries) {
      expect(name).toMatch(/^[a-z]+$/);
      expect(hex).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it('runs in linear time on long junk', () => {
    const start = performance.now();
    cssColorToHex(`rgb(${'1'.repeat(20000)}`);
    cssColorToHex(`rgb(${'1'.repeat(20000)}x)`);
    cssColorToHex(`rgb(1, 2, ${'1'.repeat(20000)}x)`);
    cssColorToHex(`rgb(${'1 '.repeat(20000)})`);
    cssColorToHex(`rgb(1,${' '.repeat(20000)}x)`);
    cssColorToHex(`rgb(${')'.repeat(20000)}`);
    expect(performance.now() - start).toBeLessThan(200);
  });
});
