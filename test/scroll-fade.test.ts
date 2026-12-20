// @vitest-environment happy-dom
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {
  bindScrollFade,
  resetScrollFadeForTest,
} from '../src/interactions/scroll-fade';

const FADE = 'dmna-page-scrolling';
const fading = (): boolean => document.body.classList.contains(FADE);

function touch(type: string, target: Element, touches: number): void {
  const e = new Event(type, {bubbles: true});
  Object.defineProperty(e, 'touches', {value: {length: touches}});
  target.dispatchEvent(e);
}
const scroll = (): boolean => window.dispatchEvent(new Event('scroll'));
function pointer(type: string, target: Element, pointerType: string): void {
  const e = new Event(type, {bubbles: true});
  Object.defineProperty(e, 'pointerType', {value: pointerType});
  target.dispatchEvent(e);
}

describe('scroll fade (Task 7.18)', () => {
  let popover: HTMLElement;
  let image: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML =
      '<div id="image"></div><div id="dmna-popover" class="show"><button></button></div>';
    popover = document.getElementById('dmna-popover')!;
    image = document.getElementById('image')!;
    bindScrollFade();
    resetScrollFadeForTest();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('fades while a finger outside the popover scrolls, and comes back', () => {
    touch('touchstart', image, 1);
    expect(fading()).toBe(false);
    scroll();
    expect(fading()).toBe(true);
    // A pause with the finger down is not the end.
    vi.advanceTimersByTime(400);
    expect(fading()).toBe(true);
    scroll();
    touch('touchend', image, 0);
    // The fling: every scroll keeps it going.
    vi.advanceTimersByTime(100);
    scroll();
    vi.advanceTimersByTime(100);
    expect(fading()).toBe(true);
    vi.advanceTimersByTime(200);
    expect(fading()).toBe(false);
  });

  it('does not fade for a scroll no gesture began', () => {
    scroll();
    expect(fading()).toBe(false);
  });

  it('does not fade for a drag that began on the popover', () => {
    touch('touchstart', popover.querySelector('button')!, 1);
    scroll();
    expect(fading()).toBe(false);
    touch('touchend', popover, 0);
    scroll();
    expect(fading()).toBe(false);
  });

  it('does not fade with no popover open', () => {
    popover.classList.remove('show');
    touch('touchstart', image, 1);
    scroll();
    expect(fading()).toBe(false);
  });

  it('fades for the wheel over the page, not over the popover', () => {
    popover.dispatchEvent(new Event('wheel', {bubbles: true}));
    scroll();
    expect(fading()).toBe(false);
    image.dispatchEvent(new Event('wheel', {bubbles: true}));
    scroll();
    expect(fading()).toBe(true);
    vi.advanceTimersByTime(200);
    expect(fading()).toBe(false);
  });

  it('a second finger does not change whose gesture it is', () => {
    touch('touchstart', image, 1);
    touch('touchstart', popover, 2);
    scroll();
    expect(fading()).toBe(true);
    touch('touchend', popover, 1);
    vi.advanceTimersByTime(400);
    expect(fading()).toBe(true);
  });

  it('fades while a mouse held outside (the scroll bar) scrolls, and just after', () => {
    pointer('pointerdown', document.documentElement, 'mouse');
    scroll();
    expect(fading()).toBe(true);
    vi.advanceTimersByTime(200);
    expect(fading()).toBe(false);
    pointer('pointerup', document.documentElement, 'mouse');
    vi.advanceTimersByTime(250);
    scroll();
    expect(fading()).toBe(true);
    vi.advanceTimersByTime(200);
    expect(fading()).toBe(false);
    scroll();
    expect(fading()).toBe(false);
  });

  it('a pointercancel ends the mouse press like a pointerup', () => {
    pointer('pointerdown', image, 'mouse');
    pointer('pointercancel', image, 'mouse');
    vi.advanceTimersByTime(400);
    scroll();
    expect(fading()).toBe(false);
  });

  it('does not fade for a mouse press on the popover, during or after it', () => {
    pointer('pointerdown', popover, 'mouse');
    scroll();
    expect(fading()).toBe(false);
    pointer('pointerup', popover, 'mouse');
    scroll();
    expect(fading()).toBe(false);
  });

  it('leaves a touch or pen pointer to the touch events', () => {
    pointer('pointerdown', image, 'touch');
    pointer('pointerdown', image, 'pen');
    scroll();
    expect(fading()).toBe(false);
    pointer('pointerup', image, 'pen');
    scroll();
    expect(fading()).toBe(false);
  });

  it('a pen lifting does not end the mouse press', () => {
    pointer('pointerdown', image, 'mouse');
    pointer('pointerup', image, 'pen');
    vi.advanceTimersByTime(400);
    scroll();
    expect(fading()).toBe(true);
  });

  it('a mouse press outside after one on the popover counts again', () => {
    pointer('pointerdown', popover, 'mouse');
    pointer('pointerup', popover, 'mouse');
    pointer('pointerdown', image, 'mouse');
    scroll();
    expect(fading()).toBe(true);
  });

  it('a fling that starts just after the finger lifted fades', () => {
    touch('touchstart', image, 1);
    touch('touchend', image, 0);
    vi.advanceTimersByTime(250);
    scroll();
    expect(fading()).toBe(true);
    vi.advanceTimersByTime(200);
    expect(fading()).toBe(false);
    vi.advanceTimersByTime(100);
    scroll();
    expect(fading()).toBe(false);
  });

  it('a touchcancel ends the finger like a touchend', () => {
    touch('touchstart', image, 1);
    scroll();
    touch('touchcancel', image, 0);
    vi.advanceTimersByTime(200);
    expect(fading()).toBe(false);
  });

  it('the reset drops a pending settle', () => {
    image.dispatchEvent(new Event('wheel', {bubbles: true}));
    scroll();
    resetScrollFadeForTest();
    expect(fading()).toBe(false);
    vi.advanceTimersByTime(100);
    image.dispatchEvent(new Event('wheel', {bubbles: true}));
    scroll();
    vi.advanceTimersByTime(100);
    expect(fading()).toBe(true);
  });

  it('follows the visual viewport scrolling too (pinch-zoomed pan)', async () => {
    const vv = new EventTarget();
    Object.defineProperty(window, 'visualViewport', {
      value: vv,
      configurable: true,
    });
    try {
      vi.resetModules();
      const fresh = await import('../src/interactions/scroll-fade');
      fresh.bindScrollFade();
      fresh.resetScrollFadeForTest();
      touch('touchstart', image, 1);
      vv.dispatchEvent(new Event('scroll'));
      expect(fading()).toBe(true);
      fresh.resetScrollFadeForTest();
    } finally {
      delete (window as {visualViewport?: unknown}).visualViewport;
    }
  });
});
