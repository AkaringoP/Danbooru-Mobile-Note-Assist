/**
 * Branch tests for `ui/toast` (Task 7.39), a fresh module per test so
 * each starts with no toast built. `test/toast.test.ts` covers the
 * durations, the live region, the tap that closes a toast and the side
 * it picks; these cover a level it doesn't know, the prompt's buttons
 * and its dismiss after another toast took its place, and where the
 * toast is put with and without a visual viewport.
 */

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

import {TOAST_MARGIN} from '../src/config';
import type {ToastLevel} from '../src/types';

type Toast = typeof import('../src/ui/toast');

let toast: Toast;

const el = (): HTMLElement | null => document.getElementById('dmna-toast');
const shown = (): boolean => !!el()?.classList.contains('show');

beforeEach(async () => {
  document.body.innerHTML = '';
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.resetModules();
  toast = await import('../src/ui/toast');
});

afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (window as {visualViewport?: unknown}).visualViewport;
});

describe('a level it does not know', () => {
  it('is shown and timed as info', () => {
    const bogus = 'bogus' as ToastLevel;
    expect(toast.toastDuration('Saved', bogus)).toBe(4000);
    toast.showToast('Saved', bogus);
    expect(el()!.className).toBe('show');
    vi.advanceTimersByTime(3999);
    expect(shown()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(shown()).toBe(false);
    expect(console.warn).not.toHaveBeenCalled();
    expect(console.error).not.toHaveBeenCalled();
  });
});

describe('the prompt', () => {
  it('marks only the primary button and waits for an answer', () => {
    const restore = vi.fn();
    const discard = vi.fn();
    toast.showToastWithActions('Saved draft found', [
      {label: 'Restore', onClick: restore, primary: true},
      {label: 'Discard', onClick: discard},
      {label: 'Later', onClick: () => {}, primary: false},
    ]);
    const buttons = Array.from(
      el()!.querySelectorAll<HTMLButtonElement>('.dmna-toast-btn'),
    );
    expect(buttons.map(b => b.className)).toEqual([
      'dmna-toast-btn is-primary',
      'dmna-toast-btn',
      'dmna-toast-btn',
    ]);
    vi.advanceTimersByTime(60_000);
    expect(shown()).toBe(true);
    buttons[1].click();
    expect(shown()).toBe(false);
    expect(discard).toHaveBeenCalledTimes(1);
    expect(restore).not.toHaveBeenCalled();
  });

  it('cancels the timer of the toast it replaces', () => {
    toast.showToast('Edit mode on');
    toast.showToastWithActions('Leave?', [{label: 'Stay', onClick: () => {}}]);
    vi.advanceTimersByTime(10_000);
    expect(shown()).toBe(true);
  });

  it('its dismiss takes it down while it is up', () => {
    const dismiss = toast.showToastWithActions('Leave?', [
      {label: 'Stay', onClick: () => {}},
    ]);
    dismiss();
    expect(shown()).toBe(false);
  });

  it('its dismiss leaves alone the toast that replaced it', () => {
    const dismiss = toast.showToastWithActions('Leave?', [
      {label: 'Stay', onClick: () => {}},
    ]);
    toast.showToast('Saved');
    dismiss();
    expect(shown()).toBe(true);
    expect(el()!.textContent).toContain('Saved');
  });

  it('its dismiss leaves alone a second prompt that replaced it', () => {
    const first = toast.showToastWithActions('Leave?', [
      {label: 'Stay', onClick: () => {}},
    ]);
    toast.showToastWithActions('Restore?', [
      {label: 'Restore', onClick: () => {}},
    ]);
    first();
    expect(shown()).toBe(true);
    expect(el()!.textContent).toContain('Restore?');
  });

  it('a plain toast after it clears its buttons', () => {
    toast.showToastWithActions('Leave?', [{label: 'Stay', onClick: () => {}}]);
    toast.showToast('Saved');
    expect(el()!.querySelectorAll('.dmna-toast-btn')).toHaveLength(0);
    expect(el()!.classList.contains('has-actions')).toBe(false);
  });
});

describe('where it is put', () => {
  it('before any toast, and while hidden, nothing is moved', () => {
    expect(() => toast.updateToastPosition()).not.toThrow();
    expect(el()).toBeNull();
    toast.showToast('Saved');
    vi.advanceTimersByTime(4000);
    const before = el()!.style.transform;
    window.scrollTo(0, 500);
    toast.updateToastPosition();
    expect(el()!.style.transform).toBe(before);
    window.scrollTo(0, 0);
  });

  it('without a visual viewport, at the bottom middle of the window', () => {
    window.scrollTo(40, 60);
    toast.showToast('Saved');
    window.scrollTo(0, 0);
    const x = 40 + window.innerWidth / 2;
    const y = 60 + window.innerHeight - TOAST_MARGIN;
    expect(el()!.style.transform).toBe(
      `translate(${x}px, ${y}px) scale(1) translate(-50%, -100%)`,
    );
  });

  it('counter-scaled in a zoomed viewport, at the top while a popover is under it', () => {
    Object.defineProperty(window, 'visualViewport', {
      value: {
        scale: 2,
        width: 400,
        height: 600,
        pageLeft: 10,
        pageTop: 30,
        offsetTop: 5,
      },
      configurable: true,
    });
    toast.showToast('Saved');
    // Bottom middle: 10 + 200, 30 + 600 - 20 / 2.
    expect(el()!.style.transform).toBe(
      'translate(210px, 620px) scale(0.5) translate(-50%, -100%)',
    );

    const pop = document.createElement('div');
    pop.id = 'dmna-popover';
    pop.className = 'show';
    // Layout px of the window; the visual viewport starts 5 px down.
    // Ending at 591 it stops 8 on-screen px above the toast: no change.
    let bottom = 591;
    pop.getBoundingClientRect = () =>
      ({top: 305, bottom, left: 0, right: 100}) as DOMRect;
    document.body.appendChild(pop);
    toast.updateToastPosition();
    expect(el()!.style.transform).toBe(
      'translate(210px, 620px) scale(0.5) translate(-50%, -100%)',
    );
    // Down to 605 it is where the toast would sit.
    bottom = 605;
    toast.updateToastPosition();
    // Top middle: 30 + 20 / 2.
    expect(el()!.style.transform).toBe(
      'translate(210px, 40px) scale(0.5) translate(-50%, 0)',
    );
  });
});
