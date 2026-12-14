/**
 * Unit tests for src/utils/selection-map.ts (v6.0 audit): a selection
 * keeps its characters when a row rewrites the text around them.
 * vitest globals: describe/it/expect.
 */

import {mapSelectionThroughEdit} from '../src/utils/selection-map';

/** Rewrites `before` to `after` and returns what ends up selected. */
function selected(before: string, after: string, pick: string): string {
  const start = before.indexOf(pick);
  const [a, b] = mapSelectionThroughEdit(
    before,
    after,
    start,
    start + pick.length,
  );
  return after.slice(a, b);
}

describe('mapSelectionThroughEdit', () => {
  const BOX =
    '<div class="note-box-attributes" style="background: #fff"></div>';

  it('text that gets wrapped stays selected', () => {
    const before = 'Hello world';
    const after = '<div style="white-space: nowrap">Hello world</div>';
    expect(selected(before, after, 'world')).toBe('world');
    expect(selected(before, after, 'Hello world')).toBe('Hello world');
    expect(selected(before, after, 'Hello')).toBe('Hello');
  });

  it('and when the wrapper goes again', () => {
    const before = '<div style="white-space: nowrap">Hello world</div>';
    expect(selected(before, 'Hello world', 'world')).toBe('world');
    expect(selected(before, 'Hello world', 'Hello world')).toBe('Hello world');
  });

  it('a box settings element that grows before the text', () => {
    const before = `${BOX}Hello world`;
    const after = before.replace('#fff', '#ffffff; border-radius: 1em');
    expect(selected(before, after, 'world')).toBe('world');
    expect(selected(before, after, 'Hello world')).toBe('Hello world');
  });

  it('one that grows after the text', () => {
    const before = `Hello world${BOX}`;
    const after = before.replace('#fff', '#000000');
    expect(selected(before, after, 'world')).toBe('world');
    expect(selected(before, after, 'Hello world')).toBe('Hello world');
  });

  it('an element put in right before the selection', () => {
    expect(selected('Hello world', `${BOX}Hello world`, 'Hello')).toBe('Hello');
    expect(selected('Hello world', `Hello world${BOX}`, 'world')).toBe('world');
  });

  it('a value changed inside a wrapper around the text', () => {
    const before = '<div style="font-size: 120%">Hello world</div>';
    const after = '<div style="font-size: 85%">Hello world</div>';
    expect(selected(before, after, 'world')).toBe('world');
  });

  it('a caret stays a caret', () => {
    expect(mapSelectionThroughEdit('ab', `${BOX}ab`, 0, 0)).toEqual([0, 0]);
    expect(mapSelectionThroughEdit('ab', `a${BOX}b`, 1, 1)).toEqual([1, 1]);
    const n = BOX.length;
    expect(mapSelectionThroughEdit('ab', `${BOX}ab`, 2, 2)).toEqual([
      n + 2,
      n + 2,
    ]);
  });

  it('a selection inside a stretch that was replaced collapses onto it', () => {
    const [a, b] = mapSelectionThroughEdit('x123456y', 'xABy', 2, 6);
    expect(a).toBeGreaterThanOrEqual(1);
    expect(b).toBeLessThanOrEqual(3);
  });

  it('the same text keeps the selection', () => {
    expect(mapSelectionThroughEdit('abc', 'abc', 1, 2)).toEqual([1, 2]);
  });

  it('stays in bounds for any offsets', () => {
    const before = `Hello${BOX}`;
    const after = `<div style="text-align: left">Hello</div>${BOX}`;
    for (let s = 0; s <= before.length; s += 3) {
      for (let e = s; e <= before.length; e += 5) {
        const [a, b] = mapSelectionThroughEdit(before, after, s, e);
        expect(a).toBeGreaterThanOrEqual(0);
        expect(b).toBeLessThanOrEqual(after.length);
        expect(a).toBeLessThanOrEqual(b);
      }
    }
  });
});
