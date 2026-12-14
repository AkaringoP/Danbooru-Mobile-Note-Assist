import {describe, expect, it} from 'vitest';
import {
  coverContains,
  coverShape,
  CoverShape,
  isMixedReading,
  PixelArea,
  readCoverColor,
  resolveCornerRadius,
} from '../src/utils/cover-color';

type Rgba = readonly [number, number, number, number?];

/** An area painted by `paint(u, v)`, u and v at pixel centers, 0–1. */
function area(
  width: number,
  height: number,
  paint: (u: number, v: number, x: number, y: number) => Rgba,
): PixelArea {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a = 255] = paint(
        (x + 0.5) / width,
        (y + 0.5) / height,
        x,
        y,
      );
      data.set([r, g, b, a], (y * width + x) * 4);
    }
  }
  return {data, width, height};
}

function hex(rgb: Rgba): string {
  return (
    '#' +
    rgb
      .slice(0, 3)
      .map(v => v!.toString(16).padStart(2, '0'))
      .join('')
  );
}

/** Distance from the center in units of the inscribed ellipse. */
const radius = (u: number, v: number) => Math.hypot(u * 2 - 1, v * 2 - 1);

/** A repeatable pseudo-random stream (no Math.random in tests). */
function noise(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const PINK: Rgba = [244, 182, 200];
const INK: Rgba = [20, 20, 24];
const ROUND = (w: number, h: number): CoverShape =>
  coverShape(w, h, [
    [w / 2, h / 2],
    [w / 2, h / 2],
    [w / 2, h / 2],
    [w / 2, h / 2],
  ]);
const SQUARE = (w: number, h: number): CoverShape =>
  coverShape(w, h, [
    [0, 0],
    [0, 0],
    [0, 0],
    [0, 0],
  ]);

/**
 * A speech bubble filling the note's inscribed ellipse, with lines of
 * lettering across it and busy artwork in the corners.
 */
function bubbleWithText(fill: Rgba, jitter = 0): PixelArea {
  const rnd = noise(7);
  return area(96, 64, (u, v, x, y) => {
    if (radius(u, v) > 1) {
      return [Math.floor(rnd() * 256), Math.floor(rnd() * 256), 90];
    }
    const lettering = y % 8 < 3 && x % 5 < 3 && radius(u, v) < 0.8;
    if (lettering) {
      return INK;
    }
    const j = () => Math.round((rnd() - 0.5) * 2 * jitter);
    return [fill[0] + j(), fill[1] + j(), fill[2] + j()];
  });
}

describe('readCoverColor (Task 6.17)', () => {
  it('reads the bubble, not the lettering, in a bubble with text', () => {
    const r = readCoverColor(bubbleWithText(PINK), ROUND(96, 64))!;
    expect(r.color).toBe(hex(PINK));
    expect(r.inside).toBeGreaterThanOrEqual(60);
    expect(r.edge).toBe(100);
    expect(isMixedReading(r)).toBe(false);
  });

  it('takes the median of the bubble group, so compression noise cancels out', () => {
    for (const fill of [
      PINK,
      [255, 255, 255],
      [0, 0, 0],
      [49, 116, 158],
    ] as Rgba[]) {
      const r = readCoverColor(bubbleWithText(fill, 3), ROUND(96, 64))!;
      const got = [1, 3, 5].map(i => parseInt(r.color.slice(i, i + 2), 16));
      got.forEach((c, i) =>
        expect(Math.abs(c - fill[i]!)).toBeLessThanOrEqual(1),
      );
      expect(isMixedReading(r)).toBe(false);
    }
  });

  it('reads white exactly when white clips at 255 (no smoothing, no mean)', () => {
    const r = readCoverColor(
      bubbleWithText([255, 255, 255], 2),
      ROUND(96, 64),
    )!;
    expect(r.color).toBe('#ffffff');
  });

  it('warns on a gradient: no single color inside', () => {
    const r = readCoverColor(
      area(80, 80, u => [Math.round(u * 255), 80, 160]),
      ROUND(80, 80),
    )!;
    expect(r.inside).toBeLessThan(30);
    expect(isMixedReading(r)).toBe(true);
  });

  it('warns on text over artwork with no bubble', () => {
    const rnd = noise(3);
    const r = readCoverColor(
      area(64, 64, () => [
        Math.floor(rnd() * 256),
        Math.floor(rnd() * 256),
        Math.floor(rnd() * 256),
      ]),
      ROUND(64, 64),
    )!;
    expect(isMixedReading(r)).toBe(true);
  });

  it('warns when the box overhangs the bubble: the edge has another color', () => {
    const r = readCoverColor(
      area(90, 90, (u, v) => (radius(u, v) < 0.8 ? PINK : INK)),
      ROUND(90, 90),
    )!;
    expect(r.color).toBe(hex(PINK));
    expect(r.edge).toBe(0);
    expect(isMixedReading(r)).toBe(true);
  });

  it('the edge band follows the outline: a square cover reaches the corners', () => {
    // White ellipse, red outside it.
    const pixels = area(80, 60, (u, v) =>
      radius(u, v) <= 1 ? [255, 255, 255] : [220, 30, 30],
    );
    const round = readCoverColor(pixels, ROUND(80, 60))!;
    const square = readCoverColor(pixels, SQUARE(80, 60))!;
    const rim = readCoverColor(pixels, null)!;
    expect(round.color).toBe('#ffffff');
    expect(round.edge).toBeGreaterThanOrEqual(95);
    expect(rim.edge).toBe(100);
    // The square cover's corners show the red around the bubble.
    expect(square.edge).toBeLessThan(80);
  });

  it('skips transparent pixels (off the image when read rotated)', () => {
    const pixels = area(60, 60, u =>
      u < 0.5 ? [0, 0, 0, 0] : [250, 240, 230],
    );
    const r = readCoverColor(pixels, ROUND(60, 60))!;
    expect(r.color).toBe('#faf0e6');
    expect(r.inside).toBe(100);
  });

  it('gives null when nothing of the ellipse is on the image', () => {
    expect(
      readCoverColor(
        area(10, 10, () => [0, 0, 0, 0]),
        ROUND(10, 10),
      ),
    ).toBeNull();
  });

  it('reads a single pixel', () => {
    const r = readCoverColor(
      area(1, 1, () => [1, 2, 3]),
      null,
    )!;
    expect(r).toEqual({color: '#010203', inside: 100, edge: null});
  });

  it('matches within 14 per channel and no further', () => {
    // Half exactly the color, half 14 or 15 off in one channel.
    const at = (off: number) =>
      readCoverColor(
        area(40, 40, (_u, _v, x) =>
          x % 2 ? [100, 100, 100] : [100 + off, 100, 100],
        ),
        null,
      )!;
    expect(at(14).inside).toBe(100);
    expect(at(15).inside).toBeLessThan(100);
  });
});

describe('isMixedReading thresholds (inside 30 / edge 40, Task 6.3)', () => {
  const r = (inside: number, edge: number | null) => ({
    color: '#ffffff',
    inside,
    edge,
  });
  it('warns below either threshold', () => {
    expect(isMixedReading(r(29, 100))).toBe(true);
    expect(isMixedReading(r(100, 39))).toBe(true);
  });
  it('passes at the thresholds and without an edge band', () => {
    expect(isMixedReading(r(30, 40))).toBe(false);
    expect(isMixedReading(r(30, null))).toBe(false);
  });
});

describe('cover shape', () => {
  it('resolves computed corner radii in px and %', () => {
    expect(resolveCornerRadius('10px', 100, 40)).toEqual([10, 10]);
    expect(resolveCornerRadius('50%', 100, 40)).toEqual([50, 20]);
    expect(resolveCornerRadius('10px 25%', 100, 40)).toEqual([10, 10]);
    expect(resolveCornerRadius('0px', 100, 40)).toEqual([0, 0]);
    expect(resolveCornerRadius('', 100, 40)).toEqual([0, 0]);
    expect(resolveCornerRadius('calc(10px)', 100, 40)).toEqual([0, 0]);
    expect(resolveCornerRadius('-5px', 100, 40)).toEqual([0, 0]);
  });

  it('shrinks radii that overlap, all by the same factor, like CSS', () => {
    const s = coverShape(100, 50, [
      [80, 10],
      [40, 10],
      [0, 0],
      [0, 0],
    ]);
    // 80 + 40 on a 100 side: factor 100 / 120.
    expect(s.radii[0][0]).toBeCloseTo(80 * (100 / 120));
    expect(s.radii[1][0]).toBeCloseTo(40 * (100 / 120));
    expect(s.radii[0][1]).toBeCloseTo(10 * (100 / 120));
  });

  it('leaves radii that fit alone', () => {
    const s = coverShape(100, 50, [
      [50, 25],
      [50, 25],
      [50, 25],
      [50, 25],
    ]);
    expect(s.radii[2]).toEqual([50, 25]);
  });

  it('cuts the corners along their ellipses', () => {
    const s = ROUND(100, 50);
    expect(coverContains(s, 50, 25)).toBe(true);
    expect(coverContains(s, 1, 1)).toBe(false);
    expect(coverContains(s, 99, 49)).toBe(false);
    expect(coverContains(s, 50, 0)).toBe(true);
    expect(coverContains(s, 101, 25)).toBe(false);
    const sq = SQUARE(100, 50);
    expect(coverContains(sq, 0, 0)).toBe(true);
    expect(coverContains(sq, 100, 50)).toBe(true);
    const tl = coverShape(100, 50, [
      [20, 20],
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    expect(coverContains(tl, 2, 2)).toBe(false);
    expect(coverContains(tl, 98, 2)).toBe(true);
    expect(coverContains(tl, 2, 48)).toBe(true);
  });
});
