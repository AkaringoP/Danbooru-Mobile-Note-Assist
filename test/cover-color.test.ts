/**
 * Unit tests for src/utils/cover-color.ts (the eyedropper's point
 * reading, v6.0.1 — Task 7.1).
 * vitest globals: describe/it/expect — no explicit imports.
 */

import {CLEAR_SPOT, PixelArea, readPointColor} from '../src/utils/cover-color';

/** A `size` × `size` area; `at(u, v)` gives each pixel's RGBA. */
function area(
  size: number,
  at: (u: number, v: number) => [number, number, number, number],
): PixelArea {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      data.set(at((x + 0.5) / size, (y + 0.5) / size), (y * size + x) * 4);
    }
  }
  return {data, width: size, height: size};
}

describe('readPointColor', () => {
  it('reads one color as it is', () => {
    expect(readPointColor(area(6, () => [250, 240, 230, 255]))).toBe('#faf0e6');
  });

  it('reads a single pixel', () => {
    expect(readPointColor(area(1, () => [1, 2, 3, 255]))).toBe('#010203');
  });

  it('takes the median, so a thin stroke and noise do not move it', () => {
    const noisy = area(9, (u, v) =>
      u < 0.15
        ? [0, 0, 0, 255]
        : [200 + Math.round(u * 6), 100, 50 + Math.round(v * 4), 255],
    );
    expect(readPointColor(noisy)).toMatch(/^#c[89a-f]643[2-6]$/);
  });

  it('reads only the inscribed circle: the corners do not count', () => {
    const corners = area(10, (u, v) =>
      Math.hypot(u * 2 - 1, v * 2 - 1) > 1 ? [0, 0, 0, 255] : [255, 0, 0, 255],
    );
    expect(readPointColor(corners)).toBe('#ff0000');
  });

  it('skips see-through pixels while at most half the circle is', () => {
    const half = area(8, u => (u < 0.5 ? [0, 0, 0, 0] : [0, 128, 0, 255]));
    expect(readPointColor(half)).toBe('#008000');
  });

  it('a spot mostly see-through is a clear one (v6.5, Task 7.23)', () => {
    expect(readPointColor(area(4, () => [9, 9, 9, 0]))).toBe(CLEAR_SPOT);
    const most = area(8, u => (u < 0.7 ? [0, 0, 0, 0] : [0, 128, 0, 255]));
    expect(readPointColor(most)).toBe(CLEAR_SPOT);
    // Faint counts as see-through, half opaque or more as color.
    expect(readPointColor(area(4, () => [9, 9, 9, 127]))).toBe(CLEAR_SPOT);
    expect(readPointColor(area(4, () => [9, 9, 9, 128]))).toBe('#090909');
  });

  it('the faint fringe of a stroke does not move the color', () => {
    // A red stroke fading out: its faint pixels keep the stroke's RGB.
    const fringe = area(8, u =>
      u < 0.4 ? [255, 0, 0, 40] : [255, 255, 255, 255],
    );
    expect(readPointColor(fringe)).toBe('#ffffff');
  });

  it('null for an empty area', () => {
    expect(readPointColor({data: [], width: 0, height: 0})).toBeNull();
  });
});
