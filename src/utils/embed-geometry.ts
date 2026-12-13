/**
 * Geometry of rotated embedded notes (Layer 1 — utils, v6.0).
 *
 * Mirrors Danbooru's `Note.Box#get_bounding_box` and
 * `#get_min_max_position` (notes.js), which keep a rotated note's
 * corners inside the image. Everything is in displayed px, as there.
 */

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
