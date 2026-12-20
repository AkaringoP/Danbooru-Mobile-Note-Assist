/**
 * Embed view: the Box tab's Presets row (Layer 3 — ui, v6.0, TASK 3.2,
 * D16, D21).
 *
 * A line of slots — Recent, three fixed defaults, then the looks the
 * user saved — drawn as the box they give, then `Save · Clear · Copy ·
 * Apply to others`. Past four slots the line scrolls sideways. A look
 * is the background, corners, the text's place in the box, its
 * alignment and font size (`utils/box-look`); rotation and level stay
 * with the note.
 *
 *   - A slot puts its look on the note: one ↶ step, through the
 *     popover's `write`. A slot that would change nothing is marked.
 *   - Recent is the look of the last box edited or committed in this
 *     view with box settings (`rememberRecentLook`).
 *   - Save keeps this note's look as a new slot after the others
 *     (`PRESET_SAVED_MAX` at most). Holding a saved slot, or its
 *     context menu, asks to delete it. The defaults can't be changed.
 *   - Clear takes the box part out (alignment and size stay; rotation
 *     and level have their own rows).
 *   - Copy, then another note: this note gets that note's look. The
 *     tap picks instead of selecting (`notes-store.setNotePick`).
 *   - Apply to others: after a prompt naming how many, every note
 *     without a box settings element gets this note's box part. Their
 *     text is left alone. The edits ride on this note's ↶ step
 *     (`others`), so one ↶ takes them all back.
 */

import {
  NOTE_BODY_MAX_LENGTH,
  PRESET_DEFAULTS,
  PRESET_SAVED_MAX,
} from '../config';
import {
  addSavedLook,
  getDefaultLook,
  getRecentLook,
  getSavedLooks,
  removeSavedLook,
  setRecentLook,
} from '../state/embed-presets';
import {
  getActiveNoteId,
  isPickingNote,
  notes,
  setNotePick,
} from '../state/notes-store';
import {NoteId} from '../types';
import {
  BoxLook,
  clearBoxLook,
  applyBoxLook,
  boxPartOf,
  hasBoxPart,
  othersPartOf,
  readBoxLook,
} from '../utils/box-look';
import {cornersPx, drawingRadius} from '../utils/corner-radius';
import {
  findBoxAttrs,
  gradientImage,
  parseBorderRadius,
} from '../utils/note-box-attrs';
import {serverNoteBodyLength} from '../utils/note-body';
import {listenForStripScroll} from '../utils/strip-scroll';
import {getEmbedRow} from './popover-tabs';
import {showToast, showToastWithActions} from './toast';

const MSG_PICK = 'Tap the note to copy its look from';
const MSG_NO_COPY = 'That note looks the same — nothing to copy';
const MSG_TOO_LONG = `⚠️ A note would pass ${NOTE_BODY_MAX_LENGTH} characters — nothing changed`;
const MSG_SAVED_FULL = `⚠️ ${PRESET_SAVED_MAX} looks saved — hold one to delete it`;
/** How long a saved slot is held before it asks to be deleted. */
const HOLD_MS = 550;
/** A press that moves this far is a scroll, not a hold (px). */
const HOLD_SLOP = 8;

/** The slot drawing's size, and the box a stored radius is drawn for (px). */
const THUMB_W = 44;
const THUMB_H = 30;
const NOMINAL = {width: 132, height: 90, fontPx: 14};
const DEFAULT_BACKGROUND = '#ffffee';
/** The drawing's "Aa" at 100%, and its limits (px). */
const AA_PX = 11;
const AA_MIN = 7;
const AA_MAX = 20;

/** Recent, a default by its index, or a saved look as `s<index>`. */
type SlotKey = 'recent' | number | `s${number}`;

interface RowElements {
  pane: HTMLElement;
  slotLine: HTMLElement;
  slots: Map<SlotKey, HTMLButtonElement>;
  save: HTMLButtonElement;
  clear: HTMLButtonElement;
  copy: HTMLButtonElement;
  apply: HTMLButtonElement;
}

