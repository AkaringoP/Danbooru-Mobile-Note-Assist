import {describe, expect, it} from 'vitest';
import {
  LayerNote,
  layerList,
  moveLayer,
  overlaps,
} from '../src/utils/layer-order';

/** A 100 × 100 note at (x, y) on `level`, `paint`-th in the page. */
const note = (
  id: string,
  x: number,
  y: number,
  level: number,
  paint: number,
  saved = level,
): LayerNote => ({id, x, y, w: 100, h: 100, level, saved, paint});

/** One press of ▲ (`-1`) or ▼ (`1`) on the row of `id`. */
const press = (
  all: LayerNote[],
  list: string[],
  id: string,
  step: -1 | 1,
): Map<string, number> | null =>
  moveLayer(all, list, id, list.indexOf(id) + step);

/** The notes on the levels a move gave. */
const applied = (
  all: LayerNote[],
  changes: Map<string, number> | null,
): LayerNote[] => all.map(n => ({...n, level: changes!.get(n.id) ?? n.level}));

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
      saved: 0,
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
});

describe('moveLayer: two notes (Task 6.19)', () => {
  it('up past a note on the same level: one level up', () => {
    const all = [note('a', 0, 0, 0, 0), note('b', 50, 0, 0, 1)];
    expect(layerList(all, 'a')).toEqual(['b', 'a']);
    expect(press(all, ['b', 'a'], 'a', -1)).toEqual(new Map([['a', 1]]));
  });

  it('down: the moved note goes no lower than it must', () => {
    const all = [note('a', 0, 0, 2, 0), note('b', 50, 0, 1, 1)];
    expect(press(all, ['a', 'b'], 'a', 1)).toEqual(new Map([['a', 1]]));
  });

  it('down from level 0: the other note goes up instead', () => {
    const all = [note('a', 0, 0, 0, 1), note('b', 50, 0, 0, 0)];
    expect(press(all, ['a', 'b'], 'a', 1)).toEqual(new Map([['b', 1]]));
  });

  it('a row can’t move past the end', () => {
    const all = [note('a', 0, 0, 0, 0), note('b', 50, 0, 0, 1)];
    expect(press(all, ['b', 'a'], 'b', -1)).toBeNull();
    expect(press(all, ['b', 'a'], 'a', 1)).toBeNull();
  });

  it('a move out of one level sets the two apart', () => {
    const all = [note('a', 0, 0, 1, 0), note('b', 50, 0, 1, 1)];
    const changes = press(all, ['b', 'a'], 'a', -1)!;
    const moved = all.map(n => ({...n, level: changes.get(n.id) ?? n.level}));
    expect(changes).toEqual(new Map([['a', 2]]));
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
    expect(after(all, press(all, list, 'patch', -1))).toEqual([
      ['cover', 0],
      ['text', 2],
      ['patch', 2],
    ]);
  });

  it('one step down never jumps two rows', () => {
    const list = layerList(all, 'text');
    const changes = press(all, list, 'text', 1)!;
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
    const changes = press(flat, list, 'text', 1)!;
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
    expect(press(all, ['b', 'a'], 'a', -1)).toEqual(new Map([['a', 2]]));
    // b down under a (0): a goes up; c stays under b.
    const changes = press(all, ['b', 'a'], 'b', 1)!;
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
    expect(press(all, ['c', 'd'], 'd', -1)).toEqual(new Map([['d', 1]]));
  });

  it('the rest of the list keeps its order', () => {
    // A cover with two bubbles: m (1) over t (0), both on b (0). b up
    // past t to level 1 meets m there; m comes later in the page and
    // stays on top as it is.
    const b: LayerNote = {
      id: 'b',
      x: 0,
      y: 0,
      w: 400,
      h: 400,
      level: 0,
      saved: 0,
      paint: 0,
    };
    const all = [b, note('m', 100, 100, 1, 1), note('t', 150, 150, 0, 2)];
    expect(layerList(all, 'm')).toEqual(['m', 't', 'b']);
    const changes = press(all, ['m', 't', 'b'], 'b', -1);
    expect(changes).toEqual(new Map([['b', 1]]));
    const moved = all.map(n => ({...n, level: changes!.get(n.id) ?? n.level}));
    expect(layerList(moved, 'm')).toEqual(['m', 'b', 't']);
  });
});

