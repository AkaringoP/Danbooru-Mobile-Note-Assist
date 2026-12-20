/**
 * Unit tests for src/interactions/native-block.ts: while Edit mode is
 * on, Danbooru's `n` shortcut and its `#translate` link are swallowed
 * before Danbooru's own listeners see them, and only then.
 * vitest globals: describe/it/expect/beforeAll/beforeEach/vi.
 */
// @vitest-environment happy-dom

vi.mock('../src/state/notes-store', () => ({
  getMode: vi.fn(() => 'active'),
}));
vi.mock('../src/ui/toast', () => ({showToast: vi.fn()}));

import {bindNativeBlockers} from '../src/interactions/native-block';
import {getMode} from '../src/state/notes-store';
import {showToast} from '../src/ui/toast';

const BLOCK_MESSAGE = 'Edit mode is on — turn it off first';
const COOLDOWN_MS = 2500;

/**
 * Danbooru's handlers: the `data-shortcut` keydown and the delegated
 * `#translate` click are both jQuery listeners on `document`, bubble
 * phase (shortcuts.js `initialize_data_shortcuts`, notes.js
 * `Note.initialize_all`).
 */
const danbooruKeydown = vi.fn();
const danbooruClick = vi.fn();

let now = 0;
let link: HTMLAnchorElement;

