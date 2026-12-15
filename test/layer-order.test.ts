import {describe, expect, it} from 'vitest';
import {
  LayerNote,
  layerList,
  moveLayer,
  moveLayerTo,
  overlaps,
  unfixedIds,
} from '../src/utils/layer-order';

/** A 100 × 100 note at (x, y) on `level`, `paint`-th in the page. */
const note = (
  id: string,
  x: number,
  y: number,
  level: number,
  paint: number,
): LayerNote => ({id, x, y, w: 100, h: 100, level, paint});

/** Levels after a move, as a sorted id → level list. */
const after = (
  all: LayerNote[],
  changes: Map<string, number> | null,
): [string, number][] | null =>
  changes &&
  all.map(n => [n.id, changes.get(n.id) ?? n.level] as [string, number]);

describe('overlaps (Task 6.19)', () => {
  it('needs 5% of the smaller note', () => {
    const a = note('a', 0, 0, 0, 0);
    expect(overlaps(a, note('b', 95, 0, 0, 1))).toBe(true); // 5%
    expect(overlaps(a, note('b', 96, 0, 0, 1))).toBe(false); // 4%
    expect(overlaps(a, note('b', 100, 0, 0, 1))).toBe(false); // touching
  });

  it('a small note inside a big one overlaps it', () => {
    const big: LayerNote = {
      id: 'big',
      x: 0,
      y: 0,
      w: 1000,
      h: 1000,
      level: 0,
      paint: 0,
    };
    expect(overlaps(big, note('s', 400, 400, 0, 1))).toBe(true);
  });
});

describe('layerList (Task 6.19)', () => {
  it('the note and the ones it overlaps, top first', () => {
    const all = [
      note('a', 0, 0, 2, 0),
      note('b', 50, 0, 0, 1),
      note('c', 50, 50, 0, 2),
      note('far', 500, 500, 5, 3),
    ];
    // Same level: later in the page on top.
    expect(layerList(all, 'b')).toEqual(['a', 'c', 'b']);
  });

  it('a note overlapped by nothing is alone', () => {
    expect(layerList([note('a', 0, 0, 0, 0)], 'a')).toEqual(['a']);
    expect(layerList([note('a', 0, 0, 0, 0)], 'x')).toEqual([]);
  });

  it('marks notes on the same level as an overlapping listed one', () => {
    const all = [
      note('a', 0, 0, 1, 0),
      note('b', 50, 0, 1, 1),
      note('c', 25, 50, 0, 2),
    ];
    const list = layerList(all, 'a');
    expect([...unfixedIds(all, list)].sort()).toEqual(['a', 'b']);
  });

  it('listed notes that don’t overlap each other are not marked', () => {
    // b and c both overlap a but not each other.
    const all = [
      note('a', 0, 0, 2, 0),
      note('b', -60, 0, 0, 1),
      note('c', 60, 0, 0, 2),
    ];
    expect(unfixedIds(all, layerList(all, 'a')).size).toBe(0);
  });
});

describe('moveLayer: two notes (Task 6.19)', () => {
  it('up past a note on the same level: one level up', () => {
    const all = [note('a', 0, 0, 0, 0), note('b', 50, 0, 0, 1)];
    expect(layerList(all, 'a')).toEqual(['b', 'a']);
    expect(moveLayer(all, ['b', 'a'], 'a', -1)).toEqual(new Map([['a', 1]]));
  });

  it('down: the moved note goes under', () => {
    const all = [note('a', 0, 0, 2, 0), note('b', 50, 0, 1, 1)];
    expect(moveLayer(all, ['a', 'b'], 'a', 1)).toEqual(new Map([['a', 0]]));
  });

  it('down from level 0: the other note goes up instead', () => {
    const all = [note('a', 0, 0, 0, 1), note('b', 50, 0, 0, 0)];
    expect(moveLayer(all, ['a', 'b'], 'a', 1)).toEqual(new Map([['b', 1]]));
  });

  it('a row can’t move past the end', () => {
    const all = [note('a', 0, 0, 0, 0), note('b', 50, 0, 0, 1)];
    expect(moveLayer(all, ['b', 'a'], 'b', -1)).toBeNull();
    expect(moveLayer(all, ['b', 'a'], 'a', 1)).toBeNull();
  });

  it('a move fixes an order that was not fixed', () => {
    const all = [note('a', 0, 0, 1, 0), note('b', 50, 0, 1, 1)];
    const changes = moveLayer(all, ['b', 'a'], 'a', -1)!;
    const moved = all.map(n => ({...n, level: changes.get(n.id) ?? n.level}));
    expect(unfixedIds(moved, ['a', 'b']).size).toBe(0);
    expect(layerList(moved, 'a')).toEqual(['a', 'b']);
  });
});

