/**
 * Embed view: the Box tab's Order row — the layer list (Layer 3 — ui,
 * v6.0, TASK 3.2 D19).
 *
 * The selected note and the notes it overlaps, the one painted on top
 * first, one 52px row each: a small picture of the box (its color, its
 * corners, its proportions, "Aa" when it has text), the start of its
 * text ("Cover" without) and ▲ ▼. Two rows show whole and the third in
 * part; more scroll inside the pane. A row whose note overlaps another
 * listed one on the same level is marked ⚠: Danbooru doesn't fix which
 * of those is on top. Tapping a row marks its box on the image.
 *
 * ▲ ▼ move a row one step, and a row held and dragged (v6.1, Task
 * 7.4, `ui/order-drag`) goes where it is let go, as that many presses
 * would: `utils/layer-order` works out the levels and the popover's
 * `write` puts them in — the active note's through its
 * textarea, other notes' straight into their texts, all as one ↶ step
 * (which a Cancel also takes back). The Order tab is off while no
 * other note overlaps the selected one.
 */

import {DEFAULT_NOTE_BACKGROUND, NOTE_BODY_MAX_LENGTH} from '../config';
import {NoteId} from '../types';
import {getActiveNoteId, notes} from '../state/notes-store';
import {cornersPx, drawingRadius} from '../utils/corner-radius';
import {
  LayerNote,
  layerList,
  moveLayerTo,
  overlaps,
  unfixedIds,
} from '../utils/layer-order';
import {serverNoteBodyLength} from '../utils/note-body';
import {noteSnippet} from '../utils/note-markup';
import {
  parseBorderRadius,
  patchBoxAttrs,
  readBoxSettings,
} from '../utils/note-box-attrs';
import {readPaintOrder, readRadiusMetrics} from './embed-layer';
import {cancelRowDrag, isRowDragging, listenForRowDrag} from './order-drag';
import {getEmbedRow, setEmbedRowEnabled} from './popover-tabs';
import {showToast} from './toast';

const MSG_NO_LEVELS = '⚠️ Too many layers here — Danbooru has only 6 levels';
const MSG_TOO_LONG = `⚠️ A note would pass ${NOTE_BODY_MAX_LENGTH} characters — order not changed`;

/** The picture's largest size and its shortest side (px). */
const THUMB_W = 34;
const THUMB_H = 26;
const THUMB_MIN = 10;

/** Class of the box whose row is tapped (styled like the chooser's pick). */
const ORDER_PICK_CLASS = 'is-order-pick';

export type WriteBoxEdits = (
  next: string,
  others: ReadonlyMap<NoteId, (text: string) => string>,
) => boolean;

let listElement: HTMLElement | null = null;
let emptyElement: HTMLElement | null = null;
let writeEdits: WriteBoxEdits | null = null;
let pickedId: NoteId | null = null;
/** A refresh came while a row was lifted: the list is redrawn after. */
let refreshAfterDrag = false;

/**
 * Builds the row in `pane`. `write` replaces the active note's text and
 * rewrites the other notes' as one undo step; it returns whether
 * anything changed.
 */
export function createOrderRow(pane: HTMLElement, write: WriteBoxEdits): void {
  writeEdits = write;
  const list = document.createElement('div');
  list.className = 'dmna-order-list';
  list.setAttribute('role', 'list');
  list.setAttribute('aria-label', 'Overlapping notes, top first');
  const empty = document.createElement('div');
  empty.className = 'dmna-order-empty';
  empty.textContent = 'No other note overlaps this one';
  empty.hidden = true;
  pane.append(list, empty);
  listElement = list;
  emptyElement = empty;
  listenForRowDrag(list, {
    rows: () => [...list.querySelectorAll<HTMLElement>('.dmna-order-row')],
    canDrag: () => {
      const id = getActiveNoteId();
      return !!id && !notes.get(id)?.isDeleted;
    },
    drop: (row, _from, to) => move(row.dataset.noteId as NoteId, {to}),
    settled: () => {
      if (refreshAfterDrag) {
        refreshOrderRow(false);
      }
    },
  });
}

/**
 * Turns the Order tab on or off for the active note and, while it is
 * the open row, lists the notes. `noteChanged`: another note was bound.
 */
