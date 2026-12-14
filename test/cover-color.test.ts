/**
 * Unit tests for src/utils/cover-color.ts (the eyedropper's point
 * reading, v6.0.1 — Task 7.1).
 * vitest globals: describe/it/expect — no explicit imports.
 */

import {PixelArea, readPointColor} from '../src/utils/cover-color';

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

  it('skips pixels off the image, null when none is on it', () => {
    const half = area(8, u => (u < 0.5 ? [0, 0, 0, 0] : [0, 128, 0, 255]));
    expect(readPointColor(half)).toBe('#008000');
    expect(readPointColor(area(4, () => [9, 9, 9, 0]))).toBeNull();
  });
});