describe('moveLayer: out of levels (Task 6.19)', () => {
  it('a seventh layer can’t be made', () => {
    // Six notes stacked 5…0, all overlapping; a seventh under them all
    // on level 0 can't go above the level-0 one without lifting it to
    // 1, which is taken, and so on up past 5.
    const all = [0, 1, 2, 3, 4, 5].map(l =>
      note(`n${l}`, l * 5, 0, l, -10 * l),
    );
    all.push(note('x', 0, 5, 0, -5));
    const list = layerList(all, 'x');
    expect(list.at(-1)).toBe('x');
    expect(list.at(-2)).toBe('n0');
    expect(press(all, list, 'x', -1)).toBeNull();
  });

  it('under a note on level 5: the top note comes down (v6.0 audit)', () => {
    const all = [note('a', 0, 0, 5, 1), note('b', 10, 10, 2, 0)];
    const list = layerList(all, 'b');
    expect(list).toEqual(['a', 'b']);
    expect(after(all, press(all, list, 'b', -1))).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
  });

  it('lowering keeps the orders the levels fixed', () => {
    // a (5) over b (4) over c (4, later in the page).
    // c above a: raising needs level 6, so a and b come down under c.
    const all = [
      note('a', 0, 0, 5, 0),
      note('b', 10, 10, 5, 1),
      note('c', 20, 20, 4, 2),
    ];
    const list = layerList(all, 'c');
    expect(list).toEqual(['b', 'a', 'c']);
    const changes = press(all, list, 'c', -1)!;
    const moved = all.map(n => ({...n, level: changes.get(n.id) ?? n.level}));
    expect(layerList(moved, 'c')).toEqual(['b', 'c', 'a']);
    expect(moved.every(n => n.level >= 0 && n.level <= 5)).toBe(true);
  });

  it('raises one note and lowers another where neither alone has room', () => {
    // top (5) over mid (4) over low (0). mid under low: low can't pass
    // top by going up, mid can't go under 0 — they meet in between.
    const all = [
      note('mid', 20, 10, 4, 1),
      note('low', 10, 30, 0, 0),
      note('top', 0, 0, 5, -1),
    ];
    const list = layerList(all, 'mid');
    expect(list).toEqual(['top', 'mid', 'low']);
    expect(after(all, press(all, list, 'mid', 1))).toEqual([
      ['mid', 3],
      ['low', 4],
      ['top', 5],
    ]);
  });

  it('with no room either way it still can’t be done', () => {
    const all = [0, 1, 2, 3, 4, 5].map(l =>
      note(`n${l}`, l * 5, 0, l, -10 * l),
    );
    all.push(note('x', 0, 5, 5, -45));
    const list = layerList(all, 'x');
    expect(list[0]).toBe('x');
    expect(press(all, list, 'x', 1)).toBeNull();
  });

  it('six layers are fine', () => {
    const all = [0, 1, 2, 3, 4].map(l => note(`n${l}`, l * 5, 0, l, -10 * l));
    all.push(note('x', 0, 5, 0, -5));
    const list = layerList(all, 'x');
    const changes = press(all, list, 'x', -1)!;
    const moved = all.map(n => ({...n, level: changes.get(n.id) ?? n.level}));
    expect(layerList(moved, 'x').slice(-2)).toEqual(['x', 'n0']);
    expect(Math.max(...moved.map(n => n.level))).toBe(5);
  });
});

