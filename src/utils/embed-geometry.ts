/**
 * Geometry of rotated embedded notes (Layer 1 — utils, v6.0).
 *
 * Mirrors Danbooru's `Note.Box#get_bounding_box` and
 * `#get_min_max_position` (notes.js), which keep a rotated note's
 * corners inside the image. `rotatedBounds` and `rotatedBoxPosition`
 * are in displayed px, as there; `rotatedPositionRange` applies the same
 * rule to a note's own image px, so MNA can save a position Danbooru
 * leaves alone (v6.0 Task 6.25).
 */

import {EMBED_BOUNDS_REF_WIDTH} from '../config';
import {readRotation} from './note-box-attrs';

export interface RotatedBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/**
 * The cosine and sine of a computed `transform` (`matrix(a, b, …)`),
 * rounded to 3 decimals like Danbooru does, or null when it is not a
 * 2D matrix (`none`, `matrix3d`).
 */
export function parseRotationMatrix(
  transform: string,
): {cos: number; sin: number} | null {
  const m = /matrix\(([-e0-9.]+), ([-e0-9.]+)/.exec(transform);
  if (!m) {
    return null;
  }
  return {
    cos: Math.round(Number(m[1]) * 1000) / 1000,
    sin: Math.round(Number(m[2]) * 1000) / 1000,
  };
}

/**
 * Where the corners of a `width` × `height` box land when it is rotated
 * about its center, relative to the unrotated box's top left. As in
 * Danbooru, the maxima start at 0, not at -Infinity.
 */
export function rotatedBounds(
  width: number,
  height: number,
  rotation: {cos: number; sin: number} | null,
): RotatedBounds {
  if (!rotation) {
    return {minX: 0, minY: 0, maxX: width, maxY: height};
  }
  const {cos, sin} = rotation;
  const cx = width / 2;
  const cy = height / 2;
  let minX = Infinity;
  let maxX = 0;
  let minY = Infinity;
  let maxY = 0;
  for (const [x, y] of [
    [0, 0],
    [width, 0],
    [0, height],
    [width, height],
  ]) {
    const dx = x - cx;
    const dy = y - cy;
    const nx = dx * cos - dy * sin + cx;
    const ny = dx * sin + dy * cos + cy;
    minX = Math.min(minX, nx);
    maxX = Math.max(maxX, nx);
    minY = Math.min(minY, ny);
    maxY = Math.max(maxY, ny);
  }
  return {minX, minY, maxX, maxY};
}

/**
 * Danbooru's clamp of a rotated box's top-left (`get_min_max_position`):
 * the rotated corners stay inside the image with 2 px to spare on the
 * right and bottom. `tooLarge` when the rotated box is bigger than the
 * image; Danbooru then drops the rotation and leaves the position.
 */
export function rotatedBoxPosition(
  top: number,
  left: number,
  bounds: RotatedBounds,
  imageWidth: number,
  imageHeight: number,
): {top: number; left: number; tooLarge: boolean} {
  const b = bounds;
  if (b.maxX - b.minX > imageWidth || b.maxY - b.minY > imageHeight) {
    return {top, left, tooLarge: true};
  }
  return {
    top: Math.min(
      Math.max(top, -b.minY, 0),
      imageHeight - b.maxY - 2,
      imageHeight - b.minY - b.maxY - 2,
      imageHeight,
    ),
    left: Math.min(
      Math.max(left, -b.minX, 0),
      imageWidth - b.maxX - 2,
      imageWidth - b.minX - b.maxX - 2,
      imageWidth,
    ),
    tooLarge: false,
  };
}

/** `rotate(degrees)` as Danbooru reads it: cos and sin to 3 decimals. */
export function rotationOf(degrees: number): {cos: number; sin: number} {
  const r = (degrees * Math.PI) / 180;
  return {
    cos: Math.round(Math.cos(r) * 1000) / 1000 || 0,
    sin: Math.round(Math.sin(r) * 1000) / 1000 || 0,
  };
}

/**
 * Image px per displayed px at the width bounds are kept for: the
 * image drawn `EMBED_BOUNDS_REF_WIDTH` wide, or narrower when it is
 * drawn narrower here, and never wider than its own size.
 */
export function boundsPxPerDisplayPx(
  imageWidth: number,
  displayWidth: number,
): number {
  const width = Math.min(EMBED_BOUNDS_REF_WIDTH, displayWidth, imageWidth);
  return width > 0 ? imageWidth / width : 1;
}

/** Where a note's top left may go, in whole image px, both ends in. */
export interface PositionRange {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/**
 * The top-left positions, in image px, at which Danbooru leaves a
 * `width` × `height` note with this rotation where it is: its rotated
 * corners and its own rectangle inside the image, 2 displayed px short
 * of the right and bottom edges (`pxPerDisplayPx` image px each).
 *
 * A turned note keeps 1 displayed px more on every side: Danbooru reads
 * the image's height rounded down, so its boxes are scaled a little
 * less down than across, and a turned box's height takes in its width.
 * That is under 1 px, as the turned box fits the image's height. Sizes
 * are taken as sent (rounded), the ends to whole px inward, so the
 * rounded position stays in. `null` when no position works: the note
 * is too large to turn that far.
 */
export function rotatedPositionRange(
  width: number,
  height: number,
  rotation: {cos: number; sin: number},
  imageWidth: number,
  imageHeight: number,
  pxPerDisplayPx: number,
): PositionRange | null {
  const b = rotatedBounds(Math.round(width), Math.round(height), rotation);
  const pad = rotation.sin === 0 ? 0 : Math.ceil(pxPerDisplayPx);
  const margin = Math.ceil(2 * pxPerDisplayPx) + pad;
  const range = {
    minX: Math.ceil(Math.max(-b.minX, 0)) + pad,
    maxX: Math.floor(
      Math.min(
        imageWidth - b.maxX - margin,
        imageWidth - b.minX - b.maxX - margin,
        imageWidth,
      ),
    ),
    minY: Math.ceil(Math.max(-b.minY, 0)) + pad,
    maxY: Math.floor(
      Math.min(
        imageHeight - b.maxY - margin,
        imageHeight - b.minY - b.maxY - margin,
        imageHeight,
      ),
    ),
  };
  return range.minX <= range.maxX && range.minY <= range.maxY ? range : null;
}

/** Whether a top left lies in the range. */
export function inPositionRange(
  x: number,
  y: number,
  range: PositionRange,
): boolean {
  return (
    x >= range.minX && x <= range.maxX && y >= range.minY && y <= range.maxY
  );
}

/** The nearest top left in the range. */
export function clampToPositionRange(
  x: number,
  y: number,
  range: PositionRange,
): {x: number; y: number} {
  return {
    x: Math.min(range.maxX, Math.max(range.minX, x)),
    y: Math.min(range.maxY, Math.max(range.minY, y)),
  };
}

/**
 * The rotation Danbooru gives a note with this text, for keeping it in
 * bounds: any declared `rotate()`, 0° included (Danbooru checks those
 * too). `null` without one, or with one the controls can't read
 * (`calc()`), which MNA then leaves as it is.
 */
export function boundsRotation(
  text: string,
): {cos: number; sin: number} | null {
  const {declared, degrees} = readRotation(text);
  return declared && degrees !== null ? rotationOf(degrees) : null;
}
