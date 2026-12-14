/**
 * The eyedropper's color reading (Layer 1 — utils, v6.0, TASK 3.3).
 *
 * Given the image pixels under a note, read in the cover's own frame
 * (a rotated cover is drawn counter-rotated, so the sample grid lines
 * up with it), find the color of the speech bubble underneath: the
 * median of the largest color group inside the ellipse inscribed in
 * the note. An average would mix the lettering in and come out grey;
 * the lettering is a minority, so the largest group is the bubble.
 *
 * Two ratios say how far to trust it (thresholds from Task 6.3, real
 * posts): the share of the inside that has the color (is there one
 * color here at all — low on gradients and on text over artwork) and
 * the share of a band just inside the cover's outline that has it
 * (would the cover's edge show — low when the box overhangs the bubble
 * or straddles two colors). The band follows the cover's real outline,
 * corner radii included.
 */

import {
  EYEDROP_COLOR_TOLERANCE,
  EYEDROP_EDGE_BAND,
  EYEDROP_MIN_EDGE_PERCENT,
  EYEDROP_MIN_INSIDE_PERCENT,
} from '../config';

/** RGBA pixels, row by row, like `ImageData`. */
export interface PixelArea {
  data: ArrayLike<number>;
  width: number;
  height: number;
}

/** A corner's horizontal and vertical radius. */
export type CornerRadius = readonly [number, number];

/**
 * A cover's outline: its size and corner radii (top left, top right,
 * bottom right, bottom left), in the same unit, already reduced the
 * way CSS reduces radii that don't fit (`coverShape`).
 */
export interface CoverShape {
  width: number;
  height: number;
  radii: readonly [CornerRadius, CornerRadius, CornerRadius, CornerRadius];
}

export interface CoverColorReading {
  /** `#rrggbb`. */
  color: string;
  /** Percent of the inside within the tolerance of `color`. */
  inside: number;
  /** Percent of the edge band within it; null when the band is empty. */
  edge: number | null;
}

const LENGTH = /^(-?(?:\d+(?:\.\d*)?|\.\d+)(?:e-?\d+)?)(px|%)?$/;

/**
 * A computed corner radius (`10px`, `50%`, `10px 20%`) as px of a
 * `width` × `height` box. Anything else is 0.
 */
export function resolveCornerRadius(
  value: string,
  width: number,
  height: number,
): CornerRadius {
  const parts = value.trim().split(/\s+/);
  const h = parts[0] ?? '';
  const v = parts[1] ?? h;
  return [resolveLength(h, width), resolveLength(v, height)];
}

function resolveLength(s: string, base: number): number {
  const m = LENGTH.exec(s);
  if (!m) {
    return 0;
  }
  const n = Number(m[1]);
  const px = m[2] === '%' ? (n / 100) * base : n;
  return Number.isFinite(px) && px > 0 ? px : 0;
}

/**
 * The outline CSS draws for these radii: when two radii on a side add
 * up to more than the side, all of them shrink by the same factor.
 */
export function coverShape(
  width: number,
  height: number,
  radii: readonly [CornerRadius, CornerRadius, CornerRadius, CornerRadius],
): CoverShape {
  const [tl, tr, br, bl] = radii;
  const f = Math.min(
    1,
    fit(width, tl[0] + tr[0]),
    fit(width, bl[0] + br[0]),
    fit(height, tl[1] + bl[1]),
    fit(height, tr[1] + br[1]),
  );
  const scaled = radii.map(([h, v]) => [h * f, v * f] as const);
  return {
    width,
    height,
    radii: [scaled[0], scaled[1], scaled[2], scaled[3]],
  };
}

function fit(side: number, sum: number): number {
  return sum > 0 ? side / sum : Infinity;
}

/** Whether the point (in the shape's unit, from its top left) is in it. */
export function coverContains(
  shape: CoverShape,
  x: number,
  y: number,
): boolean {
  const {width: w, height: h, radii: r} = shape;
  if (x < 0 || y < 0 || x > w || y > h) {
    return false;
  }
  if (x < r[0][0] && y < r[0][1]) {
    return inCorner(x, y, r[0][0], r[0][1], r[0]);
  }
  if (x > w - r[1][0] && y < r[1][1]) {
    return inCorner(x, y, w - r[1][0], r[1][1], r[1]);
  }
  if (x > w - r[2][0] && y > h - r[2][1]) {
    return inCorner(x, y, w - r[2][0], h - r[2][1], r[2]);
  }
  if (x < r[3][0] && y > h - r[3][1]) {
    return inCorner(x, y, r[3][0], h - r[3][1], r[3]);
  }
  return true;
}

