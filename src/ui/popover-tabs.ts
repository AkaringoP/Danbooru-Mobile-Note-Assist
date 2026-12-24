/**
 * Embed view: the note popover's tabs (Layer 3 — ui, v6.0, TASK 3.2).
 *
 * In the Embed view the popover's header is a `Box | Text` switch
 * followed by the names of that tab's rows, and the input area shows
 * one row at a time where the Edit view has the textarea. This module
 * owns the header, the row panes and which tab and row are open. The
 * popover mounts them; the selection is mirrored to `data-embed-tab`
 * and `data-embed-row` on the popover, and CSS shows the matching
 * pane and side buttons. The panes are filled by the tasks that add
 * each row's controls (`getEmbedPane`).
 *
 * The open tab and each tab's open row are kept while the page lives,
 * so the next note opens where the last one was left.
 *
 * Motion (Task 6.32): the orange `Box | Text` mark and the row-name
 * mark are thumbs that slide to the picked name, and a tap on a tab
 * or row name slides the new row in from the side it lies on while
 * the old one slides out. Only a tap moves things; a row opened from
 * code (a note opening) just shows. Nothing moves when the system asks
 * for reduced motion.
 */

export type EmbedTab = 'box' | 'text';
export type BoxRow = 'color' | 'corners' | 'rotate' | 'order' | 'presets';
export type TextRow = 'text' | 'size' | 'shape' | 'align' | 'font' | 'shadow';
export type EmbedRow = BoxRow | TextRow;

const TAB_LABEL: Record<EmbedTab, string> = {box: 'Box', text: 'Text'};

const ROWS: {
  box: ReadonlyArray<{row: BoxRow; label: string}>;
  text: ReadonlyArray<{row: TextRow; label: string}>;
} = {
  box: [
    {row: 'color', label: 'Color'},
    {row: 'corners', label: 'Corners'},
    {row: 'rotate', label: 'Rotate'},
    {row: 'order', label: 'Order'},
    {row: 'presets', label: 'Presets'},
  ],
  text: [
    {row: 'text', label: 'Edit'},
    {row: 'size', label: 'Size'},
    {row: 'shape', label: 'Shape'},
    {row: 'align', label: 'Align'},
    {row: 'font', label: 'Font'},
    {row: 'shadow', label: 'Shadow'},
  ],
};

/** The row the textarea is: it has no pane of its own. */
export const TEXTAREA_ROW: TextRow = 'text';

/** How far a row slides, and how long, when a tab is tapped. */
const SLIDE_PX = 24;
const SLIDE_IN_MS = 300;
const SLIDE_OUT_MS = 220;
const SLIDE_IN_EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

/** Row-name font sizes tried, largest first, until the header fits. */
const ROW_FONT_SIZES = [12, 11.5, 11, 10.5, 10, 9.5, 9];

let tab: EmbedTab = 'box';
const openRow: {box: BoxRow; text: TextRow} = {box: 'color', text: 'text'};

let root: HTMLElement | null = null;
let header: HTMLElement | null = null;
let strip: HTMLElement | null = null;
let tabThumb: HTMLElement | null = null;
let rowThumb: HTMLElement | null = null;
let onChange: (() => void) | null = null;
const panes = new Map<EmbedRow, HTMLElement>();
/** Tabs whose row names were already fitted to the header. */
const fitted = new Set<EmbedTab>();

export function getEmbedTab(): EmbedTab {
  return tab;
}

/** The open row of the open tab. */
export function getEmbedRow(): EmbedRow {
  return openRow[tab];
}

/** The pane the controls of `row` go in; none for the textarea's row. */
export function getEmbedPane(row: EmbedRow): HTMLElement | null {
  return panes.get(row) ?? null;
}

/**
 * Builds the Embed header and the row panes for the popover `owner`.
 * `changed` runs after the user or `selectEmbedTab` / `selectEmbedRow`
 * opened another tab or row.
 */
export function createEmbedTabs(
  owner: HTMLElement,
  changed: () => void,
): {header: HTMLElement; panes: HTMLElement[]} {
  root = owner;
  onChange = changed;
  panes.clear();
  fitted.clear();

  const head = document.createElement('div');
  head.id = 'dmna-popover-embed-header';

  const seg = document.createElement('div');
  seg.className = 'dmna-tab-seg';
  seg.setAttribute('role', 'tablist');
  seg.setAttribute('aria-label', 'Box or text');
  tabThumb = thumb('dmna-tab-thumb');
  seg.appendChild(tabThumb);
  for (const name of ['box', 'text'] as const) {
    seg.appendChild(
      tabButton('dmna-tab-btn', TAB_LABEL[name], 'tab', name, () =>
        selectEmbedTab(name),
      ),
    );
  }
  head.appendChild(seg);

  const rowStrip = document.createElement('div');
  rowStrip.className = 'dmna-row-strip';
  rowStrip.setAttribute('role', 'tablist');
  rowStrip.setAttribute('aria-label', 'Settings');
  rowThumb = thumb('dmna-row-thumb');
  rowStrip.appendChild(rowThumb);
  for (const name of ['box', 'text'] as const) {
    for (const {row, label} of ROWS[name]) {
      const b = tabButton('dmna-row-tab', label, 'row', row, () =>
        selectEmbedRow(row),
      );
      b.dataset.of = name;
      rowStrip.appendChild(b);
      if (row !== TEXTAREA_ROW) {
        const pane = document.createElement('div');
        pane.className = 'dmna-embed-pane';
        pane.dataset.row = row;
        pane.setAttribute('role', 'tabpanel');
        pane.setAttribute('aria-label', label);
        panes.set(row, pane);
      }
    }
  }
  head.appendChild(rowStrip);

  header = head;
  strip = rowStrip;
  apply();
  return {header: head, panes: [...panes.values()]};
}

