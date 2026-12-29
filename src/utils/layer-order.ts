/**
 * The Order row's arithmetic (Layer 1 — utils, v6.0, TASK 3.2 D19).
 *
 * A note paints over another when its level is higher, or on the same
 * level when it comes later in the page (`paint`): the newer note, as
 * Danbooru lists a post's notes by id (since `f8a19309`, 2026-12-27).
 *
 * Moving a row re-levels the notes so the list reads in the new order,
 * and no other two overlapping notes — in the whole group linked by
 * overlaps, listed or not — change places. Two notes share a level
 * where the page's order already has them right, and every note stays
 * on, or goes back to, the level it has on the server where the order
 * lets it (v6.9.4), so a move sends few notes and one moved back sends
 * none. Levels run 0–5, so some orders can't be made; a move is refused
 * only when no levels at all give it.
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
  /** The level it has on the server (a new note: the one it began with). */
  saved: number;
  /** Its place in the page's paint order (later paints on top). */
  paint: number;
}

/** A note's rectangle (image px). */
export interface LayerRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Whether two notes overlap enough to be ordered (see config). */
export function overlaps(a: LayerRect, b: LayerRect): boolean {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (w <= 0 || h <= 0) {
    return false;
  }
  const smaller = Math.min(a.w * a.h, b.w * b.h);
  return smaller > 0 && (w * h) / smaller >= LAYER_OVERLAP_MIN_SHARE;
}