type WriteWithOthers = (
  next: string,
  others: ReadonlyMap<NoteId, (text: string) => string>,
) => boolean;

let els: RowElements | null = null;
let writeText: WriteWithOthers | null = null;
/** The slot whose hold just asked to delete it: its click does nothing. */
let heldSlot: SlotKey | null = null;
let holdTimer: ReturnType<typeof setTimeout> | null = null;
/** Takes down a prompt this row put up, if it is still up. */
let closePrompt: (() => void) | null = null;

/**
 * Builds the row in `pane`. `write` replaces the active note's text
 * (and other notes' texts) as one undo step and returns whether it did.
 */
export function createPresetsRow(
  pane: HTMLElement,
  write: WriteWithOthers,
): void {
  writeText = write;
  const slotLine = document.createElement('div');
  slotLine.className = 'dmna-preset-slots';
  const slots = new Map<SlotKey, HTMLButtonElement>();
  const actions = document.createElement('div');
  actions.className = 'dmna-preset-actions';
  const save = button('dmna-preset-btn', saveLook, 'save', 'Save');
  save.title = 'Save this note’s look as a new slot';
  const clear = button('dmna-preset-btn', clearBox, 'clear', 'Clear');
  clear.title = 'Take the box settings out';
  const copy = button('dmna-preset-btn', toggleCopy, 'copy', 'Copy');
  copy.title = 'Copy the look of another note';
  const apply = button(
    'dmna-preset-btn',
    askApplyToOthers,
    'apply',
    'Apply to others',
  );
  apply.title = 'Give this box to every note without one';
  copy.setAttribute('aria-pressed', 'false');
  actions.append(save, clear, copy, apply);
  // A mouse drag that scrolls the line is no hold on the slot it began on.
  listenForStripScroll(slotLine, cancelHold);
  pane.append(slotLine, actions);
  els = {pane, slotLine, slots, save, clear, copy, apply};
  drawSlots();
}

function slotKeys(): SlotKey[] {
  return [
    'recent',
    ...PRESET_DEFAULTS.map((_, i) => i),
    ...getSavedLooks().map((_, i): SlotKey => `s${i}`),
  ];
}

function savedIndex(key: SlotKey): number | null {
  return typeof key === 'string' && key !== 'recent'
    ? Number(key.slice(1))
    : null;
}

function slotButton(key: SlotKey): HTMLButtonElement {
  const b = button('dmna-preset-slot', () => {
    if (heldSlot === key) {
      heldSlot = null;
      return;
    }
    onSlot(key);
  });
  b.dataset.slot = String(key);
  const thumb = document.createElement('span');
  thumb.className = 'dmna-preset-thumb';
  thumb.setAttribute('aria-hidden', 'true');
  const aa = document.createElement('span');
  aa.className = 'dmna-preset-aa';
  aa.textContent = 'Aa';
  thumb.appendChild(aa);
  const name = document.createElement('span');
  name.className = 'dmna-preset-name';
  b.append(thumb, name);
  if (savedIndex(key) !== null) {
    listenForHold(b, key);
  }
  return b;
}

function cancelHold(): void {
  if (holdTimer !== null) {
    clearTimeout(holdTimer);
    holdTimer = null;
  }
}

/**
 * A saved slot held in place asks to delete it; so does its context
 * menu, which a long press also opens on a phone. The click that ends
 * the press is not a tap on the slot (`heldSlot`: that one click, or
 * until the next press or the prompt's answer). A press that moves is
 * the line being scrolled.
 */
function listenForHold(b: HTMLButtonElement, key: SlotKey): void {
  let from: {x: number; y: number} | null = null;
  const fire = () => {
    cancelHold();
    from = null;
    if (!b.disabled) {
      heldSlot = key;
      askDelete(key);
    }
  };
  b.addEventListener('pointerdown', e => {
    cancelHold();
    heldSlot = null;
    from = {x: e.clientX, y: e.clientY};
    holdTimer = setTimeout(fire, HOLD_MS);
  });
  b.addEventListener('pointermove', e => {
    if (
      from &&
      Math.hypot(e.clientX - from.x, e.clientY - from.y) > HOLD_SLOP
    ) {
      cancelHold();
      from = null;
    }
  });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) {
    b.addEventListener(type, () => {
      cancelHold();
      from = null;
    });
  }
  b.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (heldSlot !== key) {
      fire();
    }
  });
}

