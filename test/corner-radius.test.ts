import {describe, expect, it} from 'vitest';
import {
  Corner,
  RadiusMetrics,
  cornerFromSliders,
  cornersPx,
  drawingRadius,
  isRound,
  setCorners,
  sliderPositions,
} from '../src/utils/corner-radius';
import {
  formatBorderRadius,
  parseBorderRadius,
} from '../src/utils/note-box-attrs';

/** A 200 × 100 box shown at half the image's full width, 1em = 7px. */
const M: RadiusMetrics = {width: 200, height: 100, fontPx: 7, largeScale: 0.5};
const radii = (v: string) => parseBorderRadius(v)!;
const ALL = new Set<Corner>([0, 1, 2, 3]);

describe('cornersPx (Task 6.18)', () => {
  it('reads % per axis, em at the box font size, px at the full width', () => {
    expect(cornersPx(radii('10%'), M)[0]).toEqual([20, 10]);
    expect(cornersPx(radii('2em'), M)[0]).toEqual([14, 14]);
    // 25px is 25px at the full width: 12.5 shown px at half of it.
    expect(cornersPx(radii('25px'), M)[0]).toEqual([12.5, 12.5]);
    expect(cornersPx(radii('0'), M)[0]).toEqual([0, 0]);
  });

  it('reads each corner and both axes', () => {
    const px = cornersPx(radii('10% 2em 0 25px / 20% 1em 0 25px'), M);
    expect(px).toEqual([
      [20, 20],
      [14, 7],
      [0, 0],
      [12.5, 12.5],
    ]);
  });

  it('no radius: four square corners', () => {
    expect(cornersPx(null, M)).toEqual([
      [0, 0],
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
  });
});

describe('sliders (Task 6.18)', () => {
  it('linked: the radius over half the shorter side', () => {
    expect(sliderPositions([25, 25], true, M)).toEqual({h: 50, v: 50});
    expect(sliderPositions([50, 50], true, M)).toEqual({h: 100, v: 100});
    expect(sliderPositions([80, 80], true, M)).toEqual({h: 100, v: 100});
  });

  it('unlinked: each axis over half its own side', () => {
    expect(sliderPositions([50, 25], false, M)).toEqual({h: 50, v: 50});
    expect(sliderPositions([100, 50], false, M)).toEqual({h: 100, v: 100});
  });

  it('a round corner is one whose radii match', () => {
    expect(isRound([12.5, 12.5])).toBe(true);
    expect(isRound([12.5, 12.8])).toBe(true);
    expect(isRound([20, 10])).toBe(false);
    expect(isRound([0, 0])).toBe(true);
  });

  it('linked writes a circle in em, from half the shorter side', () => {
    // 50 → 25 shown px → 25 / 7 em.
    expect(cornerFromSliders({h: 50, v: 50}, true, M)).toEqual({
      horizontal: {value: 3.57, unit: 'em'},
      vertical: {value: 3.57, unit: 'em'},
    });
  });

  it('unlinked writes an ellipse in %, 50% at the end', () => {
    expect(cornerFromSliders({h: 100, v: 30}, false, M)).toEqual({
      horizontal: {value: 50, unit: '%'},
      vertical: {value: 15, unit: '%'},
    });
  });

  it('0 is written without a unit', () => {
    expect(cornerFromSliders({h: 0, v: 0}, true, M).horizontal).toEqual({
      value: 0,
      unit: null,
    });
  });

  it('round trip: what a slider writes reads back where it stands', () => {
    for (const linked of [true, false]) {
      for (const p of [0, 7, 33, 50, 99, 100]) {
        const c = cornerFromSliders({h: p, v: p}, linked, M);
        const back = cornersPx(
          {
            horizontal: [
              c.horizontal,
              c.horizontal,
              c.horizontal,
              c.horizontal,
            ],
            vertical: [c.vertical, c.vertical, c.vertical, c.vertical],
          },
          M,
        )[0];
        expect(sliderPositions(back, linked, M)).toEqual({h: p, v: p});
      }
    }
  });

  it('25px moved by a slider keeps its shape at the full width', () => {
    const start = sliderPositions(cornersPx(radii('25px'), M)[0], true, M);
    const c = cornerFromSliders(start, true, M);
    // 12.5 shown px = 25px at the full width; 12.5 / 7 em.
    expect(c.horizontal).toEqual({value: 1.79, unit: 'em'});
  });
});

describe('setCorners (Task 6.18)', () => {
  const circle = cornerFromSliders({h: 50, v: 50}, true, M);

  it('sets the picked corners and keeps the others, units and all', () => {
    const out = setCorners(radii('25px'), new Set<Corner>([2, 3]), circle)!;
    expect(formatBorderRadius(out)).toBe('25px 25px 3.57em 3.57em');
  });

  it('an ellipse on two corners is written with a slash', () => {
    const oval = cornerFromSliders({h: 60, v: 20}, false, M);
    const out = setCorners(null, new Set<Corner>([0, 1]), oval)!;
    expect(formatBorderRadius(out)).toBe('30% 30% 0 0 / 10% 10% 0 0');
  });

  it('every corner square takes the declaration out', () => {
    const square = cornerFromSliders({h: 0, v: 0}, true, M);
    expect(setCorners(radii('25px'), ALL, square)).toBeNull();
    expect(setCorners(radii('0 0 5px 0'), new Set<Corner>([2]), square)).toBe(
      null,
    );
  });

  it('nothing picked changes nothing', () => {
    const out = setCorners(radii('25px 1em'), new Set<Corner>(), circle)!;
    expect(formatBorderRadius(out)).toBe('25px 1em');
  });
});

describe('drawingRadius (Task 6.18)', () => {
  it('scales each axis from the shown box to the drawing', () => {
    const px = cornersPx(radii('10% 0 0 0 / 20% 0 0 0'), M);
    // TL: 20 × 20 shown px; drawing 100 × 80: ×0.5 across, ×0.8 down.
    expect(drawingRadius(px, M, 100, 80)).toBe(
      '10px 0px 0px 0px / 16px 0px 0px 0px',
    );
  });
});
