/**
 * The eyedropper's color reading (Layer 1 — utils, v6.0.1, Task 7.1).
 *
 * The user taps the spot whose color the box should take; the pixels
 * of a small square around it are read from the image file, and the
 * color is the per-channel median of those inside the inscribed
 * circle. A median, not one pixel: a photo or a JPEG varies from pixel
 * to pixel, and a thin stroke of the lettering at the edge of the
 * circle doesn't move it.
 *
 * Until v6.0.0 the eyedropper read the whole note and took the largest
 * color group; on a small box, or one mostly lettering, that group was
 * the lettering.
 */

/** RGBA pixels, row by row, like `ImageData`. */
export interface PixelArea {
  data: ArrayLike<number>;
  width: number;
  height: number;
}

/**
 * `#rrggbb`: the per-channel median of the pixels inside the circle
 * inscribed in `area`, transparent ones (off the image) skipped. Null
 * when none is on the image.
 */
export function readPointColor(area: PixelArea): string | null {
  const {data, width, height} = area;
  const reds: number[] = [];
  const greens: number[] = [];
  const blues: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const k = (y * width + x) * 4;
      if (data[k + 3] === 0) {
        continue;
      }
      const u = ((x + 0.5) / width) * 2 - 1;
      const v = ((y + 0.5) / height) * 2 - 1;
      if (u * u + v * v > 1) {
        continue;
      }
      reds.push(data[k]);
      greens.push(data[k + 1]);
      blues.push(data[k + 2]);
    }
  }
  if (reds.length === 0) {
    return null;
  }
  const rgb = (median(reds) << 16) | (median(greens) << 8) | median(blues);
  return '#' + rgb.toString(16).padStart(6, '0');
}

/** The upper median. */
function median(values: number[]): number {
  values.sort((a, b) => a - b);
  return values[values.length >> 1];
}