function button(
  className: string,
  onClick: () => void,
  action?: string,
  label?: string,
): HTMLButtonElement {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = className;
  if (action) {
    b.dataset.action = action;
  }
  if (label) {
    b.textContent = label;
  }
  b.addEventListener('mousedown', e => e.preventDefault());
  b.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    onClick();
  });
  return b;
}

function slotLook(key: SlotKey): BoxLook | null {
  if (key === 'recent') {
    return getRecentLook();
  }
  if (typeof key === 'number') {
    return getDefaultLook(key);
  }
  return getSavedLooks()[Number(key.slice(1))] ?? null;
}

function slotName(key: SlotKey): string {
  if (key === 'recent') {
    return 'Recent';
  }
  return typeof key === 'number'
    ? PRESET_DEFAULTS[key].name
    : `Look ${Number(key.slice(1)) + 1}`;
}

/**
 * Draws every slot's look and name, adding and taking away buttons as
 * the saved looks come and go. A button that stays keeps its state.
 */
function drawSlots(): void {
  if (!els) {
    return;
  }
  const keys = slotKeys();
  for (const [key, b] of els.slots) {
    if (!keys.includes(key)) {
      b.remove();
      els.slots.delete(key);
    }
  }
  for (const key of keys) {
    if (!els.slots.has(key)) {
      const b = slotButton(key);
      els.slots.set(key, b);
      els.slotLine.appendChild(b);
    }
  }
  for (const [key, b] of els.slots) {
    const look = slotLook(key);
    const name = slotName(key);
    b.querySelector('.dmna-preset-name')!.textContent = name;
    b.setAttribute(
      'aria-label',
      key === 'recent' && !look ? 'Recent (none yet)' : `${name} look`,
    );
    drawThumb(b.querySelector<HTMLElement>('.dmna-preset-thumb')!, look);
  }
}

/**
 * The look in small. Values go in through `setProperty` only, from a
 * look `parseBoxLook` or `readBoxLook` produced.
 */
function drawThumb(thumb: HTMLElement, look: BoxLook | null): void {
  thumb.classList.toggle('is-empty', !look);
  thumb.style.removeProperty('background-color');
  thumb.style.removeProperty('background-image');
  thumb.style.removeProperty('border-radius');
  thumb.style.removeProperty('justify-content');
  thumb.style.removeProperty('align-items');
  const aa = thumb.querySelector<HTMLElement>('.dmna-preset-aa')!;
  aa.style.removeProperty('font-size');
  if (!look) {
    return;
  }
  thumb.style.setProperty(
    'background-color',
    look.backgroundColor ?? DEFAULT_BACKGROUND,
  );
  if (look.gradient && look.backgroundColor) {
    thumb.style.setProperty(
      'background-image',
      gradientImage({
        from: look.backgroundColor,
        to: look.gradient.to,
        toward: look.gradient.toward,
      }),
    );
  }
  const radii = look.borderRadius ? parseBorderRadius(look.borderRadius) : null;
  if (radii) {
    thumb.style.setProperty(
      'border-radius',
      drawingRadius(cornersPx(radii, NOMINAL), NOMINAL, THUMB_W, THUMB_H),
    );
  }
  const place = ['flex-start', 'center', 'flex-end'];
  if (look.position) {
    thumb.style.setProperty('justify-content', place[look.position.h]);
    thumb.style.setProperty('align-items', place[look.position.v]);
  }
  if (look.fontSize !== undefined) {
    const px = Math.max(
      AA_MIN,
      Math.min(AA_MAX, (AA_PX * look.fontSize) / 100),
    );
    aa.style.setProperty('font-size', `${Math.round(px * 10) / 10}px`);
  }
}

