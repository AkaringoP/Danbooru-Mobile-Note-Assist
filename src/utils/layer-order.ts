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
 * notes that must stay above others — or, out of levels at the top,
 * by lowering the ones that must stay below, or both where neither
 * alone has room. Every order the levels fixed before — in the whole
 * group of notes linked by overlaps, listed or not — stays as it was.
 * Levels run 0–5, so some orders can't be made; a move is refused only
 * when no levels at all give it.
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
  const rules = swapRules(all, byId, list, i, j, id);
  const levels = new Map(all.map(n => [n.id, n.level]));
  const found =
    movedAlone(rules, levels, id, step) ??
    settleLevels(rules, levels, true) ??
    settleLevels(rules, levels, false) ??
    settleBothWays(rules, levels);
  return found
    ? new Map([...found].filter(([k, v]) => byId.get(k)!.level !== v))
    : null;
}

/**
 * The rules swapping rows `i` and `j` of `list` sets: the two swapped,
 * the rest of the list in its order (ties broken by paint order), and
 * the orders the levels fix in the whole group kept.
 */
function swapRules<T extends string>(
  all: readonly LayerNote<T>[],
  byId: ReadonlyMap<T, LayerNote<T>>,
  list: readonly T[],
  i: number,
  j: number,
  id: T,
): Rule<T>[] {
  const order = [...list];
  [order[i], order[j]] = [order[j], order[i]];
  const upper = order[Math.min(i, j)];
  const lower = order[Math.max(i, j)];
  const swapped = (a: T, b: T) =>
    (a === upper && b === lower) || (a === lower && b === upper);

  const rules: Rule<T>[] = [{hi: upper, lo: lower, strict: true}];
  for (let a = 0; a < order.length; a++) {
    for (let b = a + 1; b < order.length; b++) {
      if (!swapped(order[a], order[b])) {
        const hi = byId.get(order[a])!;
        const lo = byId.get(order[b])!;
        rules.push({hi: hi.id, lo: lo.id, strict: hi.paint < lo.paint});
      }
    }
  }
  const group = overlapGroup(all, byId.get(id)!);
  for (const a of group) {
    for (const b of group) {
      if (a.level > b.level && overlaps(a, b) && !swapped(a.id, b.id)) {
        rules.push({hi: a.id, lo: b.id, strict: true});
      }
    }
  }
  return rules;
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
  rules: Rule<T>[],
  levels: ReadonlyMap<T, number>,
  id: T,
  step: -1 | 1,
): Map<T, number> | null {
  const own = levels.get(id)!;
  const tries = [...Array(MAX_BOX_LEVEL + 1).keys()]
    .filter(c => c !== own)
    .sort(
      (a, b) =>
        Math.abs(a - own) - Math.abs(b - own) || (step < 0 ? b - a : a - b),
    );
  for (const c of tries) {
    const l = new Map(levels).set(id, c);
    if (allHold(rules, l)) {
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
  rules: Rule<T>[],
  from: ReadonlyMap<T, number>,
  raise: boolean,
): Map<T, number> | null {
  const l = new Map(from);
  for (let changed = true; changed; ) {
    changed = false;
    for (const r of rules) {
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
 * Both ways: the notes the rules name come down by as little as gives
 * raising room (by 5 they start at 0, so this finds levels whenever any
 * exist), then each goes back as near its own level as the rules let it.
 */
function settleBothWays<T>(
  rules: Rule<T>[],
  levels: ReadonlyMap<T, number>,
): Map<T, number> | null {
  const named = new Set(rules.flatMap(r => [r.hi, r.lo]));
  for (let down = 1; down <= MAX_BOX_LEVEL; down++) {
    const from = new Map(levels);
    for (const n of named) {
      from.set(n, Math.max(0, levels.get(n)! - down));
    }
    const l = settleLevels(rules, from, true);
    if (l) {
      backTowardHome(rules, l, levels, named);
      return l;
    }
  }
  return null;
}

/** Moves each of `named` in `l` back toward its level in `home` while the rules hold. */
function backTowardHome<T>(
  rules: Rule<T>[],
  l: Map<T, number>,
  levels: ReadonlyMap<T, number>,
  named: ReadonlySet<T>,
): void {
  for (let changed = true; changed; ) {
    changed = false;
    for (const n of named) {
      const was = l.get(n)!;
      const home = levels.get(n)!;
      for (let c = home; c !== was; c += Math.sign(was - home)) {
        if (allHold(rules, l.set(n, c))) {
          changed = true;
          break;
        }
        l.set(n, was);
      }
    }
  }
}

/**
 * The levels that move `id` to row `to` of the list of note `anchor`
 * (Task 7.4: a dragged row), as pressing ▲ or ▼ that many times would:
 * only the notes whose level changes, empty when `id` is at `to`.
 * `null` when a step can't be done with levels 0–5, or `id` is not
 * listed or `to` is past the list.
 */
export function moveLayerTo<T extends string>(
  all: readonly LayerNote<T>[],
  anchor: T,
  id: T,
  to: number,
): Map<T, number> | null {
  let notes = [...all];
  let list = layerList(notes, anchor);
  let i = list.indexOf(id);
  if (i < 0 || to < 0 || to >= list.length) {
    return null;
  }
  while (i !== to) {
    const step = to > i ? 1 : -1;
    const levels = moveLayer(notes, list, id, step);
    if (!levels) {
      return null;
    }
    notes = notes.map(n =>
      levels.has(n.id) ? {...n, level: levels.get(n.id)!} : n,
    );
    list = layerList(notes, anchor);
    if (list.indexOf(id) !== i + step) {
      return null;
    }
    i += step;
  }
  const was = new Map(all.map(n => [n.id, n.level]));
  return new Map(
    notes.filter(n => n.level !== was.get(n.id)).map(n => [n.id, n.level]),
  );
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
