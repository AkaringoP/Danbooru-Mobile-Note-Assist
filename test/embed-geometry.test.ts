/**
 * Unit tests for src/utils/embed-geometry.ts (v6.0 Task 6.10): Danbooru's
 * get_bounding_box / get_min_max_position.
 * vitest globals: describe/it/expect.
 */

import {
  parseRotationMatrix,
  rotatedBoxPosition,
  rotatedBounds,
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