describe('moveLayer: a dragged row (Task 7.4)', () => {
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
    const down = moveLayer(all, layerList(all, 'n2'), 'n4', 3)!;
    expect(relist(all, down)).toEqual(['n3', 'n2', 'n1', 'n4', 'n0']);
    const up = moveLayer(all, layerList(all, 'n2'), 'n0', 0)!;
    expect(relist(all, up)).toEqual(['n0', 'n4', 'n3', 'n2', 'n1']);
  });

  it('is the same as pressing ▲ or ▼ that many times', () => {
    const all = stack();
    let notes = all;
    for (let k = 0; k < 3; k++) {
      const list = layerList(notes, 'n2');
      const changes = press(notes, list, 'n4', 1)!;
      notes = notes.map(n => ({...n, level: changes.get(n.id) ?? n.level}));
    }
    const pressed = new Map(
      notes
        .filter((n, i) => n.level !== all[i].level)
        .map(n => [n.id, n.level]),
    );
    expect(moveLayer(all, layerList(all, 'n2'), 'n4', 3)).toEqual(pressed);
  });

  it('one step is moveLayer; where it is, nothing changes', () => {
    const all = stack();
    const list = layerList(all, 'n2');
    expect(moveLayer(all, layerList(all, 'n2'), 'n2', 1)).toEqual(
      press(all, list, 'n2', -1),
    );
    expect(moveLayer(all, layerList(all, 'n2'), 'n2', 2)).toEqual(new Map());
  });

  it('a row not listed, a place past the list or no levels: null', () => {
    const all = stack();
    expect(moveLayer(all, layerList(all, 'n2'), 'zz', 0)).toBeNull();
    expect(moveLayer(all, layerList(all, 'n2'), 'n2', 5)).toBeNull();
    expect(moveLayer(all, layerList(all, 'n2'), 'n2', -1)).toBeNull();
    const full = [0, 1, 2, 3, 4, 5].map(l =>
      note(`n${l}`, l * 5, 0, l, -10 * l),
    );
    full.push(note('x', 0, 5, 0, -5));
    expect(moveLayer(full, layerList(full, 'x'), 'x', 5)).toBeNull();
  });
});

describe('moveLayer: few notes change (Task 7.69)', () => {
  const levels = (all: LayerNote[]) => all.map(n => n.level);

  it('moved up and back down, every note is on its own level again', () => {
    const all = [note('a', 0, 0, 0, 0), note('b', 50, 0, 0, 1)];
    const up = applied(all, press(all, ['b', 'a'], 'a', -1));
    expect(levels(up)).toEqual([1, 0]);
    expect(levels(applied(up, press(up, ['a', 'b'], 'a', 1)))).toEqual([0, 0]);
  });

  it('moved down and back up, the raised neighbour comes back', () => {
    const all = [
      note('cover', 0, 0, 0, 0),
      note('text', 20, 20, 0, 1),
      note('patch', 40, 40, 0, 2),
    ];
    const list = layerList(all, 'text');
    expect(list).toEqual(['patch', 'text', 'cover']);
    const down = applied(all, press(all, list, 'text', 1));
    expect(layerList(down, 'text')).toEqual(['patch', 'cover', 'text']);
    const back = press(down, layerList(down, 'text'), 'text', -1);
    expect(levels(applied(down, back))).toEqual([0, 0, 0]);
  });

  it('a note goes back to its saved level when the order lets it', () => {
    // b was raised to 3 earlier; a over it puts b back on 0.
    const all = [note('a', 0, 0, 0, 1), note('b', 50, 0, 3, 0, 0)];
    expect(press(all, ['b', 'a'], 'a', -1)).toEqual(new Map([['b', 0]]));
  });

  it('notes on one level the page has in order stay on it', () => {
    // To the top of three on one level: only the dragged one changes.
    const all = [0, 1, 2].map(i => note(`n${i}`, i * 5, 0, 0, i));
    expect(moveLayer(all, ['n2', 'n1', 'n0'], 'n0', 0)).toEqual(
      new Map([['n0', 1]]),
    );
  });

  it('two notes outside the list on one level keep their order', () => {
    // a – b – c in a row, all on 0, c over b. b over a needs b up, so c
    // goes up with it.
    const all = [
      note('a', 0, 0, 0, 1),
      note('b', 60, 0, 0, 0),
      note('c', 120, 0, 0, 2),
    ];
    expect(layerList(all, 'a')).toEqual(['a', 'b']);
    expect(press(all, ['a', 'b'], 'b', -1)).toEqual(
      new Map([
        ['b', 1],
        ['c', 1],
      ]),
    );
  });
});
