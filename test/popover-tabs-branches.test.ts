/**
 * Branch tests for src/ui/popover-tabs.ts (Task 7.49): the sliding
 * thumbs under the picked names, the rows sliding in and out on a tap
 * (and not under reduced motion), turning a row's tab off, and calls
 * before the header is built.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi.
 */

export {};

type Tabs = typeof import('../src/ui/popover-tabs');

interface FakeAnimation {
  el: Element;
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  cancel: ReturnType<typeof vi.fn>;
  finished: Promise<void>;
  onfinish: (() => void) | null;
}

let tabs: Tabs;
let root: HTMLElement;
let header: HTMLElement;
let anims: FakeAnimation[];
let reducedMotion: boolean;

beforeEach(async () => {
  vi.resetModules();
  tabs = await import('../src/ui/popover-tabs');
  anims = [];
  reducedMotion = false;
  vi.spyOn(HTMLElement.prototype, 'animate').mockImplementation(function (
    this: HTMLElement,
    keyframes,
    options,
  ) {
    const a: FakeAnimation = {
      el: this,
      keyframes: keyframes as Keyframe[],
      options: options as KeyframeAnimationOptions,
      cancel: vi.fn(),
      finished: Promise.resolve(),
      onfinish: null,
    };
    anims.push(a);
    return a as unknown as Animation;
  });
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: reducedMotion && q.includes('reduce'),
  }));
  root = document.createElement('div');
  document.body.replaceChildren(root);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function build(): {panes: HTMLElement[]} {
  const built = tabs.createEmbedTabs(root, vi.fn());
  header = built.header;
  root.appendChild(header);
  for (const p of built.panes) {
    root.appendChild(p);
  }
  return built;
}

const tabBtn = (tab: string): HTMLButtonElement =>
  header.querySelector<HTMLButtonElement>(`.dmna-tab-btn[data-tab="${tab}"]`)!;
const rowBtn = (row: string): HTMLButtonElement =>
  header.querySelector<HTMLButtonElement>(`.dmna-row-tab[data-row="${row}"]`)!;
const tabThumb = () => header.querySelector<HTMLElement>('.dmna-tab-thumb')!;
const rowThumb = () => header.querySelector<HTMLElement>('.dmna-row-thumb')!;

/** Gives every tab and row name a laid-out place. */
function layOut(): void {
  let left = 0;
  for (const b of header.querySelectorAll<HTMLElement>('button')) {
    const at = left;
    Object.defineProperty(b, 'offsetLeft', {value: at, configurable: true});
    Object.defineProperty(b, 'offsetWidth', {value: 40, configurable: true});
    left += 50;
  }
}

describe('before the header is built', () => {
  it('fitting, turning a row off and picking a tab do nothing to the page', () => {
    expect(() => tabs.fitEmbedTabs()).not.toThrow();
    expect(() => tabs.setEmbedRowEnabled('order', false)).not.toThrow();
    tabs.selectEmbedTab('text');
    expect(tabs.getEmbedTab()).toBe('text');
    expect(root.dataset.embedTab).toBeUndefined();
  });
});

describe('turning a row’s tab off', () => {
  it('disables its name and enables it again', () => {
    build();
    tabs.setEmbedRowEnabled('order', false);
    expect(rowBtn('order').disabled).toBe(true);
    tabs.setEmbedRowEnabled('order', true);
    expect(rowBtn('order').disabled).toBe(false);
  });
});

