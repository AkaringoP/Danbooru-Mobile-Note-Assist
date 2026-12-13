/**
 * Embed view: the Box tab's Presets row (Layer 3 — ui, v6.0, TASK 3.2,
 * D16, D21).
 *
 * Four slots — Recent and three of the user's — drawn as the box they
 * give, then `Save · Reset · Copy · Apply to others`. A look is the
 * background, corners, the text's place in the box, its alignment and
 * font size (`utils/box-look`); rotation and level stay with the note.
 *
 *   - A slot puts its look on the note: one ↶ step, through the
 *     popover's `write`. A slot that would change nothing is marked.
 *   - Recent is the look of the last note committed in this view with
 *     box settings (`rememberRecentLook`); it can't be saved over.
 *   - Save, then a slot: after a prompt, the slot keeps this note's look.
 *   - Reset takes the box part out (alignment and size stay; rotation
 *     and level have their own rows).
 *   - Copy, then another note: this note gets that note's look. The
 *     tap picks instead of selecting (`notes-store.setNotePick`).
 *   - Apply to others: after a prompt naming how many, every note
 *     without a box settings element gets this note's box part. Their
 *     text is left alone. The edits ride on this note's ↶ step
 *     (`others`), so one ↶ takes them all back.
 */

import {NOTE_BODY_MAX_LENGTH, PRESET_DEFAULTS} from '../config';
import {
  PRESET_SLOT_COUNT,
  getRecentLook,
  getSlotLook,
  isDefaultSlot,
  setRecentLook,
  setSlotLook,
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
  PLAIN_BOX,
  applyBoxLook,
  boxPartOf,
  hasBoxPart,
  readBoxLook,
} from '../utils/box-look';
import {cornersPx, drawingRadius} from '../utils/corner-radius';
import {findBoxAttrs, parseBorderRadius} from '../utils/note-box-attrs';
import {serverNoteBodyLength} from '../utils/note-body';
import {getEmbedRow} from './popover-tabs';
import {showToast, showToastWithActions} from './toast';

const MSG_PICK = 'Tap the note to copy its look from';
const MSG_NO_COPY = 'That note looks the same — nothing to copy';
const MSG_TOO_LONG = `⚠️ A note would pass ${NOTE_BODY_MAX_LENGTH} characters — nothing changed`;

/** The slot drawing's size, and the box a stored radius is drawn for (px). */
const THUMB_W = 44;
const THUMB_H = 30;
const NOMINAL = {width: 132, height: 90, fontPx: 14};
const DEFAULT_BACKGROUND = '#ffffee';
/** The drawing's "Aa" at 100%, and its limits (px). */
const AA_PX = 11;
const AA_MIN = 7;
const AA_MAX = 20;

type SlotKey = 'recent' | number;

interface RowElements {
  pane: HTMLElement;
  slots: Map<SlotKey, HTMLButtonElement>;
  save: HTMLButtonElement;
  reset: HTMLButtonElement;
  copy: HTMLButtonElement;
  apply: HTMLButtonElement;
}

type WriteWithOthers = (
  next: string,
  others: ReadonlyMap<NoteId, (text: string) => string>,
) => boolean;

let els: RowElements | null = null;
let writeText: WriteWithOthers | null = null;
let saving = false;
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
  const keys: SlotKey[] = [
    'recent',
    ...Array.from({length: PRESET_SLOT_COUNT}, (_, i) => i),
  ];
  for (const key of keys) {
    const b = button('dmna-preset-slot', () => onSlot(key));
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
    slots.set(key, b);
    slotLine.appendChild(b);
  }
  const actions = document.createElement('div');
  actions.className = 'dmna-preset-actions';
  const save = button('dmna-preset-btn', toggleSave, 'save', 'Save');
  save.title = 'Save this note’s look to a slot';
  const reset = button('dmna-preset-btn', resetBox, 'reset', 'Reset');
  reset.title = 'Take the box settings out';
  const copy = button('dmna-preset-btn', toggleCopy, 'copy', 'Copy');
  copy.title = 'Copy the look of another note';
  const apply = button(
    'dmna-preset-btn',
    askApplyToOthers,
    'apply',
    'Apply to others',
  );
  apply.title = 'Give this box to every note without one';
  for (const b of [save, copy]) {
    b.setAttribute('aria-pressed', 'false');
  }
  actions.append(save, reset, copy, apply);
  pane.append(slotLine, actions);
  els = {pane, slots, save, reset, copy, apply};
  drawSlots();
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
  return key === 'recent' ? getRecentLook() : getSlotLook(key);
}