export function refreshOrderRow(noteChanged: boolean): void {
  if (noteChanged) {
    clearOrderPick();
  }
  // Redrawn under a lifted row, the list would lose it: same note and
  // row, the redraw waits for the drop.
  if (isRowDragging()) {
    if (!noteChanged && getEmbedRow() === 'order') {
      refreshAfterDrag = true;
      return;
    }
    cancelRowDrag();
  }
  refreshAfterDrag = false;
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  if (!listElement || !emptyElement || !id || !note) {
    return;
  }
  if (getEmbedRow() !== 'order') {
    // This runs on every keystroke in the text row: whether the tab
    // is on takes the rectangles alone, no note's text.
    setEmbedRowEnabled('order', !note.isDeleted && overlapsAnother(id));
    clearOrderPick();
    return;
  }
  const layers = layerNotes();
  const list = note.isDeleted ? [] : layerList(layers, id);
  setEmbedRowEnabled('order', list.length > 1);
  emptyElement.hidden = list.length > 1;
  listElement.hidden = list.length <= 1;
  listElement.replaceChildren();
  if (list.length <= 1) {
    return;
  }
  const unfixed = unfixedIds(layers, list);
  list.forEach((rowId, i) => {
    listElement!.appendChild(
      buildRow(rowId, rowId === id, unfixed.has(rowId), i, list.length),
    );
  });
  if (pickedId !== null && !list.includes(pickedId)) {
    clearOrderPick();
  }
}

/** Takes the mark off the box whose row was tapped. */
export function clearOrderPick(): void {
  if (pickedId !== null) {
    notes.get(pickedId)?.domElement?.classList.remove(ORDER_PICK_CLASS);
    pickedId = null;
  }
  listElement
    ?.querySelectorAll('.is-picked')
    .forEach(el => el.classList.remove('is-picked'));
}

/** Whether a live note overlaps note `id` enough to be listed with it. */
function overlapsAnother(id: NoteId): boolean {
  const self = notes.get(id)!.current;
  for (const [otherId, other] of notes) {
    if (otherId !== id && !other.isDeleted && overlaps(other.current, self)) {
      return true;
    }
  }
  return false;
}

/** Every live note as the layer arithmetic sees it. */
function layerNotes(): LayerNote<NoteId>[] {
  const paint = readPaintOrder();
  const out: LayerNote<NoteId>[] = [];
  let unplaced = paint.size;
  for (const [id, note] of notes) {
    if (note.isDeleted) {
      continue;
    }
    const {x, y, w, h, text} = note.current;
    out.push({
      id,
      x,
      y,
      w,
      h,
      level: readBoxSettings(text).level,
      // A note without a box yet goes last, as it would be drawn.
      paint: paint.get(id) ?? unplaced++,
    });
  }
  return out;
}

function buildRow(
  id: NoteId,
  self: boolean,
  unfixed: boolean,
  index: number,
  count: number,
): HTMLElement {
  const note = notes.get(id)!;
  const text = note.current.text;
  const row = document.createElement('div');
  row.className = 'dmna-order-row';
  row.dataset.noteId = id;
  row.setAttribute('role', 'listitem');
  row.classList.toggle('is-self', self);
  row.classList.toggle('is-picked', id === pickedId);
  row.addEventListener('mousedown', e => e.preventDefault());
  row.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    togglePick(id, row);
  });

  row.appendChild(buildThumb(id, text));
  const label = document.createElement('span');
  label.className = 'dmna-order-text';
  if (unfixed) {
    const warn = document.createElement('span');
    warn.className = 'dmna-order-warn';
    warn.textContent = '⚠';
    warn.title =
      'Same level as an overlapping note: Danbooru may draw either on top';
    warn.setAttribute('aria-label', 'Order not fixed');
    label.appendChild(warn);
  }
  label.appendChild(document.createTextNode(noteSnippet(text, 'Cover')));
  row.appendChild(label);

  const off = !!notes.get(getActiveNoteId() ?? id)?.isDeleted;
  row.appendChild(moveButton(id, -1, off || index === 0));
  row.appendChild(moveButton(id, 1, off || index === count - 1));
  return row;
}

