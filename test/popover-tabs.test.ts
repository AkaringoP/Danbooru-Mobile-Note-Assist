/**
 * Unit tests for src/ui/popover-tabs.ts — the Embed popover's tabs.
 * vitest globals: describe/it/expect/beforeEach/vi.
 */

type Tabs = typeof import('../src/ui/popover-tabs');

let tabs: Tabs;
let root: HTMLElement;
let header: HTMLElement;
let panes: HTMLElement[];
let changed: ReturnType<typeof vi.fn<() => void>>;

beforeEach(async () => {
  vi.resetModules();
  tabs = await import('../src/ui/popover-tabs');
  root = document.createElement('div');
  changed = vi.fn<() => void>();
  ({header, panes} = tabs.createEmbedTabs(root, changed));
  root.appendChild(header);
});

const tabBtn = (tab: string): HTMLButtonElement =>
  header.querySelector<HTMLButtonElement>(`.dmna-tab-btn[data-tab="${tab}"]`)!;
const rowBtn = (row: string): HTMLButtonElement =>
  header.querySelector<HTMLButtonElement>(`.dmna-row-tab[data-row="${row}"]`)!;
const selected = (cls: string): string[] =>
  [...header.querySelectorAll(`.${cls}[aria-selected="true"]`)].map(
    b => b.textContent ?? '',
  );

describe('what it builds', () => {
  it('a Box | Text switch and the rows of both tabs, in English', () => {
    expect(
      [...header.querySelectorAll('.dmna-tab-btn')].map(b => b.textContent),
    ).toEqual(['Box', 'Text']);
    expect(
      [...header.querySelectorAll<HTMLElement>('.dmna-row-tab')].map(b => [
        b.dataset.of,
        b.textContent,
      ]),
    ).toEqual([
      ['box', 'Color'],
      ['box', 'Corners'],
      ['box', 'Rotate'],
      ['box', 'Order'],
      ['box', 'Presets'],
      ['text', 'Edit'],
      ['text', 'Size'],
      ['text', 'Shape'],
      ['text', 'Align'],
      ['text', 'Font'],
      ['text', 'Shadow'],
    ]);
  });

  it('a pane for every row but the text, which is the textarea', () => {
    expect(panes.map(p => p.dataset.row)).toEqual([
      'color',
      'corners',
      'rotate',
      'order',
      'presets',
      'size',
      'shape',
      'align',
      'font',
      'shadow',
    ]);
    expect(tabs.getEmbedPane('corners')).toBe(panes[1]);
    expect(tabs.getEmbedPane('text')).toBeNull();
  });

  it('plain buttons that do not submit a form', () => {
    for (const b of header.querySelectorAll('button')) {
      expect(b.type).toBe('button');
    }
  });
});

describe('which tab and row are open', () => {
  it('starts on Box › Color and says so on the popover', () => {
    expect([tabs.getEmbedTab(), tabs.getEmbedRow()]).toEqual(['box', 'color']);
    expect(root.dataset.embedTab).toBe('box');
    expect(root.dataset.embedRow).toBe('color');
    expect(selected('dmna-tab-btn')).toEqual(['Box']);
    expect(selected('dmna-row-tab')).toEqual(['Color']);
    expect(changed).not.toHaveBeenCalled();
  });

  it('a tap on a tab opens it', () => {
    tabBtn('text').click();
    expect([tabs.getEmbedTab(), tabs.getEmbedRow()]).toEqual(['text', 'text']);
    expect(root.dataset.embedTab).toBe('text');
    expect(root.dataset.embedRow).toBe('text');
    expect(selected('dmna-tab-btn')).toEqual(['Text']);
    expect(selected('dmna-row-tab')).toEqual(['Edit']);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('a tap on a row opens it', () => {
    rowBtn('rotate').click();
    expect(tabs.getEmbedRow()).toBe('rotate');
    expect(root.dataset.embedRow).toBe('rotate');
    expect(selected('dmna-row-tab')).toEqual(['Rotate']);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it('a tap on what is open already changes nothing', () => {
    tabBtn('box').click();
    rowBtn('color').click();
    expect(changed).not.toHaveBeenCalled();
  });

  it('each tab comes back to the row it was left on', () => {
    rowBtn('corners').click();
    tabBtn('text').click();
    rowBtn('size').click();
    tabBtn('box').click();
    expect(tabs.getEmbedRow()).toBe('corners');
    tabBtn('text').click();
    expect(tabs.getEmbedRow()).toBe('size');
  });

  it('opening a row from code switches to its tab', () => {
    tabs.selectEmbedRow('size');
    expect([tabs.getEmbedTab(), tabs.getEmbedRow()]).toEqual(['text', 'size']);
    tabs.selectEmbedTab('box');
    expect([tabs.getEmbedTab(), tabs.getEmbedRow()]).toEqual(['box', 'color']);
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it('is kept when the popover is built again', () => {
    rowBtn('presets').click();
    const again = document.createElement('div');
    tabs.createEmbedTabs(again, vi.fn());
    expect(again.dataset.embedRow).toBe('presets');
  });

  it('a press on a tab leaves the focus where it is', () => {
    const down = new MouseEvent('mousedown', {bubbles: true, cancelable: true});
    rowBtn('order').dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
  });
});

describe('fitting the row names', () => {
  const strip = (): HTMLElement => header.querySelector('.dmna-row-strip')!;

  /** The strip overflows while its font is larger than `fitsAt` px. */
  function widths(fitsAt: number): {reads: () => number} {
    let reads = 0;
    Object.defineProperty(strip(), 'clientWidth', {get: () => 200});
    Object.defineProperty(strip(), 'scrollWidth', {
      get: () => {
        reads++;
        const size = parseFloat(
          strip().style.getPropertyValue(
            `--dmna-row-font-${tabs.getEmbedTab()}`,
          ),
        );
        return size > fitsAt ? 240 : 200;
      },
    });
    return {reads: () => reads};
  }

  it('keeps 12px when they fit', () => {
    widths(12);
    tabs.fitEmbedTabs();
    expect(strip().style.getPropertyValue('--dmna-row-font-box')).toBe('12px');
  });

  it('steps the font down until they fit', () => {
    widths(10.5);
    tabs.fitEmbedTabs();
    expect(strip().style.getPropertyValue('--dmna-row-font-box')).toBe(
      '10.5px',
    );
  });

  it('stops at 9px', () => {
    widths(1);
    tabs.fitEmbedTabs();
    expect(strip().style.getPropertyValue('--dmna-row-font-box')).toBe('9px');
  });

  it('measures each tab once', () => {
    const w = widths(12);
    tabs.fitEmbedTabs();
    tabs.fitEmbedTabs();
    expect(w.reads()).toBe(1);
    tabBtn('text').click();
    tabs.fitEmbedTabs();
    tabs.fitEmbedTabs();
    expect(w.reads()).toBe(2);
    expect(strip().style.getPropertyValue('--dmna-row-font-text')).toBe('12px');
  });
});