function press(
  target: Element,
  init: KeyboardEventInit = {key: 'n', code: 'KeyN'},
): KeyboardEvent {
  const e = new KeyboardEvent('keydown', {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(e);
  return e;
}

function click(target: Element): MouseEvent {
  const e = new MouseEvent('click', {bubbles: true, cancelable: true});
  target.dispatchEvent(e);
  return e;
}

/** Moves the clock past the toast cooldown, so each test starts fresh. */
function afterCooldown(): void {
  now += COOLDOWN_MS + 1;
}

beforeAll(() => {
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  bindNativeBlockers();
  // A second boot call must not add a second pair of listeners.
  bindNativeBlockers();
  document.addEventListener('keydown', danbooruKeydown);
  document.addEventListener('click', danbooruClick);
});

beforeEach(() => {
  afterCooldown();
  vi.mocked(getMode).mockReturnValue('active');
  vi.mocked(showToast).mockClear();
  danbooruKeydown.mockClear();
  danbooruClick.mockClear();
  // The sidebar link as Danbooru renders it since 0d38dd78e (2026-12).
  document.body.innerHTML =
    '<a id="translate" href="/notes/new?note%5Bpost_id%5D=1" data-shortcut="n">Add <span>note</span></a>';
  link = document.getElementById('translate') as HTMLAnchorElement;
});

describe('the n shortcut', () => {
  it('is swallowed while Edit mode is on', () => {
    const e = press(document.body);
    expect(e.defaultPrevented).toBe(true);
    expect(danbooruKeydown).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledTimes(1);
    expect(showToast).toHaveBeenCalledWith(BLOCK_MESSAGE, 'info');
  });

  it('goes to Danbooru while Edit mode is off', () => {
    vi.mocked(getMode).mockReturnValue('idle');
    const e = press(document.body);
    expect(e.defaultPrevented).toBe(false);
    expect(danbooruKeydown).toHaveBeenCalledTimes(1);
    expect(showToast).not.toHaveBeenCalled();
  });

  it.each([
    ['Caps Lock on', {key: 'N', code: 'KeyN'}],
    ['a Korean layout (ㅜ on the N key)', {key: 'ㅜ', code: 'KeyN'}],
    ['a Russian layout (т on the N key)', {key: 'т', code: 'KeyN'}],
    ['Dvorak (n on the L key)', {key: 'n', code: 'KeyL'}],
    ['Colemak (n on the J key)', {key: 'n', code: 'KeyJ'}],
  ])('is swallowed with %s, which Danbooru also reads as n', (_, init) => {
    const e = press(document.body, init);
    expect(e.defaultPrevented).toBe(true);
    expect(danbooruKeydown).not.toHaveBeenCalled();
  });

  it.each([
    ['Dvorak (b)', {key: 'b', code: 'KeyN'}],
    ['Colemak (k)', {key: 'k', code: 'KeyN'}],
  ])(
    'lets the key in N’s place through when it types another letter: %s',
    (_, init) => {
      const e = press(document.body, init);
      expect(e.defaultPrevented).toBe(false);
      expect(danbooruKeydown).toHaveBeenCalledTimes(1);
      expect(showToast).not.toHaveBeenCalled();
    },
  );

  it('lets keys of an IME conversion through', () => {
    for (const init of [
      {key: 'n', code: 'KeyN', isComposing: true},
      {key: 'Process', code: 'KeyN'},
    ]) {
      expect(press(document.body, init).defaultPrevented).toBe(false);
    }
    // Safari's keyCode 229 in place of isComposing.
    const e = new KeyboardEvent('keydown', {
      key: 'n',
      code: 'KeyN',
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(e, 'keyCode', {value: 229});
    document.body.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('leaves a key something else already handled alone', () => {
    const handled = (e: Event) => e.preventDefault();
    window.addEventListener('keydown', handled, true);
    try {
      press(document.body);
    } finally {
      window.removeEventListener('keydown', handled, true);
    }
    expect(danbooruKeydown).toHaveBeenCalledTimes(1);
    expect(showToast).not.toHaveBeenCalled();
  });

  it.each([
    ['Shift', {shiftKey: true}],
    ['Ctrl', {ctrlKey: true}],
    ['Cmd', {metaKey: true}],
    ['Alt', {altKey: true}],
  ])('lets N with %s through', (_, mods) => {
    const e = press(document.body, {key: 'n', code: 'KeyN', ...mods});
    expect(e.defaultPrevented).toBe(false);
    expect(danbooruKeydown).toHaveBeenCalledTimes(1);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('lets other keys through', () => {
    const e = press(document.body, {key: 'm', code: 'KeyM'});
    expect(e.defaultPrevented).toBe(false);
    expect(danbooruKeydown).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['a textarea', '<textarea></textarea>'],
    ['a text input', '<input type="text">'],
    ['a search input', '<input type="search">'],
    ['an editable element', '<div contenteditable="true"></div>'],
    ['a drop-down list (type-ahead)', '<select><option>a</option></select>'],
    ['a radio button', '<input type="radio">'],
    ['a range slider', '<input type="range">'],
  ])(
    'lets n pressed in %s through, as Danbooru ignores it there',
    (_, html) => {
      document.body.insertAdjacentHTML('beforeend', html);
      const field = document.body.lastElementChild as HTMLElement;
      const e = press(field);
      expect(e.defaultPrevented).toBe(false);
      expect(danbooruKeydown).toHaveBeenCalledTimes(1);
      expect(showToast).not.toHaveBeenCalled();
    },
  );

  it('is swallowed on a checkbox, which takes no text', () => {
    document.body.insertAdjacentHTML('beforeend', '<input type="checkbox">');
    const e = press(document.body.lastElementChild as HTMLElement);
    expect(e.defaultPrevented).toBe(true);
    expect(danbooruKeydown).not.toHaveBeenCalled();
  });

  it('lets n pressed in a dialog through, as Danbooru ignores it there', () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<dialog open><button>OK</button></dialog>',
    );
    const e = press(document.querySelector('dialog button')!);
    expect(e.defaultPrevented).toBe(false);
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('the #translate link', () => {
  it('is swallowed while Edit mode is on', () => {
    const e = click(link);
    expect(e.defaultPrevented).toBe(true);
    expect(danbooruClick).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith(BLOCK_MESSAGE, 'info');
  });

  it('is swallowed when the press lands on text inside it', () => {
    const e = click(link.querySelector('span')!);
    expect(e.defaultPrevented).toBe(true);
    expect(danbooruClick).not.toHaveBeenCalled();
  });

  it('goes to Danbooru while Edit mode is off', () => {
    vi.mocked(getMode).mockReturnValue('idle');
    const e = click(link);
    expect(e.defaultPrevented).toBe(false);
    expect(danbooruClick).toHaveBeenCalledTimes(1);
    expect(showToast).not.toHaveBeenCalled();
  });

  it('leaves other clicks alone', () => {
    document.body.insertAdjacentHTML('beforeend', '<a id="other">x</a>');
    const e = click(document.getElementById('other')!);
    expect(e.defaultPrevented).toBe(false);
    expect(danbooruClick).toHaveBeenCalledTimes(1);
    expect(showToast).not.toHaveBeenCalled();
  });
});

describe('the block toast', () => {
  it('shows once for repeats within the cooldown, key and link alike', () => {
    press(document.body);
    now += 1000;
    click(link);
    now += 1000;
    press(document.body);
    expect(showToast).toHaveBeenCalledTimes(1);
    // Every one of them is still blocked.
    expect(danbooruKeydown).not.toHaveBeenCalled();
    expect(danbooruClick).not.toHaveBeenCalled();
  });

  it('shows again once the cooldown has passed', () => {
    press(document.body);
    now += COOLDOWN_MS + 1;
    press(document.body);
    expect(showToast).toHaveBeenCalledTimes(2);
  });
});