/** The box in small: proportions, color, corners, "Aa" over text. */
function buildThumb(id: NoteId, text: string): HTMLElement {
  const note = notes.get(id)!;
  const slot = document.createElement('span');
  slot.className = 'dmna-order-slot';
  slot.setAttribute('aria-hidden', 'true');
  const thumb = document.createElement('span');
  thumb.className = 'dmna-order-thumb';
  slot.appendChild(thumb);
  const aspect = note.current.w / note.current.h;
  const w =
    aspect >= THUMB_W / THUMB_H
      ? THUMB_W
      : Math.max(THUMB_MIN, THUMB_H * aspect);
  const h =
    aspect >= THUMB_W / THUMB_H
      ? Math.max(THUMB_MIN, THUMB_W / aspect)
      : THUMB_H;
  thumb.style.width = `${w}px`;
  thumb.style.height = `${h}px`;
  const settings = readBoxSettings(text);
  // setProperty takes one value: a stray one is dropped, never parsed
  // as more declarations.
  thumb.style.setProperty(
    'background-color',
    settings.values['background-color'] ?? DEFAULT_NOTE_BACKGROUND,
  );
  const declared = settings.values['border-radius'];
  const radii = declared ? parseBorderRadius(declared) : null;
  const m = radii ? readRadiusMetrics(id) : null;
  if (radii && m) {
    thumb.style.setProperty(
      'border-radius',
      drawingRadius(cornersPx(radii, m), m, w, h),
    );
  }
  if (noteSnippet(text, '')) {
    const aa = document.createElement('span');
    aa.className = 'dmna-order-aa';
    aa.textContent = 'Aa';
    thumb.appendChild(aa);
  }
  return slot;
}

function moveButton(id: NoteId, step: -1 | 1, disabled: boolean): HTMLElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'dmna-order-move';
  b.dataset.step = String(step);
  b.textContent = step < 0 ? '▲' : '▼';
  b.setAttribute('aria-label', step < 0 ? 'Move up' : 'Move down');
  b.disabled = disabled;
  b.addEventListener('mousedown', e => e.preventDefault());
  b.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    move(id, {step});
  });
  return b;
}

/** Moves the row of `id` one `step`, or `to` a place in the list. */
function move(id: NoteId, where: {step: -1 | 1} | {to: number}): void {
  const activeId = getActiveNoteId();
  const active = activeId ? notes.get(activeId) : undefined;
  if (!activeId || !active || active.isDeleted || !writeEdits) {
    return;
  }
  const layers = layerNotes();
  const to =
    'to' in where
      ? where.to
      : layerList(layers, activeId).indexOf(id) + where.step;
  const levels = moveLayerTo(layers, activeId, id, to);
  if (!levels) {
    showToast(MSG_NO_LEVELS, 'warning');
    return;
  }
  const others = new Map<NoteId, (text: string) => string>();
  for (const [other, level] of levels) {
    if (other === activeId) {
      continue;
    }
    const edit = (text: string) => patchBoxAttrs(text, {level});
    if (
      serverNoteBodyLength(edit(notes.get(other)!.current.text)) >
      NOTE_BODY_MAX_LENGTH
    ) {
      showToast(MSG_TOO_LONG, 'warning');
      return;
    }
    others.set(other, edit);
  }
  const own = levels.get(activeId);
  const text = active.current.text;
  writeEdits(
    own === undefined ? text : patchBoxAttrs(text, {level: own}),
    others,
  );
  keepRowInView(id);
}

/** Scrolls the list so the row of `id` shows, without moving the page. */
function keepRowInView(id: NoteId): void {
  const row = listElement?.querySelector<HTMLElement>(
    `.dmna-order-row[data-note-id="${id}"]`,
  );
  if (!listElement || !row) {
    return;
  }
  // The list is the rows' offset parent (position: relative).
  const top = row.offsetTop;
  if (top < listElement.scrollTop) {
    listElement.scrollTop = top;
  } else if (
    top + row.offsetHeight >
    listElement.scrollTop + listElement.clientHeight
  ) {
    listElement.scrollTop = top + row.offsetHeight - listElement.clientHeight;
  }
}

function togglePick(id: NoteId, row: HTMLElement): void {
  const again = pickedId === id;
  clearOrderPick();
  if (!again) {
    pickedId = id;
    notes.get(id)?.domElement?.classList.add(ORDER_PICK_CLASS);
    row.classList.add('is-picked');
  }
}