/** Whether `a` paints over `b`. */
function paintsOver(a: LayerNote, b: LayerNote): boolean {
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

/** `hi` must end up above `lo`: one level higher, or as high if `!strict`. */
interface Rule<T> {
  hi: T;
  lo: T;
  strict: boolean;
}

/** `a` over `b`: on one level that holds by itself when `a` paints later. */
function above<T extends string>(a: LayerNote<T>, b: LayerNote<T>): Rule<T> {
  return {hi: a.id, lo: b.id, strict: a.paint < b.paint};
}

/** The rules, and by note the ones that name it. */
interface Rules<T> {
  all: Rule<T>[];
  of: Map<T, Rule<T>[]>;
}

/**
 * The levels that move `id` to row `to` of `list` (as `layerList` gave
 * it): only the notes whose level changes, empty when it is there.
 * `null` when it can't be done with levels 0–5, or `id` is not listed
 * or `to` is past the list.
 *
 * Of the ways found, the one that leaves the fewest notes off their
 * saved level, then the one that changes the fewest now.
 */
export function moveLayer<T extends string>(
  all: readonly LayerNote<T>[],
  list: readonly T[],
  id: T,
  to: number,
): Map<T, number> | null {
  const from = list.indexOf(id);
  if (from < 0 || to < 0 || to >= list.length) {
    return null;
  }
  if (from === to) {
    return new Map();
  }
  const byId = new Map(all.map(n => [n.id, n]));
  const order = list.map(n => byId.get(n)!);
  order.splice(to, 0, ...order.splice(from, 1));
  const group = overlapGroup(all, byId.get(id)!);
  const rules = orderRules(group, order);
  const now = new Map(group.map(n => [n.id, n.level]));
  const saved = new Map(group.map(n => [n.id, n.saved]));
  const ways = [
    movedAlone(rules, now, id, to < from),
    settleLevels(rules, now, true),
    settleLevels(rules, now, false),
    settleLevels(rules, saved, true),
    settleLevels(rules, saved, false),
  ].filter(l => l !== null);
  if (ways.length === 0) {
    const l = settleBothWays(rules, now);
    if (!l) {
      return null;
    }
    ways.push(l);
  }
  let best = ways[0];
  let least = Infinity;
  for (const l of ways) {
    backToward(saved, rules, l);
    const cost = countOff(l, saved) * (group.length + 1) + countOff(l, now);
    if (cost < least) {
      [best, least] = [l, cost];
    }
  }
  return new Map([...best].filter(([k, v]) => now.get(k) !== v));
}

/** How many notes of `l` are not on their level in `from`. */
function countOff<T>(
  l: ReadonlyMap<T, number>,
  from: ReadonlyMap<T, number>,
): number {
  let off = 0;
  for (const [k, v] of l) {
    off += from.get(k) === v ? 0 : 1;
  }
  return off;
}

/**
 * The rules that make the list read as `order`, top first, and keep
 * every other two overlapping notes of `group` as they are.
 */
function orderRules<T extends string>(
  group: readonly LayerNote<T>[],
  order: readonly LayerNote<T>[],
): Rules<T> {
  const all: Rule<T>[] = [];
  order.forEach((hi, i) => {
    for (const lo of order.slice(i + 1)) {
      all.push(above(hi, lo));
    }
  });
  const listed = new Set(order);
  group.forEach((a, i) => {
    for (const b of group.slice(i + 1)) {
      if (!(listed.has(a) && listed.has(b)) && overlaps(a, b)) {
        all.push(paintsOver(a, b) ? above(a, b) : above(b, a));
      }
    }
  });
  const of = new Map<T, Rule<T>[]>(group.map(n => [n.id, []]));
  for (const r of all) {
    of.get(r.hi)!.push(r);
    of.get(r.lo)!.push(r);
  }
  return {all, of};
}

/** The level `rule.hi` needs at least, with the levels `l`. */
function needed<T>(rule: Rule<T>, l: ReadonlyMap<T, number>): number {
  return l.get(rule.lo)! + (rule.strict ? 1 : 0);
}

function allHold<T>(rules: Rule<T>[], l: ReadonlyMap<T, number>): boolean {
  return rules.every(r => l.get(r.hi)! >= needed(r, l));
}

/** The moved note alone, as near its level as can be. */
function movedAlone<T>(
  rules: Rules<T>,
  levels: ReadonlyMap<T, number>,
  id: T,
  up: boolean,
): Map<T, number> | null {
  const own = levels.get(id)!;
  const tries = [...Array(MAX_BOX_LEVEL + 1).keys()]
    .filter(c => c !== own)
    .sort(
      (a, b) => Math.abs(a - own) - Math.abs(b - own) || (up ? b - a : a - b),
    );
  for (const c of tries) {
    const l = new Map(levels).set(id, c);
    if (allHold(rules.all, l)) {
      return l;
    }
  }
  return null;
}

/**
 * Raises whatever must be higher until every rule holds (`raise`), or
 * lowers whatever must be lower (a note on level 5 with the moved one
 * under it: the top note comes down). `null` when out of levels.
 */
function settleLevels<T>(
  rules: Rules<T>,
  from: ReadonlyMap<T, number>,
  raise: boolean,
): Map<T, number> | null {
  const l = new Map(from);
  for (let changed = true; changed; ) {
    changed = false;
    for (const r of rules.all) {
      if (l.get(r.hi)! >= needed(r, l)) {
        continue;
      }
      const to = raise ? needed(r, l) : l.get(r.hi)! - (r.strict ? 1 : 0);
      if (to < 0 || to > MAX_BOX_LEVEL) {
        return null;
      }
      l.set(raise ? r.hi : r.lo, to);
      changed = true;
    }
  }
  return l;
}

/**
 * Both ways: the notes come down by as little as gives raising room (by
 * 5 they start at 0, so this finds levels whenever any exist), then
 * each goes back as near its own level as the rules let it.
 */
function settleBothWays<T>(
  rules: Rules<T>,
  levels: ReadonlyMap<T, number>,
): Map<T, number> | null {
  for (let down = 1; down <= MAX_BOX_LEVEL; down++) {
    const from = new Map(
      [...levels].map(([n, v]) => [n, Math.max(0, v - down)]),
    );
    const l = settleLevels(rules, from, true);
    if (l) {
      backToward(levels, rules, l);
      return l;
    }
  }
  return null;
}

/** Moves each note of `l` toward its level in `home` while the rules hold. */
function backToward<T>(
  home: ReadonlyMap<T, number>,
  rules: Rules<T>,
  l: Map<T, number>,
): void {
  const away = [...l.keys()].filter(n => l.get(n) !== home.get(n));
  for (let changed = true; changed; ) {
    changed = false;
    for (const n of away) {
      const was = l.get(n)!;
      const to = home.get(n)!;
      for (let c = to; c !== was; c += Math.sign(was - to)) {
        if (allHold(rules.of.get(n)!, l.set(n, c))) {
          changed = true;
          break;
        }
        l.set(n, was);
      }
    }
  }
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
