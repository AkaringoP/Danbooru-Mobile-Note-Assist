/**
 * The `transform` of a note's text (Layer 1 — pure, part of
 * `note-box-attrs`; Task 7.63, split out of `whole-note-style`): the
 * mirror, the stretch and the slant it stands for, and the one value
 * they are written as. Which element it goes on is `whole-note-style`'s.
 */

/** The text mirrored left to right, top to bottom, or both ways. */
export type TextFlip = 'h' | 'v' | 'both';

/** Factors above 0. */
export interface TextStretch {
  x: number;
  y: number;
}

const TRANSFORM_FUNCTION = /[a-z0-9]+\([^()]*\)/y;

const SCALE_FACTOR = /^([+-]?(?:\d+\.?\d*|\.\d+))(%?)$/;

const ANGLE = /^([+-]?(?:\d+\.?\d*|\.\d+))(deg|grad|rad|turn)?$/;

const ANGLE_UNIT_DEGREES: Readonly<Record<string, number>> = {
  deg: 1,
  grad: 0.9,
  rad: 180 / Math.PI,
  turn: 360,
};

export const NO_STRETCH: TextStretch = {x: 1, y: 1};

/** Four decimals: what the values written into a note's text keep. */
export const round4 = (n: number): number => Math.round(n * 10000) / 10000;

const RADIANS = Math.PI / 180;

/** A `transform` of the text, taken apart. */
export interface TextTransform {
  flip: TextFlip | null;
  stretch: TextStretch;
  /** Degrees; above 0 the lines fall to the right. */
  slant: number;
}

/**
 * The `transform` a mirror, a stretch and a slant are written as, in
 * its shortest form (`scaleX(-1)`, `scaleY(1.5)`, `skewY(16deg)
 * scale(-1, 1.5)`), or `null` for none of them. The slant goes first:
 * its angle is then the one the lines have, whatever the letters are
 * stretched by.
 */
export function textTransform(
  flip: TextFlip | null,
  stretch: TextStretch = NO_STRETCH,
  slant = 0,
): string | null {
  const x = round4(stretch.x) * (flip === 'h' || flip === 'both' ? -1 : 1);
  const y = round4(stretch.y) * (flip === 'v' || flip === 'both' ? -1 : 1);
  const angle = round4(slant);
  const parts: string[] = [];
  if (angle) {
    parts.push(`skewY(${angle}deg)`);
  }
  if (y === 1) {
    if (x !== 1) {
      parts.push(`scaleX(${x})`);
    }
  } else if (x === 1) {
    parts.push(`scaleY(${y})`);
  } else {
    parts.push(x === y ? `scale(${x})` : `scale(${x}, ${y})`);
  }
  return parts.join(' ') || null;
}

/**
 * The mirror, the stretch and the slant a `transform` stands for: none
 * for no value or `none`, `undefined` for anything that is not only
 * `scale` / `scaleX` / `scaleY` / `skewY` by plain numbers — a
 * rotation, a `skewX()`, a `calc()`, a scale by 0 — which the Mirror,
 * Height and Slant controls then leave alone.
 */
export function readTextTransform(
  transform: string | null | undefined,
): TextTransform | undefined {
  const value = (transform ?? '').toLowerCase().replace(/\s+/g, '');
  if (value === '' || value === 'none') {
    return {flip: null, stretch: NO_STRETCH, slant: 0};
  }
  // All of these leave upright lines upright, so the product of any of
  // them, in any order, is one slant after one scale:
  // x' = x·px, y' = drop·px + y·py.
  let x = 1;
  let y = 1;
  let drop = 0;
  // One function after another from the start, each match anchored:
  // a search that may begin anywhere is quadratic on a long value
  // without a `(`.
  for (let at = 0; at < value.length; at = TRANSFORM_FUNCTION.lastIndex) {
    TRANSFORM_FUNCTION.lastIndex = at;
    const m = TRANSFORM_FUNCTION.exec(value);
    const step = m && uprightStep(m[0]);
    if (!step) {
      return undefined;
    }
    drop = drop * step.x + y * step.drop;
    x *= step.x;
    y *= step.y;
  }
  if (!(x && y && [x, y, drop].every(Number.isFinite))) {
    return undefined;
  }
  const flip = x < 0 ? (y < 0 ? 'both' : 'h') : y < 0 ? 'v' : null;
  return {
    flip,
    stretch: {x: round4(Math.abs(x)), y: round4(Math.abs(y))},
    slant: round4(Math.atan(drop / x) / RADIANS) || 0,
  };
}

/**
 * What one function does to a point: `x' = x·px`, `y' = drop·px + y·py`;
 * `null` for a function that does anything else.
 */
function uprightStep(fn: string): {x: number; y: number; drop: number} | null {
  const open = fn.indexOf('(');
  const name = fn.slice(0, open);
  const args = fn.slice(open + 1, -1).split(',');
  if (name === 'skewy') {
    const angle = args.length === 1 ? angleDegrees(args[0]) : null;
    return angle === null || Math.abs(angle) >= 90
      ? null
      : {x: 1, y: 1, drop: Math.tan(angle * RADIANS)};
  }
  if (args.length > (name === 'scale' ? 2 : 1)) {
    return null;
  }
  const factors: number[] = [];
  for (const arg of args) {
    const m = SCALE_FACTOR.exec(arg);
    if (!m) {
      return null;
    }
    factors.push(Number(m[1]) / (m[2] ? 100 : 1));
  }
  const [a, b = a] = factors;
  switch (name) {
    case 'scale':
      return {x: a, y: b, drop: 0};
    case 'scalex':
      return {x: a, y: 1, drop: 0};
    case 'scaley':
      return {x: 1, y: a, drop: 0};
    default:
      return null;
  }
}

/** A CSS angle in degrees; `null` for anything else. */
function angleDegrees(value: string): number | null {
  const m = ANGLE.exec(value);
  const n = m ? Number(m[1]) : NaN;
  if (!m || !(m[2] || n === 0)) {
    return null;
  }
  return n * (ANGLE_UNIT_DEGREES[m[2]] ?? 1);
}
