/**
 * The Presets row's looks (Layer 2 — state, v6.0, D21).
 *
 * Recent (the look of the last note committed in the Embed view with
 * box settings) and three slots, under one `localStorage` key. A
 * stored look goes into note bodies as it is, so every one read back
 * passes `parseBoxLook`; a slot that doesn't falls back to its default
 * and a Recent that doesn't is empty.
 */

import {EMBED_PRESETS_KEY, PRESET_DEFAULTS} from '../config';
import {BoxLook, parseBoxLook} from '../utils/box-look';
import {safeGetItem, safeSetItem} from './draft';

export const PRESET_SLOT_COUNT = PRESET_DEFAULTS.length;

interface Stored {
  recent: BoxLook | null;
  /** `null`: the slot's default. */
  slots: (BoxLook | null)[];
}

let cache: Stored | null = null;

function load(): Stored {
  if (cache) {
    return cache;
  }
  const out: Stored = {
    recent: null,
    slots: PRESET_DEFAULTS.map(() => null),
  };
  const raw = safeGetItem(EMBED_PRESETS_KEY);
  if (raw !== null) {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
    if (typeof parsed === 'object' && parsed !== null) {
      const p = parsed as {recent?: unknown; slots?: unknown};
      out.recent = parseBoxLook(p.recent);
      if (Array.isArray(p.slots)) {
        for (let i = 0; i < PRESET_SLOT_COUNT; i++) {
          out.slots[i] = p.slots[i] === null ? null : parseBoxLook(p.slots[i]);
        }
      }
    }
  }
  cache = out;
  return out;
}

function save(): void {
  if (cache) {
    safeSetItem(EMBED_PRESETS_KEY, JSON.stringify(cache));
  }
}

export function getRecentLook(): BoxLook | null {
  return load().recent;
}

export function setRecentLook(look: BoxLook): void {
  load().recent = look;
  save();
}

/** The look in slot `i` (its default until the user saves one). */
export function getSlotLook(i: number): BoxLook {
  return load().slots[i] ?? {...PRESET_DEFAULTS[i].look};
}

/** Whether slot `i` still holds its default. */
export function isDefaultSlot(i: number): boolean {
  return load().slots[i] === null;
}

export function setSlotLook(i: number, look: BoxLook): void {
  if (i < 0 || i >= PRESET_SLOT_COUNT) {
    return;
  }
  load().slots[i] = look;
  save();
}

/**
 * The corners a new cover takes: the last radius a Box-tab edit wrote
 * (`null` for square). Kept for this page only, not stored (D6).
 */
let coverRadius: string | null = null;

export function getCoverRadius(): string | null {
  return coverRadius;
}

export function setCoverRadius(radius: string | null): void {
  coverRadius = radius;
}

/** Forgets what was read, so the next call reads storage again. */
export function resetPresetCacheForTest(): void {
  cache = null;
  coverRadius = null;
}