describe('moveLayer: three notes (Task 6.19)', () => {
  // A cover (0), a text note on it (2), a small cover on the text (1)
  // that should go on top of it — the usual fix.
  const all = [
    note('cover', 0, 0, 0, 0),
    note('text', 20, 20, 2, 1),
    note('patch', 40, 40, 1, 2),
  ];

  it('the list reads top first', () => {
    expect(layerList(all, 'patch')).toEqual(['text', 'patch', 'cover']);
  });

  it('one step up: only the moved note, one row', () => {
    const list = layerList(all, 'patch');
    expect(after(all, moveLayer(all, list, 'patch', -1))).toEqual([
      ['cover', 0],
      ['text', 2],
      ['patch', 3],
    ]);
  });

  it('one step down never jumps two rows', () => {
    const list = layerList(all, 'text');
    const changes = moveLayer(all, list, 'text', 1)!;
    const moved = all.map(n => ({...n, level: changes.get(n.id) ?? n.level}));
    expect(layerList(moved, 'text')).toEqual(['patch', 'text', 'cover']);
  });

  it('raises the notes above when the moved note can’t go lower', () => {
    // Text (0, later) over cover (0): moving the text under the cover
    // needs the cover up, and the patch above stays above both.
    const flat = [
      note('cover', 0, 0, 0, 0),
      note('text', 20, 20, 0, 1),
      note('patch', 40, 40, 1, 2),
    ];
    const list = layerList(flat, 'text');
    expect(list).toEqual(['patch', 'text', 'cover']);
    const changes = moveLayer(flat, list, 'text', 1)!;
    const moved = flat.map(n => ({...n, level: changes.get(n.id) ?? n.level}));
    expect(layerList(moved, 'text')).toEqual(['patch', 'cover', 'text']);
    expect(moved.find(n => n.id === 'text')!.level).toBe(0);
  });
});

describe('moveLayer: notes outside the list (Task 6.19)', () => {
  it('an order with a note outside the list stays', () => {
    // b overlaps a; c overlaps b but not a. b (1) is over c (0).
    const all = [
      note('a', 0, 0, 0, 0),
      note('b', 60, 0, 1, 1),
      note('c', 120, 0, 0, 2),
    ];
    expect(layerList(all, 'a')).toEqual(['b', 'a']);
    // a up past b: a alone to 2 keeps b over c.
    expect(moveLayer(all, ['b', 'a'], 'a', -1)).toEqual(new Map([['a', 2]]));
    // b down under a (0): a goes up; c stays under b.
    const changes = moveLayer(all, ['b', 'a'], 'b', 1)!;
    const moved = all.map(n => ({...n, level: changes.get(n.id) ?? n.level}));
    const level = (id: string) => moved.find(n => n.id === id)!.level;
    expect(level('a')).toBeGreaterThan(level('b'));
    expect(level('b')).toBeGreaterThan(level('c'));
  });

  it('a chain through outside notes is kept: raises along it', () => {
    // a ← b ← c ← d in a row, each over the next by one level; moving
    // d (0) above its neighbour c (1) is fine alone.
    const all = [
      note('a', 0, 0, 3, 0),
      note('b', 60, 0, 2, 1),
      note('c', 120, 0, 1, 2),
      note('d', 180, 0, 0, 3),
    ];
    expect(moveLayer(all, ['c', 'd'], 'd', -1)).toEqual(new Map([['d', 2]]));
  });

  it('an order the levels fixed in the list stays fixed', () => {
    // A cover with two bubbles: m (1) over t (0), both on b (0). b up
    // past t to level 1 would tie with m and leave m over b to page
    // order alone: m goes up with it.
    const b: LayerNote = {
      id: 'b',
      x: 0,
      y: 0,
      w: 400,
      h: 400,
      level: 0,
      paint: 0,
    };
    const all = [b, note('m', 100, 100, 1, 1), note('t', 150, 150, 0, 2)];
    expect(layerList(all, 'm')).toEqual(['m', 't', 'b']);
    expect(unfixedIds(all, ['m', 't', 'b'])).toEqual(new Set(['t', 'b']));
    const changes = moveLayer(all, ['m', 't', 'b'], 'b', -1);
    expect(changes).toEqual(
      new Map([
        ['b', 1],
        ['m', 2],
      ]),
    );
    const moved = all.map(n => ({...n, level: changes!.get(n.id) ?? n.level}));
    expect(unfixedIds(moved, ['m', 'b', 't']).size).toBe(0);
  });
});

