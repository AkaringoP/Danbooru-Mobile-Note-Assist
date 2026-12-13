/**
 * Unit tests for src/utils/embed-geometry.ts (v6.0 Task 6.10): Danbooru's
 * get_bounding_box / get_min_max_position.
 * vitest globals: describe/it/expect.
 */

import {
  boundsRotation,
  clampToPositionRange,
  inPositionRange,
  parseRotationMatrix,
  rotatedBoxPosition,
  rotatedBounds,
  boundsPxPerDisplayPx,
  rotatedPositionRange,
  rotationOf,
} from '../src/utils/embed-geometry';

describe('parseRotationMatrix', () => {
  it('reads cos and sin, rounded to 3 decimals like Danbooru', () => {
    expect(
      parseRotationMatrix(
        'matrix(0.996195, 0.0871557, -0.0871557, 0.996195, 0, 0)',
      ),
    ).toEqual({cos: 0.996, sin: 0.087});
    expect(
      parseRotationMatrix('matrix(6.12323e-17, 1, -1, 6.12323e-17, 0, 0)'),
    ).toEqual({cos: 0, sin: 1});
  });

  it('is null for no transform or a 3D one', () => {
    expect(parseRotationMatrix('none')).toBeNull();
    expect(
      parseRotationMatrix(
        'matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)',
      ),
    ).toBeNull();
  });
});

describe('rotatedBounds', () => {
  it('is the box itself without a rotation', () => {
    expect(rotatedBounds(100, 50, null)).toEqual({
      minX: 0,
      minY: 0,
      maxX: 100,
      maxY: 50,
    });
  });

  it('turns a quarter around the center', () => {
    expect(rotatedBounds(100, 50, {cos: 0, sin: 1})).toEqual({
      minX: 25,
      minY: -25,
      maxX: 75,
      maxY: 75,
    });
  });

  it('keeps Danbooru’s 0 start for the maxima', () => {
    // A box whose rotated corners all sit left of 0 still reports maxX 0.
    const b = rotatedBounds(0, 0, {cos: 1, sin: 0});
    expect(b.maxX).toBe(0);
    expect(b.maxY).toBe(0);
  });
});

describe('rotatedBoxPosition', () => {
  const flat = rotatedBounds(100, 50, null);

  it('leaves a box well inside the image', () => {
    expect(rotatedBoxPosition(20, 30, flat, 400, 300)).toEqual({
      top: 20,
      left: 30,
      tooLarge: false,
    });
  });

  it('keeps 2 px to spare on the right and bottom', () => {
    expect(rotatedBoxPosition(260, 310, flat, 400, 300)).toEqual({
      top: 248,
      left: 298,
      tooLarge: false,
    });
  });

  it('pulls rotated corners back over the top left edge', () => {
    const turned = rotatedBounds(100, 50, {cos: 0, sin: 1});
    expect(rotatedBoxPosition(0, 0, turned, 400, 300)).toEqual({
      top: 25,
      left: 0,
      tooLarge: false,
    });
  });

  it('gives up on a rotated box larger than the image', () => {
    const turned = rotatedBounds(100, 50, {cos: 0, sin: 1});
    expect(rotatedBoxPosition(5, 6, turned, 400, 80)).toEqual({
      top: 5,
      left: 6,
      tooLarge: true,
    });
  });
});

// ---------------------------------------------------------------------------
// Task 6.25: keeping a rotated note where Danbooru leaves it
// ---------------------------------------------------------------------------

const TURN = (t: string) =>
  `<div class="note-box-attributes" style="transform: ${t}"></div>`;

describe('rotationOf', () => {
  it('matches what Danbooru reads from the computed matrix', () => {
    expect(rotationOf(5)).toEqual({cos: 0.996, sin: 0.087});
    expect(rotationOf(90)).toEqual({cos: 0, sin: 1});
    expect(rotationOf(-30)).toEqual({cos: 0.866, sin: -0.5});
    expect(rotationOf(0)).toEqual({cos: 1, sin: 0});
  });
});

describe('boundsRotation', () => {
  it('any declared rotate(), 0° included; none, or one it cannot read, is null', () => {
    expect(boundsRotation(TURN('rotate(10deg)'))).toEqual(rotationOf(10));
    expect(boundsRotation(TURN('rotate(0deg)'))).toEqual({cos: 1, sin: 0});
    expect(boundsRotation('plain')).toBeNull();
    expect(boundsRotation(TURN('scale(2)'))).toBeNull();
    expect(boundsRotation(TURN('rotate(calc(1deg))'))).toBeNull();
  });
});

describe('boundsPxPerDisplayPx', () => {
  it('image px per px of the image drawn 320 px wide', () => {
    expect(boundsPxPerDisplayPx(3200, 850)).toBe(10);
    expect(boundsPxPerDisplayPx(1000, 1000)).toBe(3.125);
  });

  it('a narrower drawing counts as drawn', () => {
    expect(boundsPxPerDisplayPx(1000, 250)).toBe(4);
  });

  it('never below 1: an image smaller than that keeps its own px', () => {
    expect(boundsPxPerDisplayPx(200, 200)).toBe(1);
    expect(boundsPxPerDisplayPx(200, 400)).toBe(1);
  });
});

