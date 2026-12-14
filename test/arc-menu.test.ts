/**
 * Unit tests for src/ui/arc-menu.ts (v6.0 Task 6.8: three items).
 * vitest globals: describe/it/expect/beforeEach/vi.
 */

vi.mock('../src/state/notes-store', () => ({selectView: vi.fn()}));

import {BTN_SIZE} from '../src/config';
import {selectView} from '../src/state/notes-store';
import {createArcMenu, initArcMenu, openMenu} from '../src/ui/arc-menu';

const onConfirm = vi.fn();

const items = () => [
  ...document.querySelectorAll<HTMLElement>('#dmna-menu .dmna-menu-item'),
];

function offset(el: HTMLElement): {tx: number; ty: number} {
  return {
    tx: parseFloat(el.style.getPropertyValue('--tx')),
    ty: parseFloat(el.style.getPropertyValue('--ty')),
  };
}

beforeAll(() => {
  initArcMenu({onConfirm});
  createArcMenu();
});

beforeEach(() => {
  vi.mocked(selectView).mockClear();
  onConfirm.mockClear();
});

describe('arc menu items', () => {
  it('are Confirm, Embed and Edit, from the top down', () => {
    expect(items().map(el => el.dataset.action)).toEqual([
      'confirm',
      'embed',
      'edit',
    ]);
    expect(items().map(el => el.getAttribute('aria-label'))).toEqual([
      'Confirm',
      'Embed',
      'Edit',
    ]);
    const ys = items().map(el => offset(el).ty);
    expect(ys[0]).toBeLessThan(ys[1]);
    expect(ys[1]).toBeLessThan(ys[2]);
  });

  // The floating button's drag limits (`floating-button`): at least 25
  // px from the right edge and 20 px from the bottom, at most 110 px
  // from the left edge and the top.
  it('stay on screen wherever the button can be dragged', () => {
    const leftMost = 110 - BTN_SIZE;
    const topMost = 110 - BTN_SIZE;
    for (const el of items()) {
      const {tx, ty} = offset(el);
      expect(tx).toBeGreaterThanOrEqual(-leftMost);
      expect(ty).toBeGreaterThanOrEqual(-topMost);
      expect(tx + BTN_SIZE).toBeLessThanOrEqual(BTN_SIZE + 25);
      expect(ty + BTN_SIZE).toBeLessThanOrEqual(BTN_SIZE + 20);
    }
  });

  it('sit 48 px apart, an 8 px gap between items', () => {
    const pts = items().map(offset);
    for (let i = 1; i < pts.length; i++) {
      const d = Math.hypot(
        pts[i].tx - pts[i - 1].tx,
        pts[i].ty - pts[i - 1].ty,
      );
      expect(d).toBeCloseTo(48.5, 0);
      expect(d).toBeGreaterThan(BTN_SIZE + 8);
    }
  });

  it.each([
    ['edit', 'note'],
    ['embed', 'embed'],
  ])('%s selects the %s view', (action, view) => {
    openMenu();
    document
      .querySelector<HTMLElement>(`.dmna-menu-item[data-action="${action}"]`)!
      .click();

    expect(selectView).toHaveBeenCalledWith(view);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(document.getElementById('dmna-menu')!.classList).not.toContain(
      'open',
    );
  });

  it('Confirm runs the confirm flow', () => {
    openMenu();
    document
      .querySelector<HTMLElement>('.dmna-menu-item[data-action="confirm"]')!
      .click();

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(selectView).not.toHaveBeenCalled();
  });
});
