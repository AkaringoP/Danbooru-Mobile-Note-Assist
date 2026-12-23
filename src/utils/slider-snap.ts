/**
 * Snap points for a range input (Layer 1 — utils, v6.0, Task 6.32): a
 * thumb dragged within `reach` of a point sits on it, like a magnet,
 * and leaves once the finger is past the reach. The values in between
 * are left to the row's stepper and field.
 */

/** `value`, or the nearest of `points` when it is within `reach`. */
export function snapValue(
  value: number,
  points: readonly number[],
  reach: number,
): number {
  let best = value;
  let bestGap = reach;
  for (const p of points) {
    const gap = Math.abs(value - p);
    if (gap <= bestGap && (gap < bestGap || best === value)) {
      best = p;
      bestGap = gap;
    }
  }
  return best;
}

/**
 * Calls `onRelease` when the pointer that pressed `input` lets go.
 *
 * `onRelease(false)` is the slider's `change` handler, called once
 * more: a browser sends `change` only when it finds the value changed,
 * and how it counts a value the script wrote during the drag is its
 * own business (Chromium does send it; a thumb let go where it started
 * gets none anywhere), so the release itself is the signal a row can
 * count on. The handler must take a call that follows a `change` as a
 * no-op.
 *
 * `onRelease(true)` is a gesture the browser took over (a second
 * finger starting a pinch): the row puts the slider back and writes
 * nothing, as a box drag does. It is called at once, ahead of any
 * `change` the browser still sends for the value it stopped at.
 */
export function listenForSliderRelease(
  input: HTMLInputElement,
  onRelease: (cancelled: boolean) => void,
): void {
  let pressed = false;
  const end = (e: Event): void => {
    if (!pressed) {
      return;
    }
    pressed = false;
    window.removeEventListener('pointerup', end, true);
    window.removeEventListener('pointercancel', end, true);
    if (e.type === 'pointercancel') {
      onRelease(true);
    } else {
      // After the browser's own `change`, when it sends one.
      setTimeout(() => onRelease(false), 0);
    }
  };
  input.addEventListener('pointerdown', () => {
    if (!pressed) {
      pressed = true;
      // At the window: a mouse may be let go off the slider.
      window.addEventListener('pointerup', end, true);
      window.addEventListener('pointercancel', end, true);
    }
  });
}

/**
 * Makes `input` snap while a pointer moves it. Returns the function its
 * `input` handler calls first: it puts the value on a snap point when
 * the change came from a pointer. Arrow keys move a step at a time and
 * must not be pulled back, so a key press ends the snapping until the
 * next press on the slider. `snap` is asked on each move: one slider
 * may stand for more than one value. `onRelease`: see `listenForSliderRelease`.
 */
export function listenForSliderSnap(
  input: HTMLInputElement,
  snap: () => {points: readonly number[]; reach: number},
  onRelease: (cancelled: boolean) => void,
): () => void {
  let byPointer = false;
  listenForSliderRelease(input, onRelease);
  input.addEventListener('pointerdown', () => {
    byPointer = true;
  });
  input.addEventListener('keydown', () => {
    byPointer = false;
  });
  return () => {
    if (!byPointer) {
      return;
    }
    const value = Number(input.value);
    const {points, reach} = snap();
    const snapped = snapValue(value, points, reach);
    if (snapped !== value) {
      input.value = String(snapped);
    }
  };
}
