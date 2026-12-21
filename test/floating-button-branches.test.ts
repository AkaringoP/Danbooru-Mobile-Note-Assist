/**
 * Branch tests for src/ui/floating-button.ts, beside the gesture tests in
 * floating-button.test.ts: the margins read at load, the badge and icon
 * before and after the button exists, hiding for a focused field or
 * Danbooru's own editor, the position with and without a visual
 * viewport, and the gesture machine's corners — the double tap, the
 * mouse, a press that turns into a scroll, a second finger, the drag's
 * limits.
 *
 * Each test loads a fresh module (`vi.resetModules`), since the margins
 * are read when it loads and the gesture state lives in it. The mocks
 * come from `vi.hoisted`, so every fresh module gets the same spies.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

const spies = vi.hoisted(() => ({
  closeMenu: vi.fn(),
  toggleMenu: vi.fn(),
  showToast: vi.fn(),
  getMode: vi.fn(() => 'idle'),
  toggleEditMode: vi.fn(),
}));

vi.mock('../src/ui/arc-menu', () => ({
  closeMenu: spies.closeMenu,
  toggleMenu: spies.toggleMenu,
}));
vi.mock('../src/ui/toast', () => ({showToast: spies.showToast}));
vi.mock('../src/state/notes-store', () => ({
  getMode: spies.getMode,
  toggleEditMode: spies.toggleEditMode,
}));

import {
  BTN_SIZE,
  DEFAULT_BTN_MARGIN_X,
  DEFAULT_BTN_MARGIN_Y,
  DOUBLE_TAP_THRESHOLD_MS,
  LEGACY_STATE_KEY,
  LONG_PRESS_DURATION,
  POS_KEY,
  POS_X_KEY,
} from '../src/config';

type FloatingButton = typeof import('../src/ui/floating-button');

let fb: FloatingButton;
let btn: HTMLElement;

/** Touch event with plain-object touch lists (all the handlers read). */
function touch(type: string, x: number, y: number): Event {
  const e = new Event(type, {bubbles: true, cancelable: true});
  const points = [{clientX: x, clientY: y}];
  const lifted = type === 'touchend' || type === 'touchcancel';
  Object.defineProperty(e, 'touches', {value: lifted ? [] : points});
  Object.defineProperty(e, 'changedTouches', {value: points});
  return e;
}

function mouse(type: string, x: number, y: number): MouseEvent {
  return new MouseEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: x,
    clientY: y,
  });
}

function tap(x = 100, y = 100): void {
  btn.dispatchEvent(touch('touchstart', x, y));
  btn.dispatchEvent(touch('touchend', x, y));
}

/** A long press at (x, y): the button is in drag mode after it. */
function lift(x = 100, y = 100): void {
  btn.dispatchEvent(touch('touchstart', x, y));
  vi.advanceTimersByTime(LONG_PRESS_DURATION);
}

async function load(): Promise<FloatingButton> {
  vi.resetModules();
  return import('../src/ui/floating-button');
}

async function loadAndCreate(): Promise<void> {
  fb = await load();
  fb.createFloatingButton();
  btn = document.getElementById('dmna-float-btn')!;
}

