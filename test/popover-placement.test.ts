/**
 * Unit tests for src/utils/popover-placement.ts.
 * vitest globals: describe/it/expect — no explicit imports needed.
 */

import {
  POPOVER_ARROW_HALF,
  POPOVER_CORNER_RADIUS,
  POPOVER_VIEWPORT_PADDING,
  POPOVER_WIDTH,
} from '../src/config';
import {
  computePopoverPlacement,
  computeSidePanelPlacement,
} from '../src/utils/popover-placement';

const PAD = POPOVER_VIEWPORT_PADDING;
const ARROW_MIN = POPOVER_CORNER_RADIUS;
const ARROW_MAX =
  POPOVER_WIDTH - POPOVER_CORNER_RADIUS - 2 * POPOVER_ARROW_HALF;

/** Visual x of the arrow tip for a placement. */
function arrowTipX(p: {left: number; fit: number; arrowLeft: number}): number {
  return p.left + (p.arrowLeft + POPOVER_ARROW_HALF) * p.fit;
}

describe('computePopoverPlacement', () => {
  it('centers on the box when there is room (no clamp, no shrink)', () => {
    const p = computePopoverPlacement({boxCenterX: 206, visW: 412});
    expect(p.fit).toBe(1);
    expect(p.left).toBeCloseTo(206 - POPOVER_WIDTH / 2);
    expect(p.arrowLeft).toBeCloseTo(POPOVER_WIDTH / 2 - POPOVER_ARROW_HALF);
    expect(arrowTipX(p)).toBeCloseTo(206);
  });

  it('pins to the left padding for a box at the left edge', () => {
    const p = computePopoverPlacement({boxCenterX: 20, visW: 412});
    expect(p.left).toBe(PAD);
    expect(p.arrowLeft).toBe(ARROW_MIN);
  });

  it('pins to the right padding for a box at the right edge', () => {
    const p = computePopoverPlacement({boxCenterX: 392, visW: 412});
    expect(p.left + POPOVER_WIDTH * p.fit).toBeCloseTo(412 - PAD);
    expect(p.arrowLeft).toBe(ARROW_MAX);
  });

  it('shrinks to fit a viewport narrower than popover + padding (360 px)', () => {
    const p = computePopoverPlacement({boxCenterX: 20, visW: 360});
    expect(p.fit).toBeCloseTo((360 - 2 * PAD) / POPOVER_WIDTH);
    expect(p.fit).toBeLessThan(1);
    expect(p.left).toBeGreaterThanOrEqual(PAD);
    expect(p.left + POPOVER_WIDTH * p.fit).toBeLessThanOrEqual(
      360 - PAD + 1e-9,
    );
  });

  it('never overflows for any box position on common widths', () => {
    for (const visW of [320, 360, 379, 393, 412, 768]) {
      for (let boxCenterX = 0; boxCenterX <= visW; boxCenterX += 7) {
        const p = computePopoverPlacement({boxCenterX, visW});
        expect(p.left).toBeGreaterThanOrEqual(PAD - 1e-9);
        expect(p.left + POPOVER_WIDTH * p.fit).toBeLessThanOrEqual(
          visW - PAD + 1e-9,
        );
      }
    }
  });

  it('moves the arrow to follow the box center while clamped', () => {
    const p = computePopoverPlacement({boxCenterX: 100, visW: 412});
    expect(p.left).toBe(PAD);
    expect(arrowTipX(p)).toBeCloseTo(100);
  });

  it('stops the arrow at the rounded corners', () => {
    for (const boxCenterX of [-50, 0, 5, 405, 412, 470]) {
      const p = computePopoverPlacement({boxCenterX, visW: 412});
      expect(p.arrowLeft).toBeGreaterThanOrEqual(ARROW_MIN);
      expect(p.arrowLeft).toBeLessThanOrEqual(ARROW_MAX);
    }
  });
});

describe('computeSidePanelPlacement', () => {
  // Style popover beside a note popover of the real width.
  const panel = (
    visW: number,
    boxCenterX: number,
    current: 'right' | 'left' | 'below' | null = null,
  ) => {
    const note = computePopoverPlacement({boxCenterX, visW});
    const anchorWidth = POPOVER_WIDTH * note.fit;
    const p = computeSidePanelPlacement({
      anchorLeft: note.left,
      anchorWidth,
      panelWidth: 260,
      gap: 8,
      visW,
      current,
    });
    return {...p, noteLeft: note.left, noteRight: note.left + anchorWidth};
  };

  it('goes right of the anchor when it fits', () => {
    const p = panel(1280, 640);
    expect(p.side).toBe('right');
    expect(p.left).toBe(p.noteRight + 8);
  });

  it('goes left when the right would run off', () => {
    const p = panel(1280, 1200);
    expect(p.side).toBe('left');
    expect(p.left + 260 + 8).toBe(p.noteLeft);
  });

  it('stacks below, centered on the anchor, when neither side fits', () => {
    for (const visW of [600, 768, 820]) {
      const p = panel(visW, visW / 2);
      expect(p.side).toBe('below');
      expect(p.left + 130).toBeCloseTo((p.noteLeft + p.noteRight) / 2);
    }
  });

  it('keeps the padding free on every side, at every width', () => {
    for (const visW of [320, 390, 600, 768, 820, 900, 1280]) {
      for (let x = 0; x <= visW; x += visW / 16) {
        const p = panel(visW, x);
        expect(p.left).toBeGreaterThanOrEqual(PAD);
        expect(p.left + 260).toBeLessThanOrEqual(visW - PAD);
        if (p.side === 'right') expect(p.left).toBeGreaterThan(p.noteLeft);
        if (p.side === 'left') expect(p.left + 260).toBeLessThan(p.noteRight);
      }
    }
  });

  it('counts the padding: exactly fitting is right, a pixel more is not', () => {
    const at = (visW: number) =>
      computeSidePanelPlacement({
        anchorLeft: 10,
        anchorWidth: 343,
        panelWidth: 260,
        gap: 8,
        visW,
      }).side;
    expect(at(10 + 343 + 8 + 260 + PAD)).toBe('right');
    expect(at(10 + 343 + 8 + 260 + PAD - 1)).toBe('below');
  });

  it('keeps the side it is on while that fits', () => {
    expect(panel(768, 200, 'below').side).toBe('below');
    expect(panel(1280, 640, 'left').side).toBe('left');
    expect(panel(768, 384, 'right').side).toBe('below');
  });

  it('pins a panel wider than the viewport to the left padding', () => {
    const p = computeSidePanelPlacement({
      anchorLeft: 10,
      anchorWidth: 200,
      panelWidth: 300,
      gap: 8,
      visW: 250,
    });
    expect(p).toEqual({side: 'below', left: PAD});
  });
});
