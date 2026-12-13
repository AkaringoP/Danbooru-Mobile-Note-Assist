/**
 * The Order row's arithmetic (Layer 1 — utils, v6.0, TASK 3.2 D19).
 *
 * A note paints over another when its level is higher, or on the same
 * level when it comes later in the page (`paint`). Danbooru fixes only
 * the first: the page order of notes on one level is whatever the
 * database returns, so two overlapping notes on one level have no
 * fixed order there.
 *
 * Moving a row one step re-levels the notes so the list reads in the
 * new order: the moved note alone if it can be, else by raising the
 * notes that must stay above others. Every order the levels fixed
 * before — in the whole group of notes linked by overlaps, listed or
 * not — stays as it was. Levels run 0–5, so some orders can't be made.
 */

import {LAYER_OVERLAP_MIN_SHARE} from '../config';
import {MAX_BOX_LEVEL} from './note-box-attrs';

export interface LayerNote<T extends string = string> {
  id: T;
  /** The note's rectangle (image px). */
  x: number;
  y: number;
  w: number;
  h: number;
  level: number;
  /** Its place in the page's paint order (later paints on top). */
  paint: number;
}

/** Whether two notes overlap enough to be ordered (see config). */
export function overlaps(a: LayerNote, b: LayerNote): boolean {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) {
    return false;
  }
  const smaller = Math.min(a.w * a.h, b.w * b.h);
  return smaller > 0 && (w * h) / smaller >= LAYER_OVERLAP_MIN_SHARE;
}

/** Whether `a` paints over `b`. */
export function paintsOver(a: LayerNote, b: LayerNote): boolean {
  return a.level > b.level || (a.level === b.level && a.paint > b.paint);
}

/**
 * Note `id` and the notes it overlaps, the one painted on top first;
 * empty without note `id`.
 */
export function layerList<T extends string>(
  all: readonly LayerNote<T>[],
  id: T,
): T[] {
  const self = all.find(n => n.id === id);
  if (!self) {
    return [];
  }
  const listed = all.filter(n => n === self || overlaps(n, self));
  listed.sort((a, b) => (paintsOver(a, b) ? -1 : paintsOver(b, a) ? 1 : 0));
  return listed.map(n => n.id);
}

/** The listed notes that overlap another listed one on the same level. */
export function unfixedIds<T extends string>(
  all: readonly LayerNote<T>[],
  list: readonly T[],
): Set<T> {
  const listed = list.map(id => all.find(n => n.id === id)!);
  const out = new Set<T>();
  for (const a of listed) {
    for (const b of listed) {
      if (a !== b && a.level === b.level && overlaps(a, b)) {
        out.add(a.id);
      }
    }
  }
  return out;
}

/** `hi` must end up above `lo`: one level higher, or as high if `!strict`. */
interface Rule<T> {
  hi: T;
  lo: T;
  strict: boolean;
}

/**
 * The levels that move `id` one row up (`-1`) or down (`1`) in `list`
 * (as `layerList` gave it): only the notes whose level changes. `null`
 * when it can't be done with levels 0–5.
 */
export function moveLayer<T extends string>(
  all: readonly LayerNote<T>[],
  list: readonly T[],
  id: T,
  step: -1 | 1,
): Map<T, number> | null {
  const i = list.indexOf(id);
  const j = i + step;
  if (i < 0 || j < 0 || j >= list.length) {
    return null;
  }
  const byId = new Map(all.map(n => [n.id, n]));
  const order = [...list];
  [order[i], order[j]] = [order[j], order[i]];
  const upper = order[Math.min(i, j)];
  const lower = order[Math.max(i, j)];
  const swapped = (a: T, b: T) =>
    (a === upper && b === lower) || (a === lower && b === upper);

  const rules: Rule<T>[] = [{hi: upper, lo: lower, strict: true}];
  // The rest of the list keeps its order, ties broken by paint order.
  for (let a = 0; a < order.length; a++) {
    for (let b = a + 1; b < order.length; b++) {
      if (!swapped(order[a], order[b])) {
        const hi = byId.get(order[a])!;
        const lo = byId.get(order[b])!;
        rules.push({hi: hi.id, lo: lo.id, strict: hi.paint < lo.paint});
      }
    }
  }
  // Orders the levels fixed in the whole group stay.
  const group = overlapGroup(all, byId.get(id)!);
  for (const a of group) {
    for (const b of group) {
      if (a.level > b.level && overlaps(a, b) && !swapped(a.id, b.id)) {
        rules.push({hi: a.id, lo: b.id, strict: true});
      }
    }
  }

  const levels = new Map(all.map(n => [n.id, n.level]));
  const need = (r: Rule<T>, l: Map<T, number>) =>
    l.get(r.lo)! + (r.strict ? 1 : 0);
  const holds = (l: Map<T, number>) =>
    rules.every(r => l.get(r.hi)! >= need(r, l));
  const changes = (l: Map<T, number>) =>
    new Map([...l].filter(([k, v]) => byId.get(k)!.level !== v));

  // The moved note alone, as near its level as can be.
  const own = byId.get(id)!.level;
  const tries = [...Array(MAX_BOX_LEVEL + 1).keys()]
    .filter(c => c !== own)
    .sort(
      (a, b) =>
        Math.abs(a - own) - Math.abs(b - own) || (step < 0 ? b - a : a - b),
    );
  for (const c of tries) {
    const l = new Map(levels).set(id, c);
    if (holds(l)) {
      return changes(l);
    }
  }

  // Else raise whatever must be higher until every rule holds.
  const l = new Map(levels);
  for (let changed = true; changed; ) {
    changed = false;
    for (const r of rules) {
      const n = need(r, l);
      if (l.get(r.hi)! < n) {
        if (n > MAX_BOX_LEVEL) {
          return null;
        }
        l.set(r.hi, n);
        changed = true;
      }
    }
  }
  return changes(l);
}

/** The notes linked to `start` by a chain of overlaps, itself included. */
function overlapGroup<T extends string>(
  all: readonly LayerNote<T>[],
  start: LayerNote<T>,
): LayerNote<T>[] {
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const a = queue.pop()!;
    for (const b of all) {
      if (!seen.has(b) && overlaps(a, b)) {
        seen.add(b);
        queue.push(b);
      }
    }
  }
  return [...seen];
}