function activeNote() {
  const id = getActiveNoteId();
  const note = id ? notes.get(id) : undefined;
  return id && note ? {id, note} : null;
}

/**
 * Shows the row's state for the active note. `noteChanged`: another
 * note was bound — Copy ends, a prompt goes away.
 */
export function refreshPresetsRow(noteChanged: boolean): void {
  if (noteChanged || getEmbedRow() !== 'presets') {
    endModes();
  }
  if (noteChanged) {
    drawSlots();
  }
  const active = activeNote();
  if (!els || !active || getEmbedRow() !== 'presets') {
    return;
  }
  const text = active.note.current.text;
  const off = !!active.note.isDeleted;
  const own = readBoxLook(text);
  const boxed = hasBoxPart(boxPartOf(own));
  for (const [key, b] of els.slots) {
    const look = slotLook(key);
    b.disabled = off || !look;
    b.classList.toggle(
      'is-current',
      !!look && applyBoxLook(text, look) === text,
    );
  }
  els.save.disabled = off || !boxed;
  els.copy.disabled = off;
  setPressed(els.copy, isPickingNote());
  els.clear.disabled = off || clearBoxLook(text) === text;
  els.apply.disabled =
    off ||
    !hasBoxPart(othersPartOf(own)) ||
    applyTargets(active.id).length === 0;
}

function setPressed(b: HTMLButtonElement, on: boolean): void {
  b.classList.toggle('is-on', on);
  b.setAttribute('aria-pressed', String(on));
}

/** The popover closed: Copy ends, a prompt goes away. */
export function clearPresetModes(): void {
  endModes();
}

/** Ends Copy and a hold, and takes down a prompt of this row. */
function endModes(): void {
  cancelHold();
  heldSlot = null;
  if (isPickingNote()) {
    setNotePick(null);
  }
  closePrompt?.();
  closePrompt = null;
}

/** The notes `Apply to others` would change. */
function applyTargets(activeId: NoteId): NoteId[] {
  const out: NoteId[] = [];
  for (const [id, note] of notes) {
    if (
      id !== activeId &&
      !note.isDeleted &&
      findBoxAttrs(note.current.text) === null
    ) {
      out.push(id);
    }
  }
  return out;
}

function onSlot(key: SlotKey): void {
  const active = activeNote();
  if (!active || active.note.isDeleted) {
    return;
  }
  const look = slotLook(key);
  if (look) {
    writeLook(look);
  }
}

/** Puts `look` on the active note. */
function writeLook(look: BoxLook): void {
  writeNext(text => applyBoxLook(text, look));
}

function writeNext(edit: (text: string) => string): void {
  const active = activeNote();
  if (!active || !writeText) {
    return;
  }
  const text = active.note.current.text;
  const next = edit(text);
  if (next === text || !writeText(next, new Map())) {
    refreshPresetsRow(false);
  }
}

/** Keeps the active note's look as a new slot and brings it into view. */
function saveLook(): void {
  endModes();
  const active = activeNote();
  if (!active || active.note.isDeleted) {
    return;
  }
  const look = readBoxLook(active.note.current.text);
  if (!hasBoxPart(boxPartOf(look))) {
    return;
  }
  const result = addSavedLook(look);
  if (result.status === 'full') {
    showToast(MSG_SAVED_FULL, 'warning');
    return;
  }
  const key: SlotKey = `s${result.index}`;
  drawSlots();
  refreshPresetsRow(false);
  els?.slots.get(key)?.scrollIntoView?.({block: 'nearest', inline: 'nearest'});
  if (result.status === 'exists') {
    showToast(`Already saved as ${slotName(key)}`, 'info');
  } else {
    showToast(`✓ Saved as ${slotName(key)} — hold it to delete`, 'success');
  }
}

