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
 * A spot that is mostly see-through (v6.5, Task 7.23) reads as
 * `CLEAR_SPOT`: the page shows there, whatever its theme, so the box
 * takes the page's background. Only pixels at least half opaque count
 * toward the color: the faint fringe of an edge has the color of the
 * stroke it fades from, not of what shows through it.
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

/** What `readPointColor` gives for a spot that is mostly see-through. */
export const CLEAR_SPOT = 'clear';

/** The least alpha a pixel needs to count toward the color. */
const OPAQUE_ENOUGH = 128;

/**
 * `#rrggbb`: the per-channel median of the pixels inside the circle
 * inscribed in `area` that are at least half opaque; `CLEAR_SPOT` when
 * more than half of that circle is less (see-through, or off the
 * image); null for an empty area.
 */
export function readPointColor(
  area: PixelArea,
): string | typeof CLEAR_SPOT | null {
  const {data, width, height} = area;
  const reds: number[] = [];
  const greens: number[] = [];
  const blues: number[] = [];
  let clear = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const k = (y * width + x) * 4;
      const u = ((x + 0.5) / width) * 2 - 1;
      const v = ((y + 0.5) / height) * 2 - 1;
      if (u * u + v * v > 1) {
        continue;
      }
      if (data[k + 3] < OPAQUE_ENOUGH) {
        clear++;
        continue;
      }
      reds.push(data[k]);
      greens.push(data[k + 1]);
      blues.push(data[k + 2]);
    }
  }
  if (clear > reds.length) {
    return CLEAR_SPOT;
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
