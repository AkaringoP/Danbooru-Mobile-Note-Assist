/**
 * Unit tests for src/ui/slider-row.ts — the wiring the Embed rows'
 * sliders and fields share (v6.1 Task 7.5-a). vitest globals.
 */

let active: string | null = null;
vi.mock('../src/state/notes-store', () => ({
  getActiveNoteId: () => active,
}));

import {asServerNoteId} from '../src/types';
import {
  SlideTracker,
  listenForFieldCommit,
  listenForSlide,
} from '../src/ui/slider-row';

const A = asServerNoteId('1');
const B = asServerNoteId('2');

describe('SlideTracker', () => {
  beforeEach(() => {
    active = A;
  });

  it('ends a drag that began on the open note as its own', () => {
    const clear = vi.fn();
    const slide = new SlideTracker(clear);
    slide.moved(A);
    expect(slide.end()).toBe(true);
    expect(clear).toHaveBeenCalledExactlyOnceWith(A);
  });

  it('ends a drag that began on another note as not its own', () => {
    const clear = vi.fn();
    const slide = new SlideTracker(clear);
    slide.moved(A);
    active = B;
    expect(slide.end()).toBe(false);
    // The override is dropped from the note it was set on.
    expect(clear).toHaveBeenCalledExactlyOnceWith(A);
  });

  it('answers null for an end with no move since the last', () => {
    const slide = new SlideTracker();
    slide.moved(A);
    slide.end();
    expect(slide.end()).toBeNull();
  });

  it('clears nothing for a move that set no preview', () => {
    const clear = vi.fn();
    const slide = new SlideTracker(clear);
    slide.moved(A, false);
    expect(slide.end()).toBe(true);
    expect(clear).not.toHaveBeenCalled();
  });

  it('forgets the drag and its preview on cancel', () => {
    const clear = vi.fn();
    const slide = new SlideTracker(clear);
    slide.moved(A);
    slide.cancel();
    expect(clear).toHaveBeenCalledExactlyOnceWith(A);
    expect(slide.end()).toBeNull();
    expect(clear).toHaveBeenCalledTimes(1);
  });
});

describe('listenForSlide', () => {
  const range = (): HTMLInputElement => {
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = '100';
    document.body.appendChild(input);
    return input;
  };

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('calls onSlide on input and onRelease(false) on change', () => {
    const input = range();
    const onSlide = vi.fn();
    const onRelease = vi.fn();
    listenForSlide(input, {onSlide, onRelease});
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('change'));
    expect(onSlide).toHaveBeenCalledTimes(1);
    expect(onRelease).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('snaps a pointer move before onSlide reads the value', () => {
    const input = range();
    let seen = '';
    listenForSlide(input, {
      snap: () => ({points: [50], reach: 3}),
      onSlide: () => {
        seen = input.value;
      },
      onRelease: () => {},
    });
    input.dispatchEvent(new Event('pointerdown'));
    input.value = '52';
    input.dispatchEvent(new Event('input'));
    expect(seen).toBe('50');
  });

  it('reports a pointer the browser took over as cancelled', () => {
    const input = range();
    const onRelease = vi.fn();
    listenForSlide(input, {onSlide: () => {}, onRelease});
    input.dispatchEvent(new Event('pointerdown'));
    window.dispatchEvent(new Event('pointercancel'));
    expect(onRelease).toHaveBeenCalledExactlyOnceWith(true);
  });
});

describe('listenForFieldCommit', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('commits on blur, and Enter leaves the field', () => {
    const field = document.createElement('input');
    document.body.appendChild(field);
    const commit = vi.fn();
    listenForFieldCommit(field, commit);
    field.focus();
    const enter = new KeyboardEvent('keydown', {
      key: 'Enter',
      cancelable: true,
    });
    field.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('leaves an Enter that picks an IME candidate alone', () => {
    const field = document.createElement('input');
    document.body.appendChild(field);
    const commit = vi.fn();
    listenForFieldCommit(field, commit);
    field.focus();
    const enter = new KeyboardEvent('keydown', {
      key: 'Enter',
      isComposing: true,
      cancelable: true,
    });
    field.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(false);
    expect(commit).not.toHaveBeenCalled();
  });
});
