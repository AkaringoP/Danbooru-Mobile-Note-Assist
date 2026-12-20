/**
 * Branch tests for src/ui/arc-menu.ts (Task 7.36): opening and closing
 * (twice, before the menu exists, without the floating button), the
 * toggle, the outside tap and Esc, and the position with and without a
 * visual viewport. Each test loads a fresh module, since the open flag
 * and the menu element are module state.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

const mocks = vi.hoisted(() => ({
  selectView: vi.fn(),
  getButtonMargins: vi.fn(() => ({marginX: 20, marginY: 80})),
}));

vi.mock('../src/state/notes-store', () => ({selectView: mocks.selectView}));
vi.mock('../src/ui/floating-button', () => ({
  getButtonMargins: mocks.getButtonMargins,
}));

import {BTN_SIZE} from '../src/config';

type ArcMenu = typeof import('../src/ui/arc-menu');

let menu: ArcMenu;
const onConfirm = vi.fn();

async function load(): Promise<ArcMenu> {
  vi.resetModules();
  const m = await import('../src/ui/arc-menu');
  m.initArcMenu({onConfirm});
  return m;
}

const el = () => document.getElementById('dmna-menu');
const isOpen = () => !!el()?.classList.contains('open');
const item = (action: string) =>
  document.querySelector<HTMLElement>(
    `#dmna-menu .dmna-menu-item[data-action="${action}"]`,
  )!;

function addButton(): HTMLElement {
  const b = document.createElement('div');
  b.id = 'dmna-float-btn';
  document.body.appendChild(b);
  return b;
}

function click(target: EventTarget): {event: MouseEvent; reached: boolean} {
  let reached = false;
  const listener = () => {
    reached = true;
  };
  target.addEventListener('click', listener);
  const event = new MouseEvent('click', {bubbles: true, cancelable: true});
  target.dispatchEvent(event);
  target.removeEventListener('click', listener);
  return {event, reached};
}

function key(k: string): KeyboardEvent {
  const e = new KeyboardEvent('keydown', {
    key: k,
    bubbles: true,
    cancelable: true,
  });
  document.body.dispatchEvent(e);
  return e;
}

beforeEach(async () => {
  document.body.innerHTML = '';
  onConfirm.mockClear();
  mocks.selectView.mockClear();
  mocks.getButtonMargins.mockClear();
  menu = await load();
});

afterEach(() => {
  menu.closeMenu();
  delete (window as {visualViewport?: unknown}).visualViewport;
});

describe('creating', () => {
  it('a second call adds no second menu', () => {
    menu.createArcMenu();
    menu.createArcMenu();
    expect(document.querySelectorAll('#dmna-menu')).toHaveLength(1);
    expect(document.querySelectorAll('.dmna-menu-item')).toHaveLength(3);
  });

  it('a module that finds a menu already there leaves it alone', async () => {
    menu.createArcMenu();
    const again = await load();
    again.createArcMenu();
    again.openMenu();
    expect(document.querySelectorAll('#dmna-menu')).toHaveLength(1);
    expect(isOpen()).toBe(false);
  });
});

describe('opening and closing', () => {
  it('before the menu exists, opening does nothing', () => {
    const b = addButton();
    menu.openMenu();
    expect(b.classList.contains('expanded')).toBe(false);
    expect(click(document.body).reached).toBe(true);
  });

  it('opens with the button marked expanded, and closes with it unmarked', () => {
    const b = addButton();
    menu.createArcMenu();
    menu.openMenu();
    expect(isOpen()).toBe(true);
    expect(b.classList.contains('expanded')).toBe(true);
    menu.closeMenu();
    expect(isOpen()).toBe(false);
    expect(b.classList.contains('expanded')).toBe(false);
  });

  it('works without the floating button', () => {
    menu.createArcMenu();
    expect(() => menu.openMenu()).not.toThrow();
    expect(isOpen()).toBe(true);
    expect(() => menu.closeMenu()).not.toThrow();
    expect(isOpen()).toBe(false);
  });

  it('opening twice binds the outside tap once', () => {
    menu.createArcMenu();
    menu.openMenu();
    menu.openMenu();
    menu.closeMenu();
    expect(click(document.body).reached).toBe(true);
  });

  it('opening an open menu leaves where it is', () => {
    menu.createArcMenu();
    menu.openMenu();
    const at = el()!.style.transform;
    mocks.getButtonMargins.mockReturnValueOnce({marginX: 90, marginY: 90});
    menu.openMenu();
    expect(el()!.style.transform).toBe(at);
  });

  it('closing a closed menu touches nothing', () => {
    const b = addButton();
    b.classList.add('expanded');
    menu.createArcMenu();
    menu.closeMenu();
    expect(b.classList.contains('expanded')).toBe(true);
  });

  it('toggle opens a closed menu and closes an open one', () => {
    menu.createArcMenu();
    menu.toggleMenu();
    expect(isOpen()).toBe(true);
    menu.toggleMenu();
    expect(isOpen()).toBe(false);
  });

  it('opening places it before it shows', () => {
    menu.createArcMenu();
    menu.openMenu();
    expect(el()!.style.transform).toMatch(/^translate\(/);
  });
});

describe('an item', () => {
  it.each([
    ['edit', 'note'],
    ['embed', 'embed'],
  ])('%s closes the menu and selects its view', (action, view) => {
    menu.createArcMenu();
    menu.openMenu();
    const {event} = click(item(action));
    expect(event.defaultPrevented).toBe(true);
    expect(isOpen()).toBe(false);
    expect(mocks.selectView).toHaveBeenCalledWith(view);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('Confirm closes the menu and runs the hook', () => {
    menu.createArcMenu();
    menu.openMenu();
    click(item('confirm'));
    expect(isOpen()).toBe(false);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(mocks.selectView).not.toHaveBeenCalled();
  });

  it("doesn't bubble to the page", () => {
    menu.createArcMenu();
    const onBody = vi.fn();
    document.body.addEventListener('click', onBody);
    click(item('edit'));
    document.body.removeEventListener('click', onBody);
    expect(onBody).not.toHaveBeenCalled();
  });
});

describe('a tap outside', () => {
  it('closes the menu and never reaches what was tapped', () => {
    menu.createArcMenu();
    const outside = document.createElement('button');
    document.body.appendChild(outside);
    menu.openMenu();
    expect(click(outside).reached).toBe(false);
    expect(isOpen()).toBe(false);
    expect(click(outside).reached).toBe(true);
  });

  it('on the floating button or the menu keeps it open and goes through', () => {
    const b = addButton();
    const inner = document.createElement('span');
    b.appendChild(inner);
    menu.createArcMenu();
    menu.openMenu();
    expect(click(inner).reached).toBe(true);
    expect(isOpen()).toBe(true);
    expect(click(el()!).reached).toBe(true);
    expect(isOpen()).toBe(true);
  });

  it('on the document itself closes it too', () => {
    menu.createArcMenu();
    menu.openMenu();
    document.dispatchEvent(
      new MouseEvent('click', {bubbles: true, cancelable: true}),
    );
    expect(isOpen()).toBe(false);
  });
});

describe('Esc', () => {
  it('closes the menu', () => {
    menu.createArcMenu();
    menu.openMenu();
    const e = key('Escape');
    expect(e.defaultPrevented).toBe(true);
    expect(isOpen()).toBe(false);
  });

  it('other keys leave it open', () => {
    menu.createArcMenu();
    menu.openMenu();
    expect(key('Enter').defaultPrevented).toBe(false);
    expect(isOpen()).toBe(true);
  });

  it('is not caught once the menu is closed', () => {
    menu.createArcMenu();
    menu.openMenu();
    menu.closeMenu();
    expect(key('Escape').defaultPrevented).toBe(false);
  });
});

describe('position', () => {
  it('before the menu exists does nothing', () => {
    expect(() => menu.updateArcMenuPosition()).not.toThrow();
    expect(mocks.getButtonMargins).not.toHaveBeenCalled();
  });

  it('without a visual viewport sits on the button, in window coordinates', () => {
    menu.createArcMenu();
    window.scrollTo(0, 0);
    menu.updateArcMenuPosition();
    const x = window.innerWidth - 20 - BTN_SIZE;
    const y = window.innerHeight - 80 - BTN_SIZE;
    expect(el()!.style.transform).toBe(`translate(${x}px, ${y}px)`);
  });

  it('without a visual viewport counts the page scroll', () => {
    menu.createArcMenu();
    const saved = ['pageXOffset', 'pageYOffset'].map(
      k => [k, Object.getOwnPropertyDescriptor(window, k)] as const,
    );
    Object.defineProperty(window, 'pageXOffset', {
      value: 15,
      configurable: true,
    });
    Object.defineProperty(window, 'pageYOffset', {
      value: 300,
      configurable: true,
    });
    try {
      menu.updateArcMenuPosition();
    } finally {
      for (const [k, d] of saved) {
        if (d) {
          Object.defineProperty(window, k, d);
        } else {
          delete (window as unknown as Record<string, unknown>)[k];
        }
      }
    }
    const x = 15 + window.innerWidth - 20 - BTN_SIZE;
    const y = 300 + window.innerHeight - 80 - BTN_SIZE;
    expect(el()!.style.transform).toBe(`translate(${x}px, ${y}px)`);
  });

  it('in a pinch-zoomed visual viewport is counter-scaled', () => {
    menu.createArcMenu();
    Object.defineProperty(window, 'visualViewport', {
      value: {scale: 2, width: 400, height: 800, pageLeft: 10, pageTop: 30},
      configurable: true,
    });
    menu.updateArcMenuPosition();
    // 10 + 400 - (20 + 40) / 2, 30 + 800 - (80 + 40) / 2.
    expect(el()!.style.transform).toBe('translate(380px, 770px) scale(0.5)');
  });

  it('follows the margins the button has now', () => {
    menu.createArcMenu();
    mocks.getButtonMargins.mockReturnValueOnce({marginX: 50, marginY: 100});
    window.scrollTo(0, 0);
    menu.updateArcMenuPosition();
    const x = window.innerWidth - 50 - BTN_SIZE;
    const y = window.innerHeight - 100 - BTN_SIZE;
    expect(el()!.style.transform).toBe(`translate(${x}px, ${y}px)`);
  });
});