describe('rotatedPositionRange', () => {
  it('at 0° it is the image less the note and 2 displayed px, rounded up', () => {
    expect(
      rotatedPositionRange(100, 50, {cos: 1, sin: 0}, 1000, 800, 3.125),
    ).toEqual({minX: 0, maxX: 893, minY: 0, maxY: 743});
  });

  it('turned, the corners keep it in, with 1 displayed px more each side', () => {
    const r = rotatedPositionRange(200, 100, rotationOf(30), 1000, 800, 3.125)!;
    const b = rotatedBounds(200, 100, rotationOf(30));
    expect(r.minX).toBe(Math.ceil(-b.minX) + 4);
    expect(r.minY).toBe(Math.ceil(-b.minY) + 4);
    expect(r.maxX).toBe(Math.floor(1000 - b.maxX - 11));
    expect(r.maxY).toBe(Math.floor(800 - b.maxY - 11));
  });

  it('sizes count as sent, rounded', () => {
    const range = (w: number) =>
      rotatedPositionRange(w, 100, {cos: 1, sin: 0}, 1000, 800, 1);
    expect(range(100.4)).toEqual(range(100));
    expect(range(100.6)).toEqual(range(101));
  });

  it('is null when the note turned does not fit with its margin', () => {
    expect(
      rotatedPositionRange(995, 100, rotationOf(0), 1000, 800, 3.125),
    ).toBeNull();
    expect(
      rotatedPositionRange(800, 100, rotationOf(45), 1000, 600, 3.125),
    ).toBeNull();
    expect(
      rotatedPositionRange(500, 100, rotationOf(45), 1000, 600, 3.125),
    ).not.toBeNull();
  });

  it('clamps to the nearest place in it', () => {
    const r = {minX: 10, maxX: 90, minY: 5, maxY: 50};
    expect(clampToPositionRange(0, 60, r)).toEqual({x: 10, y: 50});
    expect(clampToPositionRange(40, 20, r)).toEqual({x: 40, y: 20});
    expect(inPositionRange(10, 50, r)).toBe(true);
    expect(inPositionRange(90.4, 50, r)).toBe(false);
  });
});

/** Danbooru's correction of one note drawn `displayWidth` wide. */
function nativeMoves(
  note: {x: number; y: number; w: number; h: number},
  degrees: number,
  image: {w: number; h: number},
  displayWidth: number,
): boolean {
  const dispW = displayWidth;
  // The container's height is read with parseInt, as Danbooru does.
  const dispH = Math.floor((image.h * displayWidth) / image.w);
  const x = Math.round(note.x);
  const y = Math.round(note.y);
  const w = Math.round(note.w);
  const h = Math.round(note.h);
  const left = (x / image.w) * dispW;
  const top = (y / image.h) * dispH;
  const bounds = rotatedBounds(
    (w / image.w) * dispW,
    (h / image.h) * dispH,
    rotationOf(degrees),
  );
  const p = rotatedBoxPosition(top, left, bounds, dispW, dispH);
  return (
    p.tooLarge ||
    Math.round(p.left) !== Math.round(left) ||
    Math.round(p.top) !== Math.round(top)
  );
}

describe('a note placed in the range stays put on Danbooru (TASK 2 goal 4)', () => {
  // A fixed generator: the same cases every run.
  let seed = 12345;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const WIDTHS = [320, 360, 390, 396, 412, 850, 1280];

  it('at every phone and desktop width, at the edges of the range', () => {
    let checked = 0;
    for (let i = 0; i < 400; i++) {
      const image = {
        w: 300 + Math.floor(rand() * 4000),
        h: 300 + Math.floor(rand() * 5000),
      };
      const degrees =
        rand() < 0.2 ? 0 : Math.round((rand() * 2 - 1) * 60 * 10) / 10;
      const w = 10 + rand() * image.w * 0.5;
      const h = 10 + rand() * image.h * 0.3;
      const k = boundsPxPerDisplayPx(image.w, Math.min(850, image.w));
      const range = rotatedPositionRange(
        w,
        h,
        rotationOf(degrees),
        image.w,
        image.h,
        k,
      );
      if (!range) {
        continue;
      }
      for (const x of [range.minX, range.maxX]) {
        for (const y of [range.minY, range.maxY]) {
          for (const width of WIDTHS) {
            const note = {x, y, w, h};
            expect(
              nativeMoves(note, degrees, image, width),
              JSON.stringify({note, degrees, image, width}),
            ).toBe(false);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(5000);
  });

  it('one step past the range is moved on a 320 px phone', () => {
    let moved = 0;
    let cases = 0;
    for (let i = 0; i < 200; i++) {
      const image = {w: 2000, h: 2800};
      const degrees = Math.round((rand() * 2 - 1) * 45);
      if (degrees === 0) {
        continue;
      }
      const w = 50 + rand() * 600;
      const h = 30 + rand() * 300;
      const k = boundsPxPerDisplayPx(image.w, 850);
      const range = rotatedPositionRange(
        w,
        h,
        rotationOf(degrees),
        image.w,
        image.h,
        k,
      );
      if (!range) {
        continue;
      }
      cases++;
      // Far enough past the right edge to be a whole displayed px.
      const note = {x: range.maxX + 4 * k, y: range.minY, w, h};
      if (nativeMoves(note, degrees, image, 320)) {
        moved++;
      }
    }
    expect(cases).toBeGreaterThan(50);
    expect(moved).toBe(cases);
  });
});