function slotName(key: SlotKey): string {
  if (key === 'recent') {
    return 'Recent';
  }
  return isDefaultSlot(key) ? PRESET_DEFAULTS[key].name : `Slot ${key + 1}`;
}

/** Draws every slot's look and name. */
function drawSlots(): void {
  if (!els) {
    return;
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
 * note was bound — Save and Copy end, a prompt goes away.
 */
export function refreshPresetsRow(noteChanged: boolean): void {
  if (noteChanged || getEmbedRow() !== 'presets') {
    endModes();
  }
  const active = activeNote();
  if (!els || !active || getEmbedRow() !== 'presets') {
    return;
  }
  const text = active.note.current.text;
  const off = !!active.note.isDeleted;
  els.pane.classList.toggle('is-saving', saving);
  for (const [key, b] of els.slots) {
    const look = slotLook(key);
    const target = saving && key !== 'recent';
    b.classList.toggle('is-target', target);
    b.disabled = off || (saving ? !target : !look);
    b.classList.toggle(
      'is-current',
      !saving && !!look && applyBoxLook(text, look) === text,
    );
  }
  els.save.disabled = off;
  els.copy.disabled = off;
  setPressed(els.save, saving);
  setPressed(els.copy, isPickingNote() && !saving);
  els.reset.disabled = off || applyBoxLook(text, PLAIN_BOX) === text;
  els.apply.disabled =
    off ||
    !hasBoxPart(boxPartOf(readBoxLook(text))) ||
    applyTargets(active.id).length === 0;
}

function setPressed(b: HTMLButtonElement, on: boolean): void {
  b.classList.toggle('is-on', on);
  b.setAttribute('aria-pressed', String(on));
}

/** The popover closed: Save and Copy end, a prompt goes away. */
export function clearPresetModes(): void {
  endModes();
}

/** Ends Save and Copy and takes down a prompt of this row. */
function endModes(): void {
  saving = false;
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
  if (saving) {
    if (key !== 'recent') {
      askSave(key);
    }
    return;
  }
  const look = slotLook(key);
  if (look) {
    writeLook(look);
  }
}

/** Puts `look` on the active note. */
function writeLook(look: BoxLook): void {
  const active = activeNote();
  if (!active || !writeText) {
    return;
  }
  const text = active.note.current.text;
  const next = applyBoxLook(text, look);
  if (next === text || !writeText(next, new Map())) {
    refreshPresetsRow(false);
  }
}

function toggleSave(): void {
  const on = !saving;
  endModes();
  saving = on;
  refreshPresetsRow(false);
}

function askSave(slot: number): void {
  const active = activeNote();
  if (!active) {
    return;
  }
  const id = active.id;
  closePrompt?.();
  closePrompt = showToastWithActions(
    `Replace ${slotName(slot)} with this note’s look?`,
    [
      {
        label: 'Replace',
        primary: true,
        onClick: () => {
          closePrompt = null;
          const note = notes.get(id);
          if (getActiveNoteId() !== id || !note) {
            return;
          }
          setSlotLook(slot, readBoxLook(note.current.text));
          saving = false;
          drawSlots();
          refreshPresetsRow(false);
          showToast(`✓ Saved to ${slotName(slot)}`, 'success');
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

function resetBox(): void {
  endModes();
  writeLook(PLAIN_BOX);
}

function toggleCopy(): void {
  const on = !isPickingNote() || saving;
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
  const count = applyTargets(active.id).length;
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
          applyToOthers(id);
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

function applyToOthers(id: NoteId): void {
  const active = activeNote();
  if (!active || active.id !== id || active.note.isDeleted || !writeText) {
    return;
  }
  const part = boxPartOf(readBoxLook(active.note.current.text));
  if (!hasBoxPart(part)) {
    return;
  }
  // Only a text still without the element: another one is not touched.
  const edit = (t: string) =>
    findBoxAttrs(t) === null ? applyBoxLook(t, part) : t;
  const targets = applyTargets(id);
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
 * The note was committed in the Embed view: with box settings, its
 * look becomes Recent.
 */
export function rememberRecentLook(text: string): void {
  const look = readBoxLook(text);
  if (!hasBoxPart(boxPartOf(look))) {
    return;
  }
  setRecentLook(look);
  drawSlots();
}
