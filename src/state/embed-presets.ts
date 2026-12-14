/**
 * The Presets row's looks (Layer 2 — state, v6.0, D21).
 *
 * Recent (the look of the last box edited or committed in the Embed
 * view) and the looks the user saved, under one `localStorage` key.
 * The three defaults (`PRESET_DEFAULTS`) are fixed and not stored. A
 * stored look goes into note bodies as it is, so every one read back
 * passes `parseBoxLook`; one that doesn't is dropped.
 */

import {EMBED_PRESETS_KEY, PRESET_DEFAULTS, PRESET_SAVED_MAX} from '../config';
import {BoxLook, parseBoxLook, sameBoxLook} from '../utils/box-look';
import {safeGetItem, safeSetItem} from './draft';

interface Stored {
  recent: BoxLook | null;
  saved: BoxLook[];
}

let cache: Stored | null = null;

function parseLooks(list: unknown): BoxLook[] {
  if (!Array.isArray(list)) {
    return [];
  }
  const out: BoxLook[] = [];
  // Stops at the cap: a list of any length costs `PRESET_SAVED_MAX`
  // comparisons an item at most.
  for (const item of list) {
    if (out.length >= PRESET_SAVED_MAX) {
      break;
    }
    const look = item === null ? null : parseBoxLook(item);
    if (look && !out.some(other => sameBoxLook(other, look))) {
      out.push(look);
    }
  }
  return out;
}

function load(): Stored {
  if (cache) {
    return cache;
  }
  const out: Stored = {recent: null, saved: []};
  const raw = safeGetItem(EMBED_PRESETS_KEY);
  if (raw !== null) {
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
    if (typeof parsed === 'object' && parsed !== null) {
      const p = parsed as {recent?: unknown; saved?: unknown; slots?: unknown};
      out.recent = parseBoxLook(p.recent);
      // `slots`: what test builds before the release stored (a save
      // replaced a default there). Looks saved while testing are kept.
      out.saved = parseLooks(p.saved ?? p.slots);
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

/** Returns whether Recent changed. */
export function setRecentLook(look: BoxLook): boolean {
  const stored = load();
  if (stored.recent && sameBoxLook(stored.recent, look)) {
    return false;
  }
  stored.recent = look;
  save();
  return true;
}

/** The look of default `i`, a copy. */
export function getDefaultLook(i: number): BoxLook {
  return {...PRESET_DEFAULTS[i].look};
}

/** The looks the user saved, oldest first. */
export function getSavedLooks(): readonly BoxLook[] {
  return load().saved;
}

export type AddSavedResult =
  | {status: 'added' | 'exists'; index: number}
  | {status: 'full'};

/** Keeps `look` after the others, unless it is there or the list is full. */
export function addSavedLook(look: BoxLook): AddSavedResult {
  const {saved} = load();
  const at = saved.findIndex(other => sameBoxLook(other, look));
  if (at !== -1) {
    return {status: 'exists', index: at};
  }
  if (saved.length >= PRESET_SAVED_MAX) {
    return {status: 'full'};
  }
  saved.push(look);
  save();
  return {status: 'added', index: saved.length - 1};
}

export function removeSavedLook(i: number): void {
  const {saved} = load();
  if (i >= 0 && i < saved.length) {
    saved.splice(i, 1);
    save();
  }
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