describe('the thumbs', () => {
  it('stay hidden while the names are not laid out', () => {
    build();
    tabs.fitEmbedTabs();
    expect(tabThumb().style.opacity).toBe('0');
    expect(rowThumb().dataset.place).toBeUndefined();
  });

  it('jump under the picked names when the popover shows', () => {
    build();
    layOut();
    tabThumb().style.transition = 'all 1s';

    tabs.fitEmbedTabs();

    expect(tabThumb().style.width).toBe('40px');
    expect(tabThumb().style.transform).toBe('translateX(0px)');
    expect(tabThumb().style.opacity).toBe('');
    expect(tabThumb().style.transition).toBe('');
    expect(tabThumb().dataset.at).toBe('box');
    // Color is the third button: two tab names before it.
    expect(rowThumb().style.transform).toBe('translateX(100px)');
    expect(rowThumb().dataset.place).toBe('100,40');
  });

  it('slide to a tapped row name', () => {
    build();
    layOut();
    tabs.fitEmbedTabs();
    rowThumb().style.transition = 'transform 0.2s';

    rowBtn('rotate').click();

    expect(rowThumb().style.transform).toBe('translateX(200px)');
    // Not reset to none: the transition carries it there.
    expect(rowThumb().style.transition).toBe('transform 0.2s');
  });

  it('jump the first time they stand anywhere, even on a tap', () => {
    build();
    tabs.fitEmbedTabs();
    layOut();
    rowThumb().style.transition = 'transform 0.2s';

    rowBtn('rotate').click();

    expect(rowThumb().style.transform).toBe('translateX(200px)');
    expect(rowThumb().style.transition).toBe('');
  });

  it('are left as they are when the name is where they stand', () => {
    build();
    layOut();
    tabs.fitEmbedTabs();
    rowThumb().style.width = '13px';

    tabs.fitEmbedTabs();

    expect(rowThumb().style.width).toBe('13px');
  });

  it('the row thumb jumps when the tab changed, the tab thumb slides', () => {
    build();
    layOut();
    tabs.fitEmbedTabs();
    tabThumb().style.transition = 'transform 0.2s';
    rowThumb().style.transition = 'transform 0.2s';

    tabBtn('text').click();

    expect(tabThumb().style.transition).toBe('transform 0.2s');
    expect(tabThumb().dataset.at).toBe('text');
    expect(rowThumb().style.transition).toBe('');
  });

  it('jump, not slide, under reduced motion', () => {
    reducedMotion = true;
    build();
    layOut();
    tabs.fitEmbedTabs();
    rowThumb().style.transition = 'transform 0.2s';

    rowBtn('rotate').click();

    expect(rowThumb().style.transition).toBe('');
  });

  it('a row opened from code moves its thumb without a slide', () => {
    build();
    layOut();
    tabs.fitEmbedTabs();
    rowThumb().style.transition = 'transform 0.2s';

    tabs.selectEmbedRow('corners');

    expect(rowThumb().style.transform).toBe('translateX(150px)');
    expect(rowThumb().style.transition).toBe('');
  });
});

describe('rows sliding on a tap', () => {
  const pane = (row: string) =>
    root.querySelector<HTMLElement>(`.dmna-embed-pane[data-row="${row}"]`)!;
  const on = (el: Element) => anims.filter(a => a.el === el);

  it('the old row slides out and the new one in, from the side it lies on', () => {
    build();
    rowBtn('rotate').click();

    const [out] = on(pane('color'));
    const [inn] = on(pane('rotate'));
    expect(out.options).toMatchObject({fill: 'forwards', easing: 'ease-in'});
    expect(pane('color').classList.contains('dmna-leaving')).toBe(true);
    // Rotate lies to the right: it comes in from the right.
    expect(inn.keyframes[0].transform).toBe('translateX(24px)');
    expect(inn.keyframes[0].clipPath).toBe('inset(0 24px 0 0)');

    rowBtn('color').click();
    const back = on(pane('color'))[1];
    expect(back.keyframes[0].transform).toBe('translateX(-24px)');
    expect(back.keyframes[0].clipPath).toBe('inset(0 0 0 24px)');
  });

  it('a finished slide out hides the row again', () => {
    build();
    rowBtn('rotate').click();
    const [out] = on(pane('color'));

    out.onfinish!();

    expect(pane('color').classList.contains('dmna-leaving')).toBe(false);
    expect(out.cancel).toHaveBeenCalled();
  });

  it('a slide replaced by a newer one is not ended by its own finish', () => {
    build();
    rowBtn('rotate').click();
    rowBtn('color').click();
    const [first, second] = on(pane('color'));
    expect(first.cancel).toHaveBeenCalled();

    first.onfinish!();

    expect(second.cancel).not.toHaveBeenCalled();
  });

  it('a tab change slides the names in and flashes the side button', () => {
    build();
    const style = document.createElement('button');
    style.id = 'dmna-popover-style-toggle';
    const input = document.createElement('div');
    input.id = 'dmna-popover-input';
    const dim = document.createElement('div');
    dim.id = 'dmna-popover-tagdim';
    root.append(style, input, dim);

    tabBtn('text').click();

    expect(on(header.querySelector('.dmna-row-strip')!)).toHaveLength(1);
    expect(on(style)).toHaveLength(1);
    expect(on(input)).toHaveLength(1);
    // The tag dim comes in with the textarea.
    expect(on(dim)).toHaveLength(1);

    tabBtn('box').click();
    expect(on(input)[1].options.fill).toBe('forwards');
    expect(on(dim)).toHaveLength(1);
  });

  it('the textarea row without its textarea slides nothing for it', () => {
    build();
    tabBtn('text').click();
    expect(on(pane('color'))).toHaveLength(1);
  });

  it('nothing slides under reduced motion', () => {
    reducedMotion = true;
    build();
    rowBtn('rotate').click();
    expect(anims).toHaveLength(0);
  });

  it('nothing slides where elements can’t animate', () => {
    build();
    vi.mocked(HTMLElement.prototype.animate).mockRestore();
    const animate = HTMLElement.prototype.animate;
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      value: undefined,
      configurable: true,
      writable: true,
    });
    try {
      rowBtn('rotate').click();
      expect(tabs.getEmbedRow()).toBe('rotate');
      expect(pane('color').classList.contains('dmna-leaving')).toBe(false);
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'animate', {
        value: animate,
        configurable: true,
        writable: true,
      });
    }
  });
});
