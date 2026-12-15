/**
 * A `border-radius` value read into its eight lengths and written back
 * in its shortest form (Layer 1 — pure, part of `note-box-attrs`).
 */

export type RadiusUnit = 'px' | '%' | 'em';

export interface RadiusLength {
  value: number;
  /** `null` only for 0, which needs none. */
  unit: RadiusUnit | null;
}

export type Corners = [RadiusLength, RadiusLength, RadiusLength, RadiusLength];

/** Corners in CSS order: top-left, top-right, bottom-right, bottom-left. */
export interface CornerRadii {
  horizontal: Corners;
  vertical: Corners;
}

const RADIUS_LENGTH = /^\+?(\d+(?:\.\d*)?|\.\d+)(px|%|em)?$/i;

export function parseRadiusLength(s: string): RadiusLength | null {
  const m = RADIUS_LENGTH.exec(s);
  if (!m) {
    return null;
  }
  const value = Number(m[1]);
  if (value === 0) {
    return {value: 0, unit: null};
  }
  return m[2] ? {value, unit: m[2].toLowerCase() as RadiusUnit} : null;
}

function expandCorners(values: RadiusLength[]): Corners {
  const [a, b = a, c = a, d = b] = values;
  return [a, b, c, d];
}

/**
 * The eight radii of a `border-radius` value (one to four values,
 * optionally `/` and one to four more), or `null` for anything the
 * controls can't show: other units, `calc()`, negative numbers.
 */
export function parseBorderRadius(value: string): CornerRadii | null {
  const sides = value.split('/');
  if (sides.length > 2) {
    return null;
  }
  const lengths: RadiusLength[][] = [];
  for (const side of sides) {
    const parts = side.trim().split(/\s+/).filter(Boolean);
    if (parts.length < 1 || parts.length > 4) {
      return null;
    }
    const parsed = parts.map(parseRadiusLength);
    if (parsed.some(p => p === null)) {
      return null;
    }
    lengths.push(parsed as RadiusLength[]);
  }
  const horizontal = expandCorners(lengths[0]);
  return {
    horizontal,
    vertical: lengths[1] ? expandCorners(lengths[1]) : [...horizontal],
  };
}

function formatRadiusLength(l: RadiusLength): string {
  if (!Number.isFinite(l.value) || l.value < 0) {
    throw new RangeError(`Invalid radius: ${l.value}`);
  }
  const value = Math.round(l.value * 1000) / 1000;
  if (value === 0) {
    return '0';
  }
  if (!l.unit) {
    throw new RangeError(`Radius without a unit: ${l.value}`);
  }
  return `${value}${l.unit}`;
}

function compressCorners(corners: Corners): string {
  const [tl, tr, br, bl] = corners.map(formatRadiusLength);
  if (tr !== bl) {
    return `${tl} ${tr} ${br} ${bl}`;
  }
  if (tl !== br) {
    return `${tl} ${tr} ${br}`;
  }
  return tl === tr ? tl : `${tl} ${tr}`;
}

/** The shortest `border-radius` value for the eight radii. */
export function formatBorderRadius(radii: CornerRadii): string {
  const horizontal = compressCorners(radii.horizontal);
  const same = radii.horizontal.every(
    (h, i) => formatRadiusLength(h) === formatRadiusLength(radii.vertical[i]),
  );
  return same
    ? horizontal
    : `${horizontal} / ${compressCorners(radii.vertical)}`;
}
