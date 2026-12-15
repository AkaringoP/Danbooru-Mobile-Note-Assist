/**
 * Unit tests for src/utils/strip-scroll.ts.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

import {
  STRIP_DRAGGING_CLASS,
  listenForStripScroll,
} from '../src/utils/strip-scroll';

let strip: HTMLElement;
let button: HTMLButtonElement;
let clicks: number;

function sized(el: HTMLElement, scrollWidth: number, clientWidth: number) {
  Object.defineProperty(el, 'scrollWidth', {
    value: scrollWidth,
    configurable: true,
  });
  Object.defineProperty(el, 'clientWidth', {
    value: clientWidth,
    configurable: true,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  strip = document.createElement('div');
  button = document.createElement('button');
  strip.appendChild(button);
  document.body.appendChild(strip);
  sized(strip, 1000, 400);
  clicks = 0;
  button.addEventListener('click', () => clicks++);
  listenForStripScroll(strip);
});

afterEach(() => {
  strip.remove();
  vi.useRealTimers();
});

function wheel(init: WheelEventInit): WheelEvent {
  const e = new WheelEvent('wheel', {bubbles: true, cancelable: true, ...init});
  // happy-dom's WheelEvent leaves out the modifier keys of its init.
  Object.defineProperty(e, 'ctrlKey', {value: !!init.ctrlKey});
  strip.dispatchEvent(e);
  return e;
}

function pointer(
  target: EventTarget,
  type: string,
  x: number,
  pointerType = 'mouse',
): void {
  target.dispatchEvent(
    new PointerEvent(type, {
      pointerType,
      pointerId: 1,
      button: 0,
      clientX: x,
      bubbles: true,
      cancelable: true,
    }),
  );
}

/** Press on the button at 300, move to `to`, let go, then the click. */
function drag(to: number, pointerType = 'mouse'): void {
  pointer(button, 'pointerdown', 300, pointerType);
  pointer(window, 'pointermove', (300 + to) / 2, pointerType);
  pointer(window, 'pointermove', to, pointerType);
  pointer(window, 'pointerup', to, pointerType);
  button.click();
}

describe('the mouse wheel', () => {
  it('scrolls the strip sideways and keeps the page still', () => {
    const e = wheel({deltaY: 100});
    expect(strip.scrollLeft).toBe(100);
    expect(e.defaultPrevented).toBe(true);
    wheel({deltaY: -40});
    expect(strip.scrollLeft).toBe(60);
  });

  it('stops at the ends', () => {
    wheel({deltaY: 5000});
    expect(strip.scrollLeft).toBe(600);
    wheel({deltaY: -5000});
    expect(strip.scrollLeft).toBe(0);
  });

  it('counts lines and pages', () => {
    wheel({deltaY: 3, deltaMode: 1});
    expect(strip.scrollLeft).toBe(120);
    wheel({deltaY: 1, deltaMode: 2});
    expect(strip.scrollLeft).toBe(520);
  });

  it('leaves a sideways swipe, Ctrl zoom and a strip that fits alone', () => {
    expect(wheel({deltaX: 50, deltaY: 10}).defaultPrevented).toBe(false);
    expect(wheel({deltaY: 100, ctrlKey: true}).defaultPrevented).toBe(false);
    expect(strip.scrollLeft).toBe(0);

    sized(strip, 400, 400);
    expect(wheel({deltaY: 100}).defaultPrevented).toBe(false);
  });
});

describe('a mouse drag', () => {
  it('pulls the strip along and does not press the button it began on', () => {
    strip.scrollLeft = 200;
    pointer(button, 'pointerdown', 300);
    pointer(window, 'pointermove', 250);
    expect(strip.classList.contains(STRIP_DRAGGING_CLASS)).toBe(true);
    pointer(window, 'pointermove', 180);
    expect(strip.scrollLeft).toBe(320);
    pointer(window, 'pointerup', 180);
    button.click();

    expect(strip.classList.contains(STRIP_DRAGGING_CLASS)).toBe(false);
    expect(clicks).toBe(0);
    button.click();
    expect(clicks).toBe(1);
  });

  it('within the threshold is a click', () => {
    drag(303);
    expect(strip.scrollLeft).toBe(0);
    expect(clicks).toBe(1);
  });

  it('stops at the ends', () => {
    drag(-2000);
    expect(strip.scrollLeft).toBe(600);
  });

  it('does not eat a click long after it, or after the next press', () => {
    drag(200);
    expect(strip.scrollLeft).toBe(100);
    pointer(window, 'pointerup', 0);
    vi.advanceTimersByTime(600);
    button.click();
    expect(clicks).toBe(1);

    pointer(button, 'pointerdown', 100);
    pointer(window, 'pointermove', 0);
    pointer(window, 'pointercancel', 0);
    button.click();
    expect(clicks).toBe(2);
  });

  it('is left to the browser for touch and pen', () => {
    drag(100, 'touch');
    drag(100, 'pen');
    expect(strip.scrollLeft).toBe(0);
    expect(clicks).toBe(2);
  });
});

describe('onDragStart', () => {
  it('runs once when a press turns into a drag, not for a click', () => {
    const line = document.createElement('div');
    const slot = document.createElement('button');
    line.appendChild(slot);
    document.body.appendChild(line);
    sized(line, 1000, 400);
    const started = vi.fn();
    listenForStripScroll(line, started);

    pointer(slot, 'pointerdown', 300);
    pointer(window, 'pointermove', 302);
    pointer(window, 'pointerup', 302);
    expect(started).not.toHaveBeenCalled();

    pointer(slot, 'pointerdown', 300);
    pointer(window, 'pointermove', 250);
    pointer(window, 'pointermove', 200);
    pointer(window, 'pointerup', 200);
    expect(started).toHaveBeenCalledTimes(1);
    line.remove();
  });
});
