/**
 * Color values (Layer 1 — pure).
 *
 * `normalizeHex` is the one check for a color the user types: six hex
 * digits, `#` optional (3-digit shorthand and alpha are refused, D14).
 * `cssColorToHex` reads the opaque colors notes are written with —
 * hex, `rgb()` and the CSS color names — so a stored value can be
 * shown and compared as `#rrggbb`.
 */

import {CSS_NAMED_COLORS} from './css-named-colors';

const HEX_RE = /^#?[0-9a-fA-F]{6}$/;
const HEX_ANY = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/;
const RGB_FUNCTION = /^rgba?\((.*)\)$/;
// The second digit run only after a dot: no two runs compete (linear).
const NUMBER = /^(?:\d+(?:\.\d*)?|\.\d+)%?$/;

/**
 * `#rrggbb` (as typed, `#` added) for six hex digits with or without
 * the `#`, surrounding space ignored; null for anything else.
 */
export function normalizeHex(input: string): string | null {
  const trimmed = input.trim();
  if (!HEX_RE.test(trimmed)) {
    return null;
  }
  return trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
}

/**
 * The opaque color `value` names, as lowercase `#rrggbb`: hex (3, 4, 6
 * or 8 digits), `rgb()` / `rgba()` and the CSS color names. Null for a
 * translucent color, for other syntaxes (`hsl()`, `currentcolor`) and
 * for anything that is not a color.
 */
export function cssColorToHex(value: string): string | null {
  const v = value.trim().toLowerCase();
  const named = Object.prototype.hasOwnProperty.call(CSS_NAMED_COLORS, v)
    ? CSS_NAMED_COLORS[v]
    : undefined;
  if (named) {
    return named;
  }
  const hex = HEX_ANY.exec(v);
  if (hex) {
    let digits = hex[1];
    if (digits.length <= 4) {
      digits = [...digits].map(d => d + d).join('');
    }
    if (digits.length === 8) {
      if (digits.slice(6) !== 'ff') {
        return null;
      }
      digits = digits.slice(0, 6);
    }
    return `#${digits}`;
  }
  const fn = RGB_FUNCTION.exec(v);
  const args = fn ? rgbArguments(fn[1]) : null;
  if (!args) {
    return null;
  }
  if (args.length === 4 && channel(args[3], 1) !== 1) {
    return null;
  }
  const parts = args.slice(0, 3).map(c => channel(c, 255));
  if (parts.some(n => n === null)) {
    return null;
  }
  return `#${(parts as number[])
    .map(n => Math.round(n).toString(16).padStart(2, '0'))
    .join('')}`;
}

/**
 * The arguments of `rgb()`: `r, g, b[, a]` or `r g b[ / a]`. Split by
 * hand, not by one pattern: optional separators between digit runs
 * make a regular expression backtrack on long input.
 */
function rgbArguments(inner: string): string[] | null {
  let args: string[];
  if (inner.includes(',')) {
    args = inner.split(',').map(a => a.trim());
  } else {
    const [color, alpha, ...rest] = inner.split('/');
    if (rest.length > 0) {
      return null;
    }
    args = color.trim().split(/\s+/);
    if (alpha !== undefined) {
      args.push(alpha.trim());
    }
  }
  return (args.length === 3 || args.length === 4) &&
    args.every(a => NUMBER.test(a))
    ? args
    : null;
}

/** A channel or alpha value clamped to 0–`max`; null when malformed. */
function channel(s: string, max: number): number | null {
  const n = parseFloat(s);
  if (!Number.isFinite(n)) {
    return null;
  }
  const scaled = s.endsWith('%') ? (n / 100) * max : n;
  return Math.min(max, Math.max(0, scaled));
}
