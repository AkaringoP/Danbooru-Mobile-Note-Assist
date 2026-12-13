/**
 * Horizontal placement of the note popover and of the panels that open
 * beside it (Layer 1 — pure).
 *
 * All inputs and outputs except `arrowLeft` are in visual (screen) px:
 * the popover is counter-scaled against pinch zoom, so its on-screen
 * width is always `POPOVER_WIDTH × fit` whatever `visualViewport.scale`
 * is. Mixing in layout px (`visualViewport.width`) is what let the
 * popover run off screen under pinch zoom before v5.1.
 */

import {
  POPOVER_ARROW_HALF,
  POPOVER_CORNER_RADIUS,
  POPOVER_VIEWPORT_PADDING,
  POPOVER_WIDTH,
} from '../config';
import {clamp} from './coords';

export interface PopoverPlacement {
  /** Visual px from the visual viewport's left edge. */
  left: number;
  /** Extra scale (≤ 1) applied when the viewport is narrower than the popover. */
  fit: number;
  /** Arrow `left` in the popover's own (unscaled) CSS px. */
  arrowLeft: number;
}

/**
 * Centers the popover on the box, shrinks it when the viewport is too
 * narrow for `POPOVER_WIDTH` plus padding, clamps it inside the
 * padding, and slides the arrow so it keeps pointing at the box.
 */
export function computePopoverPlacement({
  boxCenterX,
  visW,
}: {
  boxCenterX: number;
  visW: number;
}): PopoverPlacement {
  const fit = clamp(
    (visW - 2 * POPOVER_VIEWPORT_PADDING) / POPOVER_WIDTH,
    0.25,
    1,
  );
  const popW = POPOVER_WIDTH * fit;
  const left = Math.max(
    POPOVER_VIEWPORT_PADDING,
    Math.min(boxCenterX - popW / 2, visW - popW - POPOVER_VIEWPORT_PADDING),
  );
  const arrowLeft = clamp(
    (boxCenterX - left) / fit - POPOVER_ARROW_HALF,
    POPOVER_CORNER_RADIUS,
    POPOVER_WIDTH - POPOVER_CORNER_RADIUS - 2 * POPOVER_ARROW_HALF,
  );
  return {left, fit, arrowLeft};
}

export type SidePanelSide = 'right' | 'left' | 'below';

export interface SidePanelPlacement {
  side: SidePanelSide;
  /** Visual px from the visual viewport's left edge. */
  left: number;
}

/**
 * Places a panel of `panelWidth` beside an anchor (the note popover):
 * right of it, else left of it, else below it, centered on the anchor
 * and kept inside the padding. Each side must leave the viewport
 * padding free.
 *
 * `current` is the side the panel is on now. It is kept while it still
 * fits, so the panel doesn't jump sides as a pan or pinch slides the
 * anchor across the point where another side would be tried first.
 */
export function computeSidePanelPlacement({
  anchorLeft,
  anchorWidth,
  panelWidth,
  gap,
  visW,
  current = null,
}: {
  anchorLeft: number;
  anchorWidth: number;
  panelWidth: number;
  gap: number;
  visW: number;
  current?: SidePanelSide | null;
}): SidePanelPlacement {
  const pad = POPOVER_VIEWPORT_PADDING;
  const right = anchorLeft + anchorWidth + gap;
  const left = anchorLeft - gap - panelWidth;
  const fits: Record<SidePanelSide, number | null> = {
    right: right + panelWidth <= visW - pad ? right : null,
    left: left >= pad ? left : null,
    below: Math.max(
      pad,
      Math.min(
        anchorLeft + (anchorWidth - panelWidth) / 2,
        visW - panelWidth - pad,
      ),
    ),
  };
  const tried: SidePanelSide[] = current
    ? [current, 'right', 'left']
    : ['right', 'left'];
  const side = tried.find(t => fits[t] !== null) ?? 'below';
  return {side, left: fits[side] ?? pad};
}
