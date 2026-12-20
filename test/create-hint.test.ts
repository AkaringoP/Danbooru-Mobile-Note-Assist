/**
 * Unit tests for `ui/create-hint` (Task 7.40), a fresh module per test.
 * The near-tap flow that shows the hint is tested from
 * `interactions/image-pointer`; these cover the hint on its own: where
 * it is put, the image going away under it, and its "+" before and
 * after it was hidden.
 */

import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

const m = vi.hoisted(() => ({
  img: null as HTMLImageElement | null,
  displayRect: null as {left: number; top: number; width: number} | null,
  invScale: 1,
  createNewNote: vi.fn<(rect: unknown) => string | null>(),
  focusActiveNoteInput: vi.fn(),
}));

vi.mock('../src/utils/dom', () => ({getImageElement: () => m.img}));
vi.mock('../src/utils/coords', () => ({
  getImageDisplayRect: () => m.displayRect,
  // Image px to page px at half size, from the display rect's corner.
  imageToScreenRect: (
    r: {x: number; y: number; w: number; h: number},
    d: {left: number; top: number},
  ) => ({
    left: d.left + r.x / 2,
    top: d.top + r.y / 2,
    width: r.w / 2,
    height: r.h / 2,
  }),
}));
vi.mock('../src/utils/visual-viewport', () => ({
  getInvScale: () => m.invScale,
}));
vi.mock('../src/state/image-state', () => ({getOriginalWidth: () => 2000}));
vi.mock('../src/state/notes-store', () => ({createNewNote: m.createNewNote}));
vi.mock('../src/ui/popover', () => ({
  focusActiveNoteInput: m.focusActiveNoteInput,
}));

type Hint = typeof import('../src/ui/create-hint');

let hint: Hint;
const RECT = {x: 100, y: 200, w: 80, h: 60};

const el = (): HTMLElement | null =>
  document.getElementById('dmna-create-hint');
const plus = (): HTMLElement =>
  el()!.querySelector<HTMLElement>('.dmna-create-hint-target')!;

beforeEach(async () => {
  document.body.innerHTML = '';
  m.img = document.createElement('img');
  m.displayRect = {left: 10, top: 20, width: 1000};
  m.invScale = 1;
  m.createNewNote.mockReset();
  m.focusActiveNoteInput.mockReset();
  vi.useFakeTimers({toFake: ['requestAnimationFrame']});
  vi.resetModules();
  hint = await import('../src/ui/create-hint');
});

afterEach(() => {
  vi.useRealTimers();
});

describe('showing', () => {
  it('puts the hint over the rect, counter-scaled, and builds it once', () => {
    m.invScale = 0.5;
    hint.showCreateHint(RECT);
    hint.showCreateHint({x: 0, y: 0, w: 40, h: 40});
    expect(document.querySelectorAll('#dmna-create-hint')).toHaveLength(1);
    const s = el()!.style;
    expect([s.left, s.top, s.width, s.height]).toEqual([
      '10px',
      '20px',
      '20px',
      '20px',
    ]);
    expect(s.getPropertyValue('--dmna-hint-scale')).toBe('0.5');
    expect(el()!.hidden).toBe(false);
  });

  it('hides itself when there is no image, or it has no size yet', () => {
    hint.showCreateHint(RECT);
    m.img = null;
    hint.updateCreateHintPosition();
    expect(el()!.hidden).toBe(true);

    m.img = document.createElement('img');
    hint.showCreateHint(RECT);
    expect(el()!.hidden).toBe(false);
    m.displayRect = null;
    hint.updateCreateHintPosition();
    expect(el()!.hidden).toBe(true);
  });
});

describe('updating its place', () => {
  it('before it was ever shown does nothing', () => {
    expect(() => hint.updateCreateHintPosition()).not.toThrow();
    expect(el()).toBeNull();
  });

  it('once hidden leaves it where it was', () => {
    hint.showCreateHint(RECT);
    hint.hideCreateHint();
    m.displayRect = {left: 500, top: 500, width: 1000};
    m.invScale = 0.25;
    hint.updateCreateHintPosition();
    expect(el()!.style.left).toBe('60px');
    expect(el()!.style.getPropertyValue('--dmna-hint-scale')).toBe('1');
    expect(el()!.hidden).toBe(true);
  });

  it('follows the image while shown', () => {
    hint.showCreateHint(RECT);
    m.displayRect = {left: 500, top: 600, width: 1000};
    hint.updateCreateHintPosition();
    expect([el()!.style.left, el()!.style.top]).toEqual(['550px', '700px']);
  });

  it('hiding before it was ever shown is harmless', () => {
    expect(() => hint.hideCreateHint()).not.toThrow();
  });
});

describe('the "+"', () => {
  it('makes a note over the rect and focuses its text', () => {
    m.createNewNote.mockReturnValue('temp-1');
    hint.showCreateHint(RECT);
    const click = new MouseEvent('click', {bubbles: true, cancelable: true});
    const onBody = vi.fn();
    document.body.addEventListener('click', onBody);
    plus().dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(onBody).not.toHaveBeenCalled();
    expect(m.createNewNote).toHaveBeenCalledWith(RECT);
    expect(m.focusActiveNoteInput).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(m.focusActiveNoteInput).toHaveBeenCalledWith('temp-1');
  });

  it('focuses nothing when no note was made (over the length limit)', () => {
    m.createNewNote.mockReturnValue(null);
    hint.showCreateHint(RECT);
    plus().click();
    vi.runAllTimers();
    expect(m.createNewNote).toHaveBeenCalledTimes(1);
    expect(m.focusActiveNoteInput).not.toHaveBeenCalled();
  });

  it('once the hint is hidden makes nothing', () => {
    hint.showCreateHint(RECT);
    hint.hideCreateHint();
    plus().click();
    expect(m.createNewNote).not.toHaveBeenCalled();
  });
});