const vibrate = vi.fn(() => true);

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  document.body.innerHTML = '';
  for (const spy of Object.values(spies)) {
    spy.mockClear();
  }
  vibrate.mockClear();
  Object.defineProperty(navigator, 'vibrate', {
    configurable: true,
    value: vibrate,
  });
  Object.defineProperty(window, 'visualViewport', {
    configurable: true,
    value: null,
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('margins read when the module loads', () => {
  it('the stored ones', async () => {
    localStorage.setItem(POS_X_KEY, '55');
    localStorage.setItem(POS_KEY, '140');
    fb = await load();
    expect(fb.getButtonMargins()).toEqual({marginX: 55, marginY: 140});
  });

  it('the defaults when none or nonsense is stored', async () => {
    localStorage.setItem(POS_X_KEY, 'wide');
    fb = await load();
    expect(fb.getButtonMargins()).toEqual({
      marginX: DEFAULT_BTN_MARGIN_X,
      marginY: DEFAULT_BTN_MARGIN_Y,
    });
  });

  it('the v2 on/off flag is taken out', async () => {
    localStorage.setItem(LEGACY_STATE_KEY, 'true');
    await load();
    expect(localStorage.getItem(LEGACY_STATE_KEY)).toBeNull();
  });
});

describe('before the button exists', () => {
  it('icon, badge, position and hiding do nothing', async () => {
    fb = await load();
    expect(() => {
      fb.setFloatingButtonIcon('⏳');
      fb.setFloatingButtonPendingCount(3);
      fb.updateFloatingButtonPosition();
      fb.setNativeActiveHide(true);
    }).not.toThrow();
    expect(document.getElementById('dmna-float-btn')).toBeNull();
  });
});

describe('the button', () => {
  beforeEach(loadAndCreate);

  it('is made once', () => {
    fb.createFloatingButton();
    expect(document.querySelectorAll('#dmna-float-btn')).toHaveLength(1);
    expect(btn.textContent).toBe('📝');
  });

  it('takes an icon', () => {
    fb.setFloatingButtonIcon('⏳');
    expect(btn.textContent).toBe('⏳');
  });

  it('the badge shows the count, 99+ past 99, none at 0', () => {
    fb.setFloatingButtonPendingCount(7);
    expect(btn.dataset.pendingCount).toBe('7');
    fb.setFloatingButtonPendingCount(99);
    expect(btn.dataset.pendingCount).toBe('99');
    fb.setFloatingButtonPendingCount(100);
    expect(btn.dataset.pendingCount).toBe('99+');
    fb.setFloatingButtonPendingCount(0);
    expect(btn.dataset.pendingCount).toBeUndefined();
  });
});

describe('hiding', () => {
  beforeEach(loadAndCreate);

  const hidden = () => btn.classList.contains('dmna-hidden');

  it('while a text field has the focus, back a moment after it leaves', () => {
    const field = document.createElement('input');
    document.body.appendChild(field);
    field.focus();
    expect(hidden()).toBe(true);
    field.blur();
    expect(hidden()).toBe(true);
    vi.advanceTimersByTime(100);
    expect(hidden()).toBe(false);
  });

  it('not for a checkbox', () => {
    const box = document.createElement('input');
    box.type = 'checkbox';
    document.body.appendChild(box);
    box.focus();
    expect(hidden()).toBe(false);
  });

  it("while Danbooru's own editor is up", () => {
    fb.setNativeActiveHide(true);
    expect(hidden()).toBe(true);
    fb.setNativeActiveHide(false);
    expect(hidden()).toBe(false);
  });

  it('the editor and a field each keep it hidden', () => {
    const field = document.createElement('textarea');
    document.body.appendChild(field);
    field.focus();
    fb.setNativeActiveHide(true);
    fb.setNativeActiveHide(false);
    expect(hidden()).toBe(true);
  });
});

describe('position', () => {
  beforeEach(loadAndCreate);

  it('without a visual viewport: from the window, not scaled', () => {
    fb.updateFloatingButtonPosition();
    const x = window.pageXOffset + window.innerWidth - 20 - BTN_SIZE;
    const y = window.pageYOffset + window.innerHeight - 80 - BTN_SIZE;
    expect(btn.style.transform).toBe(`translate(${x}px, ${y}px)`);
  });

  it('zoomed in: counter-scaled at the same distance on screen', () => {
    Object.defineProperty(window, 'visualViewport', {
      configurable: true,
      value: {scale: 2, pageLeft: 300, pageTop: 500, width: 200, height: 400},
    });
    fb.updateFloatingButtonPosition();
    const x = 300 + 200 - (20 + BTN_SIZE) / 2;
    const y = 500 + 400 - (80 + BTN_SIZE) / 2;
    expect(btn.style.transform).toBe(`translate(${x}px, ${y}px) scale(0.5)`);
  });
});

describe('taps', () => {
  beforeEach(loadAndCreate);

  it('a touch keeps the page from taking it', () => {
    const start = touch('touchstart', 100, 100);
    const end = touch('touchend', 100, 100);
    btn.dispatchEvent(start);
    btn.dispatchEvent(end);
    expect(start.defaultPrevented).toBe(true);
    expect(end.defaultPrevented).toBe(true);
  });

  it('a second tap in time turns editing on or off instead of the menu', () => {
    tap();
    expect(spies.toggleMenu).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(DOUBLE_TAP_THRESHOLD_MS - 1);
    tap();
    expect(spies.closeMenu).toHaveBeenCalledTimes(1);
    expect(spies.toggleEditMode).toHaveBeenCalledTimes(1);
    expect(spies.toggleMenu).toHaveBeenCalledTimes(1);
  });

  it('a third tap right after opens the menu again', () => {
    tap();
    tap();
    tap();
    expect(spies.toggleEditMode).toHaveBeenCalledTimes(1);
    expect(spies.toggleMenu).toHaveBeenCalledTimes(2);
  });

  it('a second tap too late is a tap of its own', () => {
    tap();
    vi.advanceTimersByTime(DOUBLE_TAP_THRESHOLD_MS);
    tap();
    expect(spies.toggleEditMode).not.toHaveBeenCalled();
    expect(spies.toggleMenu).toHaveBeenCalledTimes(2);
  });

  it('a wobble under 10 px is still a tap', () => {
    btn.dispatchEvent(touch('touchstart', 100, 100));
    btn.dispatchEvent(touch('touchmove', 106, 108));
    btn.dispatchEvent(touch('touchend', 106, 107));
    expect(spies.toggleMenu).toHaveBeenCalledTimes(1);
  });

  it('a press that moved off is no tap and no long press', () => {
    btn.dispatchEvent(touch('touchstart', 100, 100));
    btn.dispatchEvent(touch('touchmove', 100, 111));
    vi.advanceTimersByTime(LONG_PRESS_DURATION);
    expect(btn.classList.contains('dragging')).toBe(false);
    btn.dispatchEvent(touch('touchmove', 100, 140));
    btn.dispatchEvent(touch('touchend', 100, 140));
    expect(btn.classList.contains('dragging')).toBe(false);
    expect(spies.toggleMenu).not.toHaveBeenCalled();
  });

  it('lifted far from where it went down is no tap', () => {
    btn.dispatchEvent(touch('touchstart', 100, 100));
    btn.dispatchEvent(touch('touchend', 100, 115));
    expect(spies.toggleMenu).not.toHaveBeenCalled();
  });

  it('a move with no press going on is only kept from the page', () => {
    const move = touch('touchmove', 300, 300);
    btn.dispatchEvent(move);
    expect(move.defaultPrevented).toBe(true);
    expect(btn.style.transform).toBe('');
  });
});

describe('a mouse', () => {
  beforeEach(loadAndCreate);

  it('click opens the menu; the press is not default-prevented', () => {
    const down = mouse('mousedown', 100, 100);
    btn.dispatchEvent(down);
    btn.dispatchEvent(mouse('mouseup', 100, 100));
    expect(down.defaultPrevented).toBe(false);
    expect(spies.toggleMenu).toHaveBeenCalledTimes(1);
  });

  it('held, it drags with the page-wide moves and keeps the place', () => {
    btn.dispatchEvent(mouse('mousedown', 500, 500));
    vi.advanceTimersByTime(LONG_PRESS_DURATION);
    expect(btn.classList.contains('dragging')).toBe(true);
    document.dispatchEvent(mouse('mousemove', 470, 450));
    expect(fb.getButtonMargins()).toEqual({marginX: 50, marginY: 130});
    btn.dispatchEvent(mouse('mouseup', 470, 450));
    expect(btn.classList.contains('dragging')).toBe(false);
    expect(localStorage.getItem(POS_X_KEY)).toBe('50');
    expect(localStorage.getItem(POS_KEY)).toBe('130');
    expect(spies.toggleMenu).not.toHaveBeenCalled();
  });

  it('moves with no button down are ignored', () => {
    document.dispatchEvent(mouse('mousemove', 10, 10));
    expect(fb.getButtonMargins()).toEqual({marginX: 20, marginY: 80});
    expect(btn.style.transform).toBe('');
  });
});

describe('the long press', () => {
  beforeEach(loadAndCreate);

  it('closes the menu, buzzes and says what to do', () => {
    lift();
    expect(spies.closeMenu).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith(50);
    expect(spies.showToast).toHaveBeenCalledWith('Drag to reposition', 'info');
  });

  it('works without vibration (iOS)', () => {
    Object.defineProperty(navigator, 'vibrate', {
      configurable: true,
      value: undefined,
    });
    lift();
    expect(btn.classList.contains('dragging')).toBe(true);
  });

  it("a second finger's timer doesn't lift the button after the first let go", () => {
    btn.dispatchEvent(touch('touchstart', 100, 100));
    btn.dispatchEvent(touch('touchstart', 100, 100));
    btn.dispatchEvent(touch('touchend', 100, 100));
    vi.advanceTimersByTime(LONG_PRESS_DURATION);
    expect(btn.classList.contains('dragging')).toBe(false);
    expect(spies.showToast).not.toHaveBeenCalled();
  });
});

describe('the drag stays where the arc menu fits', () => {
  beforeEach(loadAndCreate);

  const margins = () => fb.getButtonMargins();

  it('follows the finger, measured from the right and bottom', () => {
    lift(500, 500);
    btn.dispatchEvent(touch('touchmove', 480, 470));
    expect(margins()).toEqual({marginX: 40, marginY: 110});
    expect(btn.style.transform).not.toBe('');
  });

  it('right and bottom: at least 25 and 20 px from the edge', () => {
    lift(500, 500);
    btn.dispatchEvent(touch('touchmove', 900, 900));
    expect(margins()).toEqual({marginX: 25, marginY: 20});
  });

  it('left and top: room for the menu, 110 px', () => {
    lift(500, 500);
    btn.dispatchEvent(touch('touchmove', -5000, -5000));
    expect(margins()).toEqual({
      marginX: window.innerWidth - 110,
      marginY: window.innerHeight - 110,
    });
  });

  it('lifting saves the place; the lift is no tap', () => {
    lift(500, 500);
    btn.dispatchEvent(touch('touchmove', 480, 470));
    btn.dispatchEvent(touch('touchend', 480, 470));
    expect(localStorage.getItem(POS_X_KEY)).toBe('40');
    expect(localStorage.getItem(POS_KEY)).toBe('110');
    expect(btn.classList.contains('dragging')).toBe(false);
    expect(spies.toggleMenu).not.toHaveBeenCalled();
  });

  it('a new press starts from the saved place', () => {
    lift(500, 500);
    btn.dispatchEvent(touch('touchmove', 480, 470));
    btn.dispatchEvent(touch('touchend', 480, 470));
    lift(200, 200);
    btn.dispatchEvent(touch('touchmove', 190, 200));
    expect(margins()).toEqual({marginX: 50, marginY: 110});
  });
});
