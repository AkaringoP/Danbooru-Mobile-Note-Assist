/**
 * Unit tests for src/ui/text-highlight.ts: the calls that come before
 * the mirror is built, the scroll without a tag dim, and where the
 * first line of rendered text is measured.
 * vitest globals: describe/it/expect/beforeEach/afterEach/vi — no explicit imports.
 */

type HighlightModule = typeof import('../src/ui/text-highlight');

async function freshModule(): Promise<HighlightModule> {
  vi.resetModules();
  return import('../src/ui/text-highlight');
}

function makeTextarea(value: string): HTMLTextAreaElement {
  const ta = document.createElement('textarea');
  ta.value = value;
  document.body.appendChild(ta);
  return ta;
}

beforeEach(() => {
  document.body.innerHTML = '';
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('before the mirror is built', () => {
  it('shows no marks, no dim and measures nothing', async () => {
    const m = await freshModule();

    expect(() => m.showTextHighlight()).not.toThrow();
    expect(() => m.showTagDim()).not.toThrow();
    expect(m.firstTextLineTop()).toBeNull();
    expect(() => m.hideTextHighlight()).not.toThrow();
    expect(() => m.hideTagDim()).not.toThrow();
  });

  it('lays no dim while the mirror exists but the dim does not', async () => {
    const m = await freshModule();
    const ta = makeTextarea('<b>hi</b>');
    document.body.appendChild(m.createTextHighlight(ta));

    m.showTagDim();

    expect(document.getElementById('dmna-popover-tagdim')).toBeNull();
  });
});

describe('the textarea scrolls', () => {
  it('moves the mirror along even when there is no tag dim', async () => {
    const m = await freshModule();
    const ta = makeTextarea('hi');
    const overlay = m.createTextHighlight(ta);
    document.body.appendChild(overlay);
    Object.defineProperty(ta, 'scrollTop', {value: 30});

    ta.dispatchEvent(new Event('scroll'));

    expect(overlay.scrollTop).toBe(30);
  });

  it('moves the dim along with the mirror', async () => {
    const m = await freshModule();
    const ta = makeTextarea('hi');
    document.body.appendChild(m.createTextHighlight(ta));
    const dim = m.createTagDim();
    document.body.appendChild(dim);
    Object.defineProperty(ta, 'scrollTop', {value: 30});

    ta.dispatchEvent(new Event('scroll'));

    expect(dim.scrollTop).toBe(30);
  });
});

describe('firstTextLineTop', () => {
  it('rounds the mark down to the top of its line', async () => {
    const m = await freshModule();
    const ta = makeTextarea('<div>\n\n\nhello</div>');
    ta.style.lineHeight = '20px';
    document.body.appendChild(m.createTextHighlight(ta));
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(47);

    expect(m.firstTextLineTop()).toBe(40);
  });

  it('takes the mark as it is when the line height is not a length', async () => {
    const m = await freshModule();
    const ta = makeTextarea('<div>\n\nhello</div>');
    ta.style.lineHeight = 'normal';
    document.body.appendChild(m.createTextHighlight(ta));
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(47);

    expect(m.firstTextLineTop()).toBe(47);
  });

  it('leaves the marks up when they were showing', async () => {
    const m = await freshModule();
    const ta = makeTextarea('<b>hello</b>');
    const overlay = m.createTextHighlight(ta);
    document.body.appendChild(overlay);
    m.showTextHighlight();

    m.firstTextLineTop();

    expect(overlay.classList.contains('is-shown')).toBe(true);
    expect(overlay.querySelector('.dmna-text-mark')?.textContent).toBe('hello');
  });

  it('takes the measuring copy away when the marks were not showing', async () => {
    const m = await freshModule();
    const ta = makeTextarea('<b>hello</b>');
    const overlay = m.createTextHighlight(ta);
    document.body.appendChild(overlay);

    m.firstTextLineTop();

    expect(overlay.childNodes.length).toBe(0);
    expect(overlay.getAttribute('style') ?? '').toBe('');
  });
});
