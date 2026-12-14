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
 */

export type EmbedTab = 'box' | 'text';
export type BoxRow = 'color' | 'corners' | 'rotate' | 'order' | 'presets';
export type TextRow = 'text' | 'size' | 'mirror' | 'shadow';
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
    {row: 'text', label: 'Text'},
    {row: 'size', label: 'Size & align'},
    {row: 'mirror', label: 'Mirror'},
    {row: 'shadow', label: 'Shadow'},
  ],
};

/** The row the textarea is: it has no pane of its own. */
export const TEXTAREA_ROW: TextRow = 'text';

/** Row-name font sizes tried, largest first, until the header fits. */
const ROW_FONT_SIZES = [12, 11.5, 11, 10.5, 10, 9.5, 9];

let tab: EmbedTab = 'box';
const openRow: {box: BoxRow; text: TextRow} = {box: 'color', text: 'text'};

let root: HTMLElement | null = null;
let header: HTMLElement | null = null;
let strip: HTMLElement | null = null;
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
  apply();
  onChange?.();
}

/** Opens `row`, switching to its tab. */
export function selectEmbedRow(row: EmbedRow): void {
  const of = tabOf(row);
  if (of === tab && openRow[of] === row) {
    return;
  }
  tab = of;
  if (of === 'box') {
    openRow.box = row as BoxRow;
  } else {
    openRow.text = row as TextRow;
  }
  apply();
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
  if (!header || !strip || fitted.has(tab)) {
    return;
  }
  for (const size of ROW_FONT_SIZES) {
    strip.style.setProperty(`--dmna-row-font-${tab}`, `${size}px`);
    if (strip.scrollWidth <= strip.clientWidth) {
      break;
    }
  }
  fitted.add(tab);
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
    select();
  });
  return b;
}

function apply(): void {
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
}
