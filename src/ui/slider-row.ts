/**
 * The wiring the Embed rows' sliders and number fields share (Layer 3 —
 * ui, v6.1, Task 7.5-a): Rotate, Size & align, Corners, Shadow, and
 * Soften and Edge (v6.3).
 *
 * A slider previews while it moves and writes on release, and only for
 * the note the drag began on: the popover may close or move to another
 * note before the thumb is let go, and that note must not get the value
 * (`SlideTracker`). A field writes when it is left, and Enter leaves it
 * (`listenForFieldCommit`).
 */

import {getActiveNoteId} from '../state/notes-store';
import type {NoteId} from '../types';
import {
  listenForSliderRelease,
  listenForSliderSnap,
} from '../utils/slider-snap';

/** Which note a slider's drag is for, and whose preview it overrides. */
export class SlideTracker {
  private slidFor: NoteId | null = null;
  private previewFor: NoteId | null = null;

  /** `clearPreview` drops the override a move set on a note's preview. */
  constructor(private readonly clearPreview?: (id: NoteId) => void) {}

  /** The thumb moved for `id`; `preview`: the move overrode its preview. */
  moved(id: NoteId, preview = true): void {
    this.slidFor = id;
    if (preview) {
      this.previewFor = id;
    }
  }

  /**
   * Ends the drag and drops its preview override. True: it began on the
   * note open now; false: on another; null: nothing moved since the
   * last end (a release that follows the browser's `change`).
   */
  end(): boolean | null {
    const slid = this.slidFor;
    this.slidFor = null;
    this.dropPreview();
    return slid === null ? null : slid === getActiveNoteId();
  }

  /** The popover closed mid-drag: forget it, and the image goes back to the text. */
  cancel(): void {
    this.slidFor = null;
    this.dropPreview();
  }

  /** By the note it was set for: the popover may have moved on since. */
  private dropPreview(): void {
    if (this.previewFor !== null) {
      const id = this.previewFor;
      this.previewFor = null;
      this.clearPreview?.(id);
    }
  }
}

export interface SlideHandlers {
  /** Points the thumb catches on while a pointer moves it. */
  snap?: {points: readonly number[]; reach: number};
  onSlide: () => void;
  /** See `listenForSliderRelease`: also called once more after `change`. */
  onRelease: (cancelled: boolean) => void;
}

/**
 * Wires a range input: each move snaps (with `snap`) and calls
 * `onSlide`; `change` and the pointer's release call `onRelease`.
 */
export function listenForSlide(
  slider: HTMLInputElement,
  {snap, onSlide, onRelease}: SlideHandlers,
): void {
  let snapNow: (() => void) | null = null;
  if (snap) {
    snapNow = listenForSliderSnap(slider, snap.points, snap.reach, onRelease);
  } else {
    listenForSliderRelease(slider, onRelease);
  }
  slider.addEventListener('input', () => {
    snapNow?.();
    onSlide();
  });
  slider.addEventListener('change', () => onRelease(false));
}

/**
 * Leaving `field` calls `commit`; Enter leaves it. Not `change`: a
 * browser fires it on blur only after a user edit.
 */
export function listenForFieldCommit(
  field: HTMLInputElement,
  commit: () => void,
): void {
  field.addEventListener('keydown', e => {
    // e.isComposing: see ruby-popover.ts for the IME-leak rationale.
    if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      e.stopPropagation();
      field.blur();
    }
  });
  field.addEventListener('blur', commit);
}
