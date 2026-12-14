/**
 * The Rotate row's Keep inside setting (Layer 2 — state, v6.0, Task
 * 6.32), kept across reloads.
 *
 * On (the default), a turn or a drag of a rotated note keeps it where
 * Danbooru leaves it (Task 6.25). Off, the note goes where the user
 * puts it, and Danbooru moves a turned box that reaches past the image
 * back in when it shows it (marked out of bounds), as the preview does.
 */

import {KEEP_ROTATED_INSIDE_KEY} from '../config';
import {safeGetItem, safeRemoveItem, safeSetItem} from './draft';

let cached: boolean | null = null;

export function getKeepRotatedInside(): boolean {
  if (cached === null) {
    cached = safeGetItem(KEEP_ROTATED_INSIDE_KEY) !== '0';
  }
  return cached;
}

export function setKeepRotatedInside(on: boolean): void {
  cached = on;
  if (on) {
    safeRemoveItem(KEEP_ROTATED_INSIDE_KEY);
  } else {
    safeSetItem(KEEP_ROTATED_INSIDE_KEY, '0');
  }
}

/** Tests: forget the read value. */
export function resetKeepRotatedInsideCache(): void {
  cached = null;
}