/** Opens `next` at the row it was last left on. */
export function selectEmbedTab(next: EmbedTab): void {
  if (next === tab) {
    return;
  }
  tab = next;
  apply(true);
  onChange?.();
}

/** Opens `row`, switching to its tab. */
export function selectEmbedRow(row: EmbedRow): void {
  const of = tabOf(row);
  if (of === tab && openRow[of] === row) {
    return;
  }
  const tabChanged = of !== tab;
  tab = of;
  if (of === 'box') {
    openRow.box = row as BoxRow;
  } else {
    openRow.text = row as TextRow;
  }
  apply(tabChanged);
  onChange?.();
}

/**
 * Turns the tab of `row` off or on. Its pane stays as it is: when that
 * row is the open one it keeps showing (and says why it has nothing).
 */
export function setEmbedRowEnabled(row: EmbedRow, enabled: boolean): void {
  const b = strip?.querySelector<HTMLButtonElement>(
    `.dmna-row-tab[data-row="${row}"]`,
  );
  if (b) {
    b.disabled = !enabled;
  }
}

/**
 * Shrinks the row names when they don't fit beside the `Box | Text`
 * switch: their width depends on the page's font (Danbooru's is wider
 * on desktop than a phone's). Reads layout, so call it with the
 * popover shown; it measures each tab once.
 */
export function fitEmbedTabs(): void {
  if (!header || !strip) {
    return;
  }
  if (!fitted.has(tab)) {
    for (const size of ROW_FONT_SIZES) {
      strip.style.setProperty(`--dmna-row-font-${tab}`, `${size}px`);
      if (strip.scrollWidth <= strip.clientWidth) {
        break;
      }
    }
    fitted.add(tab);
  }
  placeThumbs(false);
}

function tabOf(row: EmbedRow): EmbedTab {
  return ROWS.box.some(r => r.row === row) ? 'box' : 'text';
}

function tabButton(
  className: string,
  label: string,
  key: 'tab' | 'row',
  value: string,
  select: () => void,
): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  b.dataset[key] = value;
  b.textContent = label;
  b.setAttribute('role', 'tab');
  // The textarea keeps the focus (and its selection) through a tap on
  // a tab; the popover takes it away where the row has no textarea.
  b.addEventListener('mousedown', e => e.preventDefault());
  b.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    const fromTab = tab;
    const fromRow = openRow[tab];
    sliding = true;
    try {
      select();
    } finally {
      sliding = false;
    }
    if (openRow[tab] !== fromRow || tab !== fromTab) {
      slideRows(fromRow, openRow[tab], tab !== fromTab);
    }
  });
  return b;
}

function thumb(className: string): HTMLElement {
  const t = document.createElement('span');
  t.className = className;
  t.setAttribute('aria-hidden', 'true');
  return t;
}

/** True while a tap's own select runs: its thumbs may slide. */
let sliding = false;