function askDelete(key: SlotKey): void {
  const index = savedIndex(key);
  const look = slotLook(key);
  if (index === null || !look) {
    return;
  }
  const name = slotName(key);
  closePrompt?.();
  closePrompt = showToastWithActions(`Delete ${name}?`, [
    {
      label: 'Delete',
      primary: true,
      onClick: () => {
        closePrompt = null;
        heldSlot = null;
        // Still the look the prompt was about, not one that moved up.
        const now = getSavedLooks()[index];
        if (now !== look) {
          return;
        }
        removeSavedLook(index);
        drawSlots();
        refreshPresetsRow(false);
        showToast(`✓ ${name} deleted`, 'success');
      },
    },
    {
      label: 'Cancel',
      onClick: () => {
        closePrompt = null;
        heldSlot = null;
      },
    },
  ]);
}

function clearBox(): void {
  endModes();
  writeNext(clearBoxLook);
}

function toggleCopy(): void {
  const on = !isPickingNote();
  endModes();
  const active = activeNote();
  if (on && active) {
    const from = active.id;
    setNotePick(id => copyFrom(from, id));
    showToast(MSG_PICK, 'info');
  }
  refreshPresetsRow(false);
}

function copyFrom(into: NoteId, source: NoteId): void {
  const sourceNote = notes.get(source);
  const active = activeNote();
  if (!sourceNote || !active || active.id !== into) {
    return;
  }
  const text = active.note.current.text;
  if (applyBoxLook(text, readBoxLook(sourceNote.current.text)) === text) {
    showToast(MSG_NO_COPY, 'info');
    refreshPresetsRow(false);
    return;
  }
  writeLook(readBoxLook(sourceNote.current.text));
}

function askApplyToOthers(): void {
  endModes();
  const active = activeNote();
  if (!active) {
    return;
  }
  const counted = applyTargets(active.id);
  const count = counted.length;
  if (count === 0) {
    refreshPresetsRow(false);
    return;
  }
  const id = active.id;
  closePrompt = showToastWithActions(
    `Add this box to ${count} ${count === 1 ? 'note' : 'notes'} without one?`,
    [
      {
        label: 'Apply',
        primary: true,
        onClick: () => {
          closePrompt = null;
          applyToOthers(id, counted);
        },
      },
      {
        label: 'Cancel',
        onClick: () => {
          closePrompt = null;
        },
      },
    ],
  );
}

/**
 * `counted`: the notes the prompt named. A note added since (a draft
 * restored under the prompt) was not in its count and is left alone.
 */
function applyToOthers(id: NoteId, counted: readonly NoteId[]): void {
  const active = activeNote();
  if (!active || active.id !== id || active.note.isDeleted || !writeText) {
    return;
  }
  const part = othersPartOf(readBoxLook(active.note.current.text));
  if (!hasBoxPart(part)) {
    return;
  }
  // Only a text still without the element: another one is not touched.
  const edit = (t: string) =>
    findBoxAttrs(t) === null ? applyBoxLook(t, part) : t;
  const asked = new Set(counted);
  const targets = applyTargets(id).filter(target => asked.has(target));
  const others = new Map<NoteId, (t: string) => string>();
  for (const target of targets) {
    if (
      serverNoteBodyLength(edit(notes.get(target)!.current.text)) >
      NOTE_BODY_MAX_LENGTH
    ) {
      showToast(MSG_TOO_LONG, 'warning');
      return;
    }
    others.set(target, edit);
  }
  if (others.size && writeText(active.note.current.text, others)) {
    const n = others.size;
    showToast(
      `✓ Added to ${n} ${n === 1 ? 'note' : 'notes'} — ↶ takes it back`,
      'success',
    );
  }
  refreshPresetsRow(false);
}

/**
 * A box was edited or the note committed in the Embed view: with box
 * settings, its look becomes Recent.
 */
export function rememberRecentLook(text: string): void {
  const look = readBoxLook(text);
  if (!hasBoxPart(boxPartOf(look))) {
    return;
  }
  if (setRecentLook(look)) {
    drawSlots();
    refreshPresetsRow(false);
  }
}
