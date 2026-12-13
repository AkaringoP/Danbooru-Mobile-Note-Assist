/**
 * The Corners row's arithmetic (Layer 1 — utils, v6.0, TASK 3.2).
 *
 * Sliders show no numbers or units: a slider at its end means the
 * corner reaches the middle of the side. Linked (a circle), both
 * sliders are one radius over half the shorter side, written in `em`
 * so it shrinks with the image like the box does and stays round when
 * the box is resized. Unlinked (an ellipse), each slider is its axis
 * over half its own side, written in `%`.
 *
 * Radii are compared in the box's shown px. A `px` radius doesn't
 * shrink with the image (Danbooru copies it as it is), so it is read
 * as the shape it has at the image's full width (`largeScale`): moving
 * a slider from a `25px` corner keeps the shape seen on a desktop.
 */

import {CornerRadii, RadiusLength} from './note-box-attrs';

/** Corners in CSS order. */
export type Corner = 0 | 1 | 2 | 3;
export const CORNERS: readonly Corner[] = [0, 1, 2, 3];

/** What the conversions need of the preview box, in shown px. */
export interface RadiusMetrics {
  /** The box's border box, which `%` radii refer to. */
  width: number;
  height: number;
  /** Its font size: what `1em` is. */
  fontPx: number;
  /** The image's shown width over its full width. */
  largeScale: number;
}

/** A corner's horizontal and vertical radius in shown px. */
export type CornerPx = readonly [number, number];

/** Slider positions, 0–100. */
export interface SliderPair {
  h: number;
  v: number;
}

const SLIDER_MAX = 100;
/** A corner whose radii differ by no more than this (px) is round. */
const ROUND_TOLERANCE = 0.5;

function lengthPx(l: RadiusLength, side: number, m: RadiusMetrics): number {
  switch (l.unit) {
    case '%':
      return (l.value / 100) * side;
    case 'em':
      return l.value * m.fontPx;
    case 'px':
      return l.value * m.largeScale;
    default:
      return 0;
  }
}

/** The radii of each corner in shown px (`null`: no radius declared). */
export function cornersPx(
  radii: CornerRadii | null,
  m: RadiusMetrics,
): CornerPx[] {
  return CORNERS.map(i =>
    radii
      ? [
          lengthPx(radii.horizontal[i], m.width, m),
          lengthPx(radii.vertical[i], m.height, m),
        ]
      : [0, 0],
  );
}

/** Whether the corner is a quarter circle (or square). */
export function isRound([h, v]: CornerPx): boolean {
  return Math.abs(h - v) <= ROUND_TOLERANCE;
}

/** Where the sliders stand for one corner. */
export function sliderPositions(
  [h, v]: CornerPx,
  linked: boolean,
  m: RadiusMetrics,
): SliderPair {
  if (linked) {
    const p = toSlider(Math.max(h, v), Math.min(m.width, m.height));
    return {h: p, v: p};
  }
  return {h: toSlider(h, m.width), v: toSlider(v, m.height)};
}

function toSlider(px: number, side: number): number {
  if (!(side > 0)) {
    return 0;
  }
  return Math.min(SLIDER_MAX, Math.round((px / (side / 2)) * SLIDER_MAX));
}

/**
 * The radius of the selected corners for these slider positions: a
 * circle in `em` when linked (from `h`), an ellipse in `%` otherwise.
 */
export function cornerFromSliders(
  s: SliderPair,
  linked: boolean,
  m: RadiusMetrics,
): {horizontal: RadiusLength; vertical: RadiusLength} {
  if (linked) {
    const px = (s.h / SLIDER_MAX) * (Math.min(m.width, m.height) / 2);
    const em = Math.round((px / m.fontPx) * 100) / 100;
    const l = length(em, 'em');
    return {horizontal: l, vertical: l};
  }
  return {
    horizontal: length((s.h / SLIDER_MAX) * 50, '%'),
    vertical: length((s.v / SLIDER_MAX) * 50, '%'),
  };
}

function length(value: number, unit: 'em' | '%'): RadiusLength {
  return value > 0 ? {value, unit} : {value: 0, unit: null};
}

const ZERO: RadiusLength = {value: 0, unit: null};

/**
 * `radii` (or none) with the `selected` corners set to `corner`; the
 * other corners keep what they had, units and all. `null` when every
 * radius ends up 0: the declaration goes.
 */
export function setCorners(
  radii: CornerRadii | null,
  selected: ReadonlySet<Corner>,
  corner: {horizontal: RadiusLength; vertical: RadiusLength},
): CornerRadii | null {
  const horizontal = CORNERS.map(i =>
    selected.has(i) ? corner.horizontal : (radii?.horizontal[i] ?? ZERO),
  );
  const vertical = CORNERS.map(i =>
    selected.has(i) ? corner.vertical : (radii?.vertical[i] ?? ZERO),
  );
  if ([...horizontal, ...vertical].every(l => l.value === 0)) {
    return null;
  }
  return {
    horizontal: [horizontal[0], horizontal[1], horizontal[2], horizontal[3]],
    vertical: [vertical[0], vertical[1], vertical[2], vertical[3]],
  };
}

/**
 * A `border-radius` in px for a drawing of the box `width` × `height`
 * px, the corners scaled per axis from the box's shown size.
 */
export function drawingRadius(
  corners: readonly CornerPx[],
  m: RadiusMetrics,
  width: number,
  height: number,
): string {
  const px = (v: number) => `${Math.round(v * 10) / 10}px`;
  const h = corners.map(([x]) => px((x * width) / m.width));
  const v = corners.map(([, y]) => px((y * height) / m.height));
  return `${h.join(' ')} / ${v.join(' ')}`;
}