function motionAllowed(): boolean {
  return !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Puts the thumbs under the picked names. They slide there when
 * `animate` (a tap) and the thumb already stood somewhere; the row
 * thumb jumps when the tab changed, since the names under it changed.
 * Reads layout; a hidden popover leaves them unplaced until shown.
 */
function placeThumbs(animate: boolean, tabChanged = false): void {
  if (!header || !tabThumb || !rowThumb) {
    return;
  }
  const tabBtn = header.querySelector<HTMLElement>(
    `.dmna-tab-btn[data-tab="${tab}"]`,
  );
  const rowBtn = header.querySelector<HTMLElement>(
    `.dmna-row-tab[data-row="${openRow[tab]}"]`,
  );
  placeThumb(tabThumb, tabBtn, animate);
  placeThumb(rowThumb, rowBtn, animate && !tabChanged);
  if (tabBtn) {
    tabThumb.dataset.at = tab;
  }
}

function placeThumb(
  t: HTMLElement,
  target: HTMLElement | null,
  animate: boolean,
): void {
  const w = target?.offsetWidth ?? 0;
  if (!target || !w) {
    t.style.opacity = '0';
    delete t.dataset.place;
    return;
  }
  const place = `${target.offsetLeft},${w}`;
  if (t.dataset.place === place) {
    return;
  }
  const instant = !animate || !t.dataset.place;
  if (instant) {
    t.style.transition = 'none';
  }
  t.style.width = `${w}px`;
  t.style.transform = `translateX(${target.offsetLeft}px)`;
  t.style.opacity = '';
  t.dataset.place = place;
  if (instant) {
    void t.offsetWidth;
    t.style.transition = '';
  }
}

const ALL_ROWS: readonly EmbedRow[] = [
  ...ROWS.box.map(r => r.row),
  ...ROWS.text.map(r => r.row),
];
const running = new WeakMap<HTMLElement, Animation>();

function rowElement(row: EmbedRow): HTMLElement | null {
  return row === TEXTAREA_ROW
    ? (root?.querySelector<HTMLElement>('#dmna-popover-input') ?? null)
    : (panes.get(row) ?? null);
}

/**
 * Slides the row that was open out and the new one in, from the side
 * the new one lies on (rows read Box's left to right, then Text's).
 * Both are clipped to their place, so neither slides over the side
 * buttons. On a tab change the row names and the side button that
 * changed come in too.
 */
function slideRows(from: EmbedRow, to: EmbedRow, tabChanged: boolean): void {
  if (!root || !motionAllowed()) {
    return;
  }
  const dir = ALL_ROWS.indexOf(to) > ALL_ROWS.indexOf(from) ? 1 : -1;
  const out = rowElement(from);
  const inn = rowElement(to);
  if (out && out !== inn) {
    slide(out, dir, false);
  }
  if (inn) {
    slide(inn, dir, true);
  }
  if (tabChanged && strip) {
    slide(strip, dir, true);
    const side = root.querySelector<HTMLElement>(
      tab === 'box' ? '#dmna-popover-eye' : '#dmna-popover-style-toggle',
    );
    side?.animate?.([{opacity: 0, offset: 0}], {
      duration: SLIDE_IN_MS,
      easing: 'ease-out',
    });
  }
}

function slide(el: HTMLElement, dir: 1 | -1, entering: boolean): void {
  if (typeof el.animate !== 'function') {
    return;
  }
  stopSlide(el);
  // Shifted right, the part past its place is cut on the right;
  // shifted left, on the left.
  const shift = (entering ? dir : -dir) * SLIDE_PX;
  const clip =
    shift > 0 ? `inset(0 ${SLIDE_PX}px 0 0)` : `inset(0 0 0 ${SLIDE_PX}px)`;
  const away = {transform: `translateX(${shift}px)`, clipPath: clip};
  const home = {transform: 'translateX(0)', clipPath: 'inset(0)'};
  if (!entering) {
    el.classList.add('dmna-leaving');
  }
  const a = entering
    ? el.animate(
        [
          {...away, opacity: 0, offset: 0},
          {...home, offset: 1},
        ],
        {
          duration: SLIDE_IN_MS,
          easing: SLIDE_IN_EASING,
        },
      )
    : el.animate(
        [
          {...home, offset: 0},
          {opacity: 0, offset: 0.6},
          {...away, opacity: 0, offset: 1},
        ],
        {
          duration: SLIDE_OUT_MS,
          easing: 'ease-in',
          fill: 'forwards',
        },
      );
  running.set(el, a);
  // A cancel rejects it; browsers mark that handled, not every DOM.
  a.finished?.catch(() => {});
  // The tag dim lies on the textarea's text: it comes in with it. (It
  // is hidden as soon as the text row is left.)
  const dim =
    entering && el.id === 'dmna-popover-input'
      ? root?.querySelector<HTMLElement>('#dmna-popover-tagdim')
      : null;
  if (dim && typeof dim.animate === 'function') {
    dim
      .animate(
        [
          {...away, opacity: 0, offset: 0},
          {...home, offset: 1},
        ],
        {duration: SLIDE_IN_MS, easing: SLIDE_IN_EASING},
      )
      .finished?.catch(() => {});
  }
  a.onfinish = () => {
    if (running.get(el) === a) {
      stopSlide(el);
    }
  };
}

/** Ends `el`'s slide at once; a row that was leaving is hidden again. */
function stopSlide(el: HTMLElement): void {
  const a = running.get(el);
  running.delete(el);
  el.classList.remove('dmna-leaving');
  a?.cancel();
}

function apply(tabChanged = false): void {
  if (!root || !header) {
    return;
  }
  const row = openRow[tab];
  root.dataset.embedTab = tab;
  root.dataset.embedRow = row;
  for (const b of header.querySelectorAll<HTMLElement>('.dmna-tab-btn')) {
    b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  }
  for (const b of header.querySelectorAll<HTMLElement>('.dmna-row-tab')) {
    b.setAttribute('aria-selected', String(b.dataset.row === row));
  }
  placeThumbs(sliding && motionAllowed(), tabChanged);
}