function inCorner(
  x: number,
  y: number,
  cx: number,
  cy: number,
  [rh, rv]: CornerRadius,
): boolean {
  return ((x - cx) / rh) ** 2 + ((y - cy) / rv) ** 2 <= 1;
}

/**
 * Whether the point at `u`, `v` (0–1 across the cover) lies in the
 * band along the outline: in the shape, but not in the shape shrunk
 * about its center by `band`.
 */
function inEdgeBand(
  shape: CoverShape,
  u: number,
  v: number,
  band: number,
): boolean {
  const at = (s: number) =>
    coverContains(
      shape,
      shape.width / 2 + ((u - 0.5) * shape.width) / s,
      shape.height / 2 + ((v - 0.5) * shape.height) / s,
    );
  return at(1) && !at(1 - band);
}

/**
 * Reads the bubble color from `area`, the pixels of the note's
 * rectangle sampled without smoothing (transparent pixels — off the
 * image — are skipped). With a `shape` the edge band follows it;
 * without one, the rim of the inscribed ellipse stands in. Null when
 * no pixel of the ellipse is on the image.
 */
export function readCoverColor(
  area: PixelArea,
  shape: CoverShape | null,
): CoverColorReading | null {
  const {data, width, height} = area;
  const band = EYEDROP_EDGE_BAND;
  const inner: number[] = [];
  const edge: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const k = (y * width + x) * 4;
      if (data[k + 3] === 0) {
        continue;
      }
      const u = (x + 0.5) / width;
      const v = (y + 0.5) / height;
      const p = (data[k] << 16) | (data[k + 1] << 8) | data[k + 2];
      const r = Math.hypot(u * 2 - 1, v * 2 - 1);
      if (shape ? inEdgeBand(shape, u, v, band) : r <= 1 && r > 1 - band) {
        edge.push(p);
      }
      if (r <= 1) {
        inner.push(p);
      }
    }
  }
  if (inner.length === 0) {
    return null;
  }
  const color = largestGroupMedian(inner);
  const near = (p: number) => withinTolerance(p, color);
  return {
    color: '#' + color.toString(16).padStart(6, '0'),
    inside: percent(inner.filter(near).length, inner.length),
    edge: edge.length ? percent(edge.filter(near).length, edge.length) : null,
  };
}

/**
 * Groups the pixels by their top 5 bits per channel, takes the group
 * with the most pixels (the first to get there on a tie), and returns
 * the per-channel median of the pixels in it or a neighbouring group.
 */
function largestGroupMedian(pixels: readonly number[]): number {
  const counts = new Uint32Array(1 << 15);
  let best = -1;
  let bestKey = 0;
  for (const p of pixels) {
    const key = groupKey(p);
    const n = ++counts[key];
    if (n > best) {
      best = n;
      bestKey = key;
    }
  }
  const kr = bestKey >> 10;
  const kg = (bestKey >> 5) & 31;
  const kb = bestKey & 31;
  const reds: number[] = [];
  const greens: number[] = [];
  const blues: number[] = [];
  for (const p of pixels) {
    const r = p >> 16;
    const g = (p >> 8) & 255;
    const b = p & 255;
    if (
      Math.abs((r >> 3) - kr) <= 1 &&
      Math.abs((g >> 3) - kg) <= 1 &&
      Math.abs((b >> 3) - kb) <= 1
    ) {
      reds.push(r);
      greens.push(g);
      blues.push(b);
    }
  }
  return (median(reds) << 16) | (median(greens) << 8) | median(blues);
}

function groupKey(p: number): number {
  return (((p >> 19) & 31) << 10) | (((p >> 11) & 31) << 5) | ((p >> 3) & 31);
}

/** The upper median, as the Task 6.3 script took it. */
function median(values: number[]): number {
  values.sort((a, b) => a - b);
  return values[values.length >> 1];
}

function withinTolerance(p: number, color: number): boolean {
  const t = EYEDROP_COLOR_TOLERANCE;
  return (
    Math.abs((p >> 16) - (color >> 16)) <= t &&
    Math.abs(((p >> 8) & 255) - ((color >> 8) & 255)) <= t &&
    Math.abs((p & 255) - (color & 255)) <= t
  );
}

function percent(part: number, whole: number): number {
  return Math.round((100 * part) / whole);
}

/** Whether the reading falls short of either threshold (TASK 3.3). */
export function isMixedReading(reading: CoverColorReading): boolean {
  return (
    reading.inside < EYEDROP_MIN_INSIDE_PERCENT ||
    (reading.edge !== null && reading.edge < EYEDROP_MIN_EDGE_PERCENT)
  );
}
