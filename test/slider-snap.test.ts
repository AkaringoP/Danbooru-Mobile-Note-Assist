/**
 * Unit tests for src/utils/slider-snap.ts (v6.0 Task 6.32).
 * vitest globals: describe/it/expect.
 */

import {listenForSliderSnap, snapValue} from '../src/utils/slider-snap';

describe('snapValue', () => {
  const points = [0, 45, 90];

  it('a value within reach of a point becomes the point', () => {
    expect(snapValue(41, points, 5)).toBe(45);
    expect(snapValue(50, points, 5)).toBe(45);
    expect(snapValue(-5, points, 5)).toBe(0);
    expect(snapValue(90, points, 5)).toBe(90);
  });

  it('a value out of reach stays', () => {
    expect(snapValue(39, points, 5)).toBe(39);
    expect(snapValue(51, points, 5)).toBe(51);
    expect(snapValue(200, points, 5)).toBe(200);
  });

  it('between two points in reach, the nearer one', () => {
    expect(snapValue(6, [0, 10], 8)).toBe(10);
    expect(snapValue(4, [0, 10], 8)).toBe(0);
  });

  it('no points, or no reach: the value', () => {
    expect(snapValue(44, [], 5)).toBe(44);
    expect(snapValue(44, points, 0)).toBe(44);
    expect(snapValue(45, points, 0)).toBe(45);
  });
});

describe('listenForSliderSnap', () => {
  const released = vi.fn();

  function make(): {input: HTMLInputElement; snap: () => void} {
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = '100';
    released.mockClear();
    return {
      input,
      snap: listenForSliderSnap(
        input,
        () => ({points: [50], reach: 5}),
        released,
      ),
    };
  }

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('the pointer letting go anywhere calls the release handler once', () => {
    const {input} = make();
    window.dispatchEvent(new Event('pointerup'));
    vi.runAllTimers();
    expect(released).not.toHaveBeenCalled();
    input.dispatchEvent(new Event('pointerdown'));
    expect(released).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('pointerup'));
    expect(released).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(released).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event('pointerup'));
    vi.runAllTimers();
    expect(released).toHaveBeenCalledTimes(1);
    expect(released).toHaveBeenLastCalledWith(false);
    input.dispatchEvent(new Event('pointerdown'));
    window.dispatchEvent(new Event('pointercancel'));
    // A gesture the browser took over: told at once, as cancelled.
    expect(released).toHaveBeenCalledTimes(2);
    expect(released).toHaveBeenLastCalledWith(true);
    vi.runAllTimers();
    expect(released).toHaveBeenCalledTimes(2);
  });

  it('snaps only after a press on the slider', () => {
    const {input, snap} = make();
    input.value = '48';
    snap();
    expect(input.value).toBe('48');
    input.dispatchEvent(new Event('pointerdown'));
    snap();
    expect(input.value).toBe('50');
  });

  it('a key press ends it until the next press', () => {
    const {input, snap} = make();
    input.dispatchEvent(new Event('pointerdown'));
    input.dispatchEvent(new Event('keydown'));
    input.value = '51';
    snap();
    expect(input.value).toBe('51');
    input.dispatchEvent(new Event('pointerdown'));
    snap();
    expect(input.value).toBe('50');
  });
});
