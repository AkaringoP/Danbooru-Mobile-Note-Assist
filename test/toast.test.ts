/**
 * Unit tests for src/ui/toast.ts.
 * vitest globals: describe/it/expect/vi — no explicit imports.
 */

import {
  pickToastSide,
  showToast,
  showToastWithActions,
  toastDuration,
} from '../src/ui/toast';

const toast = (): HTMLElement => document.getElementById('dmna-toast')!;
const shown = (): boolean => toast().classList.contains('show');

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('how long a toast stays', () => {
  it('a short message stays at least 4 s', () => {
    expect(toastDuration('Edit mode on', 'info')).toBe(4000);
    expect(toastDuration('✓ Saved', 'success')).toBe(4000);
    expect(toastDuration('Nothing to send', 'warning')).toBe(4000);
    expect(toastDuration('⚠️ Preview failed', 'error')).toBe(4500);
  });

  it('a short toast is still up just before 4 s', () => {
    showToast('✓ Saved', 'success');
    vi.advanceTimersByTime(3900);
    expect(shown()).toBe(true);
    vi.advanceTimersByTime(200);
    expect(shown()).toBe(false);
  });

  it('a long message stays long enough to read', () => {
    const long =
      '⚠️ Over 5000 characters — shorten and Commit, or Cancel / Delete';
    expect(toastDuration(long, 'warning')).toBeGreaterThanOrEqual(4500);
    expect(toastDuration('x'.repeat(2000), 'warning')).toBe(8000);
  });

  it('showToast hides after that time', () => {
    const long =
      '⚠️ Over 5000 characters — shorten and Commit, or Cancel / Delete';
    showToast(long, 'warning');
    vi.advanceTimersByTime(4000);
    expect(shown()).toBe(true);
    vi.advanceTimersByTime(4100);
    expect(shown()).toBe(false);
  });
});

describe('screen readers', () => {
  it('a status message is polite', () => {
    showToast('Edit mode on', 'info');
    expect(toast().getAttribute('role')).toBe('status');
    expect(toast().getAttribute('aria-live')).toBe('polite');
  });

  it('an error interrupts', () => {
    showToast('⚠️ Preview failed', 'error');
    expect(toast().getAttribute('role')).toBe('alert');
    expect(toast().getAttribute('aria-live')).toBe('assertive');
  });

  it('a prompt with buttons is announced as a status', () => {
    showToast('⚠️ Preview failed', 'error');
    showToastWithActions('Restore your work?', [
      {label: 'Restore', onClick: () => {}, primary: true},
    ]);
    expect(toast().getAttribute('role')).toBe('status');
    expect(shown()).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(shown()).toBe(true);
  });
});

describe('tapping a toast', () => {
  const fire = (el: Element, type: string): Event => {
    const Ctor = type.startsWith('pointer') ? PointerEvent : MouseEvent;
    const e = new Ctor(type, {bubbles: true, cancelable: true});
    el.dispatchEvent(e);
    return e;
  };
  const tap = (el: Element): void => {
    fire(el, 'pointerdown');
    fire(el, 'pointerup');
    fire(el, 'click');
  };
  const msg = (): Element => toast().querySelector('.dmna-toast-msg')!;

  /** What a document-level outside-tap listener gets to see. */
  const seenByDocument = (act: () => void): string[] => {
    const seen: string[] = [];
    const spy = (e: Event): void => {
      seen.push(e.type);
    };
    const types = ['pointerdown', 'pointerup', 'click'];
    types.forEach(t => document.addEventListener(t, spy, true));
    act();
    types.forEach(t => document.removeEventListener(t, spy, true));
    return seen;
  };

  it('closes it', () => {
    showToast('Edit mode on', 'info');
    tap(msg());
    expect(shown()).toBe(false);
  });

  it('is not a tap outside for the menu, the chooser or a picker', () => {
    showToast('Edit mode on', 'info');
    // The press itself is let through: it tells the leave prompt
    // that the user stayed.
    expect(seenByDocument(() => tap(msg()))).toEqual(['pointerdown']);
  });

  it('keeps the focus where it was', () => {
    showToast('Edit mode on', 'info');
    expect(fire(msg(), 'mousedown').defaultPrevented).toBe(true);
  });

  it('a tap elsewhere leaves it up', () => {
    showToast('Edit mode on', 'info');
    tap(document.body);
    expect(shown()).toBe(true);
  });

  it('a drag that only ends on the toast still ends', () => {
    showToast('Edit mode on', 'info');
    fire(document.body, 'pointerdown');
    expect(seenByDocument(() => fire(msg(), 'pointerup'))).toEqual([
      'pointerup',
    ]);
    expect(shown()).toBe(true);
  });

  it('a prompt with buttons waits for an answer', () => {
    showToastWithActions('Restore your work?', [
      {label: 'Restore', onClick: () => {}, primary: true},
    ]);
    expect(fire(msg(), 'mousedown').defaultPrevented).toBe(false);
    expect(seenByDocument(() => tap(msg()))).toEqual([
      'pointerdown',
      'pointerup',
      'click',
    ]);
    expect(shown()).toBe(true);
  });

  it('a toast that is gone takes no taps', () => {
    showToast('Edit mode on', 'info');
    tap(msg());
    expect(seenByDocument(() => tap(msg()))).toEqual([
      'pointerdown',
      'pointerup',
      'click',
    ]);
  });
});

describe('where the toast goes', () => {
  // Visual px: an 800 px tall viewport, a 44 px toast, 20 px margins.
  const side = (obstacles: Array<{top: number; bottom: number}>) =>
    pickToastSide({
      viewportHeight: 800,
      toastHeight: 44,
      margin: 20,
      obstacles,
    });

  it('sits at the bottom when nothing is there', () => {
    expect(side([])).toBe('bottom');
    expect(side([{top: 200, bottom: 500}])).toBe('bottom');
  });

  it('moves to the top when a popover is in its way', () => {
    expect(side([{top: 400, bottom: 760}])).toBe('top');
    expect(side([{top: 500, bottom: 900}])).toBe('top');
  });

  it('keeps a small gap from the popover', () => {
    // The band is 736..780; a popover ending 4 px above it is too close.
    expect(side([{top: 300, bottom: 732}])).toBe('top');
    expect(side([{top: 300, bottom: 720}])).toBe('bottom');
  });

  it('stays at the bottom when the top is taken too', () => {
    expect(side([{top: 10, bottom: 790}])).toBe('bottom');
    expect(
      side([
        {top: 0, bottom: 100},
        {top: 700, bottom: 800},
      ]),
    ).toBe('bottom');
  });
});
