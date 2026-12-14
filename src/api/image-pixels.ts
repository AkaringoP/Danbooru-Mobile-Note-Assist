/**
 * The image file's pixels, for the eyedropper (Layer 2 — api, v6.0,
 * TASK 3.3; a point since v6.0.1, Task 7.1).
 *
 * `#image` has no `crossorigin` attribute, so drawing it would taint a
 * canvas. The same URL is loaded once more as a CORS image (Danbooru's
 * CDN allows it), the first time the eyedropper is used, and only the
 * area read is drawn, to a canvas of at most 96 × 96. Reading the
 * file, not the screen, sees the bubble under a preview that covers it.
 */

import {EYEDROP_MAX_SAMPLES, REQUEST_TIMEOUT_MS} from '../config';
import {PixelArea} from '../utils/cover-color';

/** A note's area in post px, and its rotation about its center. */
export interface CoverArea {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Radians, clockwise as in CSS; 0 when not rotated. */
  angle: number;
}

let loaded: {src: string; image: Promise<HTMLImageElement | null>} | null =
  null;
let failedSrc: string | null = null;

/**
 * The CORS copy of `src`, loaded on the first call for that URL (a
 * later call for the same URL shares it). Null when it can't be had:
 * no CORS, a network error or no answer within `REQUEST_TIMEOUT_MS`.
 */
export function loadCorsImage(src: string): Promise<HTMLImageElement | null> {
  if (loaded?.src === src) {
    return loaded.image;
  }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.decoding = 'async';
  const image = new Promise<HTMLImageElement | null>(resolve => {
    const timer = setTimeout(() => {
      img.removeAttribute('src');
      resolve(null);
    }, REQUEST_TIMEOUT_MS);
    img.src = src;
    img.decode().then(
      () => {
        clearTimeout(timer);
        resolve(img.naturalWidth > 0 && img.naturalHeight > 0 ? img : null);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  }).then(result => {
    if (!result) {
      failedSrc = src;
    }
    return result;
  });
  loaded = {src, image};
  return image;
}

/** Whether loading `src` has already failed (for this page's life). */
export function corsImageFailed(src: string): boolean {
  return failedSrc === src;
}

/**
 * The pixels of `area` in the cover's own frame: the image is drawn
 * counter-rotated about the area's center, so the grid lines up with a
 * rotated cover; parts off the image stay transparent. Sampled without
 * smoothing, at most `EYEDROP_MAX_SAMPLES` a side. Null when the
 * canvas can't be read.
 */
export function readCoverPixels(
  image: HTMLImageElement,
  area: CoverArea,
  postWidth: number,
  postHeight: number,
): PixelArea | null {
  const sx = image.naturalWidth / postWidth;
  const sy = image.naturalHeight / postHeight;
  const rw = area.w * sx;
  const rh = area.h * sy;
  if (!(rw > 0 && rh > 0)) {
    return null;
  }
  const width = sampleCount(rw);
  const height = sampleCount(rh);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', {willReadFrequently: true});
  if (!ctx) {
    return null;
  }
  ctx.imageSmoothingEnabled = false;
  ctx.translate(width / 2, height / 2);
  ctx.scale(width / rw, height / rh);
  ctx.rotate(-area.angle);
  ctx.translate(-(area.x + area.w / 2) * sx, -(area.y + area.h / 2) * sy);
  try {
    ctx.drawImage(image, 0, 0);
    return ctx.getImageData(0, 0, width, height);
  } catch {
    // A tainted canvas: the CORS answer was not honored after all.
    if (loaded) {
      failedSrc = loaded.src;
    }
    return null;
  }
}

function sampleCount(px: number): number {
  return Math.max(1, Math.min(EYEDROP_MAX_SAMPLES, Math.round(px)));
}
