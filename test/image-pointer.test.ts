/**
 * Unit tests for src/interactions/image-pointer.ts — listener options.
 * vitest globals: describe/it/expect/vi.
 */

const imgEl = vi.hoisted(() => ({current: null as HTMLImageElement | null}));

vi.mock('../src/utils/dom', () => ({
  getImageElement: () => imgEl.current,
}));
vi.mock('../src/ui/note-box', () => ({updateAllNoteBoxPositions: vi.fn()}));
vi.mock('../src/ui/popover', () => ({
  dismissActivePopover: vi.fn(),
  focusActiveNoteInput: vi.fn(),
}));
vi.mock('../src/ui/toast', () => ({showToast: vi.fn()}));
vi.mock('../src/state/notes-store', () => ({
  createTempNote: vi.fn(),
  getActiveNoteId: vi.fn(() => null),
  getMode: vi.fn(() => 'active'),
  setActiveNote: vi.fn(),
}));

import {bindImageHandlers} from '../src/interactions/image-pointer';

describe('bindImageHandlers — touchstart blocker (Task 3.1)', () => {
  it('is capture-phase and passive (it never calls preventDefault)', () => {
    const img = document.createElement('img');
    imgEl.current = img;
    const spy = vi.spyOn(img, 'addEventListener');

    bindImageHandlers();

    const call = spy.mock.calls.find(c => c[0] === 'touchstart');
    expect(call).toBeDefined();
    expect(call![2]).toEqual({capture: true, passive: true});
  });

  it('still stops touchstart propagation in active mode', () => {
    const container = document.createElement('div');
    const img = imgEl.current!;
    container.appendChild(img);
    const native = vi.fn();
    container.addEventListener('touchstart', native);
    img.dispatchEvent(new Event('touchstart', {bubbles: true}));
    expect(native).not.toHaveBeenCalled();
  });
});

describe('bindImageHandlers — once, and after the image appears', () => {
  it('binds once: a second call adds no listeners', () => {
    const spy = vi.spyOn(imgEl.current!, 'addEventListener');
    spy.mockClear();
    bindImageHandlers();
    expect(spy).not.toHaveBeenCalled();
  });

  it('with no image yet, tries again a second later', async () => {
    vi.useFakeTimers();
    try {
      vi.resetModules();
      imgEl.current = null;
      const fresh = await import('../src/interactions/image-pointer');
      fresh.bindImageHandlers();
      const img = document.createElement('img');
      const spy = vi.spyOn(img, 'addEventListener');
      imgEl.current = img;
      vi.advanceTimersByTime(999);
      expect(spy).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(spy.mock.calls.map(c => c[0])).toEqual([
        'click',
        'load',
        'pointerdown',
        'mousedown',
        'touchstart',
      ]);
    } finally {
      vi.useRealTimers();
    }
  });
});