describe('moveLayer: out of levels (Task 6.19)', () => {
  it('a seventh layer can’t be made', () => {
    // Six notes stacked 5…0, all overlapping; a seventh under them all
    // on level 0 can't go above the level-0 one without lifting it to
    // 1, which is taken, and so on up past 5.
    const all = [0, 1, 2, 3, 4, 5].map(l => note(`n${l}`, l * 5, 0, l, l));
    all.push(note('x', 0, 5, 0, -1));
    const list = layerList(all, 'x');
    expect(list.at(-1)).toBe('x');
    expect(list.at(-2)).toBe('n0');
    expect(moveLayer(all, list, 'x', -1)).toBeNull();
  });

  it('under a note on level 5: the top note comes down (v6.0 audit)', () => {
    const all = [note('a', 0, 0, 5, 0), note('b', 10, 10, 2, 1)];
    const list = layerList(all, 'b');
    expect(list).toEqual(['a', 'b']);
    expect(after(all, moveLayer(all, list, 'b', -1))).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
  });

  it('lowering keeps the orders the levels fixed', () => {
    // a (5) over b (4) over c (4, later in the page: unfixed with b).
    // c above a: raising needs level 6, so a and b come down under c.
    const all = [
      note('a', 0, 0, 5, 0),
      note('b', 10, 10, 5, 1),
      note('c', 20, 20, 4, 2),
    ];
    const list = layerList(all, 'c');
    expect(list).toEqual(['b', 'a', 'c']);
    const changes = moveLayer(all, list, 'c', -1)!;
    const moved = all.map(n => ({...n, level: changes.get(n.id) ?? n.level}));
    expect(layerList(moved, 'c')).toEqual(['b', 'c', 'a']);
    expect(moved.every(n => n.level >= 0 && n.level <= 5)).toBe(true);
  });

  it('raises one note and lowers another where neither alone has room', () => {
    // top (5) over mid (4) over low (0). mid under low: low can't pass
    // top by going up, mid can't go under 0 — they meet in between.
    const all = [
      note('mid', 20, 10, 4, 0),
      note('low', 10, 30, 0, 1),
      note('top', 0, 0, 5, 2),
    ];
    const list = layerList(all, 'mid');
    expect(list).toEqual(['top', 'mid', 'low']);
    expect(after(all, moveLayer(all, list, 'mid', 1))).toEqual([
      ['mid', 3],
      ['low', 4],
      ['top', 5],
    ]);
  });

  it('with no room either way it still can’t be done', () => {
    const all = [0, 1, 2, 3, 4, 5].map(l => note(`n${l}`, l * 5, 0, l, l));
    all.push(note('x', 0, 5, 5, 9));
    const list = layerList(all, 'x');
    expect(list[0]).toBe('x');
    expect(moveLayer(all, list, 'x', 1)).toBeNull();
  });

  it('six layers are fine', () => {
    const all = [0, 1, 2, 3, 4].map(l => note(`n${l}`, l * 5, 0, l, l));
    all.push(note('x', 0, 5, 0, -1));
    const list = layerList(all, 'x');
    const changes = moveLayer(all, list, 'x', -1)!;
    const moved = all.map(n => ({...n, level: changes.get(n.id) ?? n.level}));
    expect(layerList(moved, 'x').slice(-2)).toEqual(['x', 'n0']);
    expect(Math.max(...moved.map(n => n.level))).toBe(5);
  });
});

describe('moveLayerTo: a dragged row (Task 7.4)', () => {
  // Five notes on one spot, 0…4 bottom to top.
  const stack = () => [0, 1, 2, 3, 4].map(l => note(`n${l}`, l * 5, 0, l, l));
  const relist = (all: LayerNote[], changes: Map<string, number>) =>
    layerList(
      all.map(n => ({...n, level: changes.get(n.id) ?? n.level})),
      'n2',
    );

  it('lands the row where it was dropped, the rest in their order', () => {
    const all = stack();
    expect(layerList(all, 'n2')).toEqual(['n4', 'n3', 'n2', 'n1', 'n0']);
    const down = moveLayerTo(all, 'n2', 'n4', 3)!;
    expect(relist(all, down)).toEqual(['n3', 'n2', 'n1', 'n4', 'n0']);
    const up = moveLayerTo(all, 'n2', 'n0', 0)!;
    expect(relist(all, up)).toEqual(['n0', 'n4', 'n3', 'n2', 'n1']);
  });

  it('is the same as pressing ▲ or ▼ that many times', () => {
    const all = stack();
    let notes = all;
    for (let k = 0; k < 3; k++) {
      const list = layerList(notes, 'n2');
      const changes = moveLayer(notes, list, 'n4', 1)!;
      notes = notes.map(n => ({...n, level: changes.get(n.id) ?? n.level}));
    }
    const pressed = new Map(
      notes
        .filter((n, i) => n.level !== all[i].level)
        .map(n => [n.id, n.level]),
    );
    expect(moveLayerTo(all, 'n2', 'n4', 3)).toEqual(pressed);
  });

  it('one step is moveLayer; where it is, nothing changes', () => {
    const all = stack();
    const list = layerList(all, 'n2');
    expect(moveLayerTo(all, 'n2', 'n2', 1)).toEqual(
      moveLayer(all, list, 'n2', -1),
    );
    expect(moveLayerTo(all, 'n2', 'n2', 2)).toEqual(new Map());
  });

  it('a row not listed, a place past the list or no levels: null', () => {
    const all = stack();
    expect(moveLayerTo(all, 'n2', 'zz', 0)).toBeNull();
    expect(moveLayerTo(all, 'n2', 'n2', 5)).toBeNull();
    expect(moveLayerTo(all, 'n2', 'n2', -1)).toBeNull();
    const full = [0, 1, 2, 3, 4, 5].map(l => note(`n${l}`, l * 5, 0, l, l));
    full.push(note('x', 0, 5, 0, -1));
    expect(moveLayerTo(full, 'x', 'x', 0)).toBeNull();
  });
});
